/**
 * TTS Orchestrator Tests
 *
 * Integration-style tests for the TTSOrchestrator.generate() pipeline.
 * All external dependencies are injected as vi.fn() mocks so we can
 * verify the full flow without network/DB access.
 *
 * Pipeline tested:
 *   detectMode → calculateTokenCost → getSubscription → validatePlan →
 *   selectProvider → withTokenDeduction → provider.generateSpeech → logUsage
 *
 * @see src/lib/orchestrator/tts-orchestrator.ts
 *
 * Sprint: S2.06 — TTS Orchestrator Core
 */

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

import { ProviderRegistry } from '@/lib/providers/registry';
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
import {
  TTSOrchestrator,
  PlanValidationError,
  NoProviderAvailableError,
  InvalidInputError,
} from '@/lib/orchestrator';
import type {
  OrchestratorDeps,
  SubscriptionInfo,
  UsageLogEntry,
  FallbackEvent,
  ProviderRoutingSnapshot,
} from '@/lib/orchestrator';
import type { GenerationRequest } from '@/lib/orchestrator';
import { CircuitBreakerManager } from '@/lib/providers/circuit-breaker-manager';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Default capabilities — TTS only */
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

describe('TTSOrchestrator', () => {
  let registry: ProviderRegistry;

  beforeEach(() => {
    ProviderRegistry.resetInstance();
    registry = ProviderRegistry.getInstance();
  });

  afterEach(() => {
    ProviderRegistry.resetInstance();
  });

  // =========================================================================
  // Happy path
  // =========================================================================

  describe('generate — happy path', () => {
    it('completes a standard TTS generation successfully', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps);
      const result = await orchestrator.generate(makeRequest());

      // Result structure
      expect(result.audio).toBeInstanceOf(Buffer);
      expect(result.format).toBe('mp3');
      expect(result.durationSec).toBe(2.5);
      expect(result.sampleRate).toBe(24000);
      expect(result.tokensConsumed).toBe(5);
      expect(result.providerUsed).toBe('openai-tts');
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.mode).toBe('standard');

      // Dependencies were called
      expect(deps.calculateTokenCost).toHaveBeenCalledWith('Hello world test');
      expect(deps.getSubscription).toHaveBeenCalledWith('user-abc');
      expect(deps.ttsIdempotencyKey).toHaveBeenCalledWith('user-abc', 'Hello world test');
      expect(deps.withTokenDeduction).toHaveBeenCalledOnce();
      expect(provider.generateSpeech).toHaveBeenCalledOnce();
    });

    it('passes the correct request to the provider', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps);
      await orchestrator.generate(makeRequest({ format: 'wav' }));

      const ttsReq = (provider.generateSpeech as ReturnType<typeof vi.fn>).mock
        .calls[0]![0] as TTSRequest;

      expect(ttsReq.text).toBe('Hello world test');
      expect(ttsReq.format).toBe('wav');
      expect(ttsReq.qualityTier).toBe('standard');
    });

    it('uses high quality tier for premium subscriptions', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps({
        getSubscription: vi.fn(async () => makeSubscription({ provider_quality: 'high' })),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);
      await orchestrator.generate(makeRequest());

      const ttsReq = (provider.generateSpeech as ReturnType<typeof vi.fn>).mock
        .calls[0]![0] as TTSRequest;
      expect(ttsReq.qualityTier).toBe('high');
    });

    it('logs usage after successful generation', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps);
      await orchestrator.generate(makeRequest());

      // logUsage is called asynchronously (fire-and-forget), give it a tick
      await vi.waitFor(() => {
        expect(deps.logUsage).toHaveBeenCalledOnce();
      });

      const entry = (deps.logUsage as ReturnType<typeof vi.fn>).mock.calls[0]![0] as UsageLogEntry;
      expect(entry.user_id).toBe('user-abc');
      expect(entry.type).toBe('tts');
      expect(entry.tokens_consumed).toBe(5);
      expect(entry.provider_used).toBe('openai-tts');
      expect(entry.status).toBe('completed');
      expect(entry.input_chars).toBe(20);
      expect(entry.output_format).toBe('mp3');
    });
  });

  // =========================================================================
  // Legacy field compatibility (ignored in TTS-only)
  // =========================================================================

  describe('generate — legacy field compatibility', () => {
    it('ignores legacy voice/style fields and stays in standard mode', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps);
      const result = await orchestrator.generate(
        makeRequest({
          voiceProfileId: 'legacy-voice',
          stylePreset: 'legacy-style',
          styleParams: { pitch: 10, speed: 1.2, intensity: 70 },
        }),
      );

      expect(result.mode).toBe('standard');
      expect(provider.generateSpeech).toHaveBeenCalledOnce();
      expect(provider.generateWithStyle).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // Error cases
  // =========================================================================

  describe('generate — error handling', () => {
    it('throws InvalidInputError when calculateTokenCost reports invalid', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps({
        calculateTokenCost: vi.fn(() => ({
          tokens: 0,
          characterCount: 0,
          isValid: false,
          validationError: 'Text must not be empty',
        })),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest({ text: '' }))).rejects.toThrow(
        InvalidInputError,
      );
    });

    it('throws PlanValidationError when no subscription exists', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps({
        getSubscription: vi.fn(async () => null),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest())).rejects.toThrow(PlanValidationError);
    });

    it('throws PlanValidationError when TTS is disabled on the plan', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps({
        getSubscription: vi.fn(async () =>
          makeSubscription({
            features: { tts: false, clone: false, style: false },
          }),
        ),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest())).rejects.toThrow(PlanValidationError);
    });

    it('throws NoProviderAvailableError when no provider supports TTS', async () => {
      const provider = makeProvider('non-tts', { tts: false });
      registry.register(provider);

      const deps = makeDeps();

      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest())).rejects.toThrow(NoProviderAvailableError);
    });

    it('throws NoProviderAvailableError when no providers are registered', async () => {
      // Empty registry
      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest())).rejects.toThrow(NoProviderAvailableError);
    });

    it('propagates provider errors from generateSpeech', async () => {
      const provider = makeProvider('failing-provider');
      (provider.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Provider API down'),
      );
      registry.register(provider);

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest())).rejects.toThrow('Provider API down');
    });
  });

  // =========================================================================
  // Usage logging resilience
  // =========================================================================

  describe('generate — usage logging', () => {
    it('does not fail the request when logUsage throws', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const logUsageError = vi.fn(async () => {
        throw new Error('DB write failed');
      });

      // Suppress stderr output from logUsageSafe
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

      const deps = makeDeps({ logUsage: logUsageError });
      const orchestrator = new TTSOrchestrator(registry, deps);

      // Should NOT throw even though logUsage fails
      const result = await orchestrator.generate(makeRequest());
      expect(result.audio).toBeInstanceOf(Buffer);

      // Restore
      consoleError.mockRestore();
    });
  });

  // =========================================================================
  // Token deduction integration
  // =========================================================================

  describe('generate — token deduction', () => {
    it('passes correct deduction params to withTokenDeduction', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps);
      await orchestrator.generate(makeRequest());

      const deductCall = (deps.withTokenDeduction as ReturnType<typeof vi.fn>).mock.calls[0]!;
      const params = deductCall[0];

      expect(params.userId).toBe('user-abc');
      expect(params.amount).toBe(5);
      expect(params.idempotencyKey).toBe('idem-key-123');
      expect(params.description).toContain('TTS generation');
    });
  });

  // =========================================================================
  // Fallback behaviour (S2.10)
  // =========================================================================

  describe('generate — fallback (S2.10)', () => {
    afterEach(() => {
      CircuitBreakerManager.resetInstance();
    });

    it('falls back to second provider when primary fails', async () => {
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
      const result = await orchestrator.generate(makeRequest());

      expect(result.providerUsed).toBe('elevenlabs-tts');
      expect(result.audio).toBeInstanceOf(Buffer);

      consoleWarn.mockRestore();
      randomSpy.mockRestore();
    });

    it('includes fallback metadata in result when fallback occurs', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);

      const primary = makeProvider('openai-tts');
      (primary.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Rate limited'),
      );

      const backup = makeProvider('elevenlabs-tts');
      registry.register(primary);
      registry.register(backup);

      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps);
      const result = await orchestrator.generate(makeRequest());

      expect(result.fallbackFrom).toBe('openai-tts');
      expect(result.fallbackReason).toBe('Rate limited');
      expect(result.providerUsed).toBe('elevenlabs-tts');

      consoleWarn.mockRestore();
      randomSpy.mockRestore();
    });

    it('throws when all providers fail', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);

      const primary = makeProvider('openai-tts');
      (primary.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Primary down'),
      );

      const backup = makeProvider('elevenlabs-tts');
      (backup.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Backup down'),
      );

      registry.register(primary);
      registry.register(backup);

      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps);

      await expect(orchestrator.generate(makeRequest())).rejects.toThrow('Backup down');

      consoleWarn.mockRestore();
      randomSpy.mockRestore();
    });

    it('logs fallback event via deps when fallback occurs', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);

      const primary = makeProvider('openai-tts');
      (primary.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('503 Service Unavailable'),
      );

      const backup = makeProvider('elevenlabs-tts');
      registry.register(primary);
      registry.register(backup);

      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const logFallbackEvent = vi.fn(async () => {});

      const deps = makeDeps({ logFallbackEvent });
      const orchestrator = new TTSOrchestrator(registry, deps);
      await orchestrator.generate(makeRequest());

      // Give the async fire-and-forget a tick
      await vi.waitFor(() => {
        expect(logFallbackEvent).toHaveBeenCalledOnce();
      });

      const event = (logFallbackEvent as unknown as { mock: { calls: FallbackEvent[][] } }).mock
        .calls[0]![0]!;
      expect(event.from).toBe('openai-tts');
      expect(event.to).toBe('elevenlabs-tts');
      expect(event.reason).toContain('503');

      consoleWarn.mockRestore();
      randomSpy.mockRestore();
    });

    it('logs usage with failed status when all providers fail', async () => {
      const primary = makeProvider('openai-tts');
      (primary.generateSpeech as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('fail-1'));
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

      consoleWarn.mockRestore();
    });
  });

  // =========================================================================
  // Runtime routing snapshot integration
  // =========================================================================

  describe('generate — runtime routing snapshot', () => {
    it('uses provider_config priority/weight overrides when snapshot is available', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.95);

      const primary = makeProvider('openai-tts');
      const backup = makeProvider('elevenlabs-tts');
      registry.register(primary);
      registry.register(backup);

      const routingSnapshot: ProviderRoutingSnapshot = {
        generatedAt: new Date().toISOString(),
        providersBySlug: {
          'openai-tts': {
            enabled: true,
            weight: 10,
            priority: 1,
            qualityTier: 'standard',
            healthy: true,
          },
          'elevenlabs-tts': {
            enabled: true,
            weight: 90,
            priority: 1,
            qualityTier: 'standard',
            healthy: true,
          },
        },
      };

      const deps = makeDeps({
        getProviderRoutingSnapshot: vi.fn(async () => routingSnapshot),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);
      const result = await orchestrator.generate(makeRequest());

      expect(result.providerUsed).toBe('elevenlabs-tts');
      expect(deps.getProviderRoutingSnapshot).toHaveBeenCalledOnce();

      randomSpy.mockRestore();
    });

    it('excludes disabled providers from runtime routing', async () => {
      const primary = makeProvider('openai-tts');
      const backup = makeProvider('elevenlabs-tts');
      registry.register(primary);
      registry.register(backup);

      const routingSnapshot: ProviderRoutingSnapshot = {
        generatedAt: new Date().toISOString(),
        providersBySlug: {
          'openai-tts': {
            enabled: false,
            weight: 100,
            priority: 0,
            qualityTier: 'standard',
            healthy: true,
          },
          'elevenlabs-tts': {
            enabled: true,
            weight: 100,
            priority: 1,
            qualityTier: 'standard',
            healthy: true,
          },
        },
      };

      const deps = makeDeps({
        getProviderRoutingSnapshot: vi.fn(async () => routingSnapshot),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);
      const result = await orchestrator.generate(makeRequest());

      expect(result.providerUsed).toBe('elevenlabs-tts');
      expect(primary.generateSpeech).not.toHaveBeenCalled();
    });

    it('filters high-tier-only providers for standard subscriptions', async () => {
      const primary = makeProvider('openai-tts');
      const backup = makeProvider('elevenlabs-tts');
      registry.register(primary);
      registry.register(backup);

      const routingSnapshot: ProviderRoutingSnapshot = {
        generatedAt: new Date().toISOString(),
        providersBySlug: {
          'openai-tts': {
            enabled: true,
            weight: 100,
            priority: 0,
            qualityTier: 'high',
            healthy: true,
          },
          'elevenlabs-tts': {
            enabled: true,
            weight: 100,
            priority: 0,
            qualityTier: 'standard',
            healthy: true,
          },
        },
      };

      const deps = makeDeps({
        getSubscription: vi.fn(async () => makeSubscription({ provider_quality: 'standard' })),
        getProviderRoutingSnapshot: vi.fn(async () => routingSnapshot),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);
      const result = await orchestrator.generate(makeRequest());

      expect(result.providerUsed).toBe('elevenlabs-tts');
      expect(primary.generateSpeech).not.toHaveBeenCalled();
    });

    it('falls back to registry routing when snapshot loading fails', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);

      const primary = makeProvider('openai-tts');
      const backup = makeProvider('elevenlabs-tts');
      registry.register(primary);
      registry.register(backup);

      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

      const deps = makeDeps({
        getProviderRoutingSnapshot: vi.fn(async () => {
          throw new Error('DB offline');
        }),
      });

      const orchestrator = new TTSOrchestrator(registry, deps);
      const result = await orchestrator.generate(makeRequest());

      expect(result.providerUsed).toBe('openai-tts');
      expect(deps.getProviderRoutingSnapshot).toHaveBeenCalledOnce();

      consoleError.mockRestore();
      randomSpy.mockRestore();
    });
  });

  // =========================================================================
  // Circuit breaker integration (S2.10)
  // =========================================================================

  describe('generate — circuit breaker (S2.10)', () => {
    afterEach(() => {
      CircuitBreakerManager.resetInstance();
    });

    it('routes through circuit breaker when cbManager is provided', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const cbManager = CircuitBreakerManager.getInstance();
      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps, cbManager);

      const result = await orchestrator.generate(makeRequest());

      expect(result.providerUsed).toBe('openai-tts');
      // Breaker should show closed state with no failures
      expect(cbManager.getState('openai-tts')).toBe('closed');
    });

    it('skips providers whose circuit is open', async () => {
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

      // Should use backup since primary's circuit is open
      expect(result.providerUsed).toBe('elevenlabs-tts');
      // Primary should never have been called
      expect(primary.generateSpeech).not.toHaveBeenCalled();

      randomSpy.mockRestore();
    });

    it('works without cbManager (backward compatible)', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps();
      const orchestrator = new TTSOrchestrator(registry, deps);
      const result = await orchestrator.generate(makeRequest());

      expect(result.providerUsed).toBe('openai-tts');
    });
  });
});
