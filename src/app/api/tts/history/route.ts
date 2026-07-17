/**
 * TTS Generation History API
 *
 * GET /api/tts/history — returns paginated completed TTS jobs for the
 * authenticated user, including text preview, token cost, duration,
 * and audio download info.
 *
 * Query params:
 *   - page (default 1)
 *   - limit (default 20, max 50)
 *   - status (optional filter: completed | failed | all, default: all)
 *
 * Sprint: S2.09 — TTS Generation UI
 * @see docs/sprints/phase-2-core-tts/S2.09-tts-generation-ui.md §3.7
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/api-guard';
import { buildCacheControlHeader } from '@/lib/cache';
import { TTS_HISTORY_SELECT_FIELDS } from '@/lib/utils/query-optimization';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function jsonSuccess(data: unknown, status = 200, headers?: HeadersInit) {
  return NextResponse.json({ success: true, data }, { status, headers });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

const MAX_LIMIT = 50;
const DEFAULT_LIMIT = 20;
const TEXT_PREVIEW_LENGTH = 120;

// ---------------------------------------------------------------------------
// GET /api/tts/history
// ---------------------------------------------------------------------------

export async function GET(request: NextRequest) {
  // 1. Auth
  const { user, error: authError } = await requireAuth();
  if (authError) return authError;

  const userId = user!.id;

  // 2. Parse query params
  const { searchParams } = request.nextUrl;
  const page = Math.max(1, parseInt(searchParams.get('page') ?? '1', 10) || 1);
  const limit = Math.min(
    MAX_LIMIT,
    Math.max(1, parseInt(searchParams.get('limit') ?? String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT),
  );
  const statusFilter = searchParams.get('status') ?? 'all';

  const offset = (page - 1) * limit;

  // 3. Build query
  // Dynamic import to avoid top-level async
  const { createClient } = await import('@/lib/supabase/server');
  const supabase = await createClient();

  let query = supabase
    .from('tts_jobs')
    .select(TTS_HISTORY_SELECT_FIELDS, { count: 'exact' })
    .eq('user_id', userId);

  // Apply status filter before ordering/pagination
  if (statusFilter === 'completed') {
    query = query.eq('status', 'completed');
  } else if (statusFilter === 'failed') {
    query = query.in('status', ['failed', 'timeout']);
  }

  const {
    data: jobs,
    error: dbError,
    count,
  } = await query.order('created_at', { ascending: false }).range(offset, offset + limit - 1);

  if (dbError) {
    console.error('[GET /api/tts/history] DB error:', dbError.message);
    return jsonError('INTERNAL_ERROR', 'Failed to load generation history.', 500);
  }

  // 4. Transform rows for the client
  const items = (jobs ?? []).map((job) => ({
    id: job.id,
    text_preview:
      job.input_text.length > TEXT_PREVIEW_LENGTH
        ? job.input_text.slice(0, TEXT_PREVIEW_LENGTH) + '…'
        : job.input_text,
    status: job.status,
    tokens_charged: job.tokens_charged,
    input_chars: job.input_chars,
    output_format: job.output_format,
    audio_url: job.audio_url,
    audio_duration_seconds: job.audio_duration_seconds,
    error_message: job.error_message,
    created_at: job.created_at,
    completed_at: job.completed_at,
  }));

  const totalItems = count ?? 0;
  const totalPages = Math.ceil(totalItems / limit);

  return jsonSuccess(
    {
      items,
      pagination: {
        page,
        limit,
        total_items: totalItems,
        total_pages: totalPages,
        has_next: page < totalPages,
        has_prev: page > 1,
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
}
