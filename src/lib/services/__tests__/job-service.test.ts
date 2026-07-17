/**
 * Job Service Tests
 *
 * Tests for createJob, getJob, getJobForUser, claimNextPendingJobs,
 * markJobCompleted, markJobFailed, incrementJobAttempts, timeoutStalledJobs.
 * Uses vitest mocks for the Supabase admin client — no real DB calls.
 *
 * Sprint: S2.07 — Async Job System
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mock the Supabase admin client + token-deduction
// ---------------------------------------------------------------------------

const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn().mockResolvedValue({
    from: (...args: unknown[]) => mockFrom(...args),
    rpc: (...args: unknown[]) => mockRpc(...args),
  }),
}));

vi.mock('@/lib/services/token-deduction', () => ({
  refundTokens: vi.fn().mockResolvedValue({ success: true, newBalance: 10_000 }),
}));

// Import AFTER mock setup
import {
  createJob,
  getJob,
  getJobForUser,
  claimNextPendingJobs,
  markJobCompleted,
  markJobFailed,
  incrementJobAttempts,
  timeoutStalledJobs,
} from '@/lib/services/job-service';
import { refundTokens } from '@/lib/services/token-deduction';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeMockJob(overrides: Record<string, unknown> = {}) {
  return {
    id: 'job-001',
    user_id: 'user-123',
    subscription_id: 'sub-456',
    status: 'pending' as const,
    priority: 0,
    input_text: 'Hello world',
    input_chars: 11,
    voice_id: null,
    style_id: null,
    output_format: 'mp3',
    quality: 'standard',
    tokens_charged: 3,
    idempotency_key: 'key-abc',
    provider_id: null,
    audio_url: null,
    audio_duration_seconds: null,
    error_message: null,
    attempts: 0,
    max_attempts: 3,
    started_at: null,
    completed_at: null,
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

/** Build a chainable Supabase-like mock */
function _chainable(finalResult: { data: unknown; error: unknown }) {
  const chain: Record<string, unknown> = {};
  const self = () => chain;

  chain.select = vi.fn().mockReturnValue(chain);
  chain.insert = vi.fn().mockReturnValue(chain);
  chain.update = vi.fn().mockReturnValue(chain);
  chain.eq = vi.fn().mockReturnValue(chain);
  chain.in = vi.fn().mockReturnValue(chain);
  chain.lt = vi.fn().mockReturnValue(chain);
  chain.order = vi.fn().mockReturnValue(chain);
  chain.limit = vi.fn().mockReturnValue(chain);
  chain.single = vi.fn().mockResolvedValue(finalResult);
  chain.maybeSingle = vi.fn().mockResolvedValue(finalResult);

  // For terminal calls that don't use single/maybeSingle
  chain.then = undefined; // Let the chain resolve via single/maybeSingle

  return { chain, from: self };
}

/** Build a chainable mock that resolves from the last chained call */
function chainableResolve(finalResult: { data: unknown; error: unknown }) {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {};

  chain.select = vi.fn().mockReturnValue(chain);
  chain.insert = vi.fn().mockReturnValue(chain);
  chain.update = vi.fn().mockReturnValue(chain);
  chain.eq = vi.fn().mockReturnValue(chain);
  chain.in = vi.fn().mockReturnValue(chain);
  chain.lt = vi.fn().mockReturnValue(chain);
  chain.order = vi.fn().mockReturnValue(chain);
  chain.limit = vi.fn().mockResolvedValue(finalResult);
  chain.single = vi.fn().mockResolvedValue(finalResult);
  chain.maybeSingle = vi.fn().mockResolvedValue(finalResult);

  return chain;
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// createJob
// ---------------------------------------------------------------------------

describe('createJob', () => {
  it('creates a job with correct parameters', async () => {
    const mockJob = makeMockJob();
    const chain = chainableResolve({ data: mockJob, error: null });
    mockFrom.mockReturnValue(chain);

    const result = await createJob({
      userId: 'user-123',
      subscriptionId: 'sub-456',
      inputText: 'Hello world',
      inputChars: 11,
      tokensCharged: 3,
      idempotencyKey: 'key-abc',
    });

    expect(result.id).toBe('job-001');
    expect(result.status).toBe('pending');
    expect(mockFrom).toHaveBeenCalledWith('tts_jobs');
    expect(chain.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-123',
        subscription_id: 'sub-456',
        status: 'pending',
        input_text: 'Hello world',
        tokens_charged: 3,
      }),
    );
  });

  it('sets priority when provided', async () => {
    const mockJob = makeMockJob({ priority: 10 });
    const chain = chainableResolve({ data: mockJob, error: null });
    mockFrom.mockReturnValue(chain);

    const result = await createJob({
      userId: 'user-123',
      subscriptionId: 'sub-456',
      inputText: 'Premium text',
      inputChars: 12,
      tokensCharged: 3,
      idempotencyKey: 'key-premium',
      priority: 10,
    });

    expect(result.priority).toBe(10);
    expect(chain.insert).toHaveBeenCalledWith(expect.objectContaining({ priority: 10 }));
  });

  it('throws on database error', async () => {
    const chain = chainableResolve({
      data: null,
      error: { message: 'Unique constraint violation' },
    });
    mockFrom.mockReturnValue(chain);

    await expect(
      createJob({
        userId: 'user-123',
        subscriptionId: 'sub-456',
        inputText: 'test',
        inputChars: 4,
        tokensCharged: 1,
        idempotencyKey: 'dup-key',
      }),
    ).rejects.toThrow('Failed to create job');
  });
});

// ---------------------------------------------------------------------------
// getJob
// ---------------------------------------------------------------------------

describe('getJob', () => {
  it('returns job when found', async () => {
    const mockJob = makeMockJob();
    const chain = chainableResolve({ data: mockJob, error: null });
    mockFrom.mockReturnValue(chain);

    const result = await getJob('job-001');

    expect(result).not.toBeNull();
    expect(result!.id).toBe('job-001');
    expect(chain.eq).toHaveBeenCalledWith('id', 'job-001');
  });

  it('returns null when not found', async () => {
    const chain = chainableResolve({ data: null, error: null });
    mockFrom.mockReturnValue(chain);

    const result = await getJob('nonexistent');
    expect(result).toBeNull();
  });

  it('throws on database error', async () => {
    const chain = chainableResolve({ data: null, error: { message: 'Connection lost' } });
    mockFrom.mockReturnValue(chain);

    await expect(getJob('job-001')).rejects.toThrow('Failed to get job');
  });
});

// ---------------------------------------------------------------------------
// getJobForUser
// ---------------------------------------------------------------------------

describe('getJobForUser', () => {
  it('scopes query to user_id', async () => {
    const mockJob = makeMockJob();
    const chain = chainableResolve({ data: mockJob, error: null });
    mockFrom.mockReturnValue(chain);

    const result = await getJobForUser('job-001', 'user-123');

    expect(result).not.toBeNull();
    expect(chain.eq).toHaveBeenCalledWith('id', 'job-001');
    expect(chain.eq).toHaveBeenCalledWith('user_id', 'user-123');
  });

  it('returns null for wrong user', async () => {
    const chain = chainableResolve({ data: null, error: null });
    mockFrom.mockReturnValue(chain);

    const result = await getJobForUser('job-001', 'other-user');
    expect(result).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// claimNextPendingJobs
// ---------------------------------------------------------------------------

describe('claimNextPendingJobs', () => {
  it('returns empty array when no pending jobs', async () => {
    const chain = chainableResolve({ data: [], error: null });
    mockFrom.mockReturnValue(chain);
    // Override limit to resolve with empty array
    chain.limit = vi.fn().mockResolvedValue({ data: [], error: null });

    const result = await claimNextPendingJobs();
    expect(result).toEqual([]);
  });

  it('claims pending jobs and transitions to processing', async () => {
    const pendingJobs = [{ id: 'job-1' }, { id: 'job-2' }];
    const claimedJobs = [
      makeMockJob({ id: 'job-1', status: 'processing' }),
      makeMockJob({ id: 'job-2', status: 'processing' }),
    ];

    // First call: fetch pending
    const fetchChain = chainableResolve({ data: pendingJobs, error: null });
    fetchChain.limit = vi.fn().mockResolvedValue({ data: pendingJobs, error: null });

    // Second call: update to processing
    const updateChain = chainableResolve({ data: claimedJobs, error: null });
    updateChain.select = vi.fn().mockResolvedValue({ data: claimedJobs, error: null });

    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      return callCount === 1 ? fetchChain : updateChain;
    });

    const result = await claimNextPendingJobs();
    expect(result).toHaveLength(2);
  });

  it('respects batch size parameter', async () => {
    const chain = chainableResolve({ data: [], error: null });
    chain.limit = vi.fn().mockResolvedValue({ data: [], error: null });
    mockFrom.mockReturnValue(chain);

    await claimNextPendingJobs(3);
    expect(chain.limit).toHaveBeenCalledWith(3);
  });
});

// ---------------------------------------------------------------------------
// markJobCompleted
// ---------------------------------------------------------------------------

describe('markJobCompleted', () => {
  it('updates job with completion data', async () => {
    const chain = chainableResolve({ data: null, error: null });
    // update().eq() resolves directly (no .single())
    chain.eq = vi.fn().mockResolvedValue({ data: null, error: null });
    mockFrom.mockReturnValue(chain);

    await markJobCompleted('job-001', {
      providerId: 'provider-1',
      audioUrl: 'https://storage/audio.mp3',
      audioDurationSeconds: 5.5,
    });

    expect(chain.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'completed',
        provider_id: 'provider-1',
        audio_url: 'https://storage/audio.mp3',
        audio_duration_seconds: 5.5,
      }),
    );
  });

  it('throws on database error', async () => {
    const chain = chainableResolve({ data: null, error: null });
    chain.eq = vi.fn().mockResolvedValue({ data: null, error: { message: 'DB error' } });
    mockFrom.mockReturnValue(chain);

    await expect(
      markJobCompleted('job-001', {
        providerId: 'p1',
        audioUrl: 'url',
        audioDurationSeconds: 1,
      }),
    ).rejects.toThrow('Failed to mark job completed');
  });
});

// ---------------------------------------------------------------------------
// markJobFailed
// ---------------------------------------------------------------------------

describe('markJobFailed', () => {
  it('updates job with failure data', async () => {
    const chain = chainableResolve({ data: null, error: null });
    chain.eq = vi.fn().mockResolvedValue({ data: null, error: null });
    mockFrom.mockReturnValue(chain);

    await markJobFailed('job-001', 'Provider timeout');

    expect(chain.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'failed',
        error_message: 'Provider timeout',
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// incrementJobAttempts
// ---------------------------------------------------------------------------

describe('incrementJobAttempts', () => {
  it('increments attempt counter', async () => {
    const readChain = chainableResolve({
      data: { attempts: 1 },
      error: null,
    });

    const writeChain = chainableResolve({ data: null, error: null });
    writeChain.eq = vi.fn().mockResolvedValue({ data: null, error: null });

    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      return callCount === 1 ? readChain : writeChain;
    });

    const newAttempts = await incrementJobAttempts('job-001');
    expect(newAttempts).toBe(2);
    expect(writeChain.update).toHaveBeenCalledWith({ attempts: 2 });
  });

  it('throws when job not found', async () => {
    const chain = chainableResolve({ data: null, error: { message: 'Not found' } });
    mockFrom.mockReturnValue(chain);

    await expect(incrementJobAttempts('nonexistent')).rejects.toThrow(
      'Failed to read job attempts',
    );
  });
});

// ---------------------------------------------------------------------------
// timeoutStalledJobs
// ---------------------------------------------------------------------------

describe('timeoutStalledJobs', () => {
  it('returns zeros when no stalled jobs', async () => {
    const chain = chainableResolve({ data: [], error: null });
    chain.lt = vi.fn().mockResolvedValue({ data: [], error: null });
    mockFrom.mockReturnValue(chain);

    const result = await timeoutStalledJobs();
    expect(result).toEqual({
      timedOut: 0,
      retriable: 0,
      failed: 0,
      refunded: 0,
    });
  });

  it('resets retriable jobs to pending', async () => {
    const stalledJob = makeMockJob({
      id: 'stalled-1',
      status: 'processing',
      attempts: 1,
      max_attempts: 3,
      started_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(), // 10 min ago
    });

    // Fetch stalled
    const fetchChain = chainableResolve({ data: null, error: null });
    fetchChain.lt = vi.fn().mockResolvedValue({ data: [stalledJob], error: null });

    // Reset to pending
    const resetChain = chainableResolve({ data: null, error: null });
    resetChain.eq = vi.fn().mockResolvedValue({ data: null, error: null });

    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      return callCount === 1 ? fetchChain : resetChain;
    });

    const result = await timeoutStalledJobs();
    expect(result.timedOut).toBe(1);
    expect(result.retriable).toBe(1);
    expect(result.failed).toBe(0);
  });

  it('fails and refunds jobs that exceeded max_attempts', async () => {
    const exhaustedJob = makeMockJob({
      id: 'exhausted-1',
      user_id: 'user-123',
      status: 'processing',
      attempts: 3,
      max_attempts: 3,
      tokens_charged: 50,
      idempotency_key: 'key-xyz',
      started_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
    });

    // Fetch stalled
    const fetchChain = chainableResolve({ data: null, error: null });
    fetchChain.lt = vi.fn().mockResolvedValue({ data: [exhaustedJob], error: null });

    // Mark failed
    const failChain = chainableResolve({ data: null, error: null });
    failChain.eq = vi.fn().mockResolvedValue({ data: null, error: null });

    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      return callCount === 1 ? fetchChain : failChain;
    });

    const result = await timeoutStalledJobs();
    expect(result.timedOut).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.refunded).toBe(1);
    expect(refundTokens).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-123',
        amount: 50,
        referenceId: 'exhausted-1',
        idempotencyKey: 'key-xyz-refund',
      }),
    );
  });

  it('throws on fetch error', async () => {
    const chain = chainableResolve({ data: null, error: null });
    chain.lt = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'DB connection failed' },
    });
    mockFrom.mockReturnValue(chain);

    await expect(timeoutStalledJobs()).rejects.toThrow('Failed to fetch stalled jobs');
  });
});
