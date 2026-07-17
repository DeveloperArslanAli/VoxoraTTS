/**
 * Job Queue Stress & Integration Tests
 *
 * Tests the async TTS job system under concurrent and edge-case scenarios:
 *   - Multiple concurrent job submissions
 *   - Priority ordering (Premium before Basic)
 *   - Timeout recovery (processing > JOB_TIMEOUT_MS)
 *   - Retry logic (max JOB_MAX_ATTEMPTS then fail + refund)
 *   - No duplicate processing via atomic claim
 *
 * Uses vitest mocks for Supabase — no real DB calls.
 *
 * Sprint: S2.11 — Phase 2 Integration & QA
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
  claimNextPendingJobs,
  markJobCompleted,
  markJobFailed,
  incrementJobAttempts,
  timeoutStalledJobs,
} from '@/lib/services/job-service';
import { refundTokens } from '@/lib/services/token-deduction';
import {
  JOB_BATCH_SIZE,
  JOB_MAX_ATTEMPTS,
  JOB_PRIORITY_PREMIUM,
  JOB_PRIORITY_BASIC,
} from '@/config/constants';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeMockJob(overrides: Record<string, unknown> = {}) {
  return {
    id: `job-${Math.random().toString(36).slice(2, 8)}`,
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
    idempotency_key: `key-${Math.random().toString(36).slice(2, 8)}`,
    provider_id: null,
    audio_url: null,
    audio_duration_seconds: null,
    error_message: null,
    attempts: 0,
    max_attempts: JOB_MAX_ATTEMPTS,
    started_at: null,
    completed_at: null,
    created_at: '2025-01-01T00:00:00Z',
    updated_at: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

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
// Concurrent job submissions
// ---------------------------------------------------------------------------

describe('Concurrent job submissions', () => {
  it('creates 10 jobs concurrently without errors', async () => {
    const createdJobs: Array<Record<string, unknown>> = [];

    mockFrom.mockImplementation(() => {
      const job = makeMockJob({ id: `job-${createdJobs.length + 1}` });
      createdJobs.push(job);
      return chainableResolve({ data: job, error: null });
    });

    const submissions = Array.from({ length: 10 }, (_, i) =>
      createJob({
        userId: `user-${i + 1}`,
        subscriptionId: 'sub-456',
        inputText: `Concurrent text ${i + 1}`,
        inputChars: 20,
        tokensCharged: 5,
        idempotencyKey: `idem-${i + 1}`,
      }),
    );

    const results = await Promise.all(submissions);

    expect(results).toHaveLength(10);
    // All should have unique IDs
    const ids = results.map((r) => r.id);
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(10);
  });

  it('each concurrent submission calls the database independently', async () => {
    let callCount = 0;

    mockFrom.mockImplementation(() => {
      callCount++;
      const job = makeMockJob({ id: `job-${callCount}` });
      return chainableResolve({ data: job, error: null });
    });

    await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        createJob({
          userId: 'user-123',
          subscriptionId: 'sub-456',
          inputText: `Text ${i}`,
          inputChars: 6,
          tokensCharged: 2,
          idempotencyKey: `key-${i}`,
        }),
      ),
    );

    // Each job creation calls mockFrom at least once
    expect(mockFrom.mock.calls.length).toBeGreaterThanOrEqual(5);
  });

  it('handles partial failures gracefully (some succeed, some fail)', async () => {
    let callCount = 0;

    mockFrom.mockImplementation(() => {
      callCount++;
      // Every 3rd job fails
      if (callCount % 3 === 0) {
        return chainableResolve({
          data: null,
          error: { message: 'Unique constraint violation' },
        });
      }
      const job = makeMockJob({ id: `job-${callCount}` });
      return chainableResolve({ data: job, error: null });
    });

    const results = await Promise.allSettled(
      Array.from({ length: 9 }, (_, i) =>
        createJob({
          userId: 'user-123',
          subscriptionId: 'sub-456',
          inputText: `Text ${i}`,
          inputChars: 6,
          tokensCharged: 2,
          idempotencyKey: `key-${i}`,
        }),
      ),
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled.length).toBe(6); // 9 total - every 3rd fails = 6 succeed
    expect(rejected.length).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// Priority ordering
// ---------------------------------------------------------------------------

describe('Priority ordering', () => {
  it('claims premium jobs (priority=10) before basic jobs (priority=0)', async () => {
    // Create a list of pending jobs sorted by priority DESC, created_at ASC
    const premiumJob = makeMockJob({
      id: 'premium-1',
      priority: JOB_PRIORITY_PREMIUM,
      user_id: 'premium-user',
    });
    const basicJob = makeMockJob({
      id: 'basic-1',
      priority: JOB_PRIORITY_BASIC,
      user_id: 'basic-user',
    });

    // First call: fetch pending (returns both, premium first due to sort)
    const fetchChain = chainableResolve({ data: null, error: null });
    fetchChain.limit = vi.fn().mockResolvedValue({
      data: [{ id: 'premium-1' }, { id: 'basic-1' }],
      error: null,
    });

    // Second call: atomic update to processing
    const claimedJobs = [
      { ...premiumJob, status: 'processing' },
      { ...basicJob, status: 'processing' },
    ];
    const updateChain = chainableResolve({ data: null, error: null });
    updateChain.select = vi.fn().mockResolvedValue({ data: claimedJobs, error: null });

    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      return callCount === 1 ? fetchChain : updateChain;
    });

    const result = await claimNextPendingJobs();

    expect(result).toHaveLength(2);
    // The fetch should have used ORDER BY priority DESC
    expect(fetchChain.order).toHaveBeenCalledWith('priority', { ascending: false });
  });

  it('uses default JOB_BATCH_SIZE when no size specified', async () => {
    const chain = chainableResolve({ data: [], error: null });
    chain.limit = vi.fn().mockResolvedValue({ data: [], error: null });
    mockFrom.mockReturnValue(chain);

    await claimNextPendingJobs();

    expect(chain.limit).toHaveBeenCalledWith(JOB_BATCH_SIZE);
  });

  it('respects custom batch size', async () => {
    const chain = chainableResolve({ data: [], error: null });
    chain.limit = vi.fn().mockResolvedValue({ data: [], error: null });
    mockFrom.mockReturnValue(chain);

    await claimNextPendingJobs(3);

    expect(chain.limit).toHaveBeenCalledWith(3);
  });

  it('premium priority constant is greater than basic', () => {
    expect(JOB_PRIORITY_PREMIUM).toBeGreaterThan(JOB_PRIORITY_BASIC);
    expect(JOB_PRIORITY_PREMIUM).toBe(10);
    expect(JOB_PRIORITY_BASIC).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// No duplicate processing (atomic claim)
// ---------------------------------------------------------------------------

describe('No duplicate processing', () => {
  it('claim uses double-check status guard (.eq("status", "pending"))', async () => {
    const pendingJobs = [{ id: 'job-1' }];

    const fetchChain = chainableResolve({ data: null, error: null });
    fetchChain.limit = vi.fn().mockResolvedValue({ data: pendingJobs, error: null });

    const updateChain = chainableResolve({ data: null, error: null });
    updateChain.select = vi.fn().mockResolvedValue({
      data: [makeMockJob({ id: 'job-1', status: 'processing' })],
      error: null,
    });

    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      return callCount === 1 ? fetchChain : updateChain;
    });

    await claimNextPendingJobs();

    // Verify the update chain includes the concurrency guard
    expect(updateChain.eq).toHaveBeenCalledWith('status', 'pending');
    expect(updateChain.in).toHaveBeenCalledWith('id', ['job-1']);
  });

  it('returns empty array when concurrent claim race loses', async () => {
    const pendingJobs = [{ id: 'job-1' }];

    const fetchChain = chainableResolve({ data: null, error: null });
    fetchChain.limit = vi.fn().mockResolvedValue({ data: pendingJobs, error: null });

    // Update returns empty (another worker already claimed the job)
    const updateChain = chainableResolve({ data: null, error: null });
    updateChain.select = vi.fn().mockResolvedValue({ data: [], error: null });

    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      return callCount === 1 ? fetchChain : updateChain;
    });

    const result = await claimNextPendingJobs();
    expect(result).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Timeout recovery
// ---------------------------------------------------------------------------

describe('Timeout recovery', () => {
  it('resets jobs that timed out but have remaining attempts to pending', async () => {
    const stalledJob = makeMockJob({
      id: 'stalled-1',
      status: 'processing',
      attempts: 1,
      max_attempts: JOB_MAX_ATTEMPTS,
      started_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(), // 10 min ago
    });

    const fetchChain = chainableResolve({ data: null, error: null });
    fetchChain.lt = vi.fn().mockResolvedValue({ data: [stalledJob], error: null });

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
    expect(result.refunded).toBe(0);
  });

  it('does not timeout jobs still within timeout window', async () => {
    const fetchChain = chainableResolve({ data: null, error: null });
    fetchChain.lt = vi.fn().mockResolvedValue({ data: [], error: null });
    mockFrom.mockReturnValue(fetchChain);

    const result = await timeoutStalledJobs();

    expect(result.timedOut).toBe(0);
    expect(result.retriable).toBe(0);
  });

  it('handles multiple stalled jobs simultaneously', async () => {
    const stalledJobs = Array.from({ length: 5 }, (_, i) =>
      makeMockJob({
        id: `stalled-${i + 1}`,
        status: 'processing',
        attempts: 1,
        max_attempts: JOB_MAX_ATTEMPTS,
        started_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      }),
    );

    const fetchChain = chainableResolve({ data: null, error: null });
    fetchChain.lt = vi.fn().mockResolvedValue({ data: stalledJobs, error: null });

    // Each stalled job needs a reset chain
    const resetChains = stalledJobs.map(() => {
      const chain = chainableResolve({ data: null, error: null });
      chain.eq = vi.fn().mockResolvedValue({ data: null, error: null });
      return chain;
    });

    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      if (callCount === 1) return fetchChain;
      return resetChains[callCount - 2] ?? resetChains[0]!;
    });

    const result = await timeoutStalledJobs();

    expect(result.timedOut).toBe(5);
    expect(result.retriable).toBe(5);
  });
});

// ---------------------------------------------------------------------------
// Retry logic (max attempts → fail + refund)
// ---------------------------------------------------------------------------

describe('Retry logic', () => {
  it('fails and refunds job that exceeded max attempts', async () => {
    const exhaustedJob = makeMockJob({
      id: 'exhausted-1',
      user_id: 'user-123',
      status: 'processing',
      attempts: JOB_MAX_ATTEMPTS,
      max_attempts: JOB_MAX_ATTEMPTS,
      tokens_charged: 50,
      idempotency_key: 'key-exhaust',
      started_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
    });

    const fetchChain = chainableResolve({ data: null, error: null });
    fetchChain.lt = vi.fn().mockResolvedValue({ data: [exhaustedJob], error: null });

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
    expect(result.retriable).toBe(0);

    // Verify refundTokens was called with correct params
    expect(refundTokens).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-123',
        amount: 50,
        referenceId: 'exhausted-1',
        idempotencyKey: 'key-exhaust-refund',
      }),
    );
  });

  it('JOB_MAX_ATTEMPTS constant equals 3', () => {
    expect(JOB_MAX_ATTEMPTS).toBe(3);
  });

  it('increments attempt counter correctly', async () => {
    const readChain = chainableResolve({ data: { attempts: 0 }, error: null });
    const writeChain = chainableResolve({ data: null, error: null });
    writeChain.eq = vi.fn().mockResolvedValue({ data: null, error: null });

    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      return callCount === 1 ? readChain : writeChain;
    });

    const newAttempts = await incrementJobAttempts('job-001');
    expect(newAttempts).toBe(1);
    expect(writeChain.update).toHaveBeenCalledWith({ attempts: 1 });
  });

  it('increments from 2 to 3 (reaching max)', async () => {
    const readChain = chainableResolve({ data: { attempts: 2 }, error: null });
    const writeChain = chainableResolve({ data: null, error: null });
    writeChain.eq = vi.fn().mockResolvedValue({ data: null, error: null });

    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      return callCount === 1 ? readChain : writeChain;
    });

    const newAttempts = await incrementJobAttempts('job-001');
    expect(newAttempts).toBe(3);
  });

  it('refund failure does not block other job processing', async () => {
    const exhausted1 = makeMockJob({
      id: 'exhaust-1',
      user_id: 'user-1',
      status: 'processing',
      attempts: JOB_MAX_ATTEMPTS,
      max_attempts: JOB_MAX_ATTEMPTS,
      tokens_charged: 30,
      idempotency_key: 'key-1',
      started_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
    });

    const retriable = makeMockJob({
      id: 'retry-1',
      user_id: 'user-2',
      status: 'processing',
      attempts: 1,
      max_attempts: JOB_MAX_ATTEMPTS,
      tokens_charged: 20,
      started_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
    });

    const fetchChain = chainableResolve({ data: null, error: null });
    fetchChain.lt = vi.fn().mockResolvedValue({
      data: [exhausted1, retriable],
      error: null,
    });

    const updateChain = chainableResolve({ data: null, error: null });
    updateChain.eq = vi.fn().mockResolvedValue({ data: null, error: null });

    let callCount = 0;
    mockFrom.mockImplementation(() => {
      callCount++;
      return callCount === 1 ? fetchChain : updateChain;
    });

    // Make refund fail for the first job
    (refundTokens as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('Refund DB error'));

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const result = await timeoutStalledJobs();

    // Even though refund failed, the job was still processed
    expect(result.timedOut).toBe(2);
    expect(result.failed).toBe(1);
    expect(result.refunded).toBe(0); // Refund failed
    expect(result.retriable).toBe(1);

    consoleSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// Job completion flow
// ---------------------------------------------------------------------------

describe('Job completion flow', () => {
  it('markJobCompleted sets correct fields', async () => {
    const chain = chainableResolve({ data: null, error: null });
    chain.eq = vi.fn().mockResolvedValue({ data: null, error: null });
    mockFrom.mockReturnValue(chain);

    await markJobCompleted('job-001', {
      providerId: 'openai-tts',
      audioUrl: 'https://storage/audio/user-123/audio.mp3',
      audioDurationSeconds: 5.5,
    });

    expect(chain.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'completed',
        provider_id: 'openai-tts',
        audio_url: 'https://storage/audio/user-123/audio.mp3',
        audio_duration_seconds: 5.5,
      }),
    );
  });

  it('markJobFailed sets error message', async () => {
    const chain = chainableResolve({ data: null, error: null });
    chain.eq = vi.fn().mockResolvedValue({ data: null, error: null });
    mockFrom.mockReturnValue(chain);

    await markJobFailed('job-001', 'All providers timed out');

    expect(chain.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'failed',
        error_message: 'All providers timed out',
      }),
    );
  });

  it('throws on database error during completion', async () => {
    const chain = chainableResolve({ data: null, error: null });
    chain.eq = vi.fn().mockResolvedValue({ data: null, error: { message: 'DB unavailable' } });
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
// Batch size configuration
// ---------------------------------------------------------------------------

describe('Batch size', () => {
  it('JOB_BATCH_SIZE constant equals 5', () => {
    expect(JOB_BATCH_SIZE).toBe(5);
  });

  it('claimNextPendingJobs limits to batch size', async () => {
    const chain = chainableResolve({ data: [], error: null });
    chain.limit = vi.fn().mockResolvedValue({ data: [], error: null });
    mockFrom.mockReturnValue(chain);

    await claimNextPendingJobs(10);
    expect(chain.limit).toHaveBeenCalledWith(10);

    callReset();

    mockFrom.mockReturnValue(chain);
    await claimNextPendingJobs(1);
    expect(chain.limit).toHaveBeenCalledWith(1);
  });
});

function callReset() {
  vi.clearAllMocks();
}
