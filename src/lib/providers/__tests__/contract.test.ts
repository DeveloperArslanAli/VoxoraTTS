/**
 * Provider Contract Tests
 *
 * Generic contract test suite that verifies ANY ITTSProvider implementation
 * conforms to the interface specification. Run against MockTTSProvider
 * to validate the contract itself.
 *
 * These tests assert:
 * - Identity properties (slug, name, capabilities)
 * - generateSpeech contract (valid input → valid output)
 * - cloneVoice contract (if capability declared)
 * - generateWithStyle contract (if capability declared)
 * - healthCheck contract
 * - estimateCost contract
 * - Error normalization (ProviderError on failure)
 * - Input validation edge cases
 *
 * Sprint: S2.04 — Provider Interface Contract
 */

import { describe, expect, it, beforeEach } from 'vitest';

import type {
  ITTSProvider,
  TTSRequest,
  TTSResponse,
  CloneRequest,
  StyleRequest,
  CostEstimateRequest,
} from '@/lib/providers/types';
import { ProviderError } from '@/lib/providers/types';
import { MockTTSProvider } from '@/lib/providers/mock-provider';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function validTTSRequest(overrides?: Partial<TTSRequest>): TTSRequest {
  return {
    text: 'Hello, this is a test sentence for TTS generation.',
    format: 'mp3',
    qualityTier: 'standard',
    ...overrides,
  };
}

function validCloneRequest(overrides?: Partial<CloneRequest>): CloneRequest {
  return {
    sampleAudio: Buffer.from('fake-audio-data-for-testing'),
    sampleFormat: 'wav',
    name: 'Test Voice',
    ...overrides,
  };
}

function validStyleRequest(overrides?: Partial<StyleRequest>): StyleRequest {
  return {
    text: 'Hello with style!',
    format: 'mp3',
    voiceId: 'test-voice-123',
    qualityTier: 'high',
    styleParams: { pitch: 0, speed: 1.0, intensity: 0.5 },
    ...overrides,
  };
}

function validCostRequest(overrides?: Partial<CostEstimateRequest>): CostEstimateRequest {
  return {
    characterCount: 500,
    qualityTier: 'standard',
    useCloning: false,
    useStyle: false,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Contract Test Suite — runs against any ITTSProvider
// ---------------------------------------------------------------------------

/**
 * Run the full contract test suite for a provider implementation.
 * Call this from provider-specific test files.
 */
export function runProviderContractTests(
  providerName: string,
  createProvider: () => ITTSProvider,
): void {
  describe(`ITTSProvider Contract: ${providerName}`, () => {
    let provider: ITTSProvider;

    beforeEach(() => {
      provider = createProvider();
    });

    // ===================================================================
    // 1. Identity
    // ===================================================================

    describe('Identity', () => {
      it('has a non-empty slug', () => {
        expect(provider.slug).toBeTruthy();
        expect(typeof provider.slug).toBe('string');
        expect(provider.slug.length).toBeGreaterThan(0);
      });

      it('has a non-empty name', () => {
        expect(provider.name).toBeTruthy();
        expect(typeof provider.name).toBe('string');
        expect(provider.name.length).toBeGreaterThan(0);
      });

      it('slug contains only lowercase alphanumeric and hyphens', () => {
        expect(provider.slug).toMatch(/^[a-z0-9-]+$/);
      });
    });

    // ===================================================================
    // 2. Capabilities
    // ===================================================================

    describe('Capabilities', () => {
      it('declares tts capability as boolean', () => {
        expect(typeof provider.capabilities.tts).toBe('boolean');
      });

      it('declares voiceCloning capability as boolean', () => {
        expect(typeof provider.capabilities.voiceCloning).toBe('boolean');
      });

      it('declares styleSynthesis capability as boolean', () => {
        expect(typeof provider.capabilities.styleSynthesis).toBe('boolean');
      });

      it('supportedFormats is a non-empty array', () => {
        expect(Array.isArray(provider.capabilities.supportedFormats)).toBe(true);
        expect(provider.capabilities.supportedFormats.length).toBeGreaterThan(0);
      });

      it('supportedFormats only contains valid formats', () => {
        for (const format of provider.capabilities.supportedFormats) {
          expect(['mp3', 'wav']).toContain(format);
        }
      });

      it('maxCharacters is a positive number', () => {
        expect(provider.capabilities.maxCharacters).toBeGreaterThan(0);
      });

      it('estimatedLatencyMs is a non-negative number', () => {
        expect(provider.capabilities.estimatedLatencyMs).toBeGreaterThanOrEqual(0);
      });
    });

    // ===================================================================
    // 3. generateSpeech
    // ===================================================================

    describe('generateSpeech', () => {
      it('returns a valid TTSResponse for valid input', async () => {
        const response = await provider.generateSpeech(validTTSRequest());
        assertValidTTSResponse(response);
      });

      it('returned format matches requested format', async () => {
        const fmt = provider.capabilities.supportedFormats[0];
        const response = await provider.generateSpeech(validTTSRequest({ format: fmt }));
        expect(response.format).toBe(fmt);
      });

      it('handles wav format', async () => {
        if (!provider.capabilities.supportedFormats.includes('wav')) return;
        const response = await provider.generateSpeech(validTTSRequest({ format: 'wav' }));
        expect(response.format).toBe('wav');
      });

      it('handles high quality tier', async () => {
        const response = await provider.generateSpeech(validTTSRequest({ qualityTier: 'high' }));
        assertValidTTSResponse(response);
      });

      it('throws ProviderError for empty text', async () => {
        await expect(provider.generateSpeech(validTTSRequest({ text: '' }))).rejects.toBeInstanceOf(
          ProviderError,
        );
      });

      it('throws ProviderError with INVALID_REQUEST code for empty text', async () => {
        try {
          await provider.generateSpeech(validTTSRequest({ text: '' }));
          expect.fail('Should have thrown');
        } catch (err) {
          expect(err).toBeInstanceOf(ProviderError);
          expect((err as ProviderError).code).toBe('INVALID_REQUEST');
        }
      });

      it('throws ProviderError for text exceeding maxCharacters', async () => {
        const longText = 'x'.repeat(provider.capabilities.maxCharacters + 1);
        await expect(
          provider.generateSpeech(validTTSRequest({ text: longText })),
        ).rejects.toBeInstanceOf(ProviderError);
      });

      it('error includes provider slug', async () => {
        try {
          await provider.generateSpeech(validTTSRequest({ text: '' }));
          expect.fail('Should have thrown');
        } catch (err) {
          expect(err).toBeInstanceOf(ProviderError);
          expect((err as ProviderError).providerSlug).toBe(provider.slug);
        }
      });
    });

    // ===================================================================
    // 4. cloneVoice
    // ===================================================================

    describe('cloneVoice', () => {
      if (createProvider().capabilities.voiceCloning) {
        it('returns a valid CloneResponse for valid input', async () => {
          const response = await provider.cloneVoice(validCloneRequest());
          expect(response.providerVoiceId).toBeTruthy();
          expect(typeof response.providerVoiceId).toBe('string');
          expect(response.embeddingData).toBeDefined();
          expect(response.metadata).toBeDefined();
        });

        it('throws ProviderError for empty sample audio', async () => {
          await expect(
            provider.cloneVoice(validCloneRequest({ sampleAudio: Buffer.alloc(0) })),
          ).rejects.toBeInstanceOf(ProviderError);
        });
      } else {
        it('throws UNSUPPORTED_FEATURE for providers without voiceCloning', async () => {
          try {
            await provider.cloneVoice(validCloneRequest());
            expect.fail('Should have thrown');
          } catch (err) {
            expect(err).toBeInstanceOf(ProviderError);
            expect((err as ProviderError).code).toBe('UNSUPPORTED_FEATURE');
          }
        });
      }
    });

    // ===================================================================
    // 5. generateWithStyle
    // ===================================================================

    describe('generateWithStyle', () => {
      if (createProvider().capabilities.styleSynthesis) {
        it('returns a valid TTSResponse for valid input', async () => {
          const response = await provider.generateWithStyle(validStyleRequest());
          assertValidTTSResponse(response);
        });

        it('throws ProviderError for empty text', async () => {
          await expect(
            provider.generateWithStyle(validStyleRequest({ text: '' })),
          ).rejects.toBeInstanceOf(ProviderError);
        });
      } else {
        it('throws UNSUPPORTED_FEATURE for providers without styleSynthesis', async () => {
          try {
            await provider.generateWithStyle(validStyleRequest());
            expect.fail('Should have thrown');
          } catch (err) {
            expect(err).toBeInstanceOf(ProviderError);
            expect((err as ProviderError).code).toBe('UNSUPPORTED_FEATURE');
          }
        });
      }
    });

    // ===================================================================
    // 6. healthCheck
    // ===================================================================

    describe('healthCheck', () => {
      it('returns a valid HealthCheckResult', async () => {
        const result = await provider.healthCheck();
        expect(typeof result.healthy).toBe('boolean');
        expect(typeof result.latencyMs).toBe('number');
        expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      });

      it('message is string or undefined', async () => {
        const result = await provider.healthCheck();
        if (result.message !== undefined) {
          expect(typeof result.message).toBe('string');
        }
      });
    });

    // ===================================================================
    // 7. estimateCost
    // ===================================================================

    describe('estimateCost', () => {
      it('returns a valid CostEstimate', async () => {
        const estimate = await provider.estimateCost(validCostRequest());
        expect(typeof estimate.estimatedTokens).toBe('number');
        expect(estimate.estimatedTokens).toBeGreaterThan(0);
        expect(estimate.breakdown).toBeDefined();
        expect(typeof estimate.breakdown).toBe('object');
      });

      it('high quality costs more than standard', async () => {
        const standard = await provider.estimateCost(validCostRequest({ qualityTier: 'standard' }));
        const high = await provider.estimateCost(validCostRequest({ qualityTier: 'high' }));
        expect(high.estimatedTokens).toBeGreaterThan(standard.estimatedTokens);
      });

      it('cloning adds to cost', async () => {
        const without = await provider.estimateCost(validCostRequest({ useCloning: false }));
        const with_ = await provider.estimateCost(validCostRequest({ useCloning: true }));
        expect(with_.estimatedTokens).toBeGreaterThan(without.estimatedTokens);
      });

      it('style adds to cost', async () => {
        const without = await provider.estimateCost(validCostRequest({ useStyle: false }));
        const with_ = await provider.estimateCost(validCostRequest({ useStyle: true }));
        expect(with_.estimatedTokens).toBeGreaterThan(without.estimatedTokens);
      });

      it('larger text costs more tokens', async () => {
        const short = await provider.estimateCost(validCostRequest({ characterCount: 100 }));
        const long_ = await provider.estimateCost(validCostRequest({ characterCount: 1000 }));
        expect(long_.estimatedTokens).toBeGreaterThan(short.estimatedTokens);
      });
    });
  });
}

// ---------------------------------------------------------------------------
// Assertion helpers
// ---------------------------------------------------------------------------

function assertValidTTSResponse(response: TTSResponse): void {
  expect(response.audio).toBeInstanceOf(Buffer);
  expect(response.audio.length).toBeGreaterThan(0);
  expect(['mp3', 'wav']).toContain(response.format);
  expect(typeof response.durationSec).toBe('number');
  expect(response.durationSec).toBeGreaterThan(0);
  expect(typeof response.sampleRate).toBe('number');
  expect(response.sampleRate).toBeGreaterThan(0);
  expect(response.metadata).toBeDefined();
  expect(typeof response.metadata).toBe('object');
}

// ---------------------------------------------------------------------------
// Run contract suite against MockTTSProvider
// ---------------------------------------------------------------------------

runProviderContractTests('MockTTSProvider', () => new MockTTSProvider({ latencyMs: 0 }));
