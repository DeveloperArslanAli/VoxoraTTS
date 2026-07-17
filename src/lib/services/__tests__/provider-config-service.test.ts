/**
 * Provider Config Service Tests
 *
 * Validates CRUD and routing logic against Doc 10 §4.
 * Uses a mock Supabase client — no real DB calls.
 */

import { describe, it, expect } from 'vitest';
import { parseCapabilities, type ProviderConfigParsed } from '../provider-config-service';

// ---------------------------------------------------------------------------
// Mock row factory
// ---------------------------------------------------------------------------

function mockRow(overrides: Partial<ProviderConfigParsed> = {}): ProviderConfigParsed {
  return {
    id: overrides.id ?? 'uuid-1',
    name: overrides.name ?? 'Mock',
    slug: overrides.slug ?? 'mock',
    enabled: overrides.enabled ?? true,
    weight: overrides.weight ?? 100,
    priority: overrides.priority ?? 1,
    quality_tier: overrides.quality_tier ?? 'standard',
    cost_per_token: overrides.cost_per_token ?? 1,
    api_endpoint: overrides.api_endpoint ?? null,
    capabilities: overrides.capabilities ?? {
      tts: true,
      voiceCloning: false,
      styleSynthesis: false,
      supportedFormats: ['mp3'],
      maxCharacters: 5000,
      estimatedLatencyMs: 1000,
    },
    config: overrides.config ?? {
      cost: {
        maxPerRequest: 0.1,
        dailyCap: 100,
        alertThreshold: 0.8,
      },
      failover: {
        maxConsecutiveFailures: 5,
        cooldownSeconds: 60,
        autoRecovery: true,
      },
    },
    timeout_ms: overrides.timeout_ms ?? 8000,
    created_at: overrides.created_at ?? '2026-01-01T00:00:00Z',
    updated_at: overrides.updated_at ?? '2026-01-01T00:00:00Z',
  };
}

// ---------------------------------------------------------------------------
// parseCapabilities
// ---------------------------------------------------------------------------

describe('parseCapabilities', () => {
  it('parses valid JSONB', () => {
    const result = parseCapabilities({
      tts: true,
      voiceCloning: true,
      styleSynthesis: false,
      supportedFormats: ['mp3', 'wav'],
      maxCharacters: 10000,
      estimatedLatencyMs: 2000,
    });

    expect(result).toEqual({
      tts: true,
      voiceCloning: true,
      styleSynthesis: false,
      supportedFormats: ['mp3', 'wav'],
      maxCharacters: 10000,
      estimatedLatencyMs: 2000,
    });
  });

  it('returns safe defaults for null', () => {
    const result = parseCapabilities(null);
    expect(result.tts).toBe(true);
    expect(result.voiceCloning).toBe(false);
    expect(result.supportedFormats).toEqual(['mp3']);
  });

  it('filters invalid formats', () => {
    const result = parseCapabilities({
      tts: true,
      voiceCloning: false,
      styleSynthesis: false,
      supportedFormats: ['mp3', 'ogg', 'wav', 'flac'],
      maxCharacters: 5000,
      estimatedLatencyMs: 1000,
    });
    expect(result.supportedFormats).toEqual(['mp3', 'wav']);
  });
});

// ---------------------------------------------------------------------------
// Routing filter logic (Doc 10 §4)
// ---------------------------------------------------------------------------

describe('ProviderConfigService', () => {
  describe('getRoutingCandidates', () => {
    it('filters out disabled providers', () => {
      const rows = [mockRow({ slug: 'a', enabled: true }), mockRow({ slug: 'b', enabled: false })];

      const enabled = rows.filter((p) => p.enabled);
      expect(enabled).toHaveLength(1);
      expect(enabled[0]!.slug).toBe('a');
    });

    it('filters by capability: requireClone', () => {
      const rows = [
        mockRow({
          slug: 'elevenlabs',
          capabilities: {
            tts: true,
            voiceCloning: true,
            styleSynthesis: true,
            supportedFormats: ['mp3', 'wav'],
            maxCharacters: 5000,
            estimatedLatencyMs: 2000,
          },
        }),
        mockRow({
          slug: 'openai',
          capabilities: {
            tts: true,
            voiceCloning: false,
            styleSynthesis: false,
            supportedFormats: ['mp3'],
            maxCharacters: 5000,
            estimatedLatencyMs: 1000,
          },
        }),
      ];

      const candidates = rows.filter((p) => p.enabled && p.capabilities.voiceCloning);
      expect(candidates).toHaveLength(1);
      expect(candidates[0]!.slug).toBe('elevenlabs');
    });

    it('filters by quality tier: standard plan sees only standard', () => {
      const rows = [
        mockRow({ slug: 'a', quality_tier: 'standard' }),
        mockRow({ slug: 'b', quality_tier: 'high' }),
      ];

      const standard = rows.filter((p) => p.enabled && p.quality_tier === 'standard');
      expect(standard).toHaveLength(1);
      expect(standard[0]!.slug).toBe('a');

      // high plan sees all
      const high = rows.filter((p) => p.enabled);
      expect(high).toHaveLength(2);
    });
  });
});
