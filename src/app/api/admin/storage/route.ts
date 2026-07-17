import { NextResponse } from 'next/server';

import { requireAdmin } from '@/lib/auth/api-guard';
import { getRetentionPolicies, getStorageDashboardData } from '@/lib/services/storage-cleanup';

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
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

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const [dashboard, policies] = await Promise.all([
      getStorageDashboardData(),
      getRetentionPolicies(),
    ]);

    return jsonSuccess({
      buckets: dashboard.buckets,
      total_size_bytes: dashboard.total_size_bytes,
      total_limit_mb: dashboard.total_limit_mb,
      total_usage_pct: dashboard.total_usage_pct,
      trend: dashboard.trend,
      retention_policies: policies,
      warnings: dashboard.warnings ?? [],
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    if (isSchemaDependencyError(error)) {
      return jsonError('SCHEMA_MIGRATION_REQUIRED', error.message, 503);
    }

    console.error('[GET /api/admin/storage] Failed to load storage dashboard:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load storage dashboard.', 500);
  }
}
