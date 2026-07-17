/**
 * Provider Health Checker
 *
 * Probes registered TTS providers to assess their health, updating
 * the `provider_health` table and inserting entries into
 * `provider_health_logs` for historical tracking.
 *
 * Designed to be invoked by:
 *   - A cron endpoint (`/api/cron/health-check`) every 5 minutes
 *   - On-demand via the admin dashboard
 *
 * Each check:
 *   1. Retrieves all enabled providers from `provider_config`
 *   2. Calls `provider.healthCheck()` for each registered provider
 *   3. Updates the `provider_health` row (latency, success rate, status)
 *   4. Inserts a `provider_health_logs` row for audit
 *   5. Updates the in-memory `CircuitBreakerManager` state
 *
 * @see docs/10-PROVIDER-INTEGRATION-GUIDE.md — Section 6 (Health checks)
 * @see docs/sprints/phase-2-core-tts/S2.10-second-provider-fallback.md §3.4
 *
 * Sprint: S2.10 — Second Provider + Fallback
 */

import type { ITTSProvider, HealthCheckResult } from './types';
import type { ProviderRegistry } from './registry';
import type { CircuitBreakerManager } from './circuit-breaker-manager';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface HealthCheckEntry {
  providerSlug: string;
  providerId: string | null;
  healthy: boolean;
  latencyMs: number;
  message?: string;
  checkedAt: Date;
}

export interface HealthCheckReport {
  checkedAt: Date;
  results: HealthCheckEntry[];
  totalProviders: number;
  healthyCount: number;
  unhealthyCount: number;
}

/**
 * Dependencies for the health checker — injected for testability.
 */
export interface HealthCheckerDeps {
  /** Look up the provider_config.id by slug */
  getProviderIdBySlug: (slug: string) => Promise<string | null>;
  /** Persist a health check result to the provider_health table */
  recordHealthCheck: (
    providerId: string,
    healthy: boolean,
    latencyMs: number,
    message?: string,
  ) => Promise<void>;
  /** Insert a row into provider_health_logs */
  insertHealthLog: (entry: {
    provider_id: string;
    is_healthy: boolean;
    latency_ms: number;
    error_message?: string;
    event_type?: 'health_check';
    trigger_mode?: 'auto' | 'manual';
    details?: Record<string, unknown>;
    checked_at: string;
  }) => Promise<void>;
}

// ---------------------------------------------------------------------------
// Health Checker
// ---------------------------------------------------------------------------

export class ProviderHealthChecker {
  constructor(
    private readonly registry: ProviderRegistry,
    private readonly cbManager: CircuitBreakerManager,
    private readonly deps: HealthCheckerDeps,
  ) {}

  /**
   * Run health checks against all registered providers.
   * Returns a report summarising the results.
   */
  async checkAll(): Promise<HealthCheckReport> {
    const now = new Date();
    const providers = this.registry.getAll();
    const results: HealthCheckEntry[] = [];

    // Run health checks in parallel (bounded naturally by provider count)
    const checks = providers.map((provider) => this.checkOne(provider, now));
    const settled = await Promise.allSettled(checks);

    for (const result of settled) {
      if (result.status === 'fulfilled') {
        results.push(result.value);
      }
    }

    const healthyCount = results.filter((r) => r.healthy).length;

    return {
      checkedAt: now,
      results,
      totalProviders: providers.length,
      healthyCount,
      unhealthyCount: results.length - healthyCount,
    };
  }

  /**
   * Check a single provider and persist the result.
   */
  async checkOne(provider: ITTSProvider, timestamp?: Date): Promise<HealthCheckEntry> {
    const now = timestamp ?? new Date();
    let result: HealthCheckResult;

    try {
      result = await provider.healthCheck();
    } catch {
      result = {
        healthy: false,
        latencyMs: 0,
        message: 'Health check threw an exception',
      };
    }

    const entry: HealthCheckEntry = {
      providerSlug: provider.slug,
      providerId: null,
      healthy: result.healthy,
      latencyMs: result.latencyMs,
      message: result.message,
      checkedAt: now,
    };

    // Update circuit breaker state based on result
    if (result.healthy) {
      // A successful health check tells the CB the provider may be back
      const breaker = this.cbManager.getBreaker(provider.slug);
      if (breaker.getState() === 'open' || breaker.getState() === 'half_open') {
        breaker.forceState('half_open');
      }
    }

    // Persist to DB (best-effort — don't let DB failures break the check)
    try {
      const providerId = await this.deps.getProviderIdBySlug(provider.slug);
      if (providerId) {
        entry.providerId = providerId;

        await this.deps.recordHealthCheck(
          providerId,
          result.healthy,
          result.latencyMs,
          result.message,
        );

        await this.deps.insertHealthLog({
          provider_id: providerId,
          is_healthy: result.healthy,
          latency_ms: result.latencyMs,
          error_message: result.healthy ? undefined : result.message,
          event_type: 'health_check',
          trigger_mode: 'auto',
          details: {
            source: 'provider_health_checker',
            provider_slug: provider.slug,
          },
          checked_at: now.toISOString(),
        });
      }
    } catch (error) {
      console.error(
        `[HealthChecker] Failed to persist health check for ${provider.slug}:`,
        error instanceof Error ? error.message : error,
      );
    }

    return entry;
  }
}
