/**
 * GET /api/cron/timeout-jobs — Timeout Handler
 *
 * Finds jobs stuck in `processing` longer than JOB_TIMEOUT_MS,
 * resets retriable jobs to `pending`, and marks exhausted jobs
 * as `failed` with token refund.
 *
 * Triggered by Vercel cron (every 5 minutes) or on-demand.
 * Protected by CRON_SECRET — rejects unauthenticated requests with 401.
 *
 * @see docs/sprints/phase-2-core-tts/S2.07-async-job-system.md §3.6
 * Sprint: S2.07 — Async Job System
 */

import { type NextRequest, NextResponse } from 'next/server';

import { timeoutStalledJobs } from '@/lib/services/job-service';

export const dynamic = 'force-dynamic';
export const maxDuration = 10;

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function GET(request: NextRequest) {
  // ─── Verify CRON_SECRET ─────────────────────────────────────────
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const timestamp = new Date().toISOString();

  try {
    // Handle TTS job timeouts
    const ttsResult = await timeoutStalledJobs();

    return NextResponse.json({
      success: true,
      tts: ttsResult,
      timestamp,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[cron/timeout-jobs] Error:', message);
    return NextResponse.json(
      { success: false, error: 'Timeout handler failed', details: message, timestamp },
      { status: 500 },
    );
  }
}
