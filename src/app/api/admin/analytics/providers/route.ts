import { NextRequest, NextResponse } from 'next/server';

import type { Database } from '@/types/database';
import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';

type ProviderRow = Pick<
  Database['public']['Tables']['provider_config']['Row'],
  'id' | 'name' | 'slug' | 'enabled' | 'weight' | 'priority' | 'quality_tier' | 'cost_per_token'
>;

type UsageRow = Pick<
  Database['public']['Tables']['usage_logs']['Row'],
  'provider_used' | 'status' | 'latency_ms' | 'tokens_consumed' | 'created_at'
>;

type HealthLogRow = Pick<
  Database['public']['Tables']['provider_health_logs']['Row'],
  'provider_id' | 'is_healthy' | 'latency_ms' | 'checked_at'
>;

interface ProviderAccumulator {
  requests_total: number;
  requests_completed: number;
  requests_failed: number;
  tokens_consumed: number;
  usage_latency_values: number[];
  health_checks_total: number;
  healthy_checks: number;
  health_latency_values: number[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 93;

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

function roundTo(value: number, digits: number) {
  return Number(value.toFixed(digits));
}

function avg(values: number[]) {
  if (values.length === 0) return null;
  return roundTo(values.reduce((sum, value) => sum + value, 0) / values.length, 1);
}

function p95(values: number[]) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.max(0, Math.ceil(sorted.length * 0.95) - 1);
  return roundTo(sorted[index] ?? sorted[sorted.length - 1] ?? 0, 1);
}

function percent(part: number, whole: number) {
  if (whole <= 0) return null;
  return roundTo((part / whole) * 100, 1);
}

function startOfUtcDay(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function endOfUtcDay(date: Date) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999),
  );
}

function parseDateInput(raw: string, boundary: 'start' | 'end'): Date | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const dateOnlyMatch = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
  const parsed = dateOnlyMatch ? new Date(`${trimmed}T00:00:00.000Z`) : new Date(trimmed);

  if (Number.isNaN(parsed.getTime())) return null;

  return boundary === 'start' ? startOfUtcDay(parsed) : endOfUtcDay(parsed);
}

function parseRange(searchParams: URLSearchParams) {
  const now = new Date();

  const rawFrom = searchParams.get('from');
  const rawTo = searchParams.get('to');

  const defaultTo = endOfUtcDay(now);
  const defaultFrom = startOfUtcDay(new Date(defaultTo.getTime() - 29 * DAY_MS));

  const from = rawFrom ? parseDateInput(rawFrom, 'start') : defaultFrom;
  const to = rawTo ? parseDateInput(rawTo, 'end') : defaultTo;

  if (!from || !to) {
    return {
      from: defaultFrom,
      to: defaultTo,
      error: jsonError('BAD_REQUEST', 'Invalid date range parameters.', 400),
    };
  }

  if (from.getTime() > to.getTime()) {
    return {
      from,
      to,
      error: jsonError('BAD_REQUEST', '`from` must be earlier than or equal to `to`.', 400),
    };
  }

  const totalDays = Math.ceil((to.getTime() - from.getTime() + 1) / DAY_MS);
  if (totalDays > MAX_RANGE_DAYS) {
    return {
      from,
      to,
      error: jsonError(
        'RANGE_TOO_LARGE',
        `Maximum range is ${MAX_RANGE_DAYS} days for provider analytics queries.`,
        422,
      ),
    };
  }

  return { from, to, error: null };
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { searchParams } = request.nextUrl;

  const rangeResult = parseRange(searchParams);
  if (rangeResult.error) return rangeResult.error;

  const { from, to } = rangeResult;

  try {
    const admin = await createAdminClient();

    const [providersResult, usageResult, healthLogsResult] = await Promise.all([
      admin
        .from('provider_config')
        .select('id, name, slug, enabled, weight, priority, quality_tier, cost_per_token'),
      admin
        .from('usage_logs')
        .select('provider_used, status, latency_ms, tokens_consumed, created_at')
        .gte('created_at', from.toISOString())
        .lte('created_at', to.toISOString()),
      admin
        .from('provider_health_logs')
        .select('provider_id, is_healthy, latency_ms, checked_at')
        .gte('checked_at', from.toISOString())
        .lte('checked_at', to.toISOString()),
    ]);

    const firstError = providersResult.error ?? usageResult.error ?? healthLogsResult.error;
    if (firstError) {
      throw new Error(firstError.message);
    }

    const providers = (providersResult.data ?? []) as ProviderRow[];
    const usageRows = (usageResult.data ?? []) as UsageRow[];
    const healthLogs = (healthLogsResult.data ?? []) as HealthLogRow[];

    const providerById = new Map(providers.map((provider) => [provider.id, provider]));
    const providerBySlug = new Map(providers.map((provider) => [provider.slug, provider]));

    const metrics = new Map<string, ProviderAccumulator>();
    for (const provider of providers) {
      metrics.set(provider.id, {
        requests_total: 0,
        requests_completed: 0,
        requests_failed: 0,
        tokens_consumed: 0,
        usage_latency_values: [],
        health_checks_total: 0,
        healthy_checks: 0,
        health_latency_values: [],
      });
    }

    for (const row of usageRows) {
      if (!row.provider_used) continue;
      const provider = providerById.get(row.provider_used) ?? providerBySlug.get(row.provider_used);
      if (!provider) continue;

      const accumulator = metrics.get(provider.id);
      if (!accumulator) continue;

      accumulator.requests_total += 1;
      if (row.status === 'completed') {
        accumulator.requests_completed += 1;
      } else if (row.status === 'failed') {
        accumulator.requests_failed += 1;
      }

      accumulator.tokens_consumed += Math.max(0, row.tokens_consumed ?? 0);

      if (typeof row.latency_ms === 'number' && row.status === 'completed') {
        accumulator.usage_latency_values.push(row.latency_ms);
      }
    }

    for (const row of healthLogs) {
      const accumulator = metrics.get(row.provider_id);
      if (!accumulator) continue;

      accumulator.health_checks_total += 1;
      if (row.is_healthy) {
        accumulator.healthy_checks += 1;
      }

      if (typeof row.latency_ms === 'number') {
        accumulator.health_latency_values.push(row.latency_ms);
      }
    }

    const providerMetrics = providers
      .map((provider) => {
        const accumulator = metrics.get(provider.id);
        if (!accumulator) return null;

        const estimatedCost = accumulator.tokens_consumed * provider.cost_per_token;

        return {
          provider: {
            id: provider.id,
            name: provider.name,
            slug: provider.slug,
            enabled: provider.enabled,
            weight: provider.weight,
            priority: provider.priority,
            quality_tier: provider.quality_tier,
            cost_per_token: provider.cost_per_token,
          },
          metrics: {
            requests_total: accumulator.requests_total,
            requests_completed: accumulator.requests_completed,
            requests_failed: accumulator.requests_failed,
            request_success_rate: percent(
              accumulator.requests_completed,
              accumulator.requests_total,
            ),
            tokens_consumed: accumulator.tokens_consumed,
            estimated_cost_pkr: roundTo(estimatedCost, 4),
            avg_usage_latency_ms: avg(accumulator.usage_latency_values),
            p95_usage_latency_ms: p95(accumulator.usage_latency_values),
            health_checks_total: accumulator.health_checks_total,
            health_success_rate: percent(
              accumulator.healthy_checks,
              accumulator.health_checks_total,
            ),
            avg_health_latency_ms: avg(accumulator.health_latency_values),
          },
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .sort((a, b) => b.metrics.requests_total - a.metrics.requests_total);

    const summary = {
      providers_total: providers.length,
      active_providers: providers.filter((provider) => provider.enabled).length,
      requests_total: providerMetrics.reduce((sum, row) => sum + row.metrics.requests_total, 0),
      tokens_consumed: providerMetrics.reduce((sum, row) => sum + row.metrics.tokens_consumed, 0),
      estimated_cost_pkr: roundTo(
        providerMetrics.reduce((sum, row) => sum + row.metrics.estimated_cost_pkr, 0),
        4,
      ),
    };

    return jsonSuccess({
      range: {
        from: from.toISOString(),
        to: to.toISOString(),
      },
      summary,
      providers: providerMetrics,
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[GET /api/admin/analytics/providers] Failed to load analytics:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load provider analytics.', 500);
  }
}
