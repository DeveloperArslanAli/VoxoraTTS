import { NextResponse } from 'next/server';

import { requireAuth } from '@/lib/auth/api-guard';
import { buildCacheControlHeader, getCachedValue, PERFORMANCE_CACHE_TTL_MS } from '@/lib/cache';
import { createClient } from '@/lib/supabase/server';
import { CACHE_KEYS, PLAN_PUBLIC_SELECT_FIELDS } from '@/lib/utils/query-optimization';

function jsonSuccess<T>(data: T, status = 200, headers?: HeadersInit) {
  return NextResponse.json({ success: true, data }, { status, headers });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

// GET /api/plans
export async function GET() {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;

    const plans = await getCachedValue(
      CACHE_KEYS.plans.active,
      async () => {
        const supabase = await createClient();
        const { data, error } = await supabase
          .from('plans')
          .select(PLAN_PUBLIC_SELECT_FIELDS)
          .eq('is_active', true)
          .order('price_pkr', { ascending: true });

        if (error) {
          throw new Error(error.message);
        }

        return data ?? [];
      },
      { ttlMs: PERFORMANCE_CACHE_TTL_MS.plans },
    );

    return jsonSuccess(plans, 200, {
      'Cache-Control': buildCacheControlHeader({
        scope: 'private',
        maxAge: 60,
        staleWhileRevalidate: 300,
      }),
    });
  } catch (error) {
    console.error('[GET /api/plans] Unexpected error:', error);
    return jsonError('INTERNAL_ERROR', 'An unexpected error occurred.', 500);
  }
}
