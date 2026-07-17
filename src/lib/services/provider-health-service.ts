/**
 * Provider Health Service
 *
 * Reads and writes the `provider_health` table (one row per provider,
 * 1:1 with `provider_config`).  Persists circuit-breaker state and
 * latency / success-rate metrics.
 *
 * Health writes are done via service-role (bypasses RLS) since they
 * originate from server-side orchestration, not user requests.
 *
 * @see docs/07-DATABASE-SCHEMA.md  — §3.10 provider_health
 * @see docs/10-PROVIDER-INTEGRATION-GUIDE.md — §5 Circuit Breaker, §9 Health
 *
 * Sprint: S2.04 — Provider Interface Contract
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/types/database';
import type { CircuitBreakerState } from '@/lib/providers/circuit-breaker';

// ---------------------------------------------------------------------------
// Types (re-export DB row types)
// ---------------------------------------------------------------------------

export type ProviderHealthRow = Database['public']['Tables']['provider_health']['Row'];

export type ProviderHealthInsert = Database['public']['Tables']['provider_health']['Insert'];

export type ProviderHealthUpdate = Database['public']['Tables']['provider_health']['Update'];

/** Health status enum — matches health_status_enum in DB */
export type HealthStatus = Database['public']['Enums']['health_status_enum'];

function toMetadataRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  return { ...(value as Record<string, unknown>) };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Derive a health_status_enum value from success rate and failure count.
 *
 *  ≥ 95% success → healthy
 *  ≥ 80% success → degraded
 *  ≥ 50% success → unhealthy
 *  < 50% (or 5+ consecutive failures) → offline
 */
export function deriveHealthStatus(successRate: number | null, failureCount: number): HealthStatus {
  if (failureCount >= 5) return 'offline';
  if (successRate === null) return 'healthy'; // no data yet
  if (successRate >= 95) return 'healthy';
  if (successRate >= 80) return 'degraded';
  if (successRate >= 50) return 'unhealthy';
  return 'offline';
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export class ProviderHealthService {
  constructor(private readonly supabase: SupabaseClient<Database>) {}

  // =========================================================================
  // Reads
  // =========================================================================

  /** Get health row for a provider by its provider_config.id */
  async getByProviderId(providerId: string): Promise<ProviderHealthRow | null> {
    const { data, error } = await this.supabase
      .from('provider_health')
      .select('*')
      .eq('provider_id', providerId)
      .maybeSingle();

    if (error) throw error;
    return data;
  }

  /** Get health records for all providers, ordered by created_at DESC */
  async getAll(): Promise<ProviderHealthRow[]> {
    const { data, error } = await this.supabase
      .from('provider_health')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data ?? [];
  }

  /**
   * Get the combined provider_config + provider_health view.
   * Useful for the admin dashboard / routing decisions.
   */
  async getProviderWithHealth(): Promise<
    (ProviderHealthRow & {
      provider_config: Database['public']['Tables']['provider_config']['Row'];
    })[]
  > {
    const { data, error } = await this.supabase
      .from('provider_health')
      .select('*, provider_config!inner(*)')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data ?? []) as (ProviderHealthRow & {
      provider_config: Database['public']['Tables']['provider_config']['Row'];
    })[];
  }

  // =========================================================================
  // Writes (service-role — bypasses RLS)
  // =========================================================================

  /**
   * Ensure a health row exists for a provider.
   * If it already exists (UNIQUE on provider_id), this is a no-op.
   */
  async ensureRow(providerId: string): Promise<ProviderHealthRow> {
    // Try to fetch first (most common path)
    const existing = await this.getByProviderId(providerId);
    if (existing) return existing;

    const { data, error } = await this.supabase
      .from('provider_health')
      .insert({
        provider_id: providerId,
        status: 'healthy' as const,
        circuit_state: 'closed' as const,
        failure_count: 0,
        last_checked_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  /**
   * Record a successful provider call.
   * Decrements failure_count toward 0, updates latency, recalculates
   * success rate, and derives the health status.
   */
  async recordSuccess(providerId: string, latencyMs: number): Promise<ProviderHealthRow> {
    const current = await this.ensureRow(providerId);
    const now = new Date().toISOString();

    // Simple sliding approximation: blend new result into existing rate
    const oldRate = current.success_rate ?? 100;
    const newRate = Math.min(100, oldRate * 0.9 + 100 * 0.1); // weighted EMA

    const metadata = toMetadataRecord(current.metadata);
    if (current.circuit_state !== 'closed') {
      metadata.state_changed_at = now;
      metadata.state_change_reason = 'auto_success';
    }

    const updates: ProviderHealthUpdate = {
      latency_ms: latencyMs,
      success_rate: parseFloat(newRate.toFixed(2)),
      failure_count: 0,
      circuit_state: 'closed',
      status: deriveHealthStatus(newRate, 0),
      last_checked_at: now,
      metadata: metadata as unknown as Json,
    };

    const { data, error } = await this.supabase
      .from('provider_health')
      .update(updates)
      .eq('provider_id', providerId)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  /**
   * Record a failed provider call.
   * Increments failure_count, recalculates success rate, updates
   * circuit state, and derives the health status.
   */
  async recordFailure(
    providerId: string,
    circuitState: CircuitBreakerState,
  ): Promise<ProviderHealthRow> {
    const current = await this.ensureRow(providerId);
    const now = new Date().toISOString();

    const newFailureCount = current.failure_count + 1;

    // Blend failure into success rate
    const oldRate = current.success_rate ?? 100;
    const newRate = Math.max(0, oldRate * 0.9 + 0 * 0.1); // weighted EMA

    const metadata = toMetadataRecord(current.metadata);
    if (current.circuit_state !== circuitState) {
      metadata.state_changed_at = now;
      metadata.state_change_reason = 'auto_failure';
    }

    const updates: ProviderHealthUpdate = {
      success_rate: parseFloat(newRate.toFixed(2)),
      failure_count: newFailureCount,
      circuit_state: circuitState,
      status: deriveHealthStatus(newRate, newFailureCount),
      last_checked_at: now,
      last_failure_at: now,
      metadata: metadata as unknown as Json,
    };

    const { data, error } = await this.supabase
      .from('provider_health')
      .update(updates)
      .eq('provider_id', providerId)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  /**
   * Admin action: Force circuit state for a provider.
   * Used by the "Reset Circuit" button (Doc 10 §9.3).
   */
  async forceCircuitState(
    providerId: string,
    circuitState: CircuitBreakerState,
  ): Promise<ProviderHealthRow> {
    const current = await this.ensureRow(providerId);
    const now = new Date().toISOString();
    const metadata = toMetadataRecord(current.metadata);

    metadata.state_changed_at = now;
    metadata.state_change_reason = 'manual_override';
    metadata.manual_override = circuitState === 'open';

    const updates: ProviderHealthUpdate = {
      circuit_state: circuitState,
      last_checked_at: now,
      metadata: metadata as unknown as Json,
    };

    if (circuitState === 'closed') {
      updates.failure_count = 0;
      updates.status = 'healthy';
      updates.last_failure_at = null;
    }

    if (circuitState === 'open') {
      updates.last_failure_at = now;
      updates.status = 'offline';
    }

    const { data, error } = await this.supabase
      .from('provider_health')
      .update(updates)
      .eq('provider_id', providerId)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  /**
   * Store a health-check result (from automated or manual health check).
   */
  async recordHealthCheck(
    providerId: string,
    healthy: boolean,
    latencyMs: number,
  ): Promise<ProviderHealthRow> {
    if (healthy) {
      return this.recordSuccess(providerId, latencyMs);
    }
    // For health-check failures we keep existing circuit state
    const current = await this.ensureRow(providerId);
    const newFailureCount = current.failure_count + 1;

    const updates: ProviderHealthUpdate = {
      latency_ms: latencyMs,
      failure_count: newFailureCount,
      status: deriveHealthStatus(current.success_rate, newFailureCount),
      last_checked_at: new Date().toISOString(),
      last_failure_at: new Date().toISOString(),
    };

    const { data, error } = await this.supabase
      .from('provider_health')
      .update(updates)
      .eq('provider_id', providerId)
      .select()
      .single();

    if (error) throw error;
    return data;
  }
}
