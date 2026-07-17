import { NextRequest, NextResponse } from 'next/server';

import { CircuitBreakerManager } from '@/lib/providers/circuit-breaker-manager';
import type { CircuitBreakerState } from '@/lib/providers/circuit-breaker';
import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { ProviderHealthService } from '@/lib/services/provider-health-service';
import {
  circuitBreakerOverrideSchema,
  type CircuitBreakerOverrideAction,
} from '@/lib/validations/circuit-breaker';
import { parseProviderRuntimeConfig } from '@/lib/validations/provider-config';
import type { Database } from '@/types/database';

type ProviderConfigRow = Database['public']['Tables']['provider_config']['Row'];
type ProviderHealthRow = Database['public']['Tables']['provider_health']['Row'];
type AdminAuditInsert = Database['public']['Tables']['admin_audit_logs']['Insert'];
type SupabaseErrorLike = {
  code?: string | null;
  message?: string | null;
};

type CircuitState = Database['public']['Enums']['circuit_enum'];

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

function actionToState(action: CircuitBreakerOverrideAction): CircuitState {
  if (action === 'open') return 'open';
  return 'closed';
}

function actionToEventType(action: CircuitBreakerOverrideAction) {
  if (action === 'open') return 'manual_open' as const;
  if (action === 'close') return 'manual_close' as const;
  return 'reset' as const;
}

function actionToMessage(action: CircuitBreakerOverrideAction) {
  if (action === 'open') return 'Circuit manually opened by admin override.';
  if (action === 'close') return 'Circuit manually closed by admin override.';
  return 'Circuit manually reset by admin override.';
}

function toManagerUpdateConfig(runtimeConfig: ReturnType<typeof parseProviderRuntimeConfig>) {
  return {
    failureThreshold: runtimeConfig.circuitBreaker.failureThreshold,
    cooldownSec: Math.max(10, Math.floor(runtimeConfig.circuitBreaker.cooldownPeriodMs / 1000)),
    halfOpenMaxRequests: runtimeConfig.circuitBreaker.halfOpenMaxAttempts,
  };
}

export async function POST(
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

  const parsed = circuitBreakerOverrideSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Validation failed.';
    return jsonError('VALIDATION_ERROR', message, 422);
  }

  const action = parsed.data.action;

  let admin: Awaited<ReturnType<typeof createAdminClient>> | null = null;
  let provider: ProviderConfigRow | null = null;
  let previousHealth: ProviderHealthRow | null = null;
  let previousState: CircuitBreakerState | null = null;

  try {
    admin = await createAdminClient();

    const { data: providerRow, error: providerError } = await admin
      .from('provider_config')
      .select('*')
      .eq('id', providerId)
      .maybeSingle();

    if (providerError) {
      throw new Error(providerError.message);
    }

    provider = providerRow as ProviderConfigRow | null;
    if (!provider) {
      return jsonError('NOT_FOUND', 'Provider not found.', 404);
    }

    const manager = CircuitBreakerManager.getInstance();
    const runtimeConfig = parseProviderRuntimeConfig(provider.config);
    manager.updateProviderConfig(provider.slug, toManagerUpdateConfig(runtimeConfig));

    const healthService = new ProviderHealthService(admin);
    previousHealth = await healthService.ensureRow(provider.id);
    previousState = manager.getState(provider.slug);

    if (action === 'open' && previousState !== 'open') {
      const [enabledProvidersResult, enabledHealthResult] = await Promise.all([
        admin.from('provider_config').select('id, slug').eq('enabled', true),
        admin.from('provider_health').select('provider_id, circuit_state'),
      ]);

      const firstError = enabledProvidersResult.error ?? enabledHealthResult.error;
      if (firstError) {
        throw new Error(firstError.message);
      }

      const healthByProviderId = new Map(
        (enabledHealthResult.data ?? []).map((row) => [row.provider_id, row.circuit_state]),
      );

      const knownSnapshots = manager.getAllSnapshots();
      let availableProviders = 0;

      for (const enabledProvider of enabledProvidersResult.data ?? []) {
        const hasSnapshot = Object.prototype.hasOwnProperty.call(
          knownSnapshots,
          enabledProvider.slug,
        );
        if (!hasSnapshot) {
          const persistedState = healthByProviderId.get(enabledProvider.id);
          if (persistedState) {
            manager.forceState(enabledProvider.slug, persistedState as CircuitState);
          }
        }

        if (manager.getState(enabledProvider.slug) !== 'open') {
          availableProviders += 1;
        }
      }

      if (availableProviders <= 1) {
        return jsonError(
          'LAST_PROVIDER_BLOCK',
          'Cannot force-open the last available provider circuit.',
          409,
        );
      }
    }

    const nextState = actionToState(action);
    manager.forceState(provider.slug, nextState);
    const nextSnapshot = manager.getSnapshot(provider.slug);

    const now = new Date().toISOString();
    const nextMetadata = {
      ...toRecord(previousHealth.metadata),
      state_changed_at: now,
      state_change_reason: `manual_${action}`,
      manual_override: action === 'open',
      manual_override_at: now,
      manual_override_by: auth.user.id,
      manual_override_action: action,
    };

    const nextFailureCount =
      action === 'open' ? Math.max(previousHealth.failure_count, nextSnapshot.failureCount, 1) : 0;

    const { data: updatedHealth, error: updateHealthError } = await admin
      .from('provider_health')
      .update({
        circuit_state: nextState,
        failure_count: nextFailureCount,
        status: action === 'open' ? 'offline' : 'healthy',
        last_checked_at: now,
        last_failure_at: action === 'open' ? now : null,
        metadata: nextMetadata,
      })
      .eq('provider_id', provider.id)
      .select('*')
      .single();

    if (updateHealthError || !updatedHealth) {
      throw new Error(updateHealthError?.message ?? 'Failed to update provider health state.');
    }

    const healthLogInsert: Database['public']['Tables']['provider_health_logs']['Insert'] = {
      provider_id: provider.id,
      is_healthy: action !== 'open',
      latency_ms: null,
      error_message: actionToMessage(action),
      event_type: actionToEventType(action),
      trigger_mode: 'manual',
      details: {
        admin_user_id: auth.user.id,
        action,
        previous_state: previousState,
        next_state: nextState,
      },
      checked_at: now,
    };

    const { error: logError } = await admin.from('provider_health_logs').insert(healthLogInsert);

    if (logError) {
      if (isMissingProviderHealthLogsExtendedColumnError(logError)) {
        const { error: legacyLogError } = await admin.from('provider_health_logs').insert({
          provider_id: provider.id,
          is_healthy: action !== 'open',
          latency_ms: null,
          error_message: actionToMessage(action),
          checked_at: now,
        });

        if (legacyLogError && !isMissingTableError(legacyLogError, 'provider_health_logs')) {
          throw new Error(legacyLogError.message);
        }
      } else if (!isMissingTableError(logError, 'provider_health_logs')) {
        throw new Error(logError.message);
      }
    }

    const auditRow: AdminAuditInsert = {
      admin_user_id: auth.user.id,
      target_user_id: auth.user.id,
      action: 'provider_circuit_override',
      before_value: previousState,
      after_value: nextState,
      metadata: {
        source: '/api/admin/circuit-breaker/[providerId]/override#POST',
        provider_id: provider.id,
        provider_slug: provider.slug,
        override_action: action,
      },
    };

    const { error: auditError } = await admin.from('admin_audit_logs').insert(auditRow);

    if (auditError) {
      throw new Error(auditError.message);
    }

    return jsonSuccess({
      provider: {
        id: provider.id,
        name: provider.name,
        slug: provider.slug,
      },
      override: {
        action,
        previous_state: previousState,
        current_state: nextState,
        changed_at: now,
        admin_user_id: auth.user.id,
      },
      health: {
        status: updatedHealth.status,
        circuit_state: updatedHealth.circuit_state,
        failure_count: updatedHealth.failure_count,
        last_checked_at: updatedHealth.last_checked_at,
      },
    });
  } catch (error) {
    if (provider && previousState) {
      CircuitBreakerManager.getInstance().forceState(provider.slug, previousState as CircuitState);
    }

    if (admin && previousHealth) {
      await admin
        .from('provider_health')
        .update({
          circuit_state: previousHealth.circuit_state,
          failure_count: previousHealth.failure_count,
          status: previousHealth.status,
          last_checked_at: previousHealth.last_checked_at,
          last_failure_at: previousHealth.last_failure_at,
          metadata: previousHealth.metadata,
          latency_ms: previousHealth.latency_ms,
          success_rate: previousHealth.success_rate,
        })
        .eq('provider_id', previousHealth.provider_id);
    }

    console.error(
      '[POST /api/admin/circuit-breaker/[providerId]/override] Failed to apply override:',
      error,
    );
    return jsonError('INTERNAL_ERROR', 'Failed to apply circuit breaker override.', 500);
  }
}
