/**
 * Async Job System — API Route Tests
 *
 * Tests for:
 *   - POST /api/tts/jobs (submit job)
 *   - GET /api/tts/jobs/:id (poll job status)
 *   - GET /api/cron/process-jobs (background processor)
 *   - GET /api/cron/timeout-jobs (timeout handler)
 *
 * Sprint: S2.07 — Async Job System
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mock dependencies
// ---------------------------------------------------------------------------

const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn().mockResolvedValue({
    from: (...args: unknown[]) => mockFrom(...args),
    rpc: (...args: unknown[]) => mockRpc(...args),
  }),
}));

vi.mock('@/lib/auth/api-guard', () => ({
  requireAuth: vi.fn(),
}));

vi.mock('@/lib/services/token-service', () => ({
  calculateTokenCost: vi.fn().mockReturnValue({ tokens: 25, charCount: 100 }),
}));

vi.mock('@/lib/services/token-deduction', () => ({
  deductTokens: vi.fn().mockResolvedValue({ success: true, newBalance: 9_975, message: 'OK' }),
  refundTokens: vi.fn().mockResolvedValue({ success: true, newBalance: 10_000 }),
  withTokenDeduction: vi.fn(),
}));

vi.mock('@/lib/utils/idempotency', () => ({
  ttsIdempotencyKey: vi.fn().mockReturnValue('idem-key-123'),
}));

vi.mock('@/lib/services/job-service', () => ({
  createJob: vi.fn().mockResolvedValue({
    id: 'job-001',
    status: 'pending',
    priority: 0,
    tokens_charged: 25,
    created_at: '2025-01-01T00:00:00Z',
  }),
  getJobForUser: vi.fn(),
  claimNextPendingJobs: vi.fn(),
  markJobCompleted: vi.fn(),
  markJobFailed: vi.fn(),
  incrementJobAttempts: vi.fn(),
  timeoutStalledJobs: vi.fn(),
}));

vi.mock('@/lib/providers/registry', () => ({
  ProviderRegistry: {
    getInstance: vi.fn().mockReturnValue({}),
  },
}));

vi.mock('@/lib/orchestrator', () => ({
  TTSOrchestrator: vi.fn().mockImplementation(() => ({
    generate: vi.fn().mockResolvedValue({
      audio: Buffer.from('audio-data'),
      format: 'mp3',
      durationSec: 3.5,
      sampleRate: 44100,
      tokensConsumed: 25,
      providerUsed: 'mock-provider',
      latencyMs: 200,
      mode: 'standard',
    }),
  })),
  PlanValidationError: class extends Error {
    constructor(m: string) {
      super(m);
      this.name = 'PlanValidationError';
    }
  },
  NoProviderAvailableError: class extends Error {
    constructor(m: string) {
      super(m);
      this.name = 'NoProviderAvailableError';
    }
  },
  InvalidInputError: class extends Error {
    constructor(m: string) {
      super(m);
      this.name = 'InvalidInputError';
    }
  },
}));

import { requireAuth } from '@/lib/auth/api-guard';
import {
  getJobForUser,
  claimNextPendingJobs,
  timeoutStalledJobs,
} from '@/lib/services/job-service';

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function chainableResolve(finalResult: { data: unknown; error: unknown }) {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {};
  chain.select = vi.fn().mockReturnValue(chain);
  chain.insert = vi.fn().mockReturnValue(chain);
  chain.update = vi.fn().mockReturnValue(chain);
  chain.eq = vi.fn().mockReturnValue(chain);
  chain.in = vi.fn().mockReturnValue(chain);
  chain.order = vi.fn().mockReturnValue(chain);
  chain.limit = vi.fn().mockResolvedValue(finalResult);
  chain.single = vi.fn().mockResolvedValue(finalResult);
  chain.maybeSingle = vi.fn().mockResolvedValue(finalResult);
  return chain;
}

function mockAuthSuccess(userId = 'user-123') {
  vi.mocked(requireAuth).mockResolvedValue({
    user: { id: userId, email: 'user@test.com', role: 'user', displayName: 'Test User' },
    profile: {
      id: userId,
      display_name: 'Test User',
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

// ---------------------------------------------------------------------------
// POST /api/tts/jobs
// ---------------------------------------------------------------------------

describe('POST /api/tts/jobs', () => {
  it('returns 401 for unauthenticated requests', async () => {
    mockAuthError();

    const { POST } = await import('@/app/api/tts/jobs/route');
    const req = new Request('http://localhost/api/tts/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello world' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('returns 400 for invalid JSON', async () => {
    mockAuthSuccess();

    const { POST } = await import('@/app/api/tts/jobs/route');
    const req = new Request('http://localhost/api/tts/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'not-json',
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 400 for empty text', async () => {
    mockAuthSuccess();

    const { POST } = await import('@/app/api/tts/jobs/route');
    const req = new Request('http://localhost/api/tts/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 202 with job data on success', async () => {
    mockAuthSuccess();

    // Mock subscription fetch
    const subChain = chainableResolve({
      data: {
        id: 'sub-456',
        token_balance: 10_000,
        plans: { queue_priority: 'normal', provider_quality: 'standard', features: { tts: true } },
      },
      error: null,
    });
    mockFrom.mockReturnValue(subChain);

    const { POST } = await import('@/app/api/tts/jobs/route');
    const req = new Request('http://localhost/api/tts/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Generate this audio please' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(202);

    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.job_id).toBe('job-001');
    expect(body.data.status).toBe('pending');
  });

  it('returns 403 when no subscription found', async () => {
    mockAuthSuccess();

    const subChain = chainableResolve({ data: null, error: null });
    mockFrom.mockReturnValue(subChain);

    const { POST } = await import('@/app/api/tts/jobs/route');
    const req = new Request('http://localhost/api/tts/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Need a sub' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// GET /api/tts/jobs/:id
// ---------------------------------------------------------------------------

describe('GET /api/tts/jobs/:id', () => {
  it('returns 401 for unauthenticated requests', async () => {
    mockAuthError();

    const { GET } = await import('@/app/api/tts/jobs/[id]/route');
    const req = new Request('http://localhost/api/tts/jobs/job-001');
    const res = await GET(req, { params: Promise.resolve({ id: 'job-001' }) });
    expect(res.status).toBe(401);
  });

  it('returns 404 when job not found', async () => {
    mockAuthSuccess('user-owner');
    vi.mocked(getJobForUser).mockResolvedValue(null);

    const { GET } = await import('@/app/api/tts/jobs/[id]/route');
    const req = new Request('http://localhost/api/tts/jobs/nonexistent');
    const res = await GET(req, { params: Promise.resolve({ id: 'nonexistent' }) });
    expect(res.status).toBe(404);
    expect(getJobForUser).toHaveBeenCalledWith('nonexistent', 'user-owner');
  });

  it('returns 404 for cross-user job access attempts', async () => {
    mockAuthSuccess('user-a');
    vi.mocked(getJobForUser).mockResolvedValue(null);

    const { GET } = await import('@/app/api/tts/jobs/[id]/route');
    const req = new Request('http://localhost/api/tts/jobs/job-owned-by-user-b');
    const res = await GET(req, { params: Promise.resolve({ id: 'job-owned-by-user-b' }) });

    expect(res.status).toBe(404);
    expect(getJobForUser).toHaveBeenCalledWith('job-owned-by-user-b', 'user-a');
  });

  it('returns job status for pending job', async () => {
    mockAuthSuccess();
    vi.mocked(getJobForUser).mockResolvedValue({
      id: 'job-001',
      user_id: 'user-123',
      subscription_id: 'sub-456',
      status: 'pending',
      priority: 0,
      input_text: 'Hello',
      input_chars: 5,
      voice_id: null,
      style_id: null,
      output_format: 'mp3',
      quality: 'standard',
      tokens_charged: 2,
      idempotency_key: 'key',
      provider_id: null,
      audio_url: null,
      audio_duration_seconds: null,
      error_message: null,
      attempts: 0,
      max_attempts: 3,
      started_at: null,
      completed_at: null,
      fallback_from: null,
      fallback_to: null,
      fallback_reason: null,
      created_at: '2025-01-01T00:00:00Z',
      updated_at: '2025-01-01T00:00:00Z',
    });

    const { GET } = await import('@/app/api/tts/jobs/[id]/route');
    const req = new Request('http://localhost/api/tts/jobs/job-001');
    const res = await GET(req, { params: Promise.resolve({ id: 'job-001' }) });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.status).toBe('pending');
    expect(body.data.id).toBe('job-001');
  });

  it('includes audio_url for completed jobs', async () => {
    mockAuthSuccess();
    vi.mocked(getJobForUser).mockResolvedValue({
      id: 'job-001',
      user_id: 'user-123',
      subscription_id: 'sub-456',
      status: 'completed',
      priority: 0,
      input_text: 'Hello',
      input_chars: 5,
      voice_id: null,
      style_id: null,
      output_format: 'mp3',
      quality: 'standard',
      tokens_charged: 2,
      idempotency_key: 'key',
      provider_id: 'provider-1',
      audio_url: 'https://storage/audio.mp3',
      audio_duration_seconds: 3.5,
      error_message: null,
      attempts: 1,
      max_attempts: 3,
      started_at: '2025-01-01T00:00:01Z',
      completed_at: '2025-01-01T00:00:05Z',
      fallback_from: null,
      fallback_to: null,
      fallback_reason: null,
      created_at: '2025-01-01T00:00:00Z',
      updated_at: '2025-01-01T00:00:05Z',
    });

    const { GET } = await import('@/app/api/tts/jobs/[id]/route');
    const req = new Request('http://localhost/api/tts/jobs/job-001');
    const res = await GET(req, { params: Promise.resolve({ id: 'job-001' }) });

    const body = await res.json();
    expect(body.data.status).toBe('completed');
    expect(body.data.audio_url).toBe('https://storage/audio.mp3');
    expect(body.data.audio_duration_seconds).toBe(3.5);
  });

  it('includes error_message for failed jobs', async () => {
    mockAuthSuccess();
    vi.mocked(getJobForUser).mockResolvedValue({
      id: 'job-002',
      user_id: 'user-123',
      subscription_id: 'sub-456',
      status: 'failed',
      priority: 0,
      input_text: 'Fail test',
      input_chars: 9,
      voice_id: null,
      style_id: null,
      output_format: 'mp3',
      quality: 'standard',
      tokens_charged: 3,
      idempotency_key: 'key-fail',
      provider_id: null,
      audio_url: null,
      audio_duration_seconds: null,
      error_message: 'Provider unavailable',
      attempts: 3,
      max_attempts: 3,
      started_at: '2025-01-01T00:00:01Z',
      completed_at: '2025-01-01T00:01:00Z',
      fallback_from: null,
      fallback_to: null,
      fallback_reason: null,
      created_at: '2025-01-01T00:00:00Z',
      updated_at: '2025-01-01T00:01:00Z',
    });

    const { GET } = await import('@/app/api/tts/jobs/[id]/route');
    const req = new Request('http://localhost/api/tts/jobs/job-002');
    const res = await GET(req, { params: Promise.resolve({ id: 'job-002' }) });

    const body = await res.json();
    expect(body.data.status).toBe('failed');
    expect(body.data.error_message).toBe('Provider unavailable');
  });
});

// ---------------------------------------------------------------------------
// GET /api/cron/process-jobs
// ---------------------------------------------------------------------------

describe('GET /api/cron/process-jobs', () => {
  const CRON_SECRET = 'test-cron-secret';

  beforeEach(() => {
    vi.stubEnv('CRON_SECRET', CRON_SECRET);
  });

  it('returns 401 without cron secret', async () => {
    const { GET } = await import('@/app/api/cron/process-jobs/route');
    const req = new Request('http://localhost/api/cron/process-jobs', {
      headers: {},
    }) as never;

    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('returns 401 with wrong cron secret', async () => {
    const { GET } = await import('@/app/api/cron/process-jobs/route');
    const req = new Request('http://localhost/api/cron/process-jobs', {
      headers: { authorization: 'Bearer wrong-secret' },
    }) as never;

    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('returns success with no pending jobs', async () => {
    vi.mocked(claimNextPendingJobs).mockResolvedValue([]);

    const { GET } = await import('@/app/api/cron/process-jobs/route');
    const req = new Request('http://localhost/api/cron/process-jobs', {
      headers: { authorization: `Bearer ${CRON_SECRET}` },
    }) as never;

    const res = await GET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.processed).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// GET /api/cron/timeout-jobs
// ---------------------------------------------------------------------------

describe('GET /api/cron/timeout-jobs', () => {
  const CRON_SECRET = 'test-cron-secret';

  beforeEach(() => {
    vi.stubEnv('CRON_SECRET', CRON_SECRET);
  });

  it('returns 401 without cron secret', async () => {
    const { GET } = await import('@/app/api/cron/timeout-jobs/route');
    const req = new Request('http://localhost/api/cron/timeout-jobs', {
      headers: {},
    }) as never;

    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('calls timeoutStalledJobs and returns result', async () => {
    vi.mocked(timeoutStalledJobs).mockResolvedValue({
      timedOut: 2,
      retriable: 1,
      failed: 1,
      refunded: 1,
    });

    const { GET } = await import('@/app/api/cron/timeout-jobs/route');
    const req = new Request('http://localhost/api/cron/timeout-jobs', {
      headers: { authorization: `Bearer ${CRON_SECRET}` },
    }) as never;

    const res = await GET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.tts.timedOut).toBe(2);
    expect(body.tts.retriable).toBe(1);
    expect(body.tts.failed).toBe(1);
    expect(body.tts.refunded).toBe(1);
  });

  it('returns 500 on error', async () => {
    vi.mocked(timeoutStalledJobs).mockRejectedValue(new Error('DB crashed'));

    const { GET } = await import('@/app/api/cron/timeout-jobs/route');
    const req = new Request('http://localhost/api/cron/timeout-jobs', {
      headers: { authorization: `Bearer ${CRON_SECRET}` },
    }) as never;

    const res = await GET(req);
    expect(res.status).toBe(500);
  });
});
