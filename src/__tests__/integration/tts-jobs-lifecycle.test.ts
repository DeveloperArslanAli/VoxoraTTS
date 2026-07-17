import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockRequireAuth, mockCreateJob, mockGetJobForUser } = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
  mockCreateJob: vi.fn(),
  mockGetJobForUser: vi.fn(),
}));

vi.mock('@/lib/auth/api-guard', () => ({
  requireAuth: mockRequireAuth,
}));

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(),
}));

vi.mock('@/lib/services/token-service', () => ({
  calculateTokenCost: vi.fn((text: string) => ({
    tokens: Math.ceil(text.length / 4),
    charCount: text.length,
  })),
}));

vi.mock('@/lib/services/token-deduction', () => ({
  deductTokens: vi.fn().mockResolvedValue({ success: true, newBalance: 5000, message: 'ok' }),
}));

vi.mock('@/lib/utils/idempotency', () => ({
  ttsIdempotencyKey: vi.fn().mockReturnValue('integration-idempotency-key'),
}));

vi.mock('@/lib/services/job-service', () => ({
  createJob: mockCreateJob,
  getJobForUser: mockGetJobForUser,
}));

import { createAdminClient } from '@/lib/supabase/server';
import { POST as submitJob } from '@/app/api/tts/jobs/route';
import { GET as getJobStatus } from '@/app/api/tts/jobs/[id]/route';
import { createJsonRequest } from '@/test/integration/helpers';
import { setupIntegrationContext } from '@/test/integration/setup';

function createSubscriptionLookup(features: Record<string, unknown> = { tts: true }) {
  const maybeSingle = vi.fn().mockResolvedValue({
    data: {
      id: 'sub-integration',
      token_balance: 5000,
      plans: {
        queue_priority: 'normal',
        provider_quality: 'standard',
        features,
      },
    },
    error: null,
  });

  return {
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle,
        })),
      })),
    })),
  };
}

describe('S6.02 TTS job lifecycle integration suite', () => {
  let restoreEnv: () => void;
  let memberAuth: ReturnType<typeof setupIntegrationContext>['auth']['member'];

  beforeEach(() => {
    vi.clearAllMocks();

    const context = setupIntegrationContext();
    restoreEnv = context.restoreEnv;
    memberAuth = context.auth.member;

    mockRequireAuth.mockResolvedValue(memberAuth);

    vi.mocked(createAdminClient).mockResolvedValue({
      from: vi.fn(() => createSubscriptionLookup()),
    } as never);

    mockCreateJob.mockResolvedValue({
      id: 'job-001',
      status: 'pending',
      priority: 0,
      tokens_charged: 25,
      created_at: '2026-04-18T00:00:00.000Z',
    });
  });

  afterEach(() => {
    restoreEnv();
  });

  it('submits a pending job and returns 202 with tracking metadata', async () => {
    const response = await submitJob(
      createJsonRequest('/api/tts/jobs', {
        method: 'POST',
        body: {
          text: 'This request should create a pending integration job.',
          format: 'mp3',
        },
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(202);
    expect(body.success).toBe(true);
    expect(body.data.job_id).toBe('job-001');
    expect(body.data.status).toBe('pending');
    expect(mockCreateJob).toHaveBeenCalledTimes(1);
  });

  it('tracks lifecycle transitions from pending to processing to completed', async () => {
    mockGetJobForUser
      .mockResolvedValueOnce({
        id: 'job-001',
        status: 'pending',
        priority: 0,
        input_chars: 120,
        tokens_charged: 30,
        attempts: 0,
        max_attempts: 3,
        created_at: '2026-04-18T00:00:00.000Z',
        updated_at: '2026-04-18T00:00:00.000Z',
      })
      .mockResolvedValueOnce({
        id: 'job-001',
        status: 'processing',
        priority: 0,
        input_chars: 120,
        tokens_charged: 30,
        attempts: 1,
        max_attempts: 3,
        started_at: '2026-04-18T00:00:05.000Z',
        created_at: '2026-04-18T00:00:00.000Z',
        updated_at: '2026-04-18T00:00:06.000Z',
      })
      .mockResolvedValueOnce({
        id: 'job-001',
        status: 'completed',
        priority: 0,
        input_chars: 120,
        tokens_charged: 30,
        attempts: 1,
        max_attempts: 3,
        audio_url: 'https://example.test/audio/job-001.mp3',
        audio_duration_seconds: 4.2,
        provider_id: 'provider-1',
        completed_at: '2026-04-18T00:00:09.000Z',
        created_at: '2026-04-18T00:00:00.000Z',
        updated_at: '2026-04-18T00:00:09.000Z',
      });

    const pendingResponse = await getJobStatus(
      new Request('http://localhost/api/tts/jobs/job-001'),
      {
        params: Promise.resolve({ id: 'job-001' }),
      },
    );
    const pendingBody = await pendingResponse.json();
    expect(pendingResponse.status).toBe(200);
    expect(pendingBody.data.status).toBe('pending');

    const processingResponse = await getJobStatus(
      new Request('http://localhost/api/tts/jobs/job-001'),
      {
        params: Promise.resolve({ id: 'job-001' }),
      },
    );
    const processingBody = await processingResponse.json();
    expect(processingResponse.status).toBe(200);
    expect(processingBody.data.status).toBe('processing');
    expect(processingBody.data.started_at).toBeDefined();

    const completedResponse = await getJobStatus(
      new Request('http://localhost/api/tts/jobs/job-001'),
      {
        params: Promise.resolve({ id: 'job-001' }),
      },
    );
    const completedBody = await completedResponse.json();
    expect(completedResponse.status).toBe(200);
    expect(completedBody.data.status).toBe('completed');
    expect(completedBody.data.audio_url).toContain('job-001.mp3');
  });

  it('returns actionable failure payload with safe error messaging', async () => {
    mockGetJobForUser.mockResolvedValue({
      id: 'job-002',
      status: 'failed',
      priority: 0,
      input_chars: 500,
      tokens_charged: 125,
      attempts: 3,
      max_attempts: 3,
      error_message: 'Provider timeout after retries. Please retry shortly.',
      completed_at: '2026-04-18T00:05:00.000Z',
      created_at: '2026-04-18T00:00:00.000Z',
      updated_at: '2026-04-18T00:05:00.000Z',
    });

    const response = await getJobStatus(new Request('http://localhost/api/tts/jobs/job-002'), {
      params: Promise.resolve({ id: 'job-002' }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.status).toBe('failed');
    expect(body.data.error_message).toContain('retry');
  });

  it('enforces plan feature restrictions before queue submission', async () => {
    vi.mocked(createAdminClient).mockResolvedValue({
      from: vi.fn(() => createSubscriptionLookup({ tts: false })),
    } as never);

    const response = await submitJob(
      createJsonRequest('/api/tts/jobs', {
        method: 'POST',
        body: {
          text: 'Attempt queue submit on restricted plan',
        },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('PLAN_RESTRICTION');
  });
});
