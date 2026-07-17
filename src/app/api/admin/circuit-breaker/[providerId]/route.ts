import { NextRequest, NextResponse } from 'next/server';

import type { CircuitBreakerConfig } from '@/lib/providers/circuit-breaker';
import { CircuitBreakerManager } from '@/lib/providers/circuit-breaker-manager';
import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import {
  circuitBreakerConfigUpdateSchema,
  circuitBreakerHistoryEventTypeSchema,
  circuitBreakerHistoryTriggerSchema,
} from '@/lib/validations/circuit-breaker';
import { parseProviderRuntimeConfig } from '@/lib/validations/provider-config';
import type { Database, Json } from '@/types/database';

type ProviderConfigRow = Database['public']['Tables']['provider_config']['Row'];
type ProviderHealthRow = Database['public']['Tables']['provider_health']['Row'];
type CircuitState = Database['public']['Enums']['circuit_enum'];
type SupabaseErrorLike = {
  code?: string | null;
  message?: string | null;
};

type ProviderDetailRow = Pick<
  ProviderConfigRow,
  'id' | 'name' | 'slug' | 'enabled' | 'weight' | 'priority' | 'timeout_ms' | 'updated_at'
> & {
  config?: ProviderConfigRow['config'] | null;
};

type AdminAuditInsert = Database['public']['Tables']['admin_audit_logs']['Insert'];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

function isValidUuid(value: string) {
  return UUID_REGEX.test(value);
}

function toRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function isMissingTableError(error: SupabaseErrorLike | null | undefined, tableName: string) {
  if (!error) return false;

  const code = (error.code ?? '').toUpperCase();
  const message = (error.message ?? '').toLowerCase();
  const qualified = `public.${tableName}`.toLowerCase();

  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    message.includes(`could not find the table '${qualified}'`) ||
    message.includes(`relation \"${tableName}\" does not exist`) ||
    message.includes(`relation \"${qualified}\" does not exist`)
  );
}

function isMissingProviderConfigConfigColumnError(error: SupabaseErrorLike | null | undefined) {
  if (!error) return false;

  const code = (error.code ?? '').toUpperCase();
  const message = (error.message ?? '').toLowerCase();

  return (
    code === '42703' ||
    message.includes("could not find the 'config' column") ||
    (message.includes('provider_config') &&
      message.includes('config') &&
      message.includes('column'))
  );
}

function isMissingProviderHealthLogsExtendedColumnError(
  error: SupabaseErrorLike | null | undefined,
) {
  if (!error) return false;

  const code = (error.code ?? '').toUpperCase();
  const message = (error.message ?? '').toLowerCase();

  if (code === '42703') {
    return (
      message.includes('provider_health_logs') &&
      (message.includes('event_type') ||
        message.includes('trigger_mode') ||
        message.includes('details'))
    );
  }

  return (
    message.includes('provider_health_logs') &&
    message.includes('column') &&
    (message.includes('event_type') ||
      message.includes('trigger_mode') ||
      message.includes('details'))
  );
}

function toManagerConfig(
  config: ReturnType<typeof parseProviderRuntimeConfig>,
): Partial<CircuitBreakerConfig> {
  return {
    failureThreshold: config.circuitBreaker.failureThreshold,
    cooldownSec: Math.max(10, Math.floor(config.circuitBreaker.cooldownPeriodMs / 1000)),
    halfOpenMaxRequests: config.circuitBreaker.halfOpenMaxAttempts,
  };
}

function resolveLastStateChange(
  providerUpdatedAt: string,
  health: Pick<ProviderHealthRow, 'last_failure_at' | 'last_checked_at' | 'metadata'> | null,
  snapshotLastFailureIso: string | null,
) {
  const metadata = toRecord(health?.metadata ?? null);
  const metadataStateChangedAt =
    typeof metadata.state_changed_at === 'string' ? metadata.state_changed_at : null;

  return (
    metadataStateChangedAt ??
    snapshotLastFailureIso ??
    health?.last_failure_at ??
    health?.last_checked_at ??
    providerUpdatedAt
  );
}

function resolveCooldownRemaining(
  state: CircuitState,
  cooldownPeriodMs: number,
  health: Pick<ProviderHealthRow, 'last_failure_at'> | null,
  snapshotLastFailure: Date | null,
) {
  if (state !== 'open') return 0;

  const startMs = snapshotLastFailure
    ? snapshotLastFailure.getTime()
    : health?.last_failure_at
      ? new Date(health.last_failure_at).getTime()
      : null;

  if (!startMs || Number.isNaN(startMs)) return 0;

  const elapsed = Date.now() - startMs;
  const remaining = cooldownPeriodMs - elapsed;
  return Math.max(0, Math.ceil(remaining / 1000));
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ providerId: string }> },
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { providerId } = await params;
  if (!isValidUuid(providerId)) {
    return jsonError('BAD_REQUEST', 'Invalid provider id.', 400);
  }

  try {
    const admin = await createAdminClient();

    let providerConfigColumnAvailable = true;
    let provider: ProviderDetailRow | null = null;

    const providerResult = await admin
      .from('provider_config')
      .select('id, name, slug, enabled, weight, priority, config, timeout_ms, updated_at')
      .eq('id', providerId)
      .maybeSingle();

    if (providerResult.error) {
      if (!isMissingProviderConfigConfigColumnError(providerResult.error)) {
        throw new Error(providerResult.error.message);
      }

      providerConfigColumnAvailable = false;

      const fallbackProviderResult = await admin
        .from('provider_config')
        .select('id, name, slug, enabled, weight, priority, timeout_ms, updated_at')
        .eq('id', providerId)
        .maybeSingle();

      if (fallbackProviderResult.error) {
        throw new Error(fallbackProviderResult.error.message);
      }

      provider = (fallbackProviderResult.data as ProviderDetailRow | null) ?? null;
    } else {
      provider = (providerResult.data as ProviderDetailRow | null) ?? null;
    }

    if (!provider) {
      return jsonError('NOT_FOUND', 'Provider not found.', 404);
    }

    const healthResult = await admin
      .from('provider_health')
      .select(
        'provider_id, status, circuit_state, failure_count, last_checked_at, last_failure_at, metadata',
      )
      .eq('provider_id', providerId)
      .maybeSingle();

    let health: ProviderHealthRow | null = null;
    if (healthResult.error) {
      if (!isMissingTableError(healthResult.error, 'provider_health')) {
        throw new Error(healthResult.error.message);
      }
    } else {
      health = (healthResult.data ?? null) as ProviderHealthRow | null;
    }

    let events: Array<Partial<Database['public']['Tables']['provider_health_logs']['Row']>> = [];

    const eventsResult = await admin
      .from('provider_health_logs')
      .select(
        'id, event_type, trigger_mode, is_healthy, latency_ms, error_message, details, checked_at',
      )
      .eq('provider_id', providerId)
      .order('checked_at', { ascending: false })
      .limit(20);

    if (eventsResult.error) {
      if (isMissingTableError(eventsResult.error, 'provider_health_logs')) {
        events = [];
      } else if (isMissingProviderHealthLogsExtendedColumnError(eventsResult.error)) {
        const legacyEventsResult = await admin
          .from('provider_health_logs')
          .select('id, is_healthy, latency_ms, error_message, checked_at')
          .eq('provider_id', providerId)
          .order('checked_at', { ascending: false })
          .limit(20);

        if (legacyEventsResult.error) {
          if (!isMissingTableError(legacyEventsResult.error, 'provider_health_logs')) {
            throw new Error(legacyEventsResult.error.message);
          }
        } else {
          events = legacyEventsResult.data ?? [];
        }
      } else {
        throw new Error(eventsResult.error.message);
      }
    } else {
      events = eventsResult.data ?? [];
    }

    const manager = CircuitBreakerManager.getInstance();
    const knownSnapshots = manager.getAllSnapshots();
    const hasInMemorySnapshot = Object.prototype.hasOwnProperty.call(knownSnapshots, provider.slug);

    if (!hasInMemorySnapshot && health?.circuit_state) {
      manager.forceState(provider.slug, health.circuit_state as CircuitState);
    }

    const runtimeConfig = parseProviderRuntimeConfig(
      providerConfigColumnAvailable ? provider.config : null,
    );
    manager.updateProviderConfig(provider.slug, toManagerConfig(runtimeConfig));

    const snapshot = manager.getSnapshot(provider.slug);
    const state = snapshot.state as CircuitState;
    const snapshotLastFailureIso = snapshot.lastFailureAt?.toISOString() ?? null;
    const lastStateChangeAt = resolveLastStateChange(
      provider.updated_at,
      health,
      snapshotLastFailureIso,
    );

    const timeInStateSeconds = Math.max(
      0,
      Math.floor((Date.now() - new Date(lastStateChangeAt).getTime()) / 1000),
    );

    return jsonSuccess({
      provider: {
        id: provider.id,
        name: provider.name,
        slug: provider.slug,
        enabled: provider.enabled,
        weight: provider.weight,
        priority: provider.priority,
        timeout_ms: provider.timeout_ms,
      },
      status: {
        state,
        health_status: health?.status ?? 'healthy',
        failure_count: snapshot.failureCount,
        failure_threshold: runtimeConfig.circuitBreaker.failureThreshold,
        cooldown_remaining_seconds: resolveCooldownRemaining(
          state,
          runtimeConfig.circuitBreaker.cooldownPeriodMs,
          health,
          snapshot.lastFailureAt,
        ),
        last_state_change_at: lastStateChangeAt,
        time_in_state_seconds: Number.isFinite(timeInStateSeconds) ? timeInStateSeconds : 0,
        last_checked_at: health?.last_checked_at ?? null,
      },
      config: runtimeConfig.circuitBreaker,
      recent_events: events.map((row) => {
        const parsedEventType = circuitBreakerHistoryEventTypeSchema.safeParse(
          typeof row.event_type === 'string' ? row.event_type : 'health_check',
        );
        const parsedTrigger = circuitBreakerHistoryTriggerSchema.safeParse(
          typeof row.trigger_mode === 'string' ? row.trigger_mode : 'auto',
        );

        return {
          id: row.id,
          event_type: parsedEventType.success ? parsedEventType.data : 'health_check',
          trigger: parsedTrigger.success ? parsedTrigger.data : 'auto',
          is_healthy: row.is_healthy,
          latency_ms: row.latency_ms,
          error_message: row.error_message,
          details: row.details ?? {},
          checked_at: row.checked_at,
        };
      }),
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[GET /api/admin/circuit-breaker/[providerId]] Failed to load details:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load circuit breaker details.', 500);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ providerId: string }> },
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { providerId } = await params;
  if (!isValidUuid(providerId)) {
    return jsonError('BAD_REQUEST', 'Invalid provider id.', 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('BAD_REQUEST', 'Invalid JSON payload.', 400);
  }

  const parsed = circuitBreakerConfigUpdateSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Validation failed.';
    return jsonError('VALIDATION_ERROR', message, 422);
  }

  try {
    const admin = await createAdminClient();

    const { data: currentProvider, error: providerError } = await admin
      .from('provider_config')
      .select('*')
      .eq('id', providerId)
      .maybeSingle();

    if (providerError) {
      throw new Error(providerError.message);
    }

    const provider = currentProvider as ProviderConfigRow | null;
    if (!provider) {
      return jsonError('NOT_FOUND', 'Provider not found.', 404);
    }

    const currentRuntimeConfig = parseProviderRuntimeConfig(provider.config);
    const nextRuntimeConfig = {
      ...currentRuntimeConfig,
      circuitBreaker: parsed.data,
    };

    const { data: updatedProvider, error: updateError } = await admin
      .from('provider_config')
      .update({
        config: nextRuntimeConfig as unknown as Json,
        updated_at: new Date().toISOString(),
      })
      .eq('id', providerId)
      .select('*')
      .single();

    if (updateError) {
      if (isMissingProviderConfigConfigColumnError(updateError)) {
        return jsonError(
          'SCHEMA_MIGRATION_REQUIRED',
          'Provider runtime config column is missing. Apply pending provider migrations before updating circuit breaker config.',
          503,
        );
      }

      throw new Error(updateError.message);
    }

    if (!updatedProvider) {
      throw new Error('Failed to update provider config.');
    }

    const manager = CircuitBreakerManager.getInstance();
    manager.updateProviderConfig(provider.slug, toManagerConfig(nextRuntimeConfig));

    const auditRow: AdminAuditInsert = {
      admin_user_id: auth.user.id,
      target_user_id: auth.user.id,
      action: 'provider_circuit_config_updated',
      before_value: JSON.stringify(currentRuntimeConfig.circuitBreaker),
      after_value: JSON.stringify(nextRuntimeConfig.circuitBreaker),
      metadata: {
        source: '/api/admin/circuit-breaker/[providerId]#PATCH',
        provider_id: provider.id,
        provider_slug: provider.slug,
      },
    };

    const { error: auditError } = await admin.from('admin_audit_logs').insert(auditRow);

    if (auditError) {
      await admin
        .from('provider_config')
        .update({
          config: currentRuntimeConfig as unknown as Json,
          updated_at: new Date().toISOString(),
        })
        .eq('id', providerId);

      manager.updateProviderConfig(provider.slug, toManagerConfig(currentRuntimeConfig));

      return jsonError(
        'AUDIT_LOG_FAILED',
        'Failed to record circuit breaker config audit trail. Changes were reverted.',
        500,
      );
    }

    return jsonSuccess({
      provider: {
        id: updatedProvider.id,
        name: updatedProvider.name,
        slug: updatedProvider.slug,
      },
      config: parseProviderRuntimeConfig(updatedProvider.config).circuitBreaker,
      updated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error(
      '[PATCH /api/admin/circuit-breaker/[providerId]] Failed to update config:',
      error,
    );
    return jsonError('INTERNAL_ERROR', 'Failed to update circuit breaker config.', 500);
  }
}
