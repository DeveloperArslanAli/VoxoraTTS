import { NextRequest, NextResponse } from 'next/server';

import { requireAdmin } from '@/lib/auth/api-guard';
import { buildCacheControlHeader, getCachedValue, PERFORMANCE_CACHE_TTL_MS } from '@/lib/cache';
import { getMonitoringMetrics } from '@/lib/services/health-checker';
import { CACHE_KEYS } from '@/lib/utils/query-optimization';
import { monitoringPeriodSchema } from '@/lib/validations/monitoring';

function jsonSuccess<T>(data: T, status = 200, headers?: HeadersInit) {
  return NextResponse.json({ success: true, data }, { status, headers });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

function isSchemaDependencyError(error: unknown): error is { code: string; message: string } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: string }).code === 'SCHEMA_DEPENDENCY_MISSING'
  );
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const periodParam = request.nextUrl.searchParams.get('period') ?? '24h';
  const period = monitoringPeriodSchema.safeParse(periodParam);

  if (!period.success) {
    return jsonError('BAD_REQUEST', 'Invalid period. Use 1h, 24h, or 7d.', 400);
  }

  try {
    const periodValue = period.data;
    const data = await getCachedValue(
      CACHE_KEYS.monitoring.metrics(periodValue),
      () => getMonitoringMetrics(periodValue),
      { ttlMs: PERFORMANCE_CACHE_TTL_MS.monitoringMetrics },
    );

    return jsonSuccess(data, 200, {
      'Cache-Control': buildCacheControlHeader({
        scope: 'private',
        maxAge: 15,
        staleWhileRevalidate: 30,
      }),
    });
  } catch (error) {
    if (isSchemaDependencyError(error)) {
      return jsonError('SCHEMA_MIGRATION_REQUIRED', error.message, 503);
    }

    console.error('[GET /api/admin/monitoring/metrics] Failed to load monitoring metrics:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load monitoring metrics.', 500);
  }
}
