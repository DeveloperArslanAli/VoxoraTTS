/**
 * GET /api/tts/jobs/:id — Poll Job Status
 *
 * Returns the current status, results (if completed), or error
 * (if failed) for a specific TTS job. Users can only view their
 * own jobs (enforced by user-scoped query).
 *
 * Auth: Required
 *
 * @see docs/sprints/phase-2-core-tts/S2.07-async-job-system.md §3.3
 * Sprint: S2.07 — Async Job System
 */

import { NextResponse } from 'next/server';

import { requireAuth } from '@/lib/auth/api-guard';
import { getJobForUser } from '@/lib/services/job-service';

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

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    // 1. Auth
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user } = authResult;

    // 2. Get job ID from route params
    const { id: jobId } = await params;

    if (!jobId) {
      return jsonError('BAD_REQUEST', 'Job ID is required.', 400);
    }

    // 3. Fetch job (user-scoped)
    const job = await getJobForUser(jobId, user.id);

    if (!job) {
      return jsonError('NOT_FOUND', 'Job not found.', 404);
    }

    // 4. Build response based on status
    const response: Record<string, unknown> = {
      id: job.id,
      status: job.status,
      priority: job.priority,
      input_chars: job.input_chars,
      tokens_charged: job.tokens_charged,
      attempts: job.attempts,
      max_attempts: job.max_attempts,
      created_at: job.created_at,
      updated_at: job.updated_at,
    };

    if (job.status === 'completed') {
      response.audio_url = job.audio_url;
      response.audio_duration_seconds = job.audio_duration_seconds;
      response.completed_at = job.completed_at;
      response.provider_id = job.provider_id;
    }

    if (job.status === 'failed' || job.status === 'timeout') {
      response.error_message = job.error_message;
      response.completed_at = job.completed_at;
    }

    if (job.status === 'processing') {
      response.started_at = job.started_at;
    }

    return jsonSuccess(response);
  } catch (error) {
    console.error('[GET /api/tts/jobs/:id] Unexpected error:', error);
    return jsonError('INTERNAL_ERROR', 'An unexpected error occurred. Please try again.', 500);
  }
}
