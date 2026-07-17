/**
 * GET /api/subscriptions/usage
 *
 * Returns token usage statistics for the authenticated user:
 * - Current balance, tokens used, total allocated
 * - Usage percentage
 * - Recent credit transactions (last 20, configurable via ?limit=)
 * - Aggregate: tokens used today / this week / this month
 *
 * @see docs/08-API-SPECIFICATION.md — Section 5.3
 * @see docs/sprints/phase-2-core-tts/S2.02-token-engine.md — Section 3.5
 *
 * Sprint: S2.02 — Token Engine
 */

import { NextRequest, NextResponse } from 'next/server';

import { requireAuth } from '@/lib/auth/api-guard';
import { buildCacheControlHeader } from '@/lib/cache';
import { createAdminClient } from '@/lib/supabase/server';
import { CREDIT_TRANSACTION_HISTORY_SELECT_FIELDS } from '@/lib/utils/query-optimization';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function jsonSuccess<T>(data: T, status = 200, headers?: HeadersInit) {
  return NextResponse.json({ success: true, data }, { status, headers });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

// ---------------------------------------------------------------------------
// GET handler
// ---------------------------------------------------------------------------

export async function GET(request: NextRequest) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;

    const { user } = authResult;
    const admin = await createAdminClient();

    // --- Parse query params ---
    const { searchParams } = request.nextUrl;
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') ?? '20', 10) || 20, 1), 100);
    const page = Math.max(parseInt(searchParams.get('page') ?? '1', 10) || 1, 1);
    const typeFilter = searchParams.get('type'); // e.g. 'deduction', 'refund', 'monthly_reset'
    const offset = (page - 1) * limit;

    // --- 1. Subscription + plan info ---
    const { data: subscription, error: subError } = await admin
      .from('subscriptions')
      .select(
        `
        token_balance,
        tokens_used,
        billing_cycle_day,
        status,
        started_at,
        expires_at,
        plans (
          name,
          slug,
          monthly_tokens
        )
      `,
      )
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle();

    if (subError) {
      console.error('[GET /api/subscriptions/usage] Subscription query error:', subError.message);
      return jsonError('INTERNAL_ERROR', 'Failed to load subscription.', 500);
    }

    if (!subscription) {
      return jsonSuccess({
        hasActiveSubscription: false,
        balance: null,
        aggregates: null,
        transactions: [],
        pagination: { page, limit, total: 0 },
      });
    }

    const plan = subscription.plans as unknown as {
      name: string;
      slug: string;
      monthly_tokens: number;
    } | null;

    const monthlyTokens = plan?.monthly_tokens ?? 0;
    const usagePercentage =
      monthlyTokens > 0 ? Math.round((subscription.tokens_used / monthlyTokens) * 100) : 0;

    // --- 2. Recent credit transactions (paginated) ---
    let txQuery = admin
      .from('credit_transactions')
      .select(CREDIT_TRANSACTION_HISTORY_SELECT_FIELDS, {
        count: 'exact',
      })
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    const validTypes = ['deduction', 'refund', 'monthly_reset', 'manual_adjustment'] as const;
    if (typeFilter && validTypes.includes(typeFilter as (typeof validTypes)[number])) {
      txQuery = txQuery.eq('type', typeFilter as (typeof validTypes)[number]);
    }

    const { data: transactions, error: txError, count } = await txQuery;

    if (txError) {
      console.error('[GET /api/subscriptions/usage] Transaction query error:', txError.message);
      return jsonError('INTERNAL_ERROR', 'Failed to load transactions.', 500);
    }

    // --- 3. Aggregates: tokens used today / this week / this month ---
    const now = new Date();

    const startOfDay = new Date(now);
    startOfDay.setUTCHours(0, 0, 0, 0);

    const startOfWeek = new Date(now);
    startOfWeek.setUTCDate(now.getUTCDate() - now.getUTCDay()); // Sunday
    startOfWeek.setUTCHours(0, 0, 0, 0);

    const startOfMonth = new Date(now);
    startOfMonth.setUTCDate(1);
    startOfMonth.setUTCHours(0, 0, 0, 0);

    // Fetch deductions in the current month (superset of day/week)
    const { data: monthDeductions } = await admin
      .from('credit_transactions')
      .select('amount, created_at')
      .eq('user_id', user.id)
      .eq('type', 'deduction')
      .gte('created_at', startOfMonth.toISOString())
      .order('created_at', { ascending: false });

    let tokensToday = 0;
    let tokensThisWeek = 0;
    let tokensThisMonth = 0;

    if (monthDeductions) {
      for (const tx of monthDeductions) {
        // Deductions are stored as negative amounts
        const used = Math.abs(tx.amount);
        tokensThisMonth += used;

        const txDate = new Date(tx.created_at);
        if (txDate >= startOfWeek) tokensThisWeek += used;
        if (txDate >= startOfDay) tokensToday += used;
      }
    }

    // --- Build response ---
    return jsonSuccess(
      {
        hasActiveSubscription: true,
        balance: {
          tokenBalance: subscription.token_balance,
          tokensUsed: subscription.tokens_used,
          monthlyTokens,
          usagePercentage,
          planName: plan?.name ?? 'Unknown',
          planSlug: plan?.slug ?? 'unknown',
          billingCycleDay: subscription.billing_cycle_day,
          expiresAt: subscription.expires_at,
        },
        aggregates: {
          tokensToday,
          tokensThisWeek,
          tokensThisMonth,
        },
        transactions: transactions ?? [],
        pagination: {
          page,
          limit,
          total: count ?? 0,
        },
      },
      200,
      {
        'Cache-Control': buildCacheControlHeader({
          scope: 'private',
          maxAge: 30,
          staleWhileRevalidate: 60,
        }),
      },
    );
  } catch (err) {
    console.error('[GET /api/subscriptions/usage] Unhandled error:', err);
    return jsonError('INTERNAL_ERROR', 'An unexpected error occurred.', 500);
  }
}
