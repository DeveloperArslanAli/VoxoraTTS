import { type NextRequest, NextResponse } from 'next/server';

import { deleteExpiredAudioFiles } from '@/lib/services/audio-storage';
import { getStorageUsage } from '@/lib/services/storage-monitor';

/**
 * GET /api/cron/cleanup
 *
 * Deletes expired files from Supabase Storage:
 * 1. Audio files (30-day retention)
 *
 * Logs storage usage for monitoring.
 *
 * Scheduled via Vercel cron: "0 3 * * *" (daily 03:00 UTC)
 * Protected by CRON_SECRET — rejects unauthenticated requests with 401.
 *
 * @see docs/sprints/phase-2-core-tts/S2.08-audio-storage-delivery.md §3.6
 * Sprint: S2.08 — Audio Storage & Delivery
 */

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // Cleanup may take time for many files

export async function GET(request: NextRequest) {
  // ─── Verify CRON_SECRET ─────────────────────────────────────────
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const timestamp = new Date().toISOString();

  try {
    // 1. Delete expired audio files (storage + metadata)
    const expiredAudioDeleted = await deleteExpiredAudioFiles();

    // 2. Get current storage usage for monitoring
    const usage = await getStorageUsage();

    console.log(
      `[cron/cleanup] Completed at ${timestamp}: ` +
        `audio=${expiredAudioDeleted}, ` +
        `storage: ${(usage.totalBytes / 1024 / 1024).toFixed(1)} MB / ${(usage.budgetBytes / 1024 / 1024).toFixed(0)} MB ` +
        `(${(usage.usagePct * 100).toFixed(1)}%)`,
    );

    return NextResponse.json({
      success: true,
      actions: {
        expired_audio_deleted: expiredAudioDeleted,
      },
      storage: {
        used_mb: Math.round((usage.totalBytes / 1024 / 1024) * 10) / 10,
        budget_mb: Math.round(usage.budgetBytes / 1024 / 1024),
        usage_pct: Math.round(usage.usagePct * 1000) / 10,
        is_warning: usage.isWarning,
        is_blocked: usage.isBlocked,
      },
      timestamp,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error(`[cron/cleanup] Failed at ${timestamp}:`, message);
    return NextResponse.json(
      { success: false, error: 'Cleanup failed', details: message, timestamp },
      { status: 500 },
    );
  }
}
