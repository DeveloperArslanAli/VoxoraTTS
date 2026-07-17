/**
 * POST /api/tts/jobs — Submit Async TTS Job
 *
 * Creates a new TTS job in `pending` status. Tokens are pre-deducted
 * before job creation. Returns the jobId for polling or Realtime subscription.
 *
 * Auth: Required
 * Priority: Premium users → 10, Basic → 0
 *
 * @see docs/sprints/phase-2-core-tts/S2.07-async-job-system.md §3.2
 * Sprint: S2.07 — Async Job System
 */

import { NextResponse } from 'next/server';
import { z } from 'zod';

import { requireAuth } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { calculateTokenCost } from '@/lib/services/token-service';
import { deductTokens } from '@/lib/services/token-deduction';
import { ttsIdempotencyKey } from '@/lib/utils/idempotency';
import { createJob } from '@/lib/services/job-service';
import { JOB_PRIORITY_PREMIUM, JOB_PRIORITY_BASIC } from '@/config/constants';
import type { PlanFeatures } from '@/types/subscription';

// ---------------------------------------------------------------------------
// Request schema
// ---------------------------------------------------------------------------

const submitJobSchema = z.object({
  text: z
    .string()
    .min(1, 'Text must not be empty')
    .max(10_000, 'Text must be 10,000 characters or fewer'),
  format: z.enum(['mp3', 'wav']).optional().default('mp3'),
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function POST(req: Request) {
  try {
    // 1. Auth
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user } = authResult;

    // 2. Parse body
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return jsonError('BAD_REQUEST', 'Invalid JSON body.', 400);
    }

    const parsed = submitJobSchema.safeParse(body);
    if (!parsed.success) {
      const firstError = parsed.error.issues[0];
      return jsonError('VALIDATION_ERROR', firstError?.message ?? 'Invalid request body.', 400);
    }

    const { text, format } = parsed.data;

    // 3. Get subscription + plan info for priority
    const admin = await createAdminClient();
    const { data: sub, error: subError } = await admin
      .from('subscriptions')
      .select(
        `
        id,
        token_balance,
        plans (
          queue_priority,
          provider_quality,
          features
        )
      `,
      )
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle();

    if (subError || !sub) {
      return jsonError('NO_SUBSCRIPTION', 'No active subscription found.', 403);
    }

    const plan = (Array.isArray(sub.plans) ? sub.plans[0] : sub.plans) as {
      queue_priority: string;
      provider_quality: string;
      features: PlanFeatures;
    } | null;

    // Check TTS feature access
    const features = (plan?.features ?? { tts: true }) as PlanFeatures;
    if (features.tts === false) {
      return jsonError('PLAN_RESTRICTION', 'Your plan does not include TTS access.', 403);
    }

    // 4. Calculate token cost
    const estimate = calculateTokenCost(text);
    const tokenCost = estimate.tokens;

    // 5. Generate idempotency key
    const idempKey = ttsIdempotencyKey(user.id, text);

    // 6. Deduct tokens upfront
    const deduction = await deductTokens({
      userId: user.id,
      amount: tokenCost,
      description: `TTS job submission: ${text.length} chars`,
      idempotencyKey: idempKey,
    });

    if (!deduction.success) {
      return jsonError('INSUFFICIENT_TOKENS', 'Insufficient token balance.', 402);
    }

    // 7. Determine priority
    const priority =
      plan?.queue_priority === 'priority' ? JOB_PRIORITY_PREMIUM : JOB_PRIORITY_BASIC;

    // 8. Create job
    const job = await createJob({
      userId: user.id,
      subscriptionId: sub.id,
      inputText: text,
      inputChars: text.length,
      tokensCharged: tokenCost,
      idempotencyKey: idempKey,
      priority,
      outputFormat: format,
      quality: plan?.provider_quality ?? 'standard',
    });

    // 9. Return job reference
    return jsonSuccess(
      {
        job_id: job.id,
        status: job.status,
        priority: job.priority,
        tokens_charged: job.tokens_charged,
        created_at: job.created_at,
      },
      202,
    );
  } catch (error) {
    // InsufficientBalanceError from token-deduction
    if (error instanceof Error && error.name === 'InsufficientBalanceError') {
      return jsonError('INSUFFICIENT_TOKENS', error.message, 402);
    }

    console.error('[POST /api/tts/jobs] Unexpected error:', error);
    return jsonError('INTERNAL_ERROR', 'An unexpected error occurred. Please try again.', 500);
  }
}
