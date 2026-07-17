import { NextRequest, NextResponse } from 'next/server';

import { requireAdmin } from '@/lib/auth/api-guard';
import { getMonitoringAlerts, updateMonitoringAlertStatus } from '@/lib/services/health-checker';
import { monitoringAlertActionSchema } from '@/lib/validations/monitoring';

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
    const data = await getMonitoringAlerts();
    return jsonSuccess(data);
  } catch (error) {
    if (isSchemaDependencyError(error)) {
      return jsonError('SCHEMA_MIGRATION_REQUIRED', error.message, 503);
    }

    console.error('[GET /api/admin/monitoring/alerts] Failed to load alerts:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load monitoring alerts.', 500);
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

  const parsed = monitoringAlertActionSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Validation failed.';
    return jsonError('VALIDATION_ERROR', message, 422);
  }

  try {
    const updated = await updateMonitoringAlertStatus(
      parsed.data.alert_id,
      parsed.data.action,
      auth.user.id,
      parsed.data.note,
    );

    return jsonSuccess({
      alert: updated,
      updated_at: new Date().toISOString(),
    });
  } catch (error) {
    if (isSchemaDependencyError(error)) {
      return jsonError('SCHEMA_MIGRATION_REQUIRED', error.message, 503);
    }

    if (error instanceof Error && error.message === 'ALERT_NOT_FOUND') {
      return jsonError('NOT_FOUND', 'Alert not found.', 404);
    }

    if (error instanceof Error && error.message === 'ALERT_ALREADY_RESOLVED') {
      return jsonError('CONFLICT', 'Alert is already resolved.', 409);
    }

    console.error('[POST /api/admin/monitoring/alerts] Failed to update alert:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to update alert status.', 500);
  }
}
