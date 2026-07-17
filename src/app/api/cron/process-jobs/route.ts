/**
 * GET /api/cron/process-jobs — Background Job Processor
 *
 * Triggered by Vercel cron (every 1 minute) or on-demand.
 * Claims pending TTS jobs in priority order, processes them
 * via the orchestrator, and updates job status.
 *
 * Protected by CRON_SECRET — rejects unauthenticated requests with 401.
 *
 * @see docs/sprints/phase-2-core-tts/S2.07-async-job-system.md §3.4
 * Sprint: S2.07 — Async Job System (updated S2.08 — Audio Storage)
 */

import { type NextRequest, NextResponse } from 'next/server';

import { ProviderRegistry } from '@/lib/providers/registry';
import { bootstrapProviders } from '@/lib/providers/bootstrap';
import { CircuitBreakerManager } from '@/lib/providers/circuit-breaker-manager';
import { calculateTokenCost } from '@/lib/services/token-service';
import { withTokenDeduction } from '@/lib/services/token-deduction';
import { ttsIdempotencyKey } from '@/lib/utils/idempotency';
import { createAdminClient } from '@/lib/supabase/server';
import { TTSOrchestrator } from '@/lib/orchestrator';
import type { OrchestratorDeps, UsageLogEntry, SubscriptionInfo } from '@/lib/orchestrator';
import type { PlanFeatures } from '@/types/subscription';
import {
  claimNextPendingJobs,
  markJobCompleted,
  markJobFailed,
  incrementJobAttempts,
} from '@/lib/services/job-service';
import type { TtsJob } from '@/lib/services/job-service';
import { storeAudio } from '@/lib/services/audio-storage';
import { assertStorageAvailable } from '@/lib/services/storage-monitor';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // Allow up to 60s for processing batch

// ---------------------------------------------------------------------------
// Dependency wiring (same pattern as generate route)
// ---------------------------------------------------------------------------

async function getSubscription(userId: string): Promise<SubscriptionInfo | null> {
  const admin = await createAdminClient();

  const { data, error } = await admin
    .from('subscriptions')
    .select(
      `
      id,
      token_balance,
      plans (
        provider_quality,
        features
      )
    `,
    )
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();

  if (error || !data) return null;

  const plan = (Array.isArray(data.plans) ? data.plans[0] : data.plans) as {
    provider_quality: string;
    features: Record<string, boolean>;
  } | null;

  return {
    id: data.id,
    provider_quality: plan?.provider_quality ?? 'standard',
    features: (plan?.features ?? { tts: true }) as PlanFeatures,
    token_balance: data.token_balance,
  };
}

/**
 * logUsage is intentionally a no-op here.
 *
 * The orchestrator calls logUsageSafe() as fire-and-forget during generate().
 * For process-jobs we need the inserted usage_log ID for the audio_files FK,
 * so we perform our own explicit insert inside processJob() instead.
 * Making this a no-op avoids duplicate usage_log rows.
 */
async function logUsageNoop(_entry: UsageLogEntry): Promise<void> {
  // No-op — usage logging is handled explicitly in processJob()
}

function buildDeps(): OrchestratorDeps {
  return {
    getSubscription,
    calculateTokenCost,
    withTokenDeduction,
    ttsIdempotencyKey,
    logUsage: logUsageNoop,
  };
}

// ---------------------------------------------------------------------------
// Process a single job
// ---------------------------------------------------------------------------

interface ProcessResult {
  jobId: string;
  success: boolean;
  error?: string;
}

async function processJob(job: TtsJob, orchestrator: TTSOrchestrator): Promise<ProcessResult> {
  try {
    // Increment attempts
    await incrementJobAttempts(job.id);

    // Check storage budget before processing
    await assertStorageAvailable();

    // Run orchestrator
    const result = await orchestrator.generate({
      userId: job.user_id,
      text: job.input_text,
      format: (job.output_format as 'mp3' | 'wav') ?? 'mp3',
    });

    // Insert a usage_log record for the audio_files FK
    const admin = await createAdminClient();
    const { data: logRecord, error: logError } = await admin
      .from('usage_logs')
      .insert({
        user_id: job.user_id,
        type: 'tts' as const,
        tokens_consumed: job.tokens_charged,
        provider_used: result.providerUsed,
        latency_ms: result.latencyMs,
        status: 'completed' as const,
        input_chars: job.input_chars,
        output_format: result.format,
        voice_profile_id: null,
        style_preset: null,
      })
      .select('id')
      .single();

    if (logError || !logRecord) {
      console.error('[process-jobs] Failed to insert usage log:', logError?.message);
    }

    // Upload audio to Supabase Storage
    const usageLogId = logRecord?.id ?? crypto.randomUUID();
    const stored = await storeAudio({
      userId: job.user_id,
      usageLogId,
      audioBuffer: result.audio,
      format: result.format as 'mp3' | 'wav',
      durationSeconds: result.durationSec,
    });

    // Mark job completed with the signed URL from storage
    await markJobCompleted(job.id, {
      providerId: result.providerUsed,
      audioUrl: stored.signedUrl,
      audioDurationSeconds: result.durationSec,
    });

    return { jobId: job.id, success: true };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    // Read current job state for attempt check
    const currentAttempts = job.attempts + 1;

    if (currentAttempts >= job.max_attempts) {
      // Max attempts exhausted — mark failed (refund handled by timeout-jobs)
      await markJobFailed(job.id, `Failed after ${currentAttempts} attempts: ${errorMessage}`);
    } else {
      // Mark failed for this attempt — timeout handler will retry
      await markJobFailed(job.id, errorMessage);
    }

    return { jobId: job.id, success: false, error: errorMessage };
  }
}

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
    // 1. Claim next batch of pending jobs
    const jobs = await claimNextPendingJobs();

    if (jobs.length === 0) {
      return NextResponse.json({
        success: true,
        message: 'No pending jobs',
        processed: 0,
        timestamp,
      });
    }

    // 2. Build orchestrator
    bootstrapProviders();
    const registry = ProviderRegistry.getInstance();
    const cbManager = CircuitBreakerManager.getInstance();
    const orchestrator = new TTSOrchestrator(registry, buildDeps(), cbManager);

    // 3. Process each job
    const results: ProcessResult[] = [];
    for (const job of jobs) {
      const result = await processJob(job, orchestrator);
      results.push(result);
    }

    const succeeded = results.filter((r) => r.success).length;
    const failed = results.filter((r) => !r.success).length;

    return NextResponse.json({
      success: true,
      processed: results.length,
      succeeded,
      failed,
      results: results.map((r) => ({
        job_id: r.jobId,
        success: r.success,
        error: r.error ?? null,
      })),
      timestamp,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[cron/process-jobs] Error:', message);
    return NextResponse.json(
      { success: false, error: 'Processing failed', details: message, timestamp },
      { status: 500 },
    );
  }
}
