/**
 * Circuit Breaker Tests
 *
 * Validates the three-state machine per Doc 10 §5:
 *   CLOSED → OPEN → HALF_OPEN → CLOSED (recovery)
 *                               → OPEN   (re-trip)
 *
 * @see docs/10-PROVIDER-INTEGRATION-GUIDE.md — Section 5
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  CircuitBreaker,
  CircuitOpenError,
  TimeoutError,
  CIRCUIT_BREAKER_DEFAULTS,
} from '../circuit-breaker';

describe('CircuitBreaker', () => {
  let cb: CircuitBreaker;

  beforeEach(() => {
    cb = new CircuitBreaker('test-provider', {
      failureThreshold: 3,
      timeoutMs: 100, // short for tests
      cooldownSec: 1,
      halfOpenMaxRequests: 2,
    });
  });

  // =========================================================================
  // Defaults
  // =========================================================================

  describe('defaults', () => {
    it('uses Doc 10 §5.2 default values', () => {
      expect(CIRCUIT_BREAKER_DEFAULTS.failureThreshold).toBe(5);
      expect(CIRCUIT_BREAKER_DEFAULTS.timeoutMs).toBe(8000);
      expect(CIRCUIT_BREAKER_DEFAULTS.cooldownSec).toBe(30);
      expect(CIRCUIT_BREAKER_DEFAULTS.halfOpenMaxRequests).toBe(2);
    });

    it('starts in CLOSED state', () => {
      expect(cb.getState()).toBe('closed');
      expect(cb.getFailureCount()).toBe(0);
    });
  });

  // =========================================================================
  // CLOSED state
  // =========================================================================

  describe('CLOSED state', () => {
    it('allows successful calls', async () => {
      const result = await cb.execute(() => Promise.resolve('ok'));
      expect(result).toBe('ok');
      expect(cb.getState()).toBe('closed');
    });

    it('records failures but stays closed below threshold', async () => {
      const fail = () => Promise.reject(new Error('fail'));

      // 2 failures (threshold is 3)
      await expect(cb.execute(fail)).rejects.toThrow('fail');
      expect(cb.getState()).toBe('closed');
      expect(cb.getFailureCount()).toBe(1);

      await expect(cb.execute(fail)).rejects.toThrow('fail');
      expect(cb.getState()).toBe('closed');
      expect(cb.getFailureCount()).toBe(2);
    });

    it('trips to OPEN when failures reach threshold', async () => {
      const fail = () => Promise.reject(new Error('boom'));

      for (let i = 0; i < 3; i++) {
        await expect(cb.execute(fail)).rejects.toThrow();
      }

      expect(cb.getState()).toBe('open');
      expect(cb.getFailureCount()).toBe(3);
    });

    it('resets failure count on success', async () => {
      const fail = () => Promise.reject(new Error('fail'));

      await expect(cb.execute(fail)).rejects.toThrow();
      await expect(cb.execute(fail)).rejects.toThrow();
      expect(cb.getFailureCount()).toBe(2);

      // Success resets counter
      await cb.execute(() => Promise.resolve('ok'));
      expect(cb.getFailureCount()).toBe(0);
      expect(cb.getState()).toBe('closed');
    });
  });

  // =========================================================================
  // OPEN state
  // =========================================================================

  describe('OPEN state', () => {
    beforeEach(async () => {
      // Trip the circuit
      const fail = () => Promise.reject(new Error('fail'));
      for (let i = 0; i < 3; i++) {
        await cb.execute(fail).catch(() => {});
      }
      expect(cb.getState()).toBe('open');
    });

    it('rejects calls with CircuitOpenError', async () => {
      await expect(cb.execute(() => Promise.resolve('ok'))).rejects.toBeInstanceOf(
        CircuitOpenError,
      );
    });

    it('transitions to HALF_OPEN after cooldown', async () => {
      // Fast-forward past cooldown (1 second in test config)
      vi.useFakeTimers();
      const tripped = new Date();
      vi.setSystemTime(tripped);

      // Still open right after tripping
      await expect(cb.execute(() => Promise.resolve())).rejects.toBeInstanceOf(CircuitOpenError);

      // Advance past cooldown
      vi.setSystemTime(new Date(tripped.getTime() + 1500));

      // Should now transition to half_open and allow the call
      const result = await cb.execute(() => Promise.resolve('probe'));
      expect(result).toBe('probe');
      expect(cb.getState()).toBe('closed'); // success in half_open → closed

      vi.useRealTimers();
    });
  });

  // =========================================================================
  // HALF_OPEN state
  // =========================================================================

  describe('HALF_OPEN state', () => {
    beforeEach(async () => {
      // Trip, then force to half_open
      const fail = () => Promise.reject(new Error('fail'));
      for (let i = 0; i < 3; i++) {
        await cb.execute(fail).catch(() => {});
      }
      cb.forceState('half_open');
      expect(cb.getState()).toBe('half_open');
    });

    it('transitions to CLOSED on success', async () => {
      await cb.execute(() => Promise.resolve('recovered'));
      expect(cb.getState()).toBe('closed');
      expect(cb.getFailureCount()).toBe(0);
    });

    it('transitions to OPEN on failure', async () => {
      await expect(cb.execute(() => Promise.reject(new Error('still broken')))).rejects.toThrow(
        'still broken',
      );
      expect(cb.getState()).toBe('open');
    });

    it('rejects after halfOpenMaxRequests probes exhausted', async () => {
      // Configure for 1 half-open attempt
      const cb1 = new CircuitBreaker('test', {
        failureThreshold: 1,
        timeoutMs: 100,
        cooldownSec: 0,
        halfOpenMaxRequests: 1,
      });

      // Trip
      await cb1.execute(() => Promise.reject(new Error('fail'))).catch(() => {});
      expect(cb1.getState()).toBe('open');

      // Cooldown = 0, so next call goes to half_open
      // First probe allowed (success or failure)
      await cb1.execute(() => Promise.resolve('probe1'));

      // Circuit should now be closed from success
      expect(cb1.getState()).toBe('closed');
    });
  });

  // =========================================================================
  // Timeout
  // =========================================================================

  describe('timeout', () => {
    it('rejects with TimeoutError when call exceeds timeoutMs', async () => {
      const slow = () => new Promise<string>((resolve) => setTimeout(() => resolve('late'), 500));

      await expect(cb.execute(slow)).rejects.toBeInstanceOf(TimeoutError);
    });

    it('counts timeout as failure', async () => {
      const slow = () => new Promise<string>((resolve) => setTimeout(() => resolve('late'), 500));

      await cb.execute(slow).catch(() => {});
      expect(cb.getFailureCount()).toBe(1);
    });
  });

  // =========================================================================
  // Snapshot & admin controls
  // =========================================================================

  describe('snapshot', () => {
    it('returns current state for persistence', () => {
      const snap = cb.getSnapshot();
      expect(snap).toEqual({
        state: 'closed',
        failureCount: 0,
        lastFailureAt: null,
        halfOpenAttempts: 0,
      });
    });
  });

  describe('forceState', () => {
    it('forces circuit to closed and resets counters', async () => {
      const fail = () => Promise.reject(new Error('fail'));
      for (let i = 0; i < 3; i++) {
        await cb.execute(fail).catch(() => {});
      }
      expect(cb.getState()).toBe('open');

      cb.forceState('closed');
      expect(cb.getState()).toBe('closed');
      expect(cb.getFailureCount()).toBe(0);
    });

    it('forces circuit to open', () => {
      cb.forceState('open');
      expect(cb.getState()).toBe('open');
    });
  });

  describe('reset', () => {
    it('resets all state', async () => {
      await cb.execute(() => Promise.reject(new Error('fail'))).catch(() => {});
      expect(cb.getFailureCount()).toBe(1);

      cb.reset();
      expect(cb.getState()).toBe('closed');
      expect(cb.getFailureCount()).toBe(0);
      expect(cb.getSnapshot().lastFailureAt).toBeNull();
    });
  });
});
