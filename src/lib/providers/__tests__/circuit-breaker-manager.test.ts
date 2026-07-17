/**
 * Circuit Breaker Manager Tests
 *
 * Tests for the singleton manager that provides per-provider circuit breakers:
 *   - Lazy breaker creation
 *   - canExecute checks
 *   - execute() delegation
 *   - State management (force, reset)
 *   - Snapshot reporting
 *
 * @see src/lib/providers/circuit-breaker-manager.ts
 *
 * Sprint: S2.10 — Second Provider + Fallback
 */

import { describe, expect, it, afterEach } from 'vitest';

import { CircuitBreakerManager } from '@/lib/providers/circuit-breaker-manager';

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

describe('CircuitBreakerManager', () => {
  afterEach(() => {
    CircuitBreakerManager.resetInstance();
  });

  // =========================================================================
  // Singleton
  // =========================================================================

  describe('singleton', () => {
    it('returns the same instance on multiple calls', () => {
      const a = CircuitBreakerManager.getInstance();
      const b = CircuitBreakerManager.getInstance();
      expect(a).toBe(b);
    });

    it('returns a new instance after resetInstance', () => {
      const a = CircuitBreakerManager.getInstance();
      CircuitBreakerManager.resetInstance();
      const b = CircuitBreakerManager.getInstance();
      expect(a).not.toBe(b);
    });
  });

  // =========================================================================
  // Breaker access
  // =========================================================================

  describe('getBreaker', () => {
    it('lazily creates a breaker for a new slug', () => {
      const mgr = CircuitBreakerManager.getInstance();
      const breaker = mgr.getBreaker('openai-tts');
      expect(breaker).toBeDefined();
      expect(breaker.getState()).toBe('closed');
    });

    it('returns the same breaker for repeated calls with the same slug', () => {
      const mgr = CircuitBreakerManager.getInstance();
      const a = mgr.getBreaker('openai-tts');
      const b = mgr.getBreaker('openai-tts');
      expect(a).toBe(b);
    });

    it('creates different breakers for different slugs', () => {
      const mgr = CircuitBreakerManager.getInstance();
      const a = mgr.getBreaker('openai-tts');
      const b = mgr.getBreaker('elevenlabs-tts');
      expect(a).not.toBe(b);
    });
  });

  // =========================================================================
  // canExecute
  // =========================================================================

  describe('canExecute', () => {
    it('returns true for a brand-new breaker (closed state)', () => {
      const mgr = CircuitBreakerManager.getInstance();
      expect(mgr.canExecute('openai-tts')).toBe(true);
    });

    it('returns false when the circuit is forced open', () => {
      const mgr = CircuitBreakerManager.getInstance();
      mgr.forceState('openai-tts', 'open');
      expect(mgr.canExecute('openai-tts')).toBe(false);
    });

    it('returns true when the circuit is half-open', () => {
      const mgr = CircuitBreakerManager.getInstance();
      mgr.forceState('openai-tts', 'half_open');
      expect(mgr.canExecute('openai-tts')).toBe(true);
    });
  });

  // =========================================================================
  // execute
  // =========================================================================

  describe('execute', () => {
    it('passes through to the breaker and returns the result', async () => {
      const mgr = CircuitBreakerManager.getInstance();
      const result = await mgr.execute('openai-tts', async () => 42);
      expect(result).toBe(42);
    });

    it('records failure in the breaker when the fn throws', async () => {
      const mgr = CircuitBreakerManager.getInstance({
        defaults: {
          failureThreshold: 2,
          cooldownSec: 60,
          halfOpenMaxRequests: 1,
          timeoutMs: 5000,
        },
      });

      // Fail twice to trip the breaker
      for (let i = 0; i < 2; i++) {
        await mgr
          .execute('openai-tts', async () => {
            throw new Error('fail');
          })
          .catch(() => {});
      }

      expect(mgr.getState('openai-tts')).toBe('open');
    });
  });

  // =========================================================================
  // State management
  // =========================================================================

  describe('state management', () => {
    it('getState returns the current state', () => {
      const mgr = CircuitBreakerManager.getInstance();
      expect(mgr.getState('openai-tts')).toBe('closed');
    });

    it('forceState transitions the breaker to the specified state', () => {
      const mgr = CircuitBreakerManager.getInstance();
      mgr.forceState('openai-tts', 'open');
      expect(mgr.getState('openai-tts')).toBe('open');

      mgr.forceState('openai-tts', 'half_open');
      expect(mgr.getState('openai-tts')).toBe('half_open');

      mgr.forceState('openai-tts', 'closed');
      expect(mgr.getState('openai-tts')).toBe('closed');
    });

    it('resetAll resets all breakers to closed', () => {
      const mgr = CircuitBreakerManager.getInstance();
      mgr.forceState('a', 'open');
      mgr.forceState('b', 'half_open');

      mgr.resetAll();

      expect(mgr.getState('a')).toBe('closed');
      expect(mgr.getState('b')).toBe('closed');
    });
  });

  // =========================================================================
  // Snapshots
  // =========================================================================

  describe('getAllSnapshots', () => {
    it('returns an empty object when no breakers exist', () => {
      const mgr = CircuitBreakerManager.getInstance();
      expect(mgr.getAllSnapshots()).toEqual({});
    });

    it('returns snapshots for all known breakers', () => {
      const mgr = CircuitBreakerManager.getInstance();
      mgr.getBreaker('openai-tts');
      mgr.getBreaker('elevenlabs-tts');

      const snapshots = mgr.getAllSnapshots();

      expect(Object.keys(snapshots)).toHaveLength(2);
      expect(snapshots['openai-tts']).toBeDefined();
      expect(snapshots['elevenlabs-tts']).toBeDefined();
      expect(snapshots['openai-tts']!.state).toBe('closed');
    });
  });

  // =========================================================================
  // Per-provider config overrides
  // =========================================================================

  describe('per-provider config', () => {
    it('applies overrides for specific slugs', async () => {
      const mgr = CircuitBreakerManager.getInstance({
        defaults: {
          failureThreshold: 5,
          cooldownSec: 30,
          halfOpenMaxRequests: 2,
          timeoutMs: 5000,
        },
        overrides: {
          'elevenlabs-tts': {
            failureThreshold: 2,
          },
        },
      });

      // Trip ElevenLabs breaker with just 2 failures
      for (let i = 0; i < 2; i++) {
        await mgr
          .execute('elevenlabs-tts', async () => {
            throw new Error('fail');
          })
          .catch(() => {});
      }

      expect(mgr.getState('elevenlabs-tts')).toBe('open');

      // OpenAI breaker should still be closed after 2 failures (threshold is 5)
      for (let i = 0; i < 2; i++) {
        await mgr
          .execute('openai-tts', async () => {
            throw new Error('fail');
          })
          .catch(() => {});
      }

      expect(mgr.getState('openai-tts')).toBe('closed');
    });

    it('updates provider config at runtime', async () => {
      const mgr = CircuitBreakerManager.getInstance();

      mgr.updateProviderConfig('backup-tts', {
        failureThreshold: 2,
      });

      for (let i = 0; i < 2; i++) {
        await mgr
          .execute('backup-tts', async () => {
            throw new Error('fail');
          })
          .catch(() => {});
      }

      expect(mgr.getState('backup-tts')).toBe('open');
      expect(mgr.getConfig('backup-tts').failureThreshold).toBe(2);
    });
  });
});
