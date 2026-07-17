/**
 * TTS History API Route Tests
 *
 * Tests for GET /api/tts/history — paginated generation history.
 *
 * Sprint: S2.09 — TTS Generation UI
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mock dependencies
// ---------------------------------------------------------------------------

const mockFrom = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    from: (...args: unknown[]) => mockFrom(...args),
  }),
}));

vi.mock('@/lib/auth/api-guard', () => ({
  requireAuth: vi.fn(),
}));

import { requireAuth } from '@/lib/auth/api-guard';
import { GET } from '@/app/api/tts/history/route';
import { NextRequest } from 'next/server';

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function chainableQuery(finalResult: { data: unknown; error: unknown; count?: number | null }) {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {};
  chain.select = vi.fn().mockReturnValue(chain);
  chain.eq = vi.fn().mockReturnValue(chain);
  chain.in = vi.fn().mockReturnValue(chain);
  chain.order = vi.fn().mockReturnValue(chain);
  chain.range = vi.fn().mockResolvedValue(finalResult);
  return chain;
}

function mockAuthSuccess(userId = 'user-123') {
  vi.mocked(requireAuth).mockResolvedValue({
    user: { id: userId, email: 'test@example.com', role: 'user', displayName: 'Test' },
    profile: {
      id: userId,
      display_name: 'Test',
      avatar_url: null,
      role: 'user',
      status: 'active',
      created_at: '',
      updated_at: '',
    },
    error: null,
  } as never);
}

function mockAuthError() {
  vi.mocked(requireAuth).mockResolvedValue({
    user: null,
    profile: null,
    error: Response.json(
      { success: false, error: { code: 'UNAUTHORIZED', message: 'Not authenticated' } },
      { status: 401 },
    ),
  } as never);
}

function makeRequest(params: Record<string, string> = {}): NextRequest {
  const url = new URL('http://localhost/api/tts/history');
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  return new NextRequest(url);
}

const sampleJob = {
  id: 'job-001',
  input_text: 'Hello world, this is a test.',
  status: 'completed',
  tokens_charged: 7,
  input_chars: 28,
  output_format: 'mp3',
  audio_url: 'https://cdn.example.com/audio.mp3',
  audio_duration_seconds: 2.5,
  error_message: null,
  created_at: '2025-06-01T12:00:00Z',
  completed_at: '2025-06-01T12:00:05Z',
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('GET /api/tts/history', () => {
  it('returns 401 when not authenticated', async () => {
    mockAuthError();
    const res = await GET(makeRequest());
    expect(res.status).toBe(401);
  });

  it('returns paginated items on success', async () => {
    mockAuthSuccess();
    const chain = chainableQuery({ data: [sampleJob], error: null, count: 1 });
    mockFrom.mockReturnValue(chain);

    const res = await GET(makeRequest());
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.items).toHaveLength(1);
    expect(json.data.items[0].id).toBe('job-001');
    expect(json.data.items[0].text_preview).toBe('Hello world, this is a test.');
    expect(json.data.pagination.page).toBe(1);
    expect(json.data.pagination.total_items).toBe(1);
    expect(json.data.pagination.has_next).toBe(false);
    expect(json.data.pagination.has_prev).toBe(false);
  });

  it('truncates text_preview at 120 characters', async () => {
    mockAuthSuccess();
    const longText = 'a'.repeat(200);
    const chain = chainableQuery({
      data: [{ ...sampleJob, input_text: longText }],
      error: null,
      count: 1,
    });
    mockFrom.mockReturnValue(chain);

    const res = await GET(makeRequest());
    const json = await res.json();
    expect(json.data.items[0].text_preview).toHaveLength(121); // 120 + '…'
    expect(json.data.items[0].text_preview.endsWith('…')).toBe(true);
  });

  it('applies page and limit params', async () => {
    mockAuthSuccess();
    const chain = chainableQuery({ data: [], error: null, count: 100 });
    mockFrom.mockReturnValue(chain);

    await GET(makeRequest({ page: '3', limit: '10' }));

    // offset = (3-1)*10 = 20, range(20, 29)
    expect(chain.range).toHaveBeenCalledWith(20, 29);
  });

  it('clamps limit to max 50', async () => {
    mockAuthSuccess();
    const chain = chainableQuery({ data: [], error: null, count: 0 });
    mockFrom.mockReturnValue(chain);

    await GET(makeRequest({ limit: '999' }));

    // range(0, 49) → limit 50
    expect(chain.range).toHaveBeenCalledWith(0, 49);
  });

  it('filters by completed status', async () => {
    mockAuthSuccess();
    const chain = chainableQuery({ data: [], error: null, count: 0 });
    mockFrom.mockReturnValue(chain);

    await GET(makeRequest({ status: 'completed' }));

    // Should call eq('status', 'completed')
    expect(chain.eq).toHaveBeenCalledWith('status', 'completed');
  });

  it('filters by failed status (includes timeout)', async () => {
    mockAuthSuccess();
    const chain = chainableQuery({ data: [], error: null, count: 0 });
    mockFrom.mockReturnValue(chain);

    await GET(makeRequest({ status: 'failed' }));

    expect(chain.in).toHaveBeenCalledWith('status', ['failed', 'timeout']);
  });

  it('no status filter for "all"', async () => {
    mockAuthSuccess();
    const chain = chainableQuery({ data: [sampleJob], error: null, count: 1 });
    mockFrom.mockReturnValue(chain);

    await GET(makeRequest({ status: 'all' }));

    // eq should only be called for user_id, not status
    // Check that 'in' was not called (only used for failed filter)
    const inFn = chain.in as ReturnType<typeof vi.fn>;
    const inCalls = inFn.mock.calls.filter((c: unknown[]) => c[0] === 'status');
    expect(inCalls).toHaveLength(0);
  });

  it('returns correct pagination metadata (has_next, has_prev)', async () => {
    mockAuthSuccess();
    const chain = chainableQuery({ data: [sampleJob], error: null, count: 45 });
    mockFrom.mockReturnValue(chain);

    const res = await GET(makeRequest({ page: '2', limit: '20' }));
    const json = await res.json();

    expect(json.data.pagination.total_items).toBe(45);
    expect(json.data.pagination.total_pages).toBe(3);
    expect(json.data.pagination.has_next).toBe(true);
    expect(json.data.pagination.has_prev).toBe(true);
  });

  it('returns 500 on database error', async () => {
    mockAuthSuccess();
    const chain = chainableQuery({
      data: null,
      error: { message: 'DB connection failed' },
      count: null,
    });
    mockFrom.mockReturnValue(chain);

    const res = await GET(makeRequest());
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.error.code).toBe('INTERNAL_ERROR');
  });

  it('scopes query to authenticated user', async () => {
    mockAuthSuccess('user-abc');
    const chain = chainableQuery({ data: [], error: null, count: 0 });
    mockFrom.mockReturnValue(chain);

    await GET(makeRequest());

    expect(chain.eq).toHaveBeenCalledWith('user_id', 'user-abc');
  });

  it('orders by created_at descending', async () => {
    mockAuthSuccess();
    const chain = chainableQuery({ data: [], error: null, count: 0 });
    mockFrom.mockReturnValue(chain);

    await GET(makeRequest());

    expect(chain.order).toHaveBeenCalledWith('created_at', { ascending: false });
  });

  it('returns empty items array when no jobs exist', async () => {
    mockAuthSuccess();
    const chain = chainableQuery({ data: [], error: null, count: 0 });
    mockFrom.mockReturnValue(chain);

    const res = await GET(makeRequest());
    const json = await res.json();

    expect(json.data.items).toEqual([]);
    expect(json.data.pagination.total_items).toBe(0);
    expect(json.data.pagination.total_pages).toBe(0);
  });
});
