/**
 * GET /api/tokens/history
 *
 * Returns paginated credit transaction history for the authenticated user.
 * Supports filtering by transaction type and cursor-based pagination
 * for efficient deep scrolling.
 *
 * Query params:
 *   ?limit=20       Items per page (1–100)
 *   ?page=1         Page number (1-based)
 *   ?type=deduction Filter by txn type
 *
 * @see docs/sprints/phase-2-core-tts/S2.03-token-ui-balance.md — 3.2
 *
 * Sprint: S2.03 — Token UI & Balance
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
    const typeFilter = searchParams.get('type');
    const offset = (page - 1) * limit;

    // --- Build query ---
    let query = admin
      .from('credit_transactions')
      .select(CREDIT_TRANSACTION_HISTORY_SELECT_FIELDS, {
        count: 'exact',
      })
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    const validTypes = ['deduction', 'refund', 'monthly_reset', 'manual_adjustment'] as const;
    if (typeFilter && validTypes.includes(typeFilter as (typeof validTypes)[number])) {
      query = query.eq('type', typeFilter as (typeof validTypes)[number]);
    }

    const { data: transactions, error: queryError, count } = await query;

    if (queryError) {
      console.error('[GET /api/tokens/history] Query error:', queryError.message);
      return jsonError('INTERNAL_ERROR', 'Failed to load transaction history.', 500);
    }

    return jsonSuccess(
      {
        transactions: transactions ?? [],
        pagination: {
          page,
          limit,
          total: count ?? 0,
          totalPages: Math.ceil((count ?? 0) / limit),
        },
      },
      200,
      {
        'Cache-Control': buildCacheControlHeader({
          scope: 'private',
          maxAge: 15,
          staleWhileRevalidate: 30,
        }),
      },
    );
  } catch (err) {
    console.error('[GET /api/tokens/history] Unhandled error:', err);
    return jsonError('INTERNAL_ERROR', 'An unexpected error occurred.', 500);
  }
}
