/**
 * Provider Selector Tests
 *
 * Tests for the weighted provider selection algorithm:
 * - buildCandidates() — wraps ITTSProvider[] with routing metadata
 * - weightedRandomSelect() — probability-proportional provider pick
 * - selectProvider() — full pipeline: health → capability → priority → weighted
 *
 * @see src/lib/orchestrator/provider-selector.ts
 *
 * Sprint: S2.06 — TTS Orchestrator Core
 */

import { describe, expect, it } from 'vitest';

import {
  buildCandidates,
  weightedRandomSelect,
  selectProvider,
  selectProviderWithFallback,
} from '@/lib/orchestrator/provider-selector';
import type { ProviderCandidate } from '@/lib/orchestrator/types';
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
// Mock provider factory
// ---------------------------------------------------------------------------

function makeProvider(slug: string, caps: Partial<ProviderCapabilities> = {}): ITTSProvider {
  const defaultCaps: ProviderCapabilities = {
    tts: true,
    voiceCloning: false,
    styleSynthesis: false,
    supportedFormats: ['mp3'],
    maxCharacters: 5000,
    estimatedLatencyMs: 200,
    ...caps,
  };

  return {
    slug,
    name: `Provider ${slug}`,
    capabilities: defaultCaps,
    generateSpeech: async (_req: TTSRequest): Promise<TTSResponse> => ({
      audio: Buffer.alloc(10),
      format: 'mp3',
      durationSec: 1,
      sampleRate: 24000,
      metadata: {},
    }),
    cloneVoice: async (_req: CloneRequest): Promise<CloneResponse> => {
      throw new Error('Not supported');
    },
    generateWithStyle: async (_req: StyleRequest): Promise<TTSResponse> => {
      throw new Error('Not supported');
    },
    healthCheck: async (): Promise<HealthCheckResult> => ({
      healthy: true,
      latencyMs: 50,
    }),
    estimateCost: async (_req: CostEstimateRequest): Promise<CostEstimate> => ({
      estimatedTokens: 10,
      breakdown: {},
    }),
  };
}

function makeCandidate(
  slug: string,
  overrides: Partial<Omit<ProviderCandidate, 'provider'>> & {
    caps?: Partial<ProviderCapabilities>;
  } = {},
): ProviderCandidate {
  const { caps, ...rest } = overrides;
  return {
    provider: makeProvider(slug, caps),
    weight: rest.weight ?? 1,
    priority: rest.priority ?? 0,
    healthy: rest.healthy ?? true,
  };
}

// ---------------------------------------------------------------------------
// buildCandidates
// ---------------------------------------------------------------------------

describe('buildCandidates', () => {
  it('creates candidates with default weight=1, priority=0, healthy=true', () => {
    const providers = [makeProvider('a'), makeProvider('b')];
    const result = buildCandidates(providers);

    expect(result).toHaveLength(2);
    result.forEach((c) => {
      expect(c.weight).toBe(1);
      expect(c.priority).toBe(0);
      expect(c.healthy).toBe(true);
    });
  });

  it('applies overrides to all candidates', () => {
    const providers = [makeProvider('a')];
    const result = buildCandidates(providers, { weight: 5, priority: 2 });

    expect(result[0]!.weight).toBe(5);
    expect(result[0]!.priority).toBe(2);
    expect(result[0]!.healthy).toBe(true); // not overridden
  });

  it('returns empty array for empty input', () => {
    expect(buildCandidates([])).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// weightedRandomSelect
// ---------------------------------------------------------------------------

describe('weightedRandomSelect', () => {
  it('returns null for empty list', () => {
    expect(weightedRandomSelect([])).toBeNull();
  });

  it('returns the only provider for single-element list', () => {
    const c = makeCandidate('solo');
    expect(weightedRandomSelect([c])).toBe(c.provider);
  });

  it('selects provider A when random < weight(A)/total', () => {
    const a = makeCandidate('a', { weight: 80 });
    const b = makeCandidate('b', { weight: 20 });

    // roll = 0.0 * 100 = 0 → cumulative(a)=80 > 0 → a
    const fn0 = () => 0.0;
    expect(weightedRandomSelect([a, b], fn0)?.slug).toBe('a');
  });

  it('selects provider B when random is high', () => {
    const a = makeCandidate('a', { weight: 20 });
    const b = makeCandidate('b', { weight: 80 });

    // roll = 0.99 * 100 = 99 → cumulative(a)=20, cumulative(b)=100 > 99 → b
    const fn99 = () => 0.99;
    expect(weightedRandomSelect([a, b], fn99)?.slug).toBe('b');
  });

  it('distributes uniformly when weights are equal', () => {
    const a = makeCandidate('a', { weight: 1 });
    const b = makeCandidate('b', { weight: 1 });

    // roll = 0.3 * 2 = 0.6 → cumulative(a)=1 > 0.6 → a
    expect(weightedRandomSelect([a, b], () => 0.3)?.slug).toBe('a');

    // roll = 0.7 * 2 = 1.4 → cumulative(a)=1, cumulative(b)=2 > 1.4 → b
    expect(weightedRandomSelect([a, b], () => 0.7)?.slug).toBe('b');
  });

  it('handles zero-weight fallback', () => {
    const a = makeCandidate('a', { weight: 0 });
    const b = makeCandidate('b', { weight: 0 });
    // totalWeight=0 → returns first provider
    const result = weightedRandomSelect([a, b]);
    expect(result).toBe(a.provider);
  });
});

// ---------------------------------------------------------------------------
// selectProvider
// ---------------------------------------------------------------------------

describe('selectProvider', () => {
  it('returns null for empty candidate list', () => {
    expect(selectProvider([], 'standard')).toBeNull();
  });

  it('selects the only TTS-capable provider for standard mode', () => {
    const c = makeCandidate('openai', { caps: { tts: true } });
    expect(selectProvider([c], 'standard')?.slug).toBe('openai');
  });

  it('filters out unhealthy providers', () => {
    const healthy = makeCandidate('a', { healthy: true });
    const unhealthy = makeCandidate('b', { healthy: false });
    expect(selectProvider([unhealthy, healthy], 'standard')?.slug).toBe('a');
  });

  it('returns null when all providers are unhealthy', () => {
    const a = makeCandidate('a', { healthy: false });
    const b = makeCandidate('b', { healthy: false });
    expect(selectProvider([a, b], 'standard')).toBeNull();
  });

  it('returns null when no provider supports baseline TTS capability', () => {
    const nonTts = makeCandidate('non-tts', {
      caps: { tts: false },
    });
    expect(selectProvider([nonTts], 'standard')).toBeNull();
  });

  it('selects from the highest priority group only', () => {
    // Provider "hi" has priority 0 (highest), provider "lo" has priority 1
    const hi = makeCandidate('hi', {
      priority: 0,
      caps: { tts: true },
    });
    const lo = makeCandidate('lo', {
      priority: 1,
      caps: { tts: true },
    });

    // Regardless of random value, should always pick from priority 0 group
    expect(selectProvider([lo, hi], 'standard', () => 0.5)?.slug).toBe('hi');
  });

  it('uses weighted random within the same priority group', () => {
    const heavy = makeCandidate('heavy', {
      weight: 90,
      priority: 0,
      caps: { tts: true },
    });
    const light = makeCandidate('light', {
      weight: 10,
      priority: 0,
      caps: { tts: true },
    });

    // Low random → heavy (weight 90, cumulative at 90)
    expect(selectProvider([heavy, light], 'standard', () => 0.1)?.slug).toBe('heavy');

    // High random → light (above 90/100 threshold)
    expect(selectProvider([heavy, light], 'standard', () => 0.95)?.slug).toBe('light');
  });
});

// ---------------------------------------------------------------------------
// selectProviderWithFallback (S2.10)
// ---------------------------------------------------------------------------

describe('selectProviderWithFallback', () => {
  it('returns null for empty candidates', () => {
    expect(selectProviderWithFallback([], 'standard')).toBeNull();
  });

  it('returns null when all candidates are unhealthy', () => {
    const a = makeCandidate('a', { healthy: false, caps: { tts: true } });
    const b = makeCandidate('b', { healthy: false, caps: { tts: true } });

    expect(selectProviderWithFallback([a, b], 'standard')).toBeNull();
  });

  it('returns primary and empty fallbacks for single candidate', () => {
    const a = makeCandidate('a', { caps: { tts: true } });

    const result = selectProviderWithFallback([a], 'standard');

    expect(result).not.toBeNull();
    expect(result!.primary.slug).toBe('a');
    expect(result!.fallbacks).toHaveLength(0);
  });

  it('returns primary and ordered fallbacks for multiple candidates', () => {
    const a = makeCandidate('a', { priority: 0, weight: 80, caps: { tts: true } });
    const b = makeCandidate('b', { priority: 1, weight: 50, caps: { tts: true } });
    const c = makeCandidate('c', { priority: 1, weight: 90, caps: { tts: true } });

    // deterministic random = 0 → first element in top-priority group
    const result = selectProviderWithFallback([a, b, c], 'standard', () => 0);

    expect(result).not.toBeNull();
    expect(result!.primary.slug).toBe('a');
    // Fallbacks sorted by priority then weight desc
    expect(result!.fallbacks.map((f) => f.slug)).toEqual(['c', 'b']);
  });

  it('skips unhealthy candidates from selection', () => {
    const healthy = makeCandidate('healthy', { priority: 0, caps: { tts: true } });
    const unhealthy = makeCandidate('unhealthy', {
      priority: 0,
      healthy: false,
      caps: { tts: true },
    });

    const result = selectProviderWithFallback([healthy, unhealthy], 'standard');

    expect(result).not.toBeNull();
    expect(result!.primary.slug).toBe('healthy');
    expect(result!.fallbacks).toHaveLength(0);
  });

  it('filters out providers that do not support baseline TTS capability', () => {
    const nonTts = makeCandidate('non-tts', { caps: { tts: false } });
    const tts = makeCandidate('tts', { caps: { tts: true } });

    const result = selectProviderWithFallback([nonTts, tts], 'standard');

    expect(result).not.toBeNull();
    expect(result!.primary.slug).toBe('tts');
    expect(result!.fallbacks).toHaveLength(0);
  });

  it('primary is not included in fallbacks', () => {
    const a = makeCandidate('a', { priority: 0, caps: { tts: true } });
    const b = makeCandidate('b', { priority: 0, caps: { tts: true } });
    const c = makeCandidate('c', { priority: 1, caps: { tts: true } });

    const result = selectProviderWithFallback([a, b, c], 'standard', () => 0);

    expect(result).not.toBeNull();
    const fallbackSlugs = result!.fallbacks.map((f) => f.slug);
    expect(fallbackSlugs).not.toContain(result!.primary.slug);
  });
});
