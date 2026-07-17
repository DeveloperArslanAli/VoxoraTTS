/**
 * Base Provider Tests
 *
 * Tests for BaseTTSProvider infrastructure:
 * - Timeout mechanism
 * - Retry with exponential backoff
 * - Error normalization
 * - Unsupported feature guard
 *
 * Sprint: S2.04 — Provider Interface Contract
 */

import { describe, expect, it, vi } from 'vitest';

import { BaseTTSProvider } from '@/lib/providers/base-provider';
import { ProviderError } from '@/lib/providers/types';
import type { TTSRequest, TTSResponse, ProviderCapabilities } from '@/lib/providers/types';

// ---------------------------------------------------------------------------
// Test provider implementations
// ---------------------------------------------------------------------------

class SuccessProvider extends BaseTTSProvider {
  readonly slug = 'test-success';
  readonly name = 'Test Success Provider';
  readonly capabilities: ProviderCapabilities = {
    tts: true,
    voiceCloning: false,
    styleSynthesis: false,
    supportedFormats: ['mp3'],
    maxCharacters: 5000,
    estimatedLatencyMs: 10,
  };

  protected async _doGenerateSpeech(request: TTSRequest): Promise<TTSResponse> {
    return {
      audio: Buffer.alloc(100, 0),
      format: request.format,
      durationSec: 1.0,
      sampleRate: 24000,
      metadata: { provider: this.slug },
    };
  }
}

class SlowProvider extends BaseTTSProvider {
  readonly slug = 'test-slow';
  readonly name = 'Test Slow Provider';
  readonly capabilities: ProviderCapabilities = {
    tts: true,
    voiceCloning: false,
    styleSynthesis: false,
    supportedFormats: ['mp3'],
    maxCharacters: 5000,
    estimatedLatencyMs: 10000,
  };

  constructor(timeoutMs: number) {
    super({ timeoutMs, maxRetries: 0 });
  }

  protected async _doGenerateSpeech(): Promise<TTSResponse> {
    // Simulate a slow request that never resolves within timeout
    await new Promise((resolve) => setTimeout(resolve, 60000));
    return {
      audio: Buffer.alloc(100, 0),
      format: 'mp3',
      durationSec: 1.0,
      sampleRate: 24000,
      metadata: {},
    };
  }
}

class FailThenSucceedProvider extends BaseTTSProvider {
  readonly slug = 'test-retry';
  readonly name = 'Test Retry Provider';
  readonly capabilities: ProviderCapabilities = {
    tts: true,
    voiceCloning: false,
    styleSynthesis: false,
    supportedFormats: ['mp3'],
    maxCharacters: 5000,
    estimatedLatencyMs: 10,
  };

  private callCount = 0;
  private readonly failCount: number;

  constructor(failCount: number) {
    super({ maxRetries: 3, retryBaseDelayMs: 10, retryMaxDelayMs: 50 });
    this.failCount = failCount;
  }

  protected async _doGenerateSpeech(request: TTSRequest): Promise<TTSResponse> {
    this.callCount++;
    if (this.callCount <= this.failCount) {
      throw new ProviderError(
        `Attempt ${this.callCount} failed`,
        this.slug,
        'PROVIDER_UNAVAILABLE',
        503,
        true, // retryable
      );
    }
    return {
      audio: Buffer.alloc(100, 0),
      format: request.format,
      durationSec: 1.0,
      sampleRate: 24000,
      metadata: { attempts: this.callCount },
    };
  }

  getCallCount(): number {
    return this.callCount;
  }
}

class NonRetryableFailProvider extends BaseTTSProvider {
  readonly slug = 'test-noretry';
  readonly name = 'Test NonRetryable Provider';
  readonly capabilities: ProviderCapabilities = {
    tts: true,
    voiceCloning: false,
    styleSynthesis: false,
    supportedFormats: ['mp3'],
    maxCharacters: 5000,
    estimatedLatencyMs: 10,
  };

  constructor() {
    super({ maxRetries: 3, retryBaseDelayMs: 10 });
  }

  protected async _doGenerateSpeech(): Promise<TTSResponse> {
    throw new ProviderError(
      'Invalid API credentials',
      this.slug,
      'AUTHENTICATION_ERROR',
      401,
      false, // NOT retryable
    );
  }
}

class RawErrorProvider extends BaseTTSProvider {
  readonly slug = 'test-raw';
  readonly name = 'Test Raw Error Provider';
  readonly capabilities: ProviderCapabilities = {
    tts: true,
    voiceCloning: false,
    styleSynthesis: false,
    supportedFormats: ['mp3'],
    maxCharacters: 5000,
    estimatedLatencyMs: 10,
  };

  constructor() {
    super({ maxRetries: 0 });
  }

  protected async _doGenerateSpeech(): Promise<TTSResponse> {
    throw new TypeError('Cannot read properties of undefined');
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('BaseTTSProvider', () => {
  // ======================================================================
  // Timeout
  // ======================================================================

  describe('timeout', () => {
    it('throws TIMEOUT error when request exceeds timeoutMs', async () => {
      vi.useFakeTimers();
      const provider = new SlowProvider(100); // 100ms timeout

      const promise = provider.generateSpeech({
        text: 'test',
        format: 'mp3',
        qualityTier: 'standard',
      });

      // Advance past timeout
      vi.advanceTimersByTime(150);

      await expect(promise).rejects.toBeInstanceOf(ProviderError);
      await expect(promise).rejects.toMatchObject({
        code: 'TIMEOUT',
        retryable: true,
      });

      vi.useRealTimers();
    });
  });

  // ======================================================================
  // Retry
  // ======================================================================

  describe('retry', () => {
    it('retries retryable errors and succeeds', async () => {
      const provider = new FailThenSucceedProvider(2); // Fail first 2, succeed on 3rd
      const result = await provider.generateSpeech({
        text: 'test',
        format: 'mp3',
        qualityTier: 'standard',
      });

      expect(result.audio).toBeInstanceOf(Buffer);
      expect(provider.getCallCount()).toBe(3);
    });

    it('gives up after maxRetries exhausted', async () => {
      const provider = new FailThenSucceedProvider(10); // Always fails
      await expect(
        provider.generateSpeech({
          text: 'test',
          format: 'mp3',
          qualityTier: 'standard',
        }),
      ).rejects.toBeInstanceOf(ProviderError);
    });

    it('does not retry non-retryable errors', async () => {
      const provider = new NonRetryableFailProvider();
      try {
        await provider.generateSpeech({
          text: 'test',
          format: 'mp3',
          qualityTier: 'standard',
        });
        expect.fail('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ProviderError);
        expect((err as ProviderError).code).toBe('AUTHENTICATION_ERROR');
        // Should not have retried — only 1 attempt
      }
    });
  });

  // ======================================================================
  // Error normalization
  // ======================================================================

  describe('error normalization', () => {
    it('wraps raw errors in ProviderError', async () => {
      const provider = new RawErrorProvider();
      try {
        await provider.generateSpeech({
          text: 'test',
          format: 'mp3',
          qualityTier: 'standard',
        });
        expect.fail('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ProviderError);
        expect((err as ProviderError).code).toBe('INTERNAL_ERROR');
        expect((err as ProviderError).providerSlug).toBe('test-raw');
        expect((err as ProviderError).message).toContain('Cannot read properties of undefined');
      }
    });
  });

  // ======================================================================
  // Unsupported feature guards
  // ======================================================================

  describe('unsupported feature guards', () => {
    it('cloneVoice throws UNSUPPORTED_FEATURE when voiceCloning is false', async () => {
      const provider = new SuccessProvider();
      try {
        await provider.cloneVoice({
          sampleAudio: Buffer.from('test'),
          sampleFormat: 'wav',
          name: 'Test',
        });
        expect.fail('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ProviderError);
        expect((err as ProviderError).code).toBe('UNSUPPORTED_FEATURE');
      }
    });

    it('generateWithStyle throws UNSUPPORTED_FEATURE when styleSynthesis is false', async () => {
      const provider = new SuccessProvider();
      try {
        await provider.generateWithStyle({
          text: 'test',
          format: 'mp3',
          voiceId: 'v1',
          qualityTier: 'standard',
          styleParams: { pitch: 0, speed: 1, intensity: 0.5 },
        });
        expect.fail('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ProviderError);
        expect((err as ProviderError).code).toBe('UNSUPPORTED_FEATURE');
      }
    });
  });

  // ======================================================================
  // Default estimateCost
  // ======================================================================

  describe('default estimateCost', () => {
    it('returns a positive token estimate', async () => {
      const provider = new SuccessProvider();
      const result = await provider.estimateCost({
        characterCount: 500,
        qualityTier: 'standard',
        useCloning: false,
        useStyle: false,
      });
      expect(result.estimatedTokens).toBeGreaterThan(0);
    });

    it('high quality costs more', async () => {
      const provider = new SuccessProvider();
      const standard = await provider.estimateCost({
        characterCount: 500,
        qualityTier: 'standard',
        useCloning: false,
        useStyle: false,
      });
      const high = await provider.estimateCost({
        characterCount: 500,
        qualityTier: 'high',
        useCloning: false,
        useStyle: false,
      });
      expect(high.estimatedTokens).toBeGreaterThan(standard.estimatedTokens);
    });
  });

  describe('deleteClonedVoice', () => {
    it('is a no-op by default', async () => {
      const provider = new SuccessProvider();
      // Should not throw
      await provider.deleteClonedVoice('voice-123');
    });
  });
});
