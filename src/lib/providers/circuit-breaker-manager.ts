/**
 * Circuit Breaker Manager
 *
 * Manages a map of CircuitBreaker instances, one per provider slug.
 * Provides a centralised API for the orchestrator to check circuit
 * state, execute calls through breakers, and retrieve snapshots for
 * health reporting.
 *
 * Singleton — the orchestrator and health-checker share the same
 * breaker state within a single server process.
 *
 * @see docs/10-PROVIDER-INTEGRATION-GUIDE.md — Section 5
 * @see docs/sprints/phase-2-core-tts/S2.10-second-provider-fallback.md
 *
 * Sprint: S2.10 — Second Provider + Fallback
 */

import {
  CircuitBreaker,
  type CircuitBreakerConfig,
  type CircuitBreakerSnapshot,
  type CircuitBreakerState,
  CIRCUIT_BREAKER_DEFAULTS,
} from './circuit-breaker';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CircuitBreakerManagerConfig {
  /** Default config applied to new breakers */
  defaults: CircuitBreakerConfig;
  /** Per-provider config overrides (keyed by slug) */
  overrides: Record<string, Partial<CircuitBreakerConfig>>;
}

// ---------------------------------------------------------------------------
// Manager
// ---------------------------------------------------------------------------

export class CircuitBreakerManager {
  private static instance: CircuitBreakerManager | null = null;

  private readonly breakers = new Map<string, CircuitBreaker>();
  private readonly managerConfig: CircuitBreakerManagerConfig;

  private constructor(config?: Partial<CircuitBreakerManagerConfig>) {
    this.managerConfig = {
      defaults: config?.defaults ?? { ...CIRCUIT_BREAKER_DEFAULTS },
      overrides: config?.overrides ?? {},
    };
  }

  // =========================================================================
  // Singleton
  // =========================================================================

  static getInstance(config?: Partial<CircuitBreakerManagerConfig>): CircuitBreakerManager {
    if (!CircuitBreakerManager.instance) {
      CircuitBreakerManager.instance = new CircuitBreakerManager(config);
    }
    return CircuitBreakerManager.instance;
  }

  static resetInstance(): void {
    CircuitBreakerManager.instance = null;
  }

  // =========================================================================
  // Breaker access
  // =========================================================================

  /**
   * Get (or lazily create) the circuit breaker for a provider slug.
   */
  getBreaker(slug: string): CircuitBreaker {
    let breaker = this.breakers.get(slug);
    if (!breaker) {
      const overrides = this.managerConfig.overrides[slug];
      const config = { ...this.managerConfig.defaults, ...overrides };
      breaker = new CircuitBreaker(slug, config);
      this.breakers.set(slug, breaker);
    }
    return breaker;
  }

  /**
   * Check whether a provider's circuit allows execution.
   * Returns true for CLOSED, true for HALF_OPEN (within probe limit),
   * false for OPEN.
   */
  canExecute(slug: string): boolean {
    const breaker = this.getBreaker(slug);
    return breaker.getState() !== 'open';
  }

  /**
   * Execute a function through the provider's circuit breaker.
   */
  async execute<T>(slug: string, fn: () => Promise<T>): Promise<T> {
    return this.getBreaker(slug).execute(fn);
  }

  /**
   * Record a manual success (e.g. from a health check probe).
   */
  recordSuccess(slug: string): void {
    const breaker = this.getBreaker(slug);
    breaker.forceState(breaker.getState() === 'half_open' ? 'closed' : breaker.getState());
  }

  /**
   * Get the current state of a provider's circuit.
   */
  getState(slug: string): CircuitBreakerState {
    return this.getBreaker(slug).getState();
  }

  /**
   * Get the latest snapshot for a provider breaker.
   */
  getSnapshot(slug: string): CircuitBreakerSnapshot {
    return this.getBreaker(slug).getSnapshot();
  }

  /**
   * Get the current breaker config for a provider.
   */
  getConfig(slug: string): CircuitBreakerConfig {
    return this.getBreaker(slug).getConfig();
  }

  /**
   * Update breaker config for a provider at runtime.
   * Persists into manager overrides so newly-created breakers use it too.
   */
  updateProviderConfig(slug: string, updates: Partial<CircuitBreakerConfig>): CircuitBreakerConfig {
    const currentOverrides = this.managerConfig.overrides[slug] ?? {};
    this.managerConfig.overrides[slug] = {
      ...currentOverrides,
      ...updates,
    };

    const breaker = this.getBreaker(slug);
    return breaker.updateConfig(updates);
  }

  /**
   * Get a snapshot of all known breakers for monitoring.
   */
  getAllSnapshots(): Record<string, CircuitBreakerSnapshot> {
    const result: Record<string, CircuitBreakerSnapshot> = {};
    for (const [slug, breaker] of this.breakers) {
      result[slug] = breaker.getSnapshot();
    }
    return result;
  }

  /**
   * Force a specific provider's circuit state (admin action).
   */
  forceState(slug: string, newState: CircuitBreakerState): void {
    this.getBreaker(slug).forceState(newState);
  }

  /**
   * Reset all breakers (for testing).
   */
  resetAll(): void {
    for (const breaker of this.breakers.values()) {
      breaker.reset();
    }
  }
}
