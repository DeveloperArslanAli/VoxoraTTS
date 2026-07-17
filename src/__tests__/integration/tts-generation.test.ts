import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockRequireAuth,
  mockGenerate,
  mockStoreAudio,
  mockCalculateTokenCost,
  mockDeductTokens,
  mockCreateJob,
} = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
  mockGenerate: vi.fn(),
  mockStoreAudio: vi.fn(),
  mockCalculateTokenCost: vi.fn((text: string) => ({
    tokens: Math.ceil(text.length / 4),
    charCount: text.length,
  })),
  mockDeductTokens: vi.fn(),
  mockCreateJob: vi.fn(),
}));

vi.mock('@/lib/auth/api-guard', () => ({
  requireAuth: mockRequireAuth,
}));

vi.mock('@/lib/providers/bootstrap', () => ({
  bootstrapProviders: vi.fn(),
}));

vi.mock('@/lib/providers/registry', () => ({
  ProviderRegistry: {
    getInstance: vi.fn(() => ({})),
  },
}));

vi.mock('@/lib/providers/circuit-breaker-manager', () => ({
  CircuitBreakerManager: {
    getInstance: vi.fn(() => ({})),
  },
}));

vi.mock('@/lib/services/token-service', () => ({
  calculateTokenCost: mockCalculateTokenCost,
}));

vi.mock('@/lib/services/token-deduction', () => ({
  deductTokens: mockDeductTokens,
  withTokenDeduction: vi.fn(),
}));

vi.mock('@/lib/services/job-service', () => ({
  createJob: mockCreateJob,
}));

vi.mock('@/lib/services/audio-storage', () => ({
  storeAudio: mockStoreAudio,
}));

vi.mock('@/lib/services/provider-routing-snapshot-cache', () => ({
  getProviderRoutingSnapshotCached: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(),
}));

vi.mock('@/lib/orchestrator', () => {
  class MockTTSOrchestrator {
    constructor(..._args: unknown[]) {}

    generate = mockGenerate;
  }

  class MockPlanValidationError extends Error {
    constructor(message: string) {
      super(message);
      this.name = 'PlanValidationError';
    }
  }

  class MockNoProviderAvailableError extends Error {
    constructor(message: string) {
      super(message);
      this.name = 'NoProviderAvailableError';
    }
  }

  class MockInvalidInputError extends Error {
    constructor(message: string) {
      super(message);
      this.name = 'InvalidInputError';
    }
  }

  return {
    TTSOrchestrator: MockTTSOrchestrator,
    PlanValidationError: MockPlanValidationError,
    NoProviderAvailableError: MockNoProviderAvailableError,
    InvalidInputError: MockInvalidInputError,
  };
});

import { createAdminClient } from '@/lib/supabase/server';
import { NoProviderAvailableError } from '@/lib/orchestrator';
import { POST as generatePost } from '@/app/api/tts/generate/route';
import { createJsonRequest } from '@/test/integration/helpers';
import { setupIntegrationContext } from '@/test/integration/setup';

function createSubscriptionsQuery(data: Record<string, unknown> | null) {
  const maybeSingle = vi.fn().mockResolvedValue({ data, error: null });
  const secondEq = vi.fn(() => ({ maybeSingle }));

  return {
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        eq: secondEq,
      })),
    })),
  };
}

function createUsageLogsInsert(usageLogId = '00000000-0000-4000-8000-000000000301') {
  const single = vi.fn().mockResolvedValue({
    data: { id: usageLogId },
    error: null,
  });

  const select = vi.fn(() => ({ single }));
  const insert = vi.fn(() => ({ select }));

  return { insert, select, single };
}

function createAdminClientStub() {
  const usageLogs = createUsageLogsInsert();

  const subscriptionPayload = {
    id: '00000000-0000-4000-8000-000000000401',
    token_balance: 5000,
    plans: {
      provider_quality: 'standard',
      queue_priority: 'normal',
      features: { tts: true },
    },
  };

  return {
    usageLogs,
    client: {
      from: vi.fn((table: string) => {
        if (table === 'subscriptions') {
          return createSubscriptionsQuery(subscriptionPayload);
        }

        if (table === 'usage_logs') {
          return {
            insert: usageLogs.insert,
          };
        }

        throw new Error(`Unexpected table access: ${table}`);
      }),
    },
  };
}

describe('S6.02 tts generation integration suite', () => {
  let restoreEnv: () => void;
  let memberAuth: ReturnType<typeof setupIntegrationContext>['auth']['member'];

  beforeEach(() => {
    vi.clearAllMocks();

    const context = setupIntegrationContext();
    restoreEnv = context.restoreEnv;
    memberAuth = context.auth.member;

    mockRequireAuth.mockResolvedValue(memberAuth);

    const { client } = createAdminClientStub();
    vi.mocked(createAdminClient).mockResolvedValue(client as never);

    mockGenerate.mockResolvedValue({
      audio: Buffer.from('integration-audio'),
      format: 'mp3',
      durationSec: 2.4,
      sampleRate: 24000,
      tokensConsumed: 3,
      providerUsed: 'primary-provider',
      latencyMs: 140,
      mode: 'standard',
    });

    mockStoreAudio.mockResolvedValue({
      fileId: '00000000-0000-4000-8000-000000000501',
      path: 'audio/user/file.mp3',
      signedUrl: 'https://example.test/audio.mp3',
      expiresInSec: 3600,
    });

    mockDeductTokens.mockResolvedValue({
      success: true,
      newBalance: 4875,
      message: 'Tokens deducted successfully',
    });

    mockCreateJob.mockResolvedValue({
      id: '00000000-0000-4000-8000-000000000601',
      status: 'pending',
      priority: 0,
      tokens_charged: 125,
    });
  });

  afterEach(() => {
    restoreEnv();
  });

  it('generates sync audio, writes usage log, and stores output audio', async () => {
    const { usageLogs, client } = createAdminClientStub();
    vi.mocked(createAdminClient).mockResolvedValue(client as never);

    const response = await generatePost(
      createJsonRequest('/api/tts/generate', {
        method: 'POST',
        body: {
          text: 'Hello integration world',
          format: 'mp3',
        },
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.audio_file_id).toBe('00000000-0000-4000-8000-000000000501');
    expect(body.data.provider_used).toBe('primary-provider');
    expect(usageLogs.insert).toHaveBeenCalledTimes(1);
    expect(mockStoreAudio).toHaveBeenCalledTimes(1);
  });

  it('rejects payloads that exceed max text length', async () => {
    const response = await generatePost(
      createJsonRequest('/api/tts/generate', {
        method: 'POST',
        body: {
          text: 'x'.repeat(10001),
          format: 'mp3',
        },
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('maps insufficient balance failures to HTTP 402', async () => {
    const insufficient = new Error('Insufficient token balance');
    insufficient.name = 'InsufficientBalanceError';
    mockGenerate.mockRejectedValueOnce(insufficient);

    const response = await generatePost(
      createJsonRequest('/api/tts/generate', {
        method: 'POST',
        body: {
          text: 'Charge more tokens than balance',
        },
      }),
    );

    const body = await response.json();
    expect(response.status).toBe(402);
    expect(body.error.code).toBe('INSUFFICIENT_TOKENS');
  });

  it('returns backup provider when orchestrator fallback succeeds', async () => {
    mockGenerate.mockResolvedValueOnce({
      audio: Buffer.from('backup-audio'),
      format: 'mp3',
      durationSec: 2.6,
      sampleRate: 24000,
      tokensConsumed: 4,
      providerUsed: 'backup-provider',
      latencyMs: 180,
      mode: 'standard',
    });

    const response = await generatePost(
      createJsonRequest('/api/tts/generate', {
        method: 'POST',
        body: { text: 'Fallback provider integration check' },
      }),
    );

    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.data.provider_used).toBe('backup-provider');
  });

  it('returns 503 when no providers are available', async () => {
    mockGenerate.mockRejectedValueOnce(
      new NoProviderAvailableError('No providers are currently available.'),
    );

    const response = await generatePost(
      createJsonRequest('/api/tts/generate', {
        method: 'POST',
        body: { text: 'Service unavailable path' },
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('SERVICE_UNAVAILABLE');
  });

  it('creates async job records for long text requests', async () => {
    const response = await generatePost(
      createJsonRequest('/api/tts/generate', {
        method: 'POST',
        body: {
          text: 'a'.repeat(500),
          format: 'mp3',
        },
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(202);
    expect(body.success).toBe(true);
    expect(body.data.async).toBe(true);
    expect(body.data.job_id).toBe('00000000-0000-4000-8000-000000000601');
    expect(mockDeductTokens).toHaveBeenCalledTimes(1);
    expect(mockCreateJob).toHaveBeenCalledTimes(1);
    expect(mockGenerate).not.toHaveBeenCalled();
  });
});
