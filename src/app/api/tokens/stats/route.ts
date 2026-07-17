/**
 * GET /api/tokens/stats
 *
 * Returns daily token consumption for the authenticated user,
 * aggregated by day for a given period (7d or 30d).
 *
 * Query params:
 *   ?period=7d|30d  (default: 7d)
 *
 * @see docs/sprints/phase-2-core-tts/S2.03-token-ui-balance.md — 3.3
 *
 * Sprint: S2.03 — Token UI & Balance
 */

import { NextRequest, NextResponse } from 'next/server';

import { requireAuth } from '@/lib/auth/api-guard';
import { buildCacheControlHeader } from '@/lib/cache';
import { createAdminClient } from '@/lib/supabase/server';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function jsonSuccess<T>(data: T, status = 200, headers?: HeadersInit) {
  return NextResponse.json({ success: true, data }, { status, headers });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

/**
 * Generate an array of YYYY-MM-DD strings from startDate to today (inclusive).
 */
function generateDateRange(startDate: Date, endDate: Date): string[] {
  const dates: string[] = [];
  const current = new Date(startDate);

  while (current <= endDate) {
    dates.push(current.toISOString().split('T')[0]!);
    current.setUTCDate(current.getUTCDate() + 1);
  }

  return dates;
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

    // --- Parse period ---
    const periodParam = request.nextUrl.searchParams.get('period') ?? '7d';
    const validPeriods = ['7d', '30d'] as const;
    const period = validPeriods.includes(periodParam as (typeof validPeriods)[number])
      ? (periodParam as (typeof validPeriods)[number])
      : '7d';

    const daysCount = period === '30d' ? 30 : 7;

    // --- Date range ---
    const now = new Date();
    const endDate = new Date(now);
    endDate.setUTCHours(0, 0, 0, 0);

    const startDate = new Date(endDate);
    startDate.setUTCDate(startDate.getUTCDate() - (daysCount - 1));

    // --- Fetch deductions in the range ---
    const { data: deductions, error: queryError } = await admin
      .from('credit_transactions')
      .select('amount, created_at')
      .eq('user_id', user.id)
      .eq('type', 'deduction')
      .gte('created_at', startDate.toISOString())
      .order('created_at', { ascending: true });

    if (queryError) {
      console.error('[GET /api/tokens/stats] Query error:', queryError.message);
      return jsonError('INTERNAL_ERROR', 'Failed to load consumption stats.', 500);
    }

    // --- Aggregate by day ---
    const dateRange = generateDateRange(startDate, endDate);
    const dailyMap = new Map<string, number>();

    // Initialize all days to zero
    for (const d of dateRange) {
      dailyMap.set(d, 0);
    }

    // Sum deductions per day (deductions are stored as negative amounts)
    let totalConsumed = 0;
    if (deductions) {
      for (const tx of deductions) {
        const day = tx.created_at.split('T')[0]!;
        const consumed = Math.abs(tx.amount);
        dailyMap.set(day, (dailyMap.get(day!) ?? 0) + consumed);
        totalConsumed += consumed;
      }
    }

    // Build response array
    const days = dateRange.map((date) => ({
      date,
      consumed: dailyMap.get(date) ?? 0,
    }));

    return jsonSuccess(
      {
        period,
        days,
        totalConsumed,
      },
      200,
      {
        'Cache-Control': buildCacheControlHeader({
          scope: 'private',
          maxAge: 60,
          staleWhileRevalidate: 120,
        }),
      },
    );
  } catch (err) {
    console.error('[GET /api/tokens/stats] Unhandled error:', err);
    return jsonError('INTERNAL_ERROR', 'An unexpected error occurred.', 500);
  }
}
