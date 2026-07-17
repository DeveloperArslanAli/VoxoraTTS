/**
 * Job Service — Async TTS Job Queue Operations
 *
 * Provides CRUD and state-machine operations for the tts_jobs table.
 * All database operations use the admin client (service role)
 * to bypass RLS for server-side processing.
 *
 * State machine: pending → processing → completed | failed | timeout
 * Retry flow:    timeout → pending (if attempts < max_attempts)
 *                timeout → failed  (if attempts >= max_attempts, refund tokens)
 *
 * @see docs/sprints/phase-2-core-tts/S2.07-async-job-system.md
 * Sprint: S2.07 — Async Job System
 */

import { createAdminClient } from '@/lib/supabase/server';
import { refundTokens } from '@/lib/services/token-deduction';
import { JOB_BATCH_SIZE, JOB_MAX_ATTEMPTS, JOB_TIMEOUT_MS } from '@/config/constants';
import type { Tables, InsertTables, Database } from '@/types/database';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type TtsJob = Tables<'tts_jobs'>;
export type TtsJobInsert = InsertTables<'tts_jobs'>;
export type TtsJobStatus = Database['public']['Enums']['tts_job_status'];

export interface CreateJobParams {
  userId: string;
  subscriptionId: string;
  inputText: string;
  inputChars: number;
  tokensCharged: number;
  idempotencyKey: string;
  priority?: number;
  voiceId?: string | null;
  styleId?: string | null;
  outputFormat?: string;
  quality?: string;
}

export interface JobCompletionResult {
  providerId: string;
  audioUrl: string;
  audioDurationSeconds: number;
}

export interface TimeoutResult {
  timedOut: number;
  retriable: number;
  failed: number;
  refunded: number;
}

// ---------------------------------------------------------------------------
// Create Job
// ---------------------------------------------------------------------------

/**
 * Create a new TTS job in `pending` status.
 */
export async function createJob(params: CreateJobParams): Promise<TtsJob> {
  const admin = await createAdminClient();

  const insert: TtsJobInsert = {
    user_id: params.userId,
    subscription_id: params.subscriptionId,
    status: 'pending',
    priority: params.priority ?? 0,
    input_text: params.inputText,
    input_chars: params.inputChars,
    tokens_charged: params.tokensCharged,
    idempotency_key: params.idempotencyKey,
    voice_id: params.voiceId ?? null,
    style_id: params.styleId ?? null,
    output_format: params.outputFormat ?? 'mp3',
    quality: params.quality ?? 'standard',
    max_attempts: JOB_MAX_ATTEMPTS,
  };

  const { data, error } = await admin.from('tts_jobs').insert(insert).select().single();

  if (error || !data) {
    throw new Error(`Failed to create job: ${error?.message ?? 'No data returned'}`);
  }

  return data;
}

// ---------------------------------------------------------------------------
// Get Job
// ---------------------------------------------------------------------------

/**
 * Get a job by ID. Returns null if not found.
 */
export async function getJob(jobId: string): Promise<TtsJob | null> {
  const admin = await createAdminClient();

  const { data, error } = await admin.from('tts_jobs').select('*').eq('id', jobId).maybeSingle();

  if (error) {
    throw new Error(`Failed to get job: ${error.message}`);
  }

  return data;
}

/**
 * Get a job by ID, scoped to a specific user.
 */
export async function getJobForUser(jobId: string, userId: string): Promise<TtsJob | null> {
  const admin = await createAdminClient();

  const { data, error } = await admin
    .from('tts_jobs')
    .select('*')
    .eq('id', jobId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to get job: ${error.message}`);
  }

  return data;
}

// ---------------------------------------------------------------------------
// Claim Next Pending Jobs
// ---------------------------------------------------------------------------

/**
 * Fetch and atomically transition the next batch of pending jobs
 * to `processing` status, ordered by priority DESC then created_at ASC.
 *
 * Returns the claimed jobs (already set to `processing`).
 */
export async function claimNextPendingJobs(batchSize: number = JOB_BATCH_SIZE): Promise<TtsJob[]> {
  const admin = await createAdminClient();

  // 1. Fetch pending jobs in priority order
  const { data: pendingJobs, error: fetchError } = await admin
    .from('tts_jobs')
    .select('id')
    .eq('status', 'pending')
    .order('priority', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(batchSize);

  if (fetchError) {
    throw new Error(`Failed to fetch pending jobs: ${fetchError.message}`);
  }

  if (!pendingJobs || pendingJobs.length === 0) {
    return [];
  }

  const jobIds = pendingJobs.map((j) => j.id);

  // 2. Atomically update to processing
  const { data: claimed, error: updateError } = await admin
    .from('tts_jobs')
    .update({
      status: 'processing' as TtsJobStatus,
      started_at: new Date().toISOString(),
      attempts: 0, // Will be incremented when we actually process
    })
    .in('id', jobIds)
    .eq('status', 'pending') // Double-check still pending (concurrency guard)
    .select();

  if (updateError) {
    throw new Error(`Failed to claim jobs: ${updateError.message}`);
  }

  return claimed ?? [];
}

// ---------------------------------------------------------------------------
// Update Job Status
// ---------------------------------------------------------------------------

/**
 * Mark a job as processing (increment attempts, set started_at).
 *
 * Uses a two-step atomic approach: first read current attempts, then
 * update with incremented value + status change in a single write.
 */
export async function markJobProcessing(jobId: string): Promise<void> {
  const admin = await createAdminClient();

  // Read current attempts
  const { data: job, error: readError } = await admin
    .from('tts_jobs')
    .select('attempts')
    .eq('id', jobId)
    .single();

  if (readError || !job) {
    throw new Error(`Failed to read job for processing: ${readError?.message ?? 'Not found'}`);
  }

  // Atomically update status, attempts, and started_at
  const { error } = await admin
    .from('tts_jobs')
    .update({
      status: 'processing' as TtsJobStatus,
      attempts: job.attempts + 1,
      started_at: new Date().toISOString(),
    })
    .eq('id', jobId);

  if (error) {
    throw new Error(`Failed to mark job processing: ${error.message}`);
  }
}

/**
 * Mark a job as completed with results.
 */
export async function markJobCompleted(jobId: string, result: JobCompletionResult): Promise<void> {
  const admin = await createAdminClient();

  const { error } = await admin
    .from('tts_jobs')
    .update({
      status: 'completed' as TtsJobStatus,
      provider_id: result.providerId,
      audio_url: result.audioUrl,
      audio_duration_seconds: result.audioDurationSeconds,
      completed_at: new Date().toISOString(),
    })
    .eq('id', jobId);

  if (error) {
    throw new Error(`Failed to mark job completed: ${error.message}`);
  }
}

/**
 * Mark a job as failed with error message.
 */
export async function markJobFailed(jobId: string, errorMessage: string): Promise<void> {
  const admin = await createAdminClient();

  const { error } = await admin
    .from('tts_jobs')
    .update({
      status: 'failed' as TtsJobStatus,
      error_message: errorMessage,
      completed_at: new Date().toISOString(),
    })
    .eq('id', jobId);

  if (error) {
    throw new Error(`Failed to mark job failed: ${error.message}`);
  }
}

/**
 * Increment the attempts counter for a job.
 *
 * Reads, increments, and writes the counter. The returned value is the
 * new attempts count after incrementing.
 */
export async function incrementJobAttempts(jobId: string): Promise<number> {
  const admin = await createAdminClient();

  // Read current attempts
  const { data: job, error: readError } = await admin
    .from('tts_jobs')
    .select('attempts')
    .eq('id', jobId)
    .single();

  if (readError || !job) {
    throw new Error(`Failed to read job attempts: ${readError?.message ?? 'Not found'}`);
  }

  const newAttempts = job.attempts + 1;

  // Write incremented value back
  const { error: writeError } = await admin
    .from('tts_jobs')
    .update({ attempts: newAttempts })
    .eq('id', jobId);

  if (writeError) {
    throw new Error(`Failed to increment attempts: ${writeError.message}`);
  }

  return newAttempts;
}

// ---------------------------------------------------------------------------
// Timeout Stalled Jobs
// ---------------------------------------------------------------------------

/**
 * Find and handle stalled jobs:
 * - Jobs in `processing` with started_at older than JOB_TIMEOUT_MS
 * - If attempts < max_attempts → reset to `pending` for retry
 * - If attempts >= max_attempts → mark `failed` + refund tokens
 */
export async function timeoutStalledJobs(): Promise<TimeoutResult> {
  const admin = await createAdminClient();

  const cutoff = new Date(Date.now() - JOB_TIMEOUT_MS).toISOString();

  // Find stalled jobs
  const { data: stalled, error: fetchError } = await admin
    .from('tts_jobs')
    .select('*')
    .eq('status', 'processing')
    .lt('started_at', cutoff);

  if (fetchError) {
    throw new Error(`Failed to fetch stalled jobs: ${fetchError.message}`);
  }

  if (!stalled || stalled.length === 0) {
    return { timedOut: 0, retriable: 0, failed: 0, refunded: 0 };
  }

  const result: TimeoutResult = {
    timedOut: stalled.length,
    retriable: 0,
    failed: 0,
    refunded: 0,
  };

  for (const job of stalled) {
    if (job.attempts < job.max_attempts) {
      // Retry: reset to pending
      const { error: resetError } = await admin
        .from('tts_jobs')
        .update({
          status: 'pending' as TtsJobStatus,
          started_at: null,
        })
        .eq('id', job.id);

      if (resetError) {
        console.error(`[timeoutStalledJobs] Failed to reset job ${job.id}:`, resetError.message);
        continue;
      }
      result.retriable++;
    } else {
      // Max attempts exhausted: fail + refund
      const { error: failError } = await admin
        .from('tts_jobs')
        .update({
          status: 'failed' as TtsJobStatus,
          error_message: `Job timed out after ${job.max_attempts} attempts`,
          completed_at: new Date().toISOString(),
        })
        .eq('id', job.id);

      if (failError) {
        console.error(
          `[timeoutStalledJobs] Failed to mark job ${job.id} failed:`,
          failError.message,
        );
        continue;
      }

      result.failed++;

      // Refund tokens
      try {
        await refundTokens({
          userId: job.user_id,
          amount: job.tokens_charged,
          referenceId: job.id,
          description: `Refund: TTS job ${job.id} failed after ${job.max_attempts} attempts`,
          idempotencyKey: `${job.idempotency_key}-refund`,
        });
        result.refunded++;
      } catch (refundError) {
        console.error(
          `[timeoutStalledJobs] Failed to refund job ${job.id}:`,
          refundError instanceof Error ? refundError.message : refundError,
        );
      }
    }
  }

  return result;
}
