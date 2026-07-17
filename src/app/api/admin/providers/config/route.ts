import { NextRequest, NextResponse } from 'next/server';

import type { Database } from '@/types/database';
import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { invalidateProviderRoutingSnapshotCache } from '@/lib/services/provider-routing-snapshot-cache';
import {
  normalizeProviderWeights,
  parseProviderRuntimeConfig,
  providerConfigBatchUpdateSchema,
} from '@/lib/validations/provider-config';

type ProviderConfigRow = Database['public']['Tables']['provider_config']['Row'];

type AdminAuditInsert = Database['public']['Tables']['admin_audit_logs']['Insert'];

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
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
    cost_per_token: provider.cost_per_token,
    timeout_ms: provider.timeout_ms,
    api_endpoint: provider.api_endpoint,
    config: parseProviderRuntimeConfig(provider.config),
    updated_at: provider.updated_at,
  };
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

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const admin = await createAdminClient();

    const { data, error } = await admin
      .from('provider_config')
      .select('*')
      .order('priority', { ascending: true })
      .order('weight', { ascending: false });

    if (error) {
      throw new Error(error.message);
    }

    return jsonSuccess({
      providers: (data ?? []).map(normalizeForResponse),
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[GET /api/admin/providers/config] Failed to load provider config:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load provider configuration.', 500);
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('BAD_REQUEST', 'Invalid JSON payload.', 400);
  }

  const parsed = providerConfigBatchUpdateSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Validation failed.';
    return jsonError('VALIDATION_ERROR', message, 422);
  }

  try {
    const admin = await createAdminClient();

    const requestedProviders = parsed.data.providers;
    const requestedIds = requestedProviders.map((provider) => provider.id);

    const { data: existingRows, error: existingError } = await admin
      .from('provider_config')
      .select('*')
      .in('id', requestedIds);

    if (existingError) {
      throw new Error(existingError.message);
    }

    const existingById = new Map((existingRows ?? []).map((row) => [row.id, row]));
    if (existingById.size !== requestedIds.length) {
      return jsonError('NOT_FOUND', 'One or more providers do not exist.', 404);
    }

    const normalizedWeights = normalizeProviderWeights(requestedProviders);

    const updatedRows: ProviderConfigRow[] = [];

    for (const requested of requestedProviders) {
      const normalizedWeight = normalizedWeights.get(requested.id) ?? 0;

      const { data: updated, error: updateError } = await admin
        .from('provider_config')
        .update({
          enabled: requested.enabled,
          weight: normalizedWeight,
          priority: requested.priority,
          config: requested.config,
          updated_at: new Date().toISOString(),
        })
        .eq('id', requested.id)
        .select('*')
        .single();

      if (updateError || !updated) {
        throw new Error(updateError?.message ?? `Failed to update provider ${requested.id}.`);
      }

      updatedRows.push(updated);
    }

    const auditRows: AdminAuditInsert[] = [];

    for (const updated of updatedRows) {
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
          source: '/api/admin/providers/config#PUT',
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
              updated_at: new Date().toISOString(),
            })
            .eq('id', existing.id);
        }

        return jsonError(
          'AUDIT_LOG_FAILED',
          'Failed to record provider configuration audit trail. Changes were reverted.',
          500,
        );
      }
    }

    const sortedUpdated = [...updatedRows].sort((a, b) => {
      if (a.priority === b.priority) return b.weight - a.weight;
      return a.priority - b.priority;
    });

    invalidateProviderRoutingSnapshotCache();

    return jsonSuccess({
      providers: sortedUpdated.map(normalizeForResponse),
      changed_count: auditRows.length,
      normalized: true,
      updated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[PUT /api/admin/providers/config] Failed to update provider config:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to update provider configuration.', 500);
  }
}
