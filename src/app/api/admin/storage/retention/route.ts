import { NextRequest, NextResponse } from 'next/server';

import { requireAdmin } from '@/lib/auth/api-guard';
import { getRetentionPolicies, updateRetentionPolicies } from '@/lib/services/storage-cleanup';
import { retentionPolicyUpdateSchema } from '@/lib/validations/storage-retention';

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
    const policies = await getRetentionPolicies();

    return jsonSuccess({
      policies,
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    if (isSchemaDependencyError(error)) {
      return jsonError('SCHEMA_MIGRATION_REQUIRED', error.message, 503);
    }

    console.error('[GET /api/admin/storage/retention] Failed to load policies:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load retention policies.', 500);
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

  const parsed = retentionPolicyUpdateSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Validation failed.';
    return jsonError('VALIDATION_ERROR', message, 422);
  }

  try {
    const policies = await updateRetentionPolicies(parsed.data.policies, auth.user.id);

    return jsonSuccess({
      policies,
      updated_at: new Date().toISOString(),
    });
  } catch (error) {
    if (isSchemaDependencyError(error)) {
      return jsonError('SCHEMA_MIGRATION_REQUIRED', error.message, 503);
    }

    console.error('[PUT /api/admin/storage/retention] Failed to update policies:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to update retention policies.', 500);
  }
}
