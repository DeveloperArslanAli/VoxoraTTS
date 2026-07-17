import { NextRequest, NextResponse } from 'next/server';

import { requireAdmin } from '@/lib/auth/api-guard';
import { getMonitoringAlertRules, updateMonitoringAlertRules } from '@/lib/services/health-checker';
import { monitoringAlertRulesUpdateSchema } from '@/lib/validations/monitoring';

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
    const data = await getMonitoringAlertRules();
    return jsonSuccess(data);
  } catch (error) {
    if (isSchemaDependencyError(error)) {
      return jsonError('SCHEMA_MIGRATION_REQUIRED', error.message, 503);
    }

    console.error('[GET /api/admin/monitoring/alerts/config] Failed to load alert rules:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load alert rules.', 500);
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

  const parsed = monitoringAlertRulesUpdateSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Validation failed.';
    return jsonError('VALIDATION_ERROR', message, 422);
  }

  try {
    const data = await updateMonitoringAlertRules(parsed.data.rules, auth.user.id);
    return jsonSuccess(data);
  } catch (error) {
    if (isSchemaDependencyError(error)) {
      return jsonError('SCHEMA_MIGRATION_REQUIRED', error.message, 503);
    }

    console.error('[PUT /api/admin/monitoring/alerts/config] Failed to update rules:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to update alert rules.', 500);
  }
}
