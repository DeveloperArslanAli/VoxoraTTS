import { NextRequest, NextResponse } from 'next/server';

import { requireAdmin } from '@/lib/auth/api-guard';
import { bootstrapProviders } from '@/lib/providers/bootstrap';
import { ProviderRegistry } from '@/lib/providers/registry';
import { ProviderHealthService } from '@/lib/services/provider-health-service';
import { createAdminClient } from '@/lib/supabase/server';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type HealthFilter = 'all' | 'healthy' | 'down';

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

function isValidUuid(value: string) {
  return UUID_REGEX.test(value);
}

function parseIntParam(value: string | null, fallback: number) {
  const parsed = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await params;
  if (!isValidUuid(id)) {
    return jsonError('BAD_REQUEST', 'Invalid provider id.', 400);
  }

  try {
    const { searchParams } = request.nextUrl;

    const page = parseIntParam(searchParams.get('page'), 1);
    const limit = Math.min(100, parseIntParam(searchParams.get('limit'), 20));
    const statusFilterRaw = (searchParams.get('status') ?? 'all').toLowerCase();
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    const statusFilter: HealthFilter =
      statusFilterRaw === 'healthy' || statusFilterRaw === 'down' || statusFilterRaw === 'all'
        ? statusFilterRaw
        : 'all';

    const admin = await createAdminClient();

    let query = admin
      .from('provider_health_logs')
      .select('id, provider_id, is_healthy, latency_ms, error_message, checked_at', {
        count: 'exact',
      })
      .eq('provider_id', id)
      .order('checked_at', { ascending: false });

    if (statusFilter === 'healthy') {
      query = query.eq('is_healthy', true);
    } else if (statusFilter === 'down') {
      query = query.eq('is_healthy', false);
    }

    if (from) {
      query = query.gte('checked_at', from);
    }
    if (to) {
      query = query.lte('checked_at', to);
    }

    const start = (page - 1) * limit;
    const { data, error, count } = await query.range(start, start + limit - 1);

    if (error) {
      throw new Error(error.message);
    }

    const totalItems = count ?? 0;
    const totalPages = Math.ceil(totalItems / limit);

    return jsonSuccess({
      items: (data ?? []).map((row) => ({
        id: row.id,
        provider_id: row.provider_id,
        status: row.is_healthy ? 'healthy' : 'down',
        latency_ms: row.latency_ms,
        error_message: row.error_message,
        checked_at: row.checked_at,
      })),
      pagination: {
        page,
        limit,
        total_items: totalItems,
        total_pages: totalPages,
        has_next: page < totalPages,
        has_prev: page > 1,
      },
    });
  } catch (error) {
    console.error(
      '[GET /api/admin/providers/[id]/health] Failed to load provider health logs:',
      error,
    );
    return jsonError('INTERNAL_ERROR', 'Failed to load provider health logs.', 500);
  }
}

export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await params;
  if (!isValidUuid(id)) {
    return jsonError('BAD_REQUEST', 'Invalid provider id.', 400);
  }

  try {
    const admin = await createAdminClient();

    const { data: providerConfig, error: providerConfigError } = await admin
      .from('provider_config')
      .select('id, name, slug, enabled')
      .eq('id', id)
      .single();

    if (providerConfigError || !providerConfig) {
      return jsonError('NOT_FOUND', 'Provider not found.', 404);
    }

    if (!providerConfig.enabled) {
      return jsonError(
        'PROVIDER_DISABLED',
        'Provider is disabled. Enable it before checking.',
        409,
      );
    }

    bootstrapProviders();
    const registry = ProviderRegistry.getInstance();
    const provider = registry.get(providerConfig.slug);

    if (!provider) {
      return jsonError(
        'PROVIDER_UNAVAILABLE',
        'Provider is not bootstrapped in the current runtime.',
        409,
      );
    }

    const checkedAt = new Date().toISOString();
    const result = await provider.healthCheck().catch((error: unknown) => ({
      healthy: false,
      latencyMs: 0,
      message: error instanceof Error ? error.message : 'Health check failed',
    }));

    const healthService = new ProviderHealthService(admin);
    const updatedHealth = await healthService.recordHealthCheck(
      providerConfig.id,
      result.healthy,
      result.latencyMs,
    );

    const { error: logInsertError } = await admin.from('provider_health_logs').insert({
      provider_id: providerConfig.id,
      is_healthy: result.healthy,
      latency_ms: result.latencyMs,
      error_message: result.healthy ? null : (result.message ?? 'Health check failed'),
      event_type: 'health_check',
      trigger_mode: 'manual',
      details: {
        source: '/api/admin/providers/[id]/health#POST',
        admin_user_id: auth.user.id,
        provider_slug: providerConfig.slug,
      },
      checked_at: checkedAt,
    });

    if (logInsertError) {
      throw new Error(logInsertError.message);
    }

    return jsonSuccess({
      provider: {
        id: providerConfig.id,
        name: providerConfig.name,
        slug: providerConfig.slug,
      },
      check: {
        healthy: result.healthy,
        latency_ms: result.latencyMs,
        message: result.message ?? null,
        checked_at: checkedAt,
      },
      health: {
        status: updatedHealth.status,
        circuit_state: updatedHealth.circuit_state,
        success_rate: updatedHealth.success_rate,
        failure_count: updatedHealth.failure_count,
        last_checked_at: updatedHealth.last_checked_at,
      },
    });
  } catch (error) {
    console.error(
      '[POST /api/admin/providers/[id]/health] Failed to run manual health check:',
      error,
    );
    return jsonError('INTERNAL_ERROR', 'Failed to run provider health check.', 500);
  }
}
