/**
 * Token Deduction Service
 *
 * Server-side wrapper around the atomic PostgreSQL `deduct_tokens` and
 * `refund_tokens` functions. Provides the pre-deduction workflow:
 *
 *   1. Validate balance (402 on insufficient)
 *   2. Deduct tokens (with idempotency key)
 *   3. Run processing (caller-supplied)
 *   4. Refund on failure
 *
 * All DB calls use the admin client (SECURITY DEFINER functions) to
 * bypass RLS. Auth is validated by the API guard before this layer.
 *
 * @see supabase/migrations/20260225000007_token_functions.sql
 * @see supabase/migrations/20260225000008_idempotency_key.sql
 * @see docs/sprints/phase-2-core-tts/S2.02-token-engine.md
 *
 * Sprint: S2.02 — Token Engine
 */

import { createAdminClient } from '@/lib/supabase/server';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DeductParams {
  userId: string;
  amount: number;
  referenceId?: string;
  description?: string;
  idempotencyKey?: string;
}

export interface DeductResult {
  success: boolean;
  newBalance: number;
  message: string;
}

export interface RefundParams {
  userId: string;
  amount: number;
  referenceId?: string;
  description?: string;
  idempotencyKey?: string;
}

export interface RefundResult {
  success: boolean;
  newBalance: number;
}

export interface BalanceInfo {
  tokenBalance: number;
  tokensUsed: number;
  monthlyTokens: number;
  planName: string;
}

export class InsufficientBalanceError extends Error {
  public readonly available: number;
  public readonly required: number;

  constructor(available: number, required: number) {
    super(`Insufficient token balance: ${available} available, ${required} required`);
    this.name = 'InsufficientBalanceError';
    this.available = available;
    this.required = required;
  }
}

// ---------------------------------------------------------------------------
// Balance query
// ---------------------------------------------------------------------------

/**
 * Fetch the current token balance for a user.
 * Returns null if the user has no active subscription.
 */
export async function getTokenBalance(userId: string): Promise<BalanceInfo | null> {
  const admin = await createAdminClient();

  const { data, error } = await admin
    .from('subscriptions')
    .select(
      `
      token_balance,
      tokens_used,
      plans (
        monthly_tokens,
        name
      )
    `,
    )
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();

  if (error || !data) return null;

  // Supabase returns the joined plan as an object (one-to-one via plan_id)
  const plan = data.plans as unknown as { monthly_tokens: number; name: string } | null;

  return {
    tokenBalance: data.token_balance,
    tokensUsed: data.tokens_used,
    monthlyTokens: plan?.monthly_tokens ?? 0,
    planName: plan?.name ?? 'Unknown',
  };
}

// ---------------------------------------------------------------------------
// Deduction
// ---------------------------------------------------------------------------

/**
 * Deduct tokens from a user's active subscription.
 *
 * Calls the PostgreSQL `deduct_tokens()` function which:
 * - Locks the subscription row (SELECT FOR UPDATE)
 * - Validates balance
 * - Updates subscription + logs to credit_transactions
 * - Respects idempotency key
 *
 * @throws {InsufficientBalanceError} when balance < amount
 * @throws {Error} when no active subscription or DB error
 */
export async function deductTokens(params: DeductParams): Promise<DeductResult> {
  const admin = await createAdminClient();

  const { data, error } = await admin.rpc('deduct_tokens', {
    p_user_id: params.userId,
    p_amount: params.amount,
    p_reference_id: params.referenceId,
    p_description: params.description,
    p_idempotency_key: params.idempotencyKey,
  });

  if (error) {
    console.error('[deductTokens] RPC error:', error.message);
    throw new Error(`Token deduction failed: ${error.message}`);
  }

  // The function returns a single row
  const row = Array.isArray(data) ? data[0] : data;

  if (!row) {
    throw new Error('Token deduction returned no result');
  }

  if (!row.success) {
    // Distinguish insufficient balance from other failures
    if (row.message?.includes('Insufficient token balance')) {
      // Parse available / required from message
      const match = row.message.match(/(\d+) available, (\d+) required/);
      const available = match?.[1] ? parseInt(match[1], 10) : 0;
      throw new InsufficientBalanceError(available, params.amount);
    }
    throw new Error(row.message ?? 'Token deduction failed');
  }

  return {
    success: true,
    newBalance: row.new_balance,
    message: row.message ?? 'Tokens deducted successfully',
  };
}

// ---------------------------------------------------------------------------
// Refund
// ---------------------------------------------------------------------------

/**
 * Refund tokens to a user's active subscription.
 *
 * Used when a TTS generation fails after tokens were deducted.
 * Calls the PostgreSQL `refund_tokens()` function.
 */
export async function refundTokens(params: RefundParams): Promise<RefundResult> {
  const admin = await createAdminClient();

  const { data, error } = await admin.rpc('refund_tokens', {
    p_user_id: params.userId,
    p_amount: params.amount,
    p_reference_id: params.referenceId,
    p_description: params.description ?? 'Generation failed — tokens refunded',
    p_idempotency_key: params.idempotencyKey,
  });

  if (error) {
    console.error('[refundTokens] RPC error:', error.message);
    throw new Error(`Token refund failed: ${error.message}`);
  }

  const row = Array.isArray(data) ? data[0] : data;

  if (!row) {
    throw new Error('Token refund returned no result');
  }

  return {
    success: row.success,
    newBalance: row.new_balance,
  };
}

// ---------------------------------------------------------------------------
// Pre-Deduction Workflow
// ---------------------------------------------------------------------------

/**
 * Execute the full pre-deduction workflow:
 *
 *   1. Deduct tokens (with idempotency)
 *   2. Run the processing callback
 *   3. On failure → automatically refund
 *
 * @param params       — Deduction parameters
 * @param processFn    — Async callback that performs the actual work
 *                       (e.g. TTS generation). Receives the deduction
 *                       result so it can access newBalance if needed.
 *
 * @returns The value returned by `processFn`
 *
 * @throws {InsufficientBalanceError} if balance is too low (HTTP 402)
 * @throws {Error} on deduction failure or unrecoverable process error
 */
export async function withTokenDeduction<T>(
  params: DeductParams,
  processFn: (deduction: DeductResult) => Promise<T>,
): Promise<T> {
  // Step 1: Deduct tokens (throws on insufficient balance)
  const deduction = await deductTokens(params);

  try {
    // Step 2: Run processing
    return await processFn(deduction);
  } catch (processingError) {
    // Step 3: Refund on failure
    console.error(
      '[withTokenDeduction] Processing failed, initiating refund:',
      processingError instanceof Error ? processingError.message : processingError,
    );

    try {
      await refundTokens({
        userId: params.userId,
        amount: params.amount,
        referenceId: params.referenceId,
        description: `Refund: ${params.description ?? 'Processing failed'}`,
        idempotencyKey: params.idempotencyKey ? `${params.idempotencyKey}-refund` : undefined,
      });
    } catch (refundError) {
      // Log refund failure but re-throw the original processing error
      console.error(
        '[withTokenDeduction] CRITICAL: Refund also failed:',
        refundError instanceof Error ? refundError.message : refundError,
      );
    }

    throw processingError;
  }
}
