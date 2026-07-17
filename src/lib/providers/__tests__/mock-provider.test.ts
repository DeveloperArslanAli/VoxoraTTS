/**
 * Mock Provider Tests
 *
 * Tests specific to MockTTSProvider beyond the generic contract tests:
 * - Failure mode configurations
 * - Latency simulation
 * - Request counter
 * - Intermittent failure pattern
 *
 * Sprint: S2.04 — Provider Interface Contract
 */

import { describe, expect, it, beforeEach } from 'vitest';

import { MockTTSProvider } from '@/lib/providers/mock-provider';
import { ProviderError } from '@/lib/providers/types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function validRequest() {
  return {
    text: 'Test sentence for mock provider.',
    format: 'mp3' as const,
    qualityTier: 'standard' as const,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('MockTTSProvider — Failure Modes', () => {
  // ======================================================================
  // Default (success) mode
  // ======================================================================

  describe('none (default)', () => {
    let provider: MockTTSProvider;

    beforeEach(() => {
      provider = new MockTTSProvider({ latencyMs: 0, failureMode: 'none' });
    });

    it('succeeds on generateSpeech', async () => {
      const result = await provider.generateSpeech(validRequest());
      expect(result.audio).toBeInstanceOf(Buffer);
      expect(result.audio.length).toBeGreaterThan(0);
    });

    it('tracks request count', async () => {
      expect(provider.getRequestCount()).toBe(0);
      await provider.generateSpeech(validRequest());
      expect(provider.getRequestCount()).toBe(1);
      await provider.generateSpeech(validRequest());
      expect(provider.getRequestCount()).toBe(2);
    });

    it('resets request counter', async () => {
      await provider.generateSpeech(validRequest());
      provider.resetCounter();
      expect(provider.getRequestCount()).toBe(0);
    });
  });

  // ======================================================================
  // Always-fail mode
  // ======================================================================

  describe('always fail', () => {
    let provider: MockTTSProvider;

    beforeEach(() => {
      provider = new MockTTSProvider({ latencyMs: 0, failureMode: 'always' });
    });

    it('throws ProviderError on generateSpeech', async () => {
      await expect(provider.generateSpeech(validRequest())).rejects.toBeInstanceOf(ProviderError);
    });

    it('error has PROVIDER_UNAVAILABLE code', async () => {
      try {
        await provider.generateSpeech(validRequest());
        expect.fail('Should have thrown');
      } catch (err) {
        expect((err as ProviderError).code).toBe('PROVIDER_UNAVAILABLE');
      }
    });

    it('healthCheck returns unhealthy', async () => {
      const result = await provider.healthCheck();
      expect(result.healthy).toBe(false);
    });
  });

  // ======================================================================
  // Intermittent failure mode
  // ======================================================================

  describe('intermittent fail', () => {
    let provider: MockTTSProvider;

    beforeEach(() => {
      provider = new MockTTSProvider({
        latencyMs: 0,
        failureMode: 'intermittent',
        failureInterval: 3,
      });
    });

    it('fails every Nth request', async () => {
      // Requests 1, 2 succeed; request 3 fails
      await provider.generateSpeech(validRequest()); // #1 ok
      await provider.generateSpeech(validRequest()); // #2 ok
      await expect(
        provider.generateSpeech(validRequest()), // #3 fails
      ).rejects.toBeInstanceOf(ProviderError);
    });

    it('succeeds again after the failure', async () => {
      await provider.generateSpeech(validRequest()); // #1
      await provider.generateSpeech(validRequest()); // #2
      try {
        await provider.generateSpeech(validRequest()); // #3 fails
      } catch {
        // expected
      }
      // #4 should succeed
      const result = await provider.generateSpeech(validRequest());
      expect(result.audio).toBeInstanceOf(Buffer);
    });
  });

  // ======================================================================
  // Timeout failure mode
  // ======================================================================

  describe('timeout mode', () => {
    it('throws ProviderError with TIMEOUT code', async () => {
      const provider = new MockTTSProvider({
        latencyMs: 0,
        failureMode: 'timeout',
      });

      try {
        await provider.generateSpeech(validRequest());
        expect.fail('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ProviderError);
        expect((err as ProviderError).code).toBe('TIMEOUT');
      }
    });
  });

  // ======================================================================
  // Latency simulation
  // ======================================================================

  describe('latency simulation', () => {
    it('adds latency to requests', async () => {
      const provider = new MockTTSProvider({ latencyMs: 50, failureMode: 'none' });
      const start = Date.now();
      await provider.generateSpeech(validRequest());
      const elapsed = Date.now() - start;
      // Generous threshold: at least 30ms (timers aren't perfectly precise)
      expect(elapsed).toBeGreaterThanOrEqual(30);
    });

    it('zero latency is fast', async () => {
      const provider = new MockTTSProvider({ latencyMs: 0, failureMode: 'none' });
      const start = Date.now();
      await provider.generateSpeech(validRequest());
      const elapsed = Date.now() - start;
      expect(elapsed).toBeLessThan(100); // Should be near-instant
    });
  });
});
