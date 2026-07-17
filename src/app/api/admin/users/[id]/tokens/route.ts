import { NextRequest, NextResponse } from 'next/server';

import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { adminUserTokenAdjustmentSchema } from '@/lib/validators/admin-user';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type TokenAdjustmentResult = {
  success: boolean;
  new_balance: number;
  applied_amount: number;
  transaction_id: string | null;
  message: string | null;
};

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

function isValidUuid(value: string) {
  return UUID_REGEX.test(value);
}

function statusForRpcFailure(message: string | null) {
  if (!message)
    return { code: 'ADJUSTMENT_FAILED', status: 409, message: 'Token adjustment failed.' };

  if (message.includes('No active subscription found')) {
    return { code: 'NOT_FOUND', status: 404, message: 'User has no active subscription.' };
  }

  if (message.includes('Insufficient token balance')) {
    return {
      code: 'INSUFFICIENT_BALANCE',
      status: 409,
      message: 'Adjustment would result in negative token balance.',
    };
  }

  if (message.includes('Idempotency key already used for another user')) {
    return {
      code: 'IDEMPOTENCY_CONFLICT',
      status: 409,
      message: 'Idempotency key is already bound to another user.',
    };
  }

  if (message.includes('Admin authorization failed')) {
    return {
      code: 'FORBIDDEN',
      status: 403,
      message: 'Admin authorization failed.',
    };
  }

  return {
    code: 'ADJUSTMENT_FAILED',
    status: 409,
    message,
  };
}

// PATCH /api/admin/users/:id/tokens
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await params;
  if (!isValidUuid(id)) {
    return jsonError('BAD_REQUEST', 'Invalid user id.', 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('BAD_REQUEST', 'Invalid JSON payload.', 400);
  }

  const parsed = adminUserTokenAdjustmentSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Validation failed.';
    return jsonError('VALIDATION_ERROR', message, 422);
  }

  try {
    const admin = await createAdminClient();

    const rpcArgs = {
      p_admin_user_id: auth.user.id,
      p_user_id: id,
      p_amount: parsed.data.amount,
      ...(parsed.data.reason ? { p_reason: parsed.data.reason } : {}),
      ...(parsed.data.idempotency_key ? { p_idempotency_key: parsed.data.idempotency_key } : {}),
    };

    const { data, error } = await admin.rpc('admin_adjust_tokens', rpcArgs);

    if (error) {
      throw new Error(error.message);
    }

    const row = (Array.isArray(data) ? data[0] : data) as TokenAdjustmentResult | null;

    if (!row) {
      return jsonError('INTERNAL_ERROR', 'Token adjustment returned no result.', 500);
    }

    if (!row.success) {
      const mapped = statusForRpcFailure(row.message);
      return jsonError(mapped.code, mapped.message, mapped.status);
    }

    const idempotent = row.message?.includes('Duplicate request') ?? false;

    return jsonSuccess({
      user_id: id,
      adjustment: row.applied_amount,
      new_balance: row.new_balance,
      transaction_id: row.transaction_id,
      idempotent,
      reason: parsed.data.reason ?? null,
      idempotency_key: parsed.data.idempotency_key ?? null,
      message: row.message,
    });
  } catch (error) {
    console.error('[PATCH /api/admin/users/[id]/tokens] Failed to adjust tokens:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to adjust user tokens.', 500);
  }
}
