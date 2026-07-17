/**
 * TTS Regression Suite
 *
 * Guards core orchestration behavior after the TTS-only pivot.
 */

import { describe, expect, it, vi, afterEach } from 'vitest';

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
import type { OrchestratorDeps, SubscriptionInfo } from '@/lib/orchestrator';
import {
  detectMode,
  modeToGenType,
  modeToCapabilityFilter,
} from '@/lib/orchestrator/mode-detector';
import { validatePlanFeatures } from '@/lib/orchestrator/plan-validator';

const defaultCaps: ProviderCapabilities = {
  tts: true,
  voiceCloning: true,
  styleSynthesis: true,
  supportedFormats: ['mp3', 'wav'],
  maxCharacters: 5000,
  estimatedLatencyMs: 200,
};

function makeProvider(
  slug = 'regression-provider',
  caps: Partial<ProviderCapabilities> = {},
): ITTSProvider {
  return {
    slug,
    name: `Provider (${slug})`,
    capabilities: { ...defaultCaps, ...caps },
    generateSpeech: vi.fn(
      async (_req: TTSRequest): Promise<TTSResponse> => ({
        audio: Buffer.from('audio'),
        format: 'mp3',
        durationSec: 2,
        sampleRate: 24000,
        metadata: {},
      }),
    ),
    cloneVoice: vi.fn(
      async (_req: CloneRequest): Promise<CloneResponse> => ({
        providerVoiceId: 'legacy',
        embeddingData: {},
        metadata: {},
      }),
    ),
    generateWithStyle: vi.fn(
      async (_req: StyleRequest): Promise<TTSResponse> => ({
        audio: Buffer.from('styled-audio'),
        format: 'mp3',
        durationSec: 2,
        sampleRate: 24000,
        metadata: {},
      }),
    ),
    healthCheck: vi.fn(async (): Promise<HealthCheckResult> => ({ healthy: true, latencyMs: 50 })),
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
    id: 'sub-regression',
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
      tokens: 10,
      characterCount: 40,
      isValid: true,
      validationError: null as string | null,
    })),
    withTokenDeduction: vi.fn(async (_params, fn) =>
      fn({ success: true, newBalance: 990, message: 'ok' }),
    ),
    ttsIdempotencyKey: vi.fn(() => 'idem-regression'),
    logUsage: vi.fn(async () => {}),
    logFallbackEvent: vi.fn(async () => {}),
    ...overrides,
  };
}

describe('TTS Regression Suite', () => {
  afterEach(() => {
    ProviderRegistry.resetInstance();
    vi.restoreAllMocks();
  });

  it('mode helpers are pinned to TTS-only behavior', () => {
    expect(detectMode({})).toBe('standard');
    expect(detectMode({ voiceProfileId: 'legacy' })).toBe('standard');
    expect(detectMode({ stylePreset: 'legacy' })).toBe('standard');
    expect(modeToGenType('standard')).toBe('tts');
    expect(modeToCapabilityFilter('standard')).toEqual({ tts: true });
  });

  it('plan validator only gates on TTS feature', () => {
    expect(validatePlanFeatures('standard', { tts: true }).valid).toBe(true);
    expect(validatePlanFeatures('standard', { tts: false }).valid).toBe(false);
  });

  it('orchestrator uses generateSpeech and never generateWithStyle', async () => {
    const provider = makeProvider('tts-provider');
    ProviderRegistry.resetInstance();
    const registry = ProviderRegistry.getInstance();
    registry.register(provider);

    const orchestrator = new TTSOrchestrator(registry, makeDeps());
    const result = await orchestrator.generate({
      userId: 'user-1',
      text: 'hello world',
      voiceProfileId: 'legacy-voice',
      stylePreset: 'legacy-style',
      styleParams: { pitch: 10, speed: 1.1, intensity: 70 },
    });

    expect(result.mode).toBe('standard');
    expect(result.tokensConsumed).toBe(10);
    expect(provider.generateSpeech).toHaveBeenCalledOnce();
    expect(provider.generateWithStyle).not.toHaveBeenCalled();
  });

  it('throws InvalidInputError on invalid input estimate', async () => {
    const provider = makeProvider('tts-provider');
    ProviderRegistry.resetInstance();
    const registry = ProviderRegistry.getInstance();
    registry.register(provider);

    const orchestrator = new TTSOrchestrator(
      registry,
      makeDeps({
        calculateTokenCost: vi.fn(() => ({
          tokens: 0,
          characterCount: 0,
          isValid: false,
          validationError: 'Text must not be empty',
        })),
      }),
    );

    await expect(orchestrator.generate({ userId: 'u1', text: '' })).rejects.toThrow(
      InvalidInputError,
    );
  });

  it('throws PlanValidationError when TTS is disabled', async () => {
    const provider = makeProvider('tts-provider');
    ProviderRegistry.resetInstance();
    const registry = ProviderRegistry.getInstance();
    registry.register(provider);

    const orchestrator = new TTSOrchestrator(
      registry,
      makeDeps({
        getSubscription: vi.fn(async () => makeSubscription({ features: { tts: false } })),
      }),
    );

    await expect(orchestrator.generate({ userId: 'u1', text: 'hello' })).rejects.toThrow(
      PlanValidationError,
    );
  });

  it('throws NoProviderAvailableError when no TTS-capable provider exists', async () => {
    const nonTtsProvider = makeProvider('no-tts', { tts: false });
    ProviderRegistry.resetInstance();
    const registry = ProviderRegistry.getInstance();
    registry.register(nonTtsProvider);

    const orchestrator = new TTSOrchestrator(registry, makeDeps());

    await expect(orchestrator.generate({ userId: 'u1', text: 'hello' })).rejects.toThrow(
      NoProviderAvailableError,
    );
  });
});
