/**
 * E2E TTS Flow Integration Tests
 *
 * End-to-end integration tests for the complete TTS pipeline:
 *   text input → token calculation → subscription validation →
 *   plan feature check → provider selection → generation →
 *   usage logging → result shape verification
 *
 * These tests exercise the full orchestrator pipeline with mocked external
 * dependencies (Supabase, providers) to verify the complete flow without
 * real network or database calls.
 *
 * Covers:
 *   - Authenticated user generates TTS (sync path)
 *   - Token balance decreases by correct amount
 *   - Token refund on provider failure
 *   - Short text returns audio directly (< SYNC_CHAR_LIMIT)
 *   - Provider fallback in full pipeline context
 *   - Plan validation blocks disallowed features
 *   - Error responses for unauthenticated/invalid requests
 *
 * Sprint: S2.11 — Phase 2 Integration & QA
 */

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

import { ProviderRegistry } from '@/lib/providers/registry';
import { CircuitBreakerManager } from '@/lib/providers/circuit-breaker-manager';
import { TTSOrchestrator, PlanValidationError, InvalidInputError } from '@/lib/orchestrator';
import type { OrchestratorDeps, SubscriptionInfo, UsageLogEntry } from '@/lib/orchestrator';
import type { GenerationRequest } from '@/lib/orchestrator';
import { calculateTokenCost, tokensForText } from '@/lib/services/token-service';
import { SYNC_CHAR_LIMIT, TOKEN_CHARS_PER_TOKEN } from '@/config/constants';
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
// Helpers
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
        audio: Buffer.from('generated-audio-data'),
        format: 'mp3',
        durationSec: 3.0,
        sampleRate: 24000,
        metadata: { model: 'prod-v1' },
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
    token_balance: 10_000,
    ...overrides,
  };
}

/** Track token balance across deductions and refunds */
function makeTokenTracker(initialBalance = 10_000) {
  let balance = initialBalance;
  const deductions: number[] = [];
  const refunds: number[] = [];

  return {
    get balance() {
      return balance;
    },
    get deductions() {
      return [...deductions];
    },
    get refunds() {
      return [...refunds];
    },
    withTokenDeduction: vi.fn(async (_params, processFn) => {
      balance -= _params.amount;
      deductions.push(_params.amount);
      try {
        return await processFn({ success: true, newBalance: balance, message: 'ok' });
      } catch (err) {
        balance += _params.amount;
        refunds.push(_params.amount);
        throw err;
      }
    }) as unknown as OrchestratorDeps['withTokenDeduction'],
  };
}

function makeDeps(overrides: Partial<OrchestratorDeps> = {}): OrchestratorDeps {
  return {
    getSubscription: vi.fn(async () => makeSubscription()),
    calculateTokenCost: vi.fn((text: string) => calculateTokenCost(text)),
    withTokenDeduction: vi.fn(async (_params, processFn) =>
      processFn({ success: true, newBalance: 9_995, message: 'ok' }),
    ),
    ttsIdempotencyKey: vi.fn(
      (userId: string, text: string) => `${userId}-${text.slice(0, 10)}-${Date.now()}`,
    ),
    logUsage: vi.fn(async () => {}),
    ...overrides,
  };
}

function makeRequest(overrides: Partial<GenerationRequest> = {}): GenerationRequest {
  return {
    userId: 'user-e2e',
    text: 'Hello, this is an end-to-end TTS integration test.',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('E2E TTS flow', () => {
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
  // Complete sync generation pipeline
  // =========================================================================

  describe('Sync generation — full pipeline', () => {
    it('generates audio for short text with correct token deduction', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const text = 'Hello, this is a short test.';
      expect(text.length).toBeLessThan(SYNC_CHAR_LIMIT);

      const expectedTokens = tokensForText(text);
      const tracker = makeTokenTracker(10_000);

      const deps = makeDeps({
        calculateTokenCost: vi.fn((t: string) => calculateTokenCost(t)),
        withTokenDeduction: tracker.withTokenDeduction,
      });

      const orchestrator = new TTSOrchestrator(registry, deps);
      const result = await orchestrator.generate(makeRequest({ text }));

      // Result shape verification
      expect(result.audio).toBeInstanceOf(Buffer);
      expect(result.format).toBe('mp3');
      expect(result.durationSec).toBeGreaterThan(0);
      expect(result.sampleRate).toBe(24000);
      expect(result.tokensConsumed).toBe(expectedTokens);
      expect(result.providerUsed).toBe('openai-tts');
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.mode).toBe('standard');

      // Token balance decreased correctly
      expect(tracker.balance).toBe(10_000 - expectedTokens);
      expect(tracker.deductions).toEqual([expectedTokens]);
      expect(tracker.refunds).toEqual([]);
    });

    it('token counter shows correct cost for various text lengths', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const testCases = [
        { text: 'Hi', expectedTokens: 1 }, // 2 chars / 4 = 0.5 → ceil 1
        { text: 'Hello', expectedTokens: 2 }, // 5 chars / 4 = 1.25 → ceil 2
        { text: 'a'.repeat(100), expectedTokens: 25 }, // 100 / 4 = 25
        { text: 'a'.repeat(499), expectedTokens: 125 }, // 499 / 4 = 124.75 → ceil 125
      ];

      for (const { text, expectedTokens } of testCases) {
        expect(text.length).toBeLessThan(SYNC_CHAR_LIMIT);

        const tracker = makeTokenTracker();
        const deps = makeDeps({
          calculateTokenCost: vi.fn((t: string) => calculateTokenCost(t)),
          withTokenDeduction: tracker.withTokenDeduction,
        });

        ProviderRegistry.resetInstance();
        const reg = ProviderRegistry.getInstance();
        reg.register(makeProvider('openai-tts'));

        const orchestrator = new TTSOrchestrator(reg, deps);
        const result = await orchestrator.generate(makeRequest({ text }));

        expect(result.tokensConsumed).toBe(expectedTokens);
        expect(tracker.deductions[0]).toBe(expectedTokens);

        ProviderRegistry.resetInstance();
      }
    });

    it('logs usage entry after successful generation', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const logUsage: OrchestratorDeps['logUsage'] = vi.fn(async () => {});
      const deps = makeDeps({
        calculateTokenCost: vi.fn((t: string) => calculateTokenCost(t)),
        logUsage,
      });

      const orchestrator = new TTSOrchestrator(registry, deps);
      await orchestrator.generate(makeRequest());

      await vi.waitFor(() => {
        expect(logUsage).toHaveBeenCalledOnce();
      });

      const entry = (logUsage as ReturnType<typeof vi.fn>).mock.calls[0]![0] as UsageLogEntry;
      expect(entry.user_id).toBe('user-e2e');
      expect(entry.type).toBe('tts');
      expect(entry.status).toBe('completed');
      expect(entry.provider_used).toBe('openai-tts');
      expect(entry.tokens_consumed).toBeGreaterThan(0);
      expect(entry.input_chars).toBeGreaterThan(0);
    });
  });

  // =========================================================================
  // Token refund on failure
  // =========================================================================

  describe('Token refund on failure', () => {
    it('refunds tokens when provider fails', async () => {
      const provider = makeProvider('openai-tts');
      (provider.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Provider API error'),
      );
      registry.register(provider);

      const tracker = makeTokenTracker(10_000);
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const deps = makeDeps({
        calculateTokenCost: vi.fn((t: string) => calculateTokenCost(t)),
        withTokenDeduction: tracker.withTokenDeduction,
      });

      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest())).rejects.toThrow('Provider API error');

      // Balance should be restored
      expect(tracker.balance).toBe(10_000);
      expect(tracker.deductions).toHaveLength(1);
      expect(tracker.refunds).toHaveLength(1);
      expect(tracker.deductions[0]).toBe(tracker.refunds[0]);

      consoleWarn.mockRestore();
    });

    it('refund equals original deduction amount exactly', async () => {
      const provider = makeProvider('openai-tts');
      (provider.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Timeout'));
      registry.register(provider);

      const text = 'This text costs exactly ceil(43/4) = 11 tokens.';
      const expectedTokens = Math.ceil(text.length / TOKEN_CHARS_PER_TOKEN);

      const tracker = makeTokenTracker(5_000);
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const deps = makeDeps({
        calculateTokenCost: vi.fn((t: string) => calculateTokenCost(t)),
        withTokenDeduction: tracker.withTokenDeduction,
      });

      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest({ text }))).rejects.toThrow();

      expect(tracker.deductions[0]).toBe(expectedTokens);
      expect(tracker.refunds[0]).toBe(expectedTokens);
      expect(tracker.balance).toBe(5_000);

      consoleWarn.mockRestore();
    });
  });

  // =========================================================================
  // Plan validation in pipeline context
  // =========================================================================

  describe('Plan validation', () => {
    it('blocks generation when TTS is disabled on plan', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps({
        getSubscription: vi.fn(async () =>
          makeSubscription({
            features: { tts: false, clone: false, style: false },
          }),
        ),
        calculateTokenCost: vi.fn((t: string) => calculateTokenCost(t)),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest())).rejects.toThrow(PlanValidationError);
    });

    it('allows generation when TTS is enabled, even with legacy clone fields present', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps({
        getSubscription: vi.fn(async () =>
          makeSubscription({
            provider_quality: 'high',
            features: { tts: true, clone: false, style: false },
          }),
        ),
        calculateTokenCost: vi.fn((t: string) => calculateTokenCost(t)),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);

      const result = await orchestrator.generate(
        makeRequest({
          voiceProfileId: 'vp-123',
          stylePreset: 'legacy-style',
          styleParams: { pitch: 10, speed: 1.2, intensity: 75 },
        }),
      );

      expect(result.mode).toBe('standard');
      expect(result.providerUsed).toBe('openai-tts');
    });

    it('rejects users with no active subscription', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps({
        getSubscription: vi.fn(async () => null),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest())).rejects.toThrow(PlanValidationError);
    });
  });

  // =========================================================================
  // Invalid input handling
  // =========================================================================

  describe('Invalid input handling', () => {
    it('rejects empty text', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps({
        calculateTokenCost: vi.fn((t: string) => calculateTokenCost(t)),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest({ text: '' }))).rejects.toThrow(
        InvalidInputError,
      );
    });

    it('rejects whitespace-only text', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps({
        calculateTokenCost: vi.fn((t: string) => calculateTokenCost(t)),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest({ text: '   \n\t  ' }))).rejects.toThrow(
        InvalidInputError,
      );
    });

    it('rejects text exceeding max length', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps({
        calculateTokenCost: vi.fn((t: string) => calculateTokenCost(t)),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(
        orchestrator.generate(makeRequest({ text: 'x'.repeat(10_001) })),
      ).rejects.toThrow(InvalidInputError);
    });
  });

  // =========================================================================
  // Fallback in full pipeline context
  // =========================================================================

  describe('Fallback in pipeline context', () => {
    it('successfully generates via fallback with correct token accounting', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);

      const primary = makeProvider('openai-tts');
      (primary.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Primary unavailable'),
      );

      const backup = makeProvider('elevenlabs-tts');
      registry.register(primary);
      registry.register(backup);

      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const tracker = makeTokenTracker(10_000);
      const logFallbackEvent = vi.fn(async () => {});

      const deps = makeDeps({
        calculateTokenCost: vi.fn((t: string) => calculateTokenCost(t)),
        withTokenDeduction: tracker.withTokenDeduction,
        logFallbackEvent,
      });

      const orchestrator = new TTSOrchestrator(registry, deps);
      const result = await orchestrator.generate(makeRequest());

      // Audio generated via backup
      expect(result.providerUsed).toBe('elevenlabs-tts');
      expect(result.audio).toBeInstanceOf(Buffer);

      // Tokens deducted only once (no double charge)
      expect(tracker.deductions).toHaveLength(1);
      expect(tracker.refunds).toHaveLength(0);

      // Fallback metadata present
      expect(result.fallbackFrom).toBe('openai-tts');
      expect(result.fallbackReason).toBe('Primary unavailable');

      // Fallback event logged
      await vi.waitFor(() => {
        expect(logFallbackEvent).toHaveBeenCalled();
      });

      consoleWarn.mockRestore();
      randomSpy.mockRestore();
    });
  });

  // =========================================================================
  // Output format verification
  // =========================================================================

  describe('Output format', () => {
    it('returns mp3 format by default', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps({
        calculateTokenCost: vi.fn((t: string) => calculateTokenCost(t)),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);
      const result = await orchestrator.generate(makeRequest());

      expect(result.format).toBe('mp3');
    });

    it('returns wav format when requested', async () => {
      const provider = makeProvider('openai-tts');
      (provider.generateSpeech as ReturnType<typeof vi.fn>).mockResolvedValue({
        audio: Buffer.from('wav-audio'),
        format: 'wav',
        durationSec: 2.0,
        sampleRate: 44100,
        metadata: {},
      });
      registry.register(provider);

      const deps = makeDeps({
        calculateTokenCost: vi.fn((t: string) => calculateTokenCost(t)),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);
      const result = await orchestrator.generate(makeRequest({ format: 'wav' }));

      expect(result.format).toBe('wav');
    });
  });

  // =========================================================================
  // SYNC_CHAR_LIMIT boundary
  // =========================================================================

  describe('SYNC_CHAR_LIMIT boundary', () => {
    it('SYNC_CHAR_LIMIT constant equals 500', () => {
      expect(SYNC_CHAR_LIMIT).toBe(500);
    });

    it('short text (< SYNC_CHAR_LIMIT) is processed via orchestrator', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const text = 'a'.repeat(SYNC_CHAR_LIMIT - 1);

      const deps = makeDeps({
        calculateTokenCost: vi.fn((t: string) => calculateTokenCost(t)),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);
      const result = await orchestrator.generate(makeRequest({ text }));

      expect(result.audio).toBeInstanceOf(Buffer);
      expect(result.tokensConsumed).toBe(Math.ceil(text.length / TOKEN_CHARS_PER_TOKEN));
    });
  });

  // =========================================================================
  // Multiple sequential generations
  // =========================================================================

  describe('Multiple sequential generations', () => {
    it('handles multiple calls maintaining correct state', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const tracker = makeTokenTracker(10_000);

      const deps = makeDeps({
        calculateTokenCost: vi.fn((t: string) => calculateTokenCost(t)),
        withTokenDeduction: tracker.withTokenDeduction,
      });

      const orchestrator = new TTSOrchestrator(registry, deps);

      // Generate three times with different text
      const texts = ['Short text.', 'A slightly longer piece of text.', 'Third generation.'];
      const results = [];

      for (const text of texts) {
        const result = await orchestrator.generate(makeRequest({ text }));
        results.push(result);
      }

      expect(results).toHaveLength(3);

      // Each generation consumed the correct token amount
      const expectedTokens = texts.map((t) => Math.ceil(t.length / TOKEN_CHARS_PER_TOKEN));
      expect(tracker.deductions).toEqual(expectedTokens);

      // Total balance decrease
      const totalDeducted = expectedTokens.reduce((sum, t) => sum + t, 0);
      expect(tracker.balance).toBe(10_000 - totalDeducted);
    });
  });
});
