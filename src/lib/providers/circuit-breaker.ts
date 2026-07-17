/**
 * Circuit Breaker
 *
 * Protects the system from cascading failures when a TTS provider
 * becomes unreachable or degraded. Implements the three-state machine
 * described in Doc 10 §5:
 *
 *   CLOSED  → (failures ≥ threshold) → OPEN
 *   OPEN    → (cooldown elapsed)     → HALF_OPEN
 *   HALF_OPEN → success              → CLOSED
 *   HALF_OPEN → failure              → OPEN
 *
 * Configuration values default to Doc 10 §5.2.
 *
 * @see docs/10-PROVIDER-INTEGRATION-GUIDE.md — Section 5
 *
 * Sprint: S2.04 — Provider Interface Contract
 */

import { ProviderError } from './types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Circuit breaker states — matches circuit_enum in the database */
export type CircuitBreakerState = 'closed' | 'open' | 'half_open';

/** Configuration for a circuit breaker instance */
export interface CircuitBreakerConfig {
  /** Consecutive failures before tripping to OPEN (default: 5) */
  failureThreshold: number;
  /** Request timeout in ms — exceeding counts as failure (default: 8000) */
  timeoutMs: number;
  /** Seconds to wait in OPEN before transitioning to HALF_OPEN (default: 30) */
  cooldownSec: number;
  /** Max requests allowed in HALF_OPEN to probe recovery (default: 2) */
  halfOpenMaxRequests: number;
}

/** Snapshot of circuit breaker state for persistence / monitoring */
export interface CircuitBreakerSnapshot {
  state: CircuitBreakerState;
  failureCount: number;
  lastFailureAt: Date | null;
  halfOpenAttempts: number;
}

/** Default configuration per Doc 10 §5.2 */
export const CIRCUIT_BREAKER_DEFAULTS: Readonly<CircuitBreakerConfig> = {
  failureThreshold: 5,
  timeoutMs: 8000,
  cooldownSec: 30,
  halfOpenMaxRequests: 2,
} as const;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * Thrown when a call is rejected because the circuit is OPEN.
 */
export class CircuitOpenError extends ProviderError {
  constructor(providerSlug: string) {
    super(
      `Circuit breaker is OPEN for provider "${providerSlug}" — request rejected`,
      providerSlug,
      'PROVIDER_UNAVAILABLE',
      503,
      false, // not retryable through same provider
    );
    this.name = 'CircuitOpenError';
  }
}

/**
 * Thrown when a provider request exceeds the configured timeout.
 */
export class TimeoutError extends ProviderError {
  constructor(providerSlug: string, timeoutMs: number) {
    super(
      `Request to provider "${providerSlug}" timed out after ${timeoutMs}ms`,
      providerSlug,
      'TIMEOUT',
      undefined,
      true, // timeouts are retryable on a different provider
    );
    this.name = 'TimeoutError';
  }
}

// ---------------------------------------------------------------------------
// CircuitBreaker
// ---------------------------------------------------------------------------

export class CircuitBreaker {
  private state: CircuitBreakerState = 'closed';
  private failureCount = 0;
  private lastFailureAt: Date | null = null;
  private halfOpenAttempts = 0;

  private config: CircuitBreakerConfig;

  constructor(
    /** Slug of the provider this breaker protects */
    readonly providerSlug: string,
    config?: Partial<CircuitBreakerConfig>,
  ) {
    this.config = { ...CIRCUIT_BREAKER_DEFAULTS, ...config };
  }

  // =========================================================================
  // Public API
  // =========================================================================

  /**
   * Execute a function through the circuit breaker.
   *
   * - CLOSED  → allow call; record success/failure.
   * - OPEN    → reject immediately unless cooldown elapsed (→ HALF_OPEN).
   * - HALF_OPEN → allow up to `halfOpenMaxRequests` probe calls.
   *
   * The call is also wrapped with a timeout (`config.timeoutMs`).
   */
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    // --- Gate check ---
    if (this.state === 'open') {
      if (this.shouldAttemptReset()) {
        this.state = 'half_open';
        this.halfOpenAttempts = 0;
      } else {
        throw new CircuitOpenError(this.providerSlug);
      }
    }

    if (this.state === 'half_open' && this.halfOpenAttempts >= this.config.halfOpenMaxRequests) {
      throw new CircuitOpenError(this.providerSlug);
    }

    if (this.state === 'half_open') {
      this.halfOpenAttempts++;
    }

    // --- Execute with timeout ---
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new TimeoutError(this.providerSlug, this.config.timeoutMs)),
          this.config.timeoutMs,
        );
      });

      const result = await Promise.race([fn(), timeoutPromise]);

      this.onSuccess();
      return result as T;
    } catch (error) {
      this.onFailure();
      throw error;
    } finally {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
    }
  }

  // =========================================================================
  // State accessors
  // =========================================================================

  /** Current circuit state */
  getState(): CircuitBreakerState {
    return this.state;
  }

  /** Number of consecutive failures */
  getFailureCount(): number {
    return this.failureCount;
  }

  /** Export current state for persistence to provider_health */
  getSnapshot(): CircuitBreakerSnapshot {
    return {
      state: this.state,
      failureCount: this.failureCount,
      lastFailureAt: this.lastFailureAt,
      halfOpenAttempts: this.halfOpenAttempts,
    };
  }

  /** Current breaker configuration */
  getConfig(): CircuitBreakerConfig {
    return { ...this.config };
  }

  /** Apply partial configuration updates at runtime. */
  updateConfig(updates: Partial<CircuitBreakerConfig>): CircuitBreakerConfig {
    this.config = {
      ...this.config,
      ...updates,
    };
    return this.getConfig();
  }

  /**
   * Force the circuit to a specific state.
   * Used by admin "Reset Circuit" action (Doc 10 §9.3).
   */
  forceState(newState: CircuitBreakerState): void {
    this.state = newState;
    if (newState === 'closed') {
      this.failureCount = 0;
      this.halfOpenAttempts = 0;
    }
  }

  /** Reset all counters (e.g. during testing) */
  reset(): void {
    this.state = 'closed';
    this.failureCount = 0;
    this.lastFailureAt = null;
    this.halfOpenAttempts = 0;
  }

  // =========================================================================
  // Internal logic
  // =========================================================================

  private onSuccess(): void {
    if (this.state === 'half_open') {
      // Recovery probe succeeded → close circuit
      this.state = 'closed';
    }
    this.failureCount = 0;
  }

  private onFailure(): void {
    this.failureCount++;
    this.lastFailureAt = new Date();

    if (this.state === 'half_open') {
      // Recovery probe failed → re-open
      this.state = 'open';
    } else if (this.failureCount >= this.config.failureThreshold) {
      // Threshold exceeded → trip circuit
      this.state = 'open';
    }
  }

  private shouldAttemptReset(): boolean {
    if (!this.lastFailureAt) return true;
    const elapsed = Date.now() - this.lastFailureAt.getTime();
    return elapsed >= this.config.cooldownSec * 1000;
  }
}
