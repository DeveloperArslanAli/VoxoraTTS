/**
 * Provider Failover Integration Tests
 *
 * Tests the full failover pipeline through the TTSOrchestrator:
 *   - Primary fails → backup receives request
 *   - Both fail → token auto-refund via withTokenDeduction
 *   - Circuit breaker opens after threshold failures
 *   - Cooldown → half-open probe attempt
 *   - Fallback event logged correctly
 *
 * All external deps are injected as vi.fn() mocks — no real network or DB.
 *
 * Sprint: S2.11 — Phase 2 Integration & QA
 */

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

import { ProviderRegistry } from '@/lib/providers/registry';
import { CircuitBreakerManager } from '@/lib/providers/circuit-breaker-manager';
import { TTSOrchestrator, NoProviderAvailableError } from '@/lib/orchestrator';
import type {
  OrchestratorDeps,
  SubscriptionInfo,
  UsageLogEntry,
  FallbackEvent,
} from '@/lib/orchestrator';
import type { GenerationRequest } from '@/lib/orchestrator';
import type {
  ITTSProvider,
  ProviderCapabilities,
  TTSRequest,
  TTSResponse,
  CloneRequest,
  CloneResponse,
  StyleRequest,
  HealthCheckResult,
  CostEstimateRequest,
  CostEstimate,
} from '@/lib/providers/types';

// ---------------------------------------------------------------------------
// Helpers — same pattern as tts-orchestrator.test.ts
// ---------------------------------------------------------------------------

const defaultCaps: ProviderCapabilities = {
  tts: true,
  voiceCloning: false,
  styleSynthesis: false,
  supportedFormats: ['mp3', 'wav'],
  maxCharacters: 5000,
  estimatedLatencyMs: 200,
};

function makeProvider(
  slug = 'test-provider',
  caps: Partial<ProviderCapabilities> = {},
): ITTSProvider {
  return {
    slug,
    name: `Test Provider (${slug})`,
    capabilities: { ...defaultCaps, ...caps },
    generateSpeech: vi.fn(
      async (_req: TTSRequest): Promise<TTSResponse> => ({
        audio: Buffer.from('fake-audio-data'),
        format: 'mp3',
        durationSec: 2.5,
        sampleRate: 24000,
        metadata: { model: 'test-v1' },
      }),
    ),
    cloneVoice: vi.fn(async (_req: CloneRequest): Promise<CloneResponse> => {
      throw new Error('Not supported');
    }),
    generateWithStyle: vi.fn(async (_req: StyleRequest): Promise<TTSResponse> => {
      throw new Error('Not supported');
    }),
    healthCheck: vi.fn(
      async (): Promise<HealthCheckResult> => ({
        healthy: true,
        latencyMs: 50,
      }),
    ),
    estimateCost: vi.fn(
      async (_req: CostEstimateRequest): Promise<CostEstimate> => ({
        estimatedTokens: 10,
        breakdown: {},
      }),
    ),
  };
}

function makeSubscription(overrides: Partial<SubscriptionInfo> = {}): SubscriptionInfo {
  return {
    id: 'sub-001',
    provider_quality: 'standard',
    features: { tts: true, clone: false, style: false },
    token_balance: 1000,
    ...overrides,
  };
}

function makeDeps(overrides: Partial<OrchestratorDeps> = {}): OrchestratorDeps {
  return {
    getSubscription: vi.fn(async () => makeSubscription()),
    calculateTokenCost: vi.fn(() => ({
      tokens: 5,
      characterCount: 20,
      isValid: true,
      validationError: null,
    })),
    withTokenDeduction: vi.fn(async (_params, processFn) =>
      processFn({ success: true, newBalance: 995, message: 'ok' }),
    ),
    ttsIdempotencyKey: vi.fn(() => 'idem-key-123'),
    logUsage: vi.fn(async () => {}),
    ...overrides,
  };
}

function makeRequest(overrides: Partial<GenerationRequest> = {}): GenerationRequest {
  return {
    userId: 'user-abc',
    text: 'Hello world test',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Provider failover integration', () => {
  let registry: ProviderRegistry;

  beforeEach(() => {
    ProviderRegistry.resetInstance();
    CircuitBreakerManager.resetInstance();
    registry = ProviderRegistry.getInstance();
  });

  afterEach(() => {
    ProviderRegistry.resetInstance();
    CircuitBreakerManager.resetInstance();
  });

  // =========================================================================
  // Primary fails → backup receives request
  // =========================================================================

  describe('primary failure → backup takeover', () => {
    it('routes to backup when primary fails', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);

      const primary = makeProvider('openai-tts');
      (primary.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('OpenAI API 503'),
      );

      const backup = makeProvider('elevenlabs-tts');
      registry.register(primary);
      registry.register(backup);

      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps);
      const result = await orchestrator.generate(makeRequest());

      expect(result.providerUsed).toBe('elevenlabs-tts');
      expect(result.audio).toBeInstanceOf(Buffer);
      expect(result.fallbackFrom).toBe('openai-tts');
      expect(result.fallbackReason).toBe('OpenAI API 503');

      consoleWarn.mockRestore();
      randomSpy.mockRestore();
    });

    it('backup receives the same TTS request as primary would have', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);

      const primary = makeProvider('openai-tts');
      (primary.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Primary down'),
      );

      const backup = makeProvider('elevenlabs-tts');
      registry.register(primary);
      registry.register(backup);

      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps);
      await orchestrator.generate(makeRequest({ format: 'wav' }));

      // Verify backup was called with the same text and format
      const backupCall = (backup.generateSpeech as ReturnType<typeof vi.fn>).mock
        .calls[0]![0] as TTSRequest;
      expect(backupCall.text).toBe('Hello world test');
      expect(backupCall.format).toBe('wav');
      expect(backupCall.qualityTier).toBe('standard');

      consoleWarn.mockRestore();
      randomSpy.mockRestore();
    });

    it('primary is not called when its circuit is open', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);

      const primary = makeProvider('openai-tts');
      const backup = makeProvider('elevenlabs-tts');
      registry.register(primary);
      registry.register(backup);

      const cbManager = CircuitBreakerManager.getInstance();
      cbManager.forceState('openai-tts', 'open');

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps, cbManager);
      const result = await orchestrator.generate(makeRequest());

      expect(result.providerUsed).toBe('elevenlabs-tts');
      expect(primary.generateSpeech).not.toHaveBeenCalled();
      expect(backup.generateSpeech).toHaveBeenCalledOnce();

      randomSpy.mockRestore();
    });
  });

  // =========================================================================
  // Both providers fail → token refund
  // =========================================================================

  describe('all providers fail → token refund', () => {
    it('re-throws last error when all providers fail', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);

      const primary = makeProvider('openai-tts');
      (primary.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Primary API down'),
      );

      const backup = makeProvider('elevenlabs-tts');
      (backup.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Backup API down'),
      );

      registry.register(primary);
      registry.register(backup);

      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest())).rejects.toThrow('Backup API down');

      consoleWarn.mockRestore();
      randomSpy.mockRestore();
    });

    it('withTokenDeduction auto-refunds when all providers fail', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);

      const primary = makeProvider('openai-tts');
      (primary.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Fail 1'));

      const backup = makeProvider('elevenlabs-tts');
      (backup.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Fail 2'));

      registry.register(primary);
      registry.register(backup);

      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      // Track the withTokenDeduction calls to verify refund path
      let processFnThrewError = false;
      const deps = makeDeps({
        withTokenDeduction: vi.fn(async (params, processFn) => {
          try {
            return await processFn({ success: true, newBalance: 995, message: 'ok' });
          } catch (err) {
            processFnThrewError = true;
            throw err; // Re-throw — withTokenDeduction would refund here
          }
        }),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest())).rejects.toThrow();

      // The processFn inside withTokenDeduction should have thrown
      expect(processFnThrewError).toBe(true);
      // Verify withTokenDeduction was called with correct token amount
      expect(deps.withTokenDeduction).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 5, userId: 'user-abc' }),
        expect.any(Function),
      );

      consoleWarn.mockRestore();
      randomSpy.mockRestore();
    });

    it('logs failed usage entry when all providers fail', async () => {
      const primary = makeProvider('openai-tts');
      (primary.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Server error'),
      );
      registry.register(primary);

      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest())).rejects.toThrow();

      await vi.waitFor(() => {
        expect(deps.logUsage).toHaveBeenCalledOnce();
      });

      const entry = (deps.logUsage as ReturnType<typeof vi.fn>).mock.calls[0]![0] as UsageLogEntry;
      expect(entry.status).toBe('failed');
      expect(entry.tokens_consumed).toBe(0);
      expect(entry.error_message).toBe('Server error');

      consoleWarn.mockRestore();
    });
  });

  // =========================================================================
  // Circuit breaker opens after threshold failures
  // =========================================================================

  describe('circuit breaker → opens after failures', () => {
    it('circuit opens after failureThreshold failures', async () => {
      const cbManager = CircuitBreakerManager.getInstance({
        defaults: {
          failureThreshold: 3,
          cooldownSec: 60,
          halfOpenMaxRequests: 1,
          timeoutMs: 5000,
        },
      });

      // Fail 3 times to trip the breaker
      for (let i = 0; i < 3; i++) {
        await cbManager
          .execute('openai-tts', async () => {
            throw new Error(`Failure ${i + 1}`);
          })
          .catch(() => {});
      }

      expect(cbManager.getState('openai-tts')).toBe('open');
      expect(cbManager.canExecute('openai-tts')).toBe(false);
    });

    it('breaker stays closed below threshold', async () => {
      const cbManager = CircuitBreakerManager.getInstance({
        defaults: {
          failureThreshold: 5,
          cooldownSec: 60,
          halfOpenMaxRequests: 1,
          timeoutMs: 5000,
        },
      });

      // Fail 4 times (below threshold of 5)
      for (let i = 0; i < 4; i++) {
        await cbManager
          .execute('openai-tts', async () => {
            throw new Error('fail');
          })
          .catch(() => {});
      }

      expect(cbManager.getState('openai-tts')).toBe('closed');
      expect(cbManager.canExecute('openai-tts')).toBe(true);
    });

    it('successful calls between failures reset the failure count', async () => {
      const cbManager = CircuitBreakerManager.getInstance({
        defaults: {
          failureThreshold: 3,
          cooldownSec: 60,
          halfOpenMaxRequests: 1,
          timeoutMs: 5000,
        },
      });

      // 2 failures
      for (let i = 0; i < 2; i++) {
        await cbManager
          .execute('openai-tts', async () => {
            throw new Error('fail');
          })
          .catch(() => {});
      }

      // 1 success resets the count
      await cbManager.execute('openai-tts', async () => 'ok');

      // 2 more failures — should NOT trip (reset happened)
      for (let i = 0; i < 2; i++) {
        await cbManager
          .execute('openai-tts', async () => {
            throw new Error('fail');
          })
          .catch(() => {});
      }

      expect(cbManager.getState('openai-tts')).toBe('closed');
    });
  });

  // =========================================================================
  // Half-open recovery (cooldown → probe)
  // =========================================================================

  describe('circuit half-open → recovery', () => {
    it('half-open allows a probe request to pass through', async () => {
      const cbManager = CircuitBreakerManager.getInstance();
      cbManager.forceState('openai-tts', 'half_open');

      expect(cbManager.canExecute('openai-tts')).toBe(true);

      // Execute a successful call in half-open state
      const result = await cbManager.execute('openai-tts', async () => 'recovered');
      expect(result).toBe('recovered');
    });

    it('transitions from half_open → closed on success (via forceState)', () => {
      const cbManager = CircuitBreakerManager.getInstance();
      cbManager.forceState('openai-tts', 'half_open');

      // Simulate a successful probe
      cbManager.recordSuccess('openai-tts');

      expect(cbManager.getState('openai-tts')).toBe('closed');
    });

    it('open circuit prevents routing through orchestrator', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);

      const primary = makeProvider('openai-tts');
      const backup = makeProvider('elevenlabs-tts');
      registry.register(primary);
      registry.register(backup);

      const cbManager = CircuitBreakerManager.getInstance();
      cbManager.forceState('openai-tts', 'open');

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps, cbManager);

      const result = await orchestrator.generate(makeRequest());

      // Primary skipped due to open circuit
      expect(primary.generateSpeech).not.toHaveBeenCalled();
      expect(result.providerUsed).toBe('elevenlabs-tts');

      randomSpy.mockRestore();
    });

    it('throws NoProviderAvailableError when all circuits are open', async () => {
      const primary = makeProvider('openai-tts');
      const backup = makeProvider('elevenlabs-tts');
      registry.register(primary);
      registry.register(backup);

      const cbManager = CircuitBreakerManager.getInstance();
      cbManager.forceState('openai-tts', 'open');
      cbManager.forceState('elevenlabs-tts', 'open');

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps, cbManager);

      await expect(orchestrator.generate(makeRequest())).rejects.toThrow(NoProviderAvailableError);
    });
  });

  // =========================================================================
  // Fallback event logging
  // =========================================================================

  describe('fallback event logging', () => {
    it('logs fallback event with correct from/to/reason', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);

      const primary = makeProvider('openai-tts');
      (primary.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Rate limited by OpenAI'),
      );

      const backup = makeProvider('elevenlabs-tts');
      registry.register(primary);
      registry.register(backup);

      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const logFallbackEvent: OrchestratorDeps['logFallbackEvent'] = vi.fn(async () => {});

      const deps = makeDeps({ logFallbackEvent });
      const orchestrator = new TTSOrchestrator(registry, deps);
      await orchestrator.generate(makeRequest());

      await vi.waitFor(() => {
        expect(logFallbackEvent).toHaveBeenCalledOnce();
      });

      const event = (logFallbackEvent as ReturnType<typeof vi.fn>).mock
        .calls[0]![0] as FallbackEvent;
      expect(event.from).toBe('openai-tts');
      expect(event.to).toBe('elevenlabs-tts');
      expect(event.reason).toContain('Rate limited');
      expect(event.timestamp).toBeInstanceOf(Date);

      consoleWarn.mockRestore();
      randomSpy.mockRestore();
    });

    it('logs exhaustion event when all providers fail', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);

      const primary = makeProvider('openai-tts');
      (primary.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Primary fail'),
      );

      const backup = makeProvider('elevenlabs-tts');
      (backup.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Backup fail'),
      );

      registry.register(primary);
      registry.register(backup);

      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const logFallbackEvent: OrchestratorDeps['logFallbackEvent'] = vi.fn(async () => {});

      const deps = makeDeps({ logFallbackEvent });
      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest())).rejects.toThrow();

      await vi.waitFor(() => {
        expect(logFallbackEvent).toHaveBeenCalled();
      });

      // Find the exhaustion event (to === 'none')
      const mockCalls = (logFallbackEvent as ReturnType<typeof vi.fn>).mock.calls;
      const exhaustionEvent = mockCalls.find(
        (call: unknown[]) => (call[0] as FallbackEvent).to === 'none',
      );
      expect(exhaustionEvent).toBeDefined();
      const event = exhaustionEvent![0] as FallbackEvent;
      expect(event.to).toBe('none');

      consoleWarn.mockRestore();
      randomSpy.mockRestore();
    });

    it('does not log fallback event when primary succeeds', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const logFallbackEvent: OrchestratorDeps['logFallbackEvent'] = vi.fn(async () => {});
      const deps = makeDeps({ logFallbackEvent });
      const orchestrator = new TTSOrchestrator(registry, deps);

      await orchestrator.generate(makeRequest());

      // Give any async fire-and-forget a tick
      await new Promise((r) => setTimeout(r, 10));

      expect(logFallbackEvent).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // Multiple sequential failures + recovery
  // =========================================================================

  describe('sequential failure → recovery flow', () => {
    it('fails over, then succeeds directly when primary recovers', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);

      const primary = makeProvider('openai-tts');
      const backup = makeProvider('elevenlabs-tts');
      registry.register(primary);
      registry.register(backup);

      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps);

      // First request: primary fails → backup succeeds
      (primary.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
        new Error('Temporary failure'),
      );

      const result1 = await orchestrator.generate(makeRequest());
      expect(result1.providerUsed).toBe('elevenlabs-tts');

      // Second request: primary recovers
      (primary.generateSpeech as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        audio: Buffer.from('primary-audio'),
        format: 'mp3' as const,
        durationSec: 3.0,
        sampleRate: 24000,
        metadata: {},
      });

      const result2 = await orchestrator.generate(makeRequest());
      expect(result2.providerUsed).toBe('openai-tts');

      consoleWarn.mockRestore();
      randomSpy.mockRestore();
    });
  });
});
