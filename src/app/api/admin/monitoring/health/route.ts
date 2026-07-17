import { NextRequest, NextResponse } from 'next/server';

import { requireAdmin } from '@/lib/auth/api-guard';
import { runMonitoringHealthCheck } from '@/lib/services/health-checker';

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

function buildBaseUrl(request: NextRequest) {
  const host = request.headers.get('host');
  if (!host) return null;

  const protocol = request.headers.get('x-forwarded-proto') ?? 'https';
  return `${protocol}://${host}`;
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const data = await runMonitoringHealthCheck({
      baseUrl: buildBaseUrl(request),
      trigger: 'auto',
      actorUserId: auth.user.id,
    });

    return jsonSuccess(data);
  } catch (error) {
    if (isSchemaDependencyError(error)) {
      return jsonError('SCHEMA_MIGRATION_REQUIRED', error.message, 503);
    }

    console.error('[GET /api/admin/monitoring/health] Failed to load monitoring health:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load monitoring health.', 500);
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const data = await runMonitoringHealthCheck({
      baseUrl: buildBaseUrl(request),
      trigger: 'manual',
      actorUserId: auth.user.id,
    });

    return jsonSuccess(data);
  } catch (error) {
    if (isSchemaDependencyError(error)) {
      return jsonError('SCHEMA_MIGRATION_REQUIRED', error.message, 503);
    }

    console.error('[POST /api/admin/monitoring/health] Failed to run monitoring checks:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to run monitoring checks.', 500);
  }
}
