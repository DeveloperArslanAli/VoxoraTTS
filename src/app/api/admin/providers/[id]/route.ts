import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import type { Database } from '@/types/database';
import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { invalidateProviderRoutingSnapshotCache } from '@/lib/services/provider-routing-snapshot-cache';
import {
  normalizeProviderWeights,
  parseProviderRuntimeConfig,
  providerConfigBatchUpdateSchema,
  providerRuntimeConfigSchema,
} from '@/lib/validations/provider-config';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type ProviderCapabilitiesView = {
  tts: boolean;
  voiceCloning: boolean;
  styleSynthesis: boolean;
  supportedFormats: string[];
  maxCharacters: number | null;
  estimatedLatencyMs: number | null;
};

type HealthLogRow = Database['public']['Tables']['provider_health_logs']['Row'];
type ProviderConfigRow = Database['public']['Tables']['provider_config']['Row'];
type AdminAuditInsert = Database['public']['Tables']['admin_audit_logs']['Insert'];

const providerPatchSchema = z
  .object({
    enabled: z.boolean().optional(),
    weight: z
      .number()
      .int('Weight must be an integer.')
      .min(0, 'Weight must be between 0 and 100.')
      .max(100, 'Weight must be between 0 and 100.')
      .optional(),
    priority: z
      .number()
      .int('Priority must be an integer.')
      .min(0, 'Priority must be non-negative.')
      .max(1000, 'Priority is out of range.')
      .optional(),
    config: providerRuntimeConfigSchema.optional(),
  })
  .refine(
    (value) =>
      value.enabled !== undefined ||
      value.weight !== undefined ||
      value.priority !== undefined ||
      value.config !== undefined,
    {
      message: 'At least one field (enabled, weight, priority, config) must be provided.',
    },
  );

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

function isValidUuid(value: string) {
  return UUID_REGEX.test(value);
}

function agoIso(msAgo: number) {
  return new Date(Date.now() - msAgo).toISOString();
}

function avg(values: number[]) {
  if (values.length === 0) return null;
  return Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1));
}

function p95(values: number[]) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.max(0, Math.ceil(sorted.length * 0.95) - 1);
  const selected = sorted[index] ?? sorted[sorted.length - 1] ?? 0;
  return Number(selected.toFixed(1));
}

function successRate(logs: HealthLogRow[]) {
  if (logs.length === 0) return null;
  const healthy = logs.filter((log) => log.is_healthy).length;
  return Number(((healthy / logs.length) * 100).toFixed(1));
}

function parseCapabilities(
  raw: Database['public']['Tables']['provider_config']['Row']['capabilities'],
): ProviderCapabilitiesView {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      tts: false,
      voiceCloning: false,
      styleSynthesis: false,
      supportedFormats: [],
      maxCharacters: null,
      estimatedLatencyMs: null,
    };
  }

  const value = raw as Record<string, unknown>;
  return {
    tts: value.tts === true,
    voiceCloning: value.voiceCloning === true,
    styleSynthesis: value.styleSynthesis === true,
    supportedFormats: Array.isArray(value.supportedFormats)
      ? value.supportedFormats.filter((item): item is string => typeof item === 'string')
      : [],
    maxCharacters: typeof value.maxCharacters === 'number' ? value.maxCharacters : null,
    estimatedLatencyMs:
      typeof value.estimatedLatencyMs === 'number' ? value.estimatedLatencyMs : null,
  };
}

function bucketStart(timestamp: string, bucketMs: number) {
  const time = new Date(timestamp).getTime();
  return Math.floor(time / bucketMs) * bucketMs;
}

function trackedSnapshot(provider: {
  enabled: boolean;
  weight: number;
  priority: number;
  config: unknown;
}) {
  return {
    enabled: provider.enabled,
    weight: provider.weight,
    priority: provider.priority,
    config: provider.config,
  };
}

function snapshotsEqual(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function normalizeForResponse(provider: ProviderConfigRow) {
  return {
    id: provider.id,
    name: provider.name,
    slug: provider.slug,
    enabled: provider.enabled,
    weight: provider.weight,
    priority: provider.priority,
    quality_tier: provider.quality_tier,
    config: parseProviderRuntimeConfig(provider.config),
    updated_at: provider.updated_at,
  };
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await params;
  if (!isValidUuid(id)) {
    return jsonError('BAD_REQUEST', 'Invalid provider id.', 400);
  }

  try {
    const admin = await createAdminClient();

    const { data: provider, error: providerError } = await admin
      .from('provider_config')
      .select('*')
      .eq('id', id)
      .single();

    if (providerError || !provider) {
      return jsonError('NOT_FOUND', 'Provider not found.', 404);
    }

    const range24h = agoIso(24 * 60 * 60 * 1000);
    const range7d = agoIso(7 * 24 * 60 * 60 * 1000);
    const range30d = agoIso(30 * 24 * 60 * 60 * 1000);

    const providerUsageKeys = [provider.id, provider.slug];

    const [
      healthResult,
      logs24Result,
      logs7Result,
      logsRecentResult,
      usage24CountResult,
      usage7CountResult,
      usage30CountResult,
      usage24RowsResult,
    ] = await Promise.all([
      admin.from('provider_health').select('*').eq('provider_id', provider.id).maybeSingle(),
      admin
        .from('provider_health_logs')
        .select('id, provider_id, is_healthy, latency_ms, error_message, checked_at')
        .eq('provider_id', provider.id)
        .gte('checked_at', range24h),
      admin
        .from('provider_health_logs')
        .select('id, provider_id, is_healthy, latency_ms, error_message, checked_at')
        .eq('provider_id', provider.id)
        .gte('checked_at', range7d),
      admin
        .from('provider_health_logs')
        .select('id, provider_id, is_healthy, latency_ms, error_message, checked_at')
        .eq('provider_id', provider.id)
        .order('checked_at', { ascending: false })
        .limit(20),
      admin
        .from('usage_logs')
        .select('*', { count: 'exact', head: true })
        .in('provider_used', providerUsageKeys)
        .gte('created_at', range24h),
      admin
        .from('usage_logs')
        .select('*', { count: 'exact', head: true })
        .in('provider_used', providerUsageKeys)
        .gte('created_at', range7d),
      admin
        .from('usage_logs')
        .select('*', { count: 'exact', head: true })
        .in('provider_used', providerUsageKeys)
        .gte('created_at', range30d),
      admin
        .from('usage_logs')
        .select('created_at')
        .in('provider_used', providerUsageKeys)
        .gte('created_at', range24h)
        .order('created_at', { ascending: true })
        .limit(10000),
    ]);

    const firstError =
      healthResult.error ??
      logs24Result.error ??
      logs7Result.error ??
      logsRecentResult.error ??
      usage24CountResult.error ??
      usage7CountResult.error ??
      usage30CountResult.error ??
      usage24RowsResult.error;

    if (firstError) {
      throw new Error(firstError.message);
    }

    const logs24 = (logs24Result.data ?? []) as HealthLogRow[];
    const logs7 = (logs7Result.data ?? []) as HealthLogRow[];
    const recentLogs = (logsRecentResult.data ?? []) as HealthLogRow[];

    const latencies24 = logs24
      .map((log) => log.latency_ms)
      .filter((value): value is number => typeof value === 'number');
    const latencies7 = logs7
      .map((log) => log.latency_ms)
      .filter((value): value is number => typeof value === 'number');

    const usage24Rows = usage24RowsResult.data ?? [];

    const bucketMs = 5 * 60 * 1000;
    const buckets = new Map<
      number,
      {
        latencyValues: number[];
        healthyChecks: number;
        checks: number;
        requestCount: number;
      }
    >();

    for (const row of logs24) {
      const key = bucketStart(row.checked_at, bucketMs);
      const entry =
        buckets.get(key) ??
        ({ latencyValues: [], healthyChecks: 0, checks: 0, requestCount: 0 } as const);

      const mutableEntry = {
        latencyValues: [...entry.latencyValues],
        healthyChecks: entry.healthyChecks,
        checks: entry.checks,
        requestCount: entry.requestCount,
      };

      mutableEntry.checks += 1;
      if (row.is_healthy) mutableEntry.healthyChecks += 1;
      if (typeof row.latency_ms === 'number') {
        mutableEntry.latencyValues.push(row.latency_ms);
      }

      buckets.set(key, mutableEntry);
    }

    for (const row of usage24Rows) {
      const key = bucketStart(row.created_at, bucketMs);
      const entry =
        buckets.get(key) ??
        ({ latencyValues: [], healthyChecks: 0, checks: 0, requestCount: 0 } as const);

      buckets.set(key, {
        latencyValues: entry.latencyValues,
        healthyChecks: entry.healthyChecks,
        checks: entry.checks,
        requestCount: entry.requestCount + 1,
      });
    }

    const chartPoints = Array.from(buckets.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([ts, value]) => ({
        timestamp: new Date(ts).toISOString(),
        avg_latency_ms: avg(value.latencyValues),
        p95_latency_ms: p95(value.latencyValues),
        success_rate:
          value.checks > 0 ? Number(((value.healthyChecks / value.checks) * 100).toFixed(1)) : null,
        request_count: value.requestCount,
      }));

    return jsonSuccess({
      provider: {
        id: provider.id,
        name: provider.name,
        slug: provider.slug,
        enabled: provider.enabled,
        api_endpoint: provider.api_endpoint,
        quality_tier: provider.quality_tier,
        weight: provider.weight,
        priority: provider.priority,
        timeout_ms: provider.timeout_ms,
        capabilities: parseCapabilities(provider.capabilities),
        created_at: provider.created_at,
        updated_at: provider.updated_at,
      },
      health: {
        status: healthResult.data?.status ?? 'unknown',
        circuit_state: healthResult.data?.circuit_state ?? 'closed',
        latency_ms: healthResult.data?.latency_ms ?? null,
        success_rate: healthResult.data?.success_rate ?? null,
        failure_count: healthResult.data?.failure_count ?? 0,
        last_checked_at: healthResult.data?.last_checked_at ?? null,
        last_failure_at: healthResult.data?.last_failure_at ?? null,
      },
      metrics: {
        requests_24h: usage24CountResult.count ?? 0,
        requests_7d: usage7CountResult.count ?? 0,
        requests_30d: usage30CountResult.count ?? 0,
        average_latency_24h_ms: avg(latencies24),
        average_latency_7d_ms: avg(latencies7),
        success_rate_24h: successRate(logs24),
        success_rate_7d: successRate(logs7),
        error_count_24h: logs24.filter((log) => !log.is_healthy).length,
      },
      charts: {
        latency_success_24h: chartPoints,
      },
      recent_health_events: recentLogs.map((row) => ({
        id: row.id,
        checked_at: row.checked_at,
        status: row.is_healthy ? 'healthy' : 'down',
        latency_ms: row.latency_ms,
        error_message: row.error_message,
      })),
    });
  } catch (error) {
    console.error('[GET /api/admin/providers/[id]] Failed to load provider detail:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load provider details.', 500);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await params;
  if (!isValidUuid(id)) {
    return jsonError('BAD_REQUEST', 'Invalid provider id.', 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('BAD_REQUEST', 'Invalid JSON payload.', 400);
  }

  const parsed = providerPatchSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Validation failed.';
    return jsonError('VALIDATION_ERROR', message, 422);
  }

  try {
    const admin = await createAdminClient();

    const { data: existingProviders, error: existingError } = await admin
      .from('provider_config')
      .select('*');

    if (existingError) {
      throw new Error(existingError.message);
    }

    const providers = existingProviders ?? [];
    const existingById = new Map(providers.map((provider) => [provider.id, provider]));
    const targetProvider = existingById.get(id);

    if (!targetProvider) {
      return jsonError('NOT_FOUND', 'Provider not found.', 404);
    }

    const requestedProviders = providers.map((provider) => {
      if (provider.id !== id) {
        return {
          id: provider.id,
          enabled: provider.enabled,
          weight: provider.weight,
          priority: provider.priority,
          config: parseProviderRuntimeConfig(provider.config),
        };
      }

      return {
        id: provider.id,
        enabled: parsed.data.enabled ?? provider.enabled,
        weight: parsed.data.weight ?? provider.weight,
        priority: parsed.data.priority ?? provider.priority,
        config: parsed.data.config ?? parseProviderRuntimeConfig(provider.config),
      };
    });

    const batchParsed = providerConfigBatchUpdateSchema.safeParse({
      providers: requestedProviders,
    });

    if (!batchParsed.success) {
      const message = batchParsed.error.issues[0]?.message ?? 'Validation failed.';
      return jsonError('VALIDATION_ERROR', message, 422);
    }

    const normalizedWeights = normalizeProviderWeights(batchParsed.data.providers);
    const nowIso = new Date().toISOString();

    const changedRows: ProviderConfigRow[] = [];

    for (const requested of batchParsed.data.providers) {
      const existing = existingById.get(requested.id);
      if (!existing) {
        continue;
      }

      const normalizedWeight = normalizedWeights.get(requested.id) ?? 0;

      const before = trackedSnapshot({
        enabled: existing.enabled,
        weight: existing.weight,
        priority: existing.priority,
        config: parseProviderRuntimeConfig(existing.config),
      });

      const after = trackedSnapshot({
        enabled: requested.enabled,
        weight: normalizedWeight,
        priority: requested.priority,
        config: requested.config,
      });

      if (snapshotsEqual(before, after)) {
        continue;
      }

      const { data: updated, error: updateError } = await admin
        .from('provider_config')
        .update({
          enabled: requested.enabled,
          weight: normalizedWeight,
          priority: requested.priority,
          config: requested.config,
          updated_at: nowIso,
        })
        .eq('id', requested.id)
        .select('*')
        .single();

      if (updateError || !updated) {
        throw new Error(updateError?.message ?? `Failed to update provider ${requested.id}.`);
      }

      changedRows.push(updated);
    }

    const auditRows: AdminAuditInsert[] = [];

    for (const updated of changedRows) {
      const existing = existingById.get(updated.id);
      if (!existing) continue;

      const before = trackedSnapshot({
        enabled: existing.enabled,
        weight: existing.weight,
        priority: existing.priority,
        config: parseProviderRuntimeConfig(existing.config),
      });

      const after = trackedSnapshot({
        enabled: updated.enabled,
        weight: updated.weight,
        priority: updated.priority,
        config: parseProviderRuntimeConfig(updated.config),
      });

      if (snapshotsEqual(before, after)) {
        continue;
      }

      auditRows.push({
        admin_user_id: auth.user.id,
        target_user_id: auth.user.id,
        action: 'provider_config_updated',
        before_value: JSON.stringify(before),
        after_value: JSON.stringify(after),
        metadata: {
          source: '/api/admin/providers/[id]#PATCH',
          target_provider_id: id,
          provider_id: updated.id,
          provider_slug: updated.slug,
        },
      });
    }

    if (auditRows.length > 0) {
      const { error: auditError } = await admin.from('admin_audit_logs').insert(auditRows);

      if (auditError) {
        for (const existing of existingById.values()) {
          await admin
            .from('provider_config')
            .update({
              enabled: existing.enabled,
              weight: existing.weight,
              priority: existing.priority,
              config: existing.config,
              updated_at: nowIso,
            })
            .eq('id', existing.id);
        }

        return jsonError(
          'AUDIT_LOG_FAILED',
          'Failed to record provider audit trail. Changes were reverted.',
          500,
        );
      }
    }

    const finalById = new Map(existingById);
    for (const row of changedRows) {
      finalById.set(row.id, row);
    }

    const updatedTarget = finalById.get(id);
    if (!updatedTarget) {
      throw new Error('Provider update result is unavailable.');
    }

    invalidateProviderRoutingSnapshotCache();

    return jsonSuccess({
      provider: normalizeForResponse(updatedTarget),
      impacted_provider_ids: changedRows.map((row) => row.id),
      changed_count: auditRows.length,
      normalized: true,
      updated_at: nowIso,
    });
  } catch (error) {
    console.error('[PATCH /api/admin/providers/[id]] Failed to update provider:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to update provider.', 500);
  }
}
