import { NextRequest, NextResponse } from 'next/server';

import type { Database } from '@/types/database';
import { requireAdmin } from '@/lib/auth/api-guard';
import { invalidateProviderRoutingSnapshotCache } from '@/lib/services/provider-routing-snapshot-cache';
import { createAdminClient } from '@/lib/supabase/server';
import { parseProviderRuntimeConfig } from '@/lib/validations/provider-config';
import { providerCreateSchema } from '@/lib/validations/provider-onboarding';

type HealthStatus = Database['public']['Enums']['health_status_enum'];
type CircuitState = Database['public']['Enums']['circuit_enum'];

type ProviderListStatus = HealthStatus | 'disabled' | 'unknown';
type ProviderType = 'primary' | 'backup' | 'mock';
type ProviderConfigRow = Database['public']['Tables']['provider_config']['Row'];
type ProviderConfigInsert = Database['public']['Tables']['provider_config']['Insert'];
type ProviderHealthInsert = Database['public']['Tables']['provider_health']['Insert'];
type AdminAuditInsert = Database['public']['Tables']['admin_audit_logs']['Insert'];

function normalizeForResponse(provider: ProviderConfigRow) {
  return {
    id: provider.id,
    name: provider.name,
    slug: provider.slug,
    enabled: provider.enabled,
    weight: provider.weight,
    priority: provider.priority,
    quality_tier: provider.quality_tier,
    cost_per_token: provider.cost_per_token,
    timeout_ms: provider.timeout_ms,
    api_endpoint: provider.api_endpoint,
    capabilities: provider.capabilities,
    config: parseProviderRuntimeConfig(provider.config),
    created_at: provider.created_at,
    updated_at: provider.updated_at,
  };
}

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

function oneHourAgoIso() {
  return new Date(Date.now() - 60 * 60 * 1000).toISOString();
}

function deriveProviderType(slug: string, priority: number): ProviderType {
  const lower = slug.toLowerCase();
  if (lower.includes('mock')) return 'mock';
  if (lower.includes('backup') || priority > 10) return 'backup';
  return 'primary';
}

function avg(values: number[]) {
  if (values.length === 0) return null;
  return Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1));
}

function pct(numerator: number, denominator: number) {
  if (denominator <= 0) return null;
  return Number(((numerator / denominator) * 100).toFixed(1));
}

function toListStatus(
  enabled: boolean,
  healthStatus: HealthStatus | null | undefined,
): ProviderListStatus {
  if (!enabled) return 'disabled';
  return healthStatus ?? 'unknown';
}

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const admin = await createAdminClient();

    const [providersResult, healthResult, logsResult] = await Promise.all([
      admin
        .from('provider_config')
        .select(
          'id, name, slug, enabled, weight, priority, quality_tier, api_endpoint, timeout_ms, capabilities, created_at, updated_at',
        )
        .order('priority', { ascending: true })
        .order('weight', { ascending: false }),
      admin.from('provider_health').select('*'),
      admin
        .from('provider_health_logs')
        .select('provider_id, is_healthy, latency_ms, checked_at')
        .gte('checked_at', oneHourAgoIso()),
    ]);

    const firstError = providersResult.error ?? healthResult.error ?? logsResult.error;
    if (firstError) {
      throw new Error(firstError.message);
    }

    const providers = providersResult.data ?? [];
    const healthRows = healthResult.data ?? [];
    const logs = logsResult.data ?? [];

    const healthByProviderId = new Map<string, (typeof healthRows)[number]>();
    for (const row of healthRows) {
      healthByProviderId.set(row.provider_id, row);
    }

    const logsByProviderId = new Map<string, typeof logs>();
    for (const row of logs) {
      const current = logsByProviderId.get(row.provider_id) ?? [];
      current.push(row);
      logsByProviderId.set(row.provider_id, current);
    }

    const items = providers.map((provider) => {
      const health = healthByProviderId.get(provider.id);
      const providerLogs = logsByProviderId.get(provider.id) ?? [];
      const latencyValues = providerLogs
        .map((row) => row.latency_ms)
        .filter((value): value is number => typeof value === 'number');

      const healthyChecks = providerLogs.filter((row) => row.is_healthy).length;

      return {
        id: provider.id,
        name: provider.name,
        slug: provider.slug,
        provider_type: deriveProviderType(provider.slug, provider.priority),
        enabled: provider.enabled,
        status: toListStatus(provider.enabled, health?.status),
        circuit_state: (health?.circuit_state ?? 'closed') as CircuitState,
        weight: provider.weight,
        priority: provider.priority,
        quality_tier: provider.quality_tier,
        api_endpoint: provider.api_endpoint,
        timeout_ms: provider.timeout_ms,
        last_checked_at: health?.last_checked_at ?? null,
        metrics_1h: {
          avg_latency_ms: avg(latencyValues),
          success_rate: pct(healthyChecks, providerLogs.length),
          checks_count: providerLogs.length,
        },
      };
    });

    return jsonSuccess({
      providers: items,
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[GET /api/admin/providers] Failed to load providers:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load provider dashboard data.', 500);
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('BAD_REQUEST', 'Invalid JSON payload.', 400);
  }

  const parsed = providerCreateSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Validation failed.';
    return jsonError('VALIDATION_ERROR', message, 422);
  }

  try {
    const admin = await createAdminClient();
    const nowIso = new Date().toISOString();

    const { data: existingSlug, error: existingSlugError } = await admin
      .from('provider_config')
      .select('id')
      .eq('slug', parsed.data.slug)
      .maybeSingle();

    if (existingSlugError) {
      throw new Error(existingSlugError.message);
    }

    if (existingSlug) {
      return jsonError('CONFLICT', 'Provider slug already exists.', 409);
    }

    const providerInsert: ProviderConfigInsert = {
      name: parsed.data.name,
      slug: parsed.data.slug,
      enabled: parsed.data.enabled,
      weight: parsed.data.weight,
      priority: parsed.data.priority,
      quality_tier: parsed.data.quality_tier,
      cost_per_token: parsed.data.cost_per_token,
      api_endpoint: parsed.data.api_endpoint,
      capabilities: parsed.data.capabilities,
      config: parsed.data.config,
      timeout_ms: parsed.data.timeout_ms,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const { data: createdProvider, error: createError } = await admin
      .from('provider_config')
      .insert(providerInsert)
      .select('*')
      .single();

    if (createError || !createdProvider) {
      const maybePostgresCode = (createError as { code?: string } | null)?.code;
      if (maybePostgresCode === '23505') {
        return jsonError('CONFLICT', 'Provider slug already exists.', 409);
      }

      throw new Error(createError?.message ?? 'Failed to create provider.');
    }

    const healthInsert: ProviderHealthInsert = {
      provider_id: createdProvider.id,
      status: 'healthy',
      circuit_state: 'closed',
      failure_count: 0,
      last_checked_at: null,
      last_failure_at: null,
      metadata: {
        source: 'admin_onboarding',
      },
      created_at: nowIso,
    };

    const { error: healthError } = await admin.from('provider_health').insert(healthInsert);
    if (healthError) {
      await admin.from('provider_config').delete().eq('id', createdProvider.id);
      throw new Error(healthError.message);
    }

    const auditInsert: AdminAuditInsert = {
      admin_user_id: auth.user.id,
      target_user_id: auth.user.id,
      action: 'provider_config_updated',
      before_value: null,
      after_value: JSON.stringify({
        provider_id: createdProvider.id,
        slug: createdProvider.slug,
        enabled: createdProvider.enabled,
        weight: createdProvider.weight,
        priority: createdProvider.priority,
        config: parseProviderRuntimeConfig(createdProvider.config),
      }),
      metadata: {
        source: '/api/admin/providers#POST',
        provider_id: createdProvider.id,
        provider_slug: createdProvider.slug,
      },
      created_at: nowIso,
    };

    const { error: auditError } = await admin.from('admin_audit_logs').insert(auditInsert);
    if (auditError) {
      await admin.from('provider_health').delete().eq('provider_id', createdProvider.id);
      await admin.from('provider_config').delete().eq('id', createdProvider.id);
      return jsonError(
        'AUDIT_LOG_FAILED',
        'Failed to record provider onboarding audit trail. Changes were reverted.',
        500,
      );
    }

    invalidateProviderRoutingSnapshotCache();

    return jsonSuccess(
      {
        provider: normalizeForResponse(createdProvider),
        created_at: nowIso,
      },
      201,
    );
  } catch (error) {
    console.error('[POST /api/admin/providers] Failed to create provider:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to create provider.', 500);
  }
}
