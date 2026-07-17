import { type NextRequest, NextResponse } from 'next/server';

import { createAdminClient } from '@/lib/supabase/server';

/**
 * GET /api/cron/keep-alive
 *
 * Pings Supabase with `SELECT 1` to prevent the free-tier database
 * from auto-pausing after 1 week of inactivity.
 *
 * Scheduled via Vercel cron: "0 6 * * *" (daily 06:00 UTC)
 * Protected by CRON_SECRET — rejects unauthenticated requests with 401.
 *
 * @see docs/13-DEPLOYMENT-GUIDE.md
 * Sprint: S1.10 — Vercel Deployment Pipeline
 */

export const dynamic = 'force-dynamic';
export const maxDuration = 10; // Vercel Hobby plan: 10s max

export async function GET(request: NextRequest) {
  // ─── Verify CRON_SECRET ─────────────────────────────────────────
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const timestamp = new Date().toISOString();

  try {
    // ─── Ping Supabase to prevent auto-pause ────────────────────
    const supabase = await createAdminClient();
    const startMs = Date.now();

    // Simple SELECT query to keep the database awake
    const { error } = await supabase.from('profiles').select('id').limit(1);

    if (error) {
      return NextResponse.json(
        {
          success: false,
          error: 'Supabase ping failed',
          details: error.message,
          timestamp,
        },
        { status: 503 },
      );
    }

    const latencyMs = Date.now() - startMs;

    return NextResponse.json({
      success: true,
      message: 'Keep-alive ping successful',
      latency_ms: latencyMs,
      timestamp,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json(
      { success: false, error: 'Keep-alive failed', details: message, timestamp },
      { status: 500 },
    );
  }
}
