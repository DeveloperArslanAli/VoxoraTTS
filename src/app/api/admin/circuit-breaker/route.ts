import { NextRequest, NextResponse } from 'next/server';

import type { CircuitBreakerConfig } from '@/lib/providers/circuit-breaker';
import { CircuitBreakerManager } from '@/lib/providers/circuit-breaker-manager';
import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import {
  circuitBreakerHistoryEventTypeSchema,
  circuitBreakerHistoryTriggerSchema,
} from '@/lib/validations/circuit-breaker';
import { parseProviderRuntimeConfig } from '@/lib/validations/provider-config';
import type { Database } from '@/types/database';

type ProviderConfigRow = Database['public']['Tables']['provider_config']['Row'];
type ProviderHealthRow = Database['public']['Tables']['provider_health']['Row'];
type CircuitState = Database['public']['Enums']['circuit_enum'];
type SupabaseErrorLike = {
  code?: string | null;
  message?: string | null;
};

type ProviderStatusRow = Pick<
  ProviderConfigRow,
  'id' | 'name' | 'slug' | 'enabled' | 'weight' | 'priority' | 'timeout_ms' | 'updated_at'
> & {
  config?: ProviderConfigRow['config'] | null;
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

function parseIntParam(value: string | null, fallback: number) {
  const parsed = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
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

async function getHistory(request: NextRequest) {
  const admin = await createAdminClient();
  const searchParams = request.nextUrl.searchParams;

  const page = parseIntParam(searchParams.get('page'), 1);
  const limit = Math.min(50, parseIntParam(searchParams.get('limit'), 20));
  const providerId = searchParams.get('providerId');
  const eventType = circuitBreakerHistoryEventTypeSchema.safeParse(
    (searchParams.get('eventType') ?? 'all').toLowerCase(),
  );
  const trigger = circuitBreakerHistoryTriggerSchema.safeParse(
    (searchParams.get('trigger') ?? 'all').toLowerCase(),
  );
  const from = searchParams.get('from');
  const to = searchParams.get('to');

  if (providerId && !isValidUuid(providerId)) {
    return jsonError('BAD_REQUEST', 'Invalid provider id filter.', 400);
  }

  if (!eventType.success) {
    return jsonError('BAD_REQUEST', 'Invalid event type filter.', 400);
  }

  if (!trigger.success) {
    return jsonError('BAD_REQUEST', 'Invalid trigger filter.', 400);
  }

  let query = admin
    .from('provider_health_logs')
    .select(
      'id, provider_id, is_healthy, latency_ms, error_message, event_type, trigger_mode, details, checked_at, provider_config!inner(name, slug)',
      { count: 'exact' },
    )
    .order('checked_at', { ascending: false });

  if (providerId) {
    query = query.eq('provider_id', providerId);
  }

  if (eventType.data !== 'all') {
    query = query.eq('event_type', eventType.data);
  }

  if (trigger.data !== 'all') {
    query = query.eq('trigger_mode', trigger.data);
  }

  if (from) {
    query = query.gte('checked_at', from);
  }

  if (to) {
    query = query.lte('checked_at', to);
  }

  const start = (page - 1) * limit;
  const maxEntries = 200;

  if (start >= maxEntries) {
    return jsonSuccess({
      items: [],
      pagination: {
        page,
        limit,
        total_items: maxEntries,
        total_pages: Math.ceil(maxEntries / limit),
        has_next: false,
        has_prev: page > 1,
      },
      generated_at: new Date().toISOString(),
    });
  }

  const end = Math.min(start + limit - 1, maxEntries - 1);

  const mapRows = (
    rows: Array<
      Partial<Database['public']['Tables']['provider_health_logs']['Row']> & {
        provider_config?:
          | { name: string; slug: string }
          | Array<{ name: string; slug: string }>
          | null;
      }
    >,
  ) =>
    rows.map((row) => {
      const joinedProvider = Array.isArray(row.provider_config)
        ? row.provider_config[0]
        : row.provider_config;

      const parsedEventType = circuitBreakerHistoryEventTypeSchema.safeParse(
        typeof row.event_type === 'string' ? row.event_type : 'health_check',
      );
      const parsedTrigger = circuitBreakerHistoryTriggerSchema.safeParse(
        typeof row.trigger_mode === 'string' ? row.trigger_mode : 'auto',
      );

      return {
        id: row.id,
        provider_id: row.provider_id,
        provider_name: joinedProvider?.name ?? 'Unknown',
        provider_slug: joinedProvider?.slug ?? 'unknown',
        event_type: parsedEventType.success ? parsedEventType.data : 'health_check',
        trigger: parsedTrigger.success ? parsedTrigger.data : 'auto',
        is_healthy: row.is_healthy,
        latency_ms: row.latency_ms,
        error_message: row.error_message,
        details: row.details ?? {},
        checked_at: row.checked_at,
      };
    });

  const legacySelect =
    'id, provider_id, is_healthy, latency_ms, error_message, checked_at, provider_config!inner(name, slug)';

  const buildLegacyQuery = () => {
    let legacyQuery = admin
      .from('provider_health_logs')
      .select(legacySelect, { count: 'exact' })
      .order('checked_at', { ascending: false });

    if (providerId) {
      legacyQuery = legacyQuery.eq('provider_id', providerId);
    }

    if (from) {
      legacyQuery = legacyQuery.gte('checked_at', from);
    }

    if (to) {
      legacyQuery = legacyQuery.lte('checked_at', to);
    }

    return legacyQuery;
  };

  const respondWithRows = (
    data: Array<
      Partial<Database['public']['Tables']['provider_health_logs']['Row']> & {
        provider_config?:
          | { name: string; slug: string }
          | Array<{ name: string; slug: string }>
          | null;
      }
    >,
    count: number | null,
  ) => {
    const boundedTotal = Math.min(count ?? 0, maxEntries);
    const totalPages = Math.max(1, Math.ceil(boundedTotal / limit));

    return jsonSuccess({
      items: mapRows(data),
      pagination: {
        page,
        limit,
        total_items: boundedTotal,
        total_pages: totalPages,
        has_next: page < totalPages,
        has_prev: page > 1,
      },
      generated_at: new Date().toISOString(),
    });
  };

  const extendedResult = await query.range(start, end);

  if (extendedResult.error) {
    if (isMissingTableError(extendedResult.error, 'provider_health_logs')) {
      return jsonSuccess({
        items: [],
        pagination: {
          page,
          limit,
          total_items: 0,
          total_pages: 1,
          has_next: false,
          has_prev: page > 1,
        },
        generated_at: new Date().toISOString(),
      });
    }

    if (isMissingProviderHealthLogsExtendedColumnError(extendedResult.error)) {
      if (eventType.data !== 'all' || trigger.data !== 'all') {
        return jsonError(
          'SCHEMA_MIGRATION_REQUIRED',
          'History event filters require pending provider health log migrations.',
          503,
        );
      }

      const legacyResult = await buildLegacyQuery().range(start, end);
      if (legacyResult.error) {
        if (isMissingTableError(legacyResult.error, 'provider_health_logs')) {
          return jsonSuccess({
            items: [],
            pagination: {
              page,
              limit,
              total_items: 0,
              total_pages: 1,
              has_next: false,
              has_prev: page > 1,
            },
            generated_at: new Date().toISOString(),
          });
        }

        throw new Error(legacyResult.error.message);
      }

      return respondWithRows(legacyResult.data ?? [], legacyResult.count ?? 0);
    }

    throw new Error(extendedResult.error.message);
  }

  return respondWithRows(extendedResult.data ?? [], extendedResult.count ?? 0);
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const view = (request.nextUrl.searchParams.get('view') ?? 'status').toLowerCase();

  try {
    if (view === 'history') {
      return await getHistory(request);
    }

    const admin = await createAdminClient();

    const healthResultPromise = admin
      .from('provider_health')
      .select(
        'provider_id, status, circuit_state, failure_count, last_checked_at, last_failure_at, metadata',
      );

    const primaryProviderResult = await admin
      .from('provider_config')
      .select('id, name, slug, enabled, weight, priority, config, timeout_ms, updated_at')
      .order('priority', { ascending: true })
      .order('weight', { ascending: false });

    let providerRows: ProviderStatusRow[] = [];
    let providerConfigColumnAvailable = true;

    if (primaryProviderResult.error) {
      if (!isMissingProviderConfigConfigColumnError(primaryProviderResult.error)) {
        throw new Error(primaryProviderResult.error.message);
      }

      providerConfigColumnAvailable = false;

      const fallbackProviderResult = await admin
        .from('provider_config')
        .select('id, name, slug, enabled, weight, priority, timeout_ms, updated_at')
        .order('priority', { ascending: true })
        .order('weight', { ascending: false });

      if (fallbackProviderResult.error) {
        throw new Error(fallbackProviderResult.error.message);
      }

      providerRows = (fallbackProviderResult.data ?? []) as ProviderStatusRow[];
    } else {
      providerRows = (primaryProviderResult.data ?? []) as ProviderStatusRow[];
    }

    const healthResult = await healthResultPromise;

    let healthRows: Array<
      Pick<
        ProviderHealthRow,
        | 'provider_id'
        | 'status'
        | 'circuit_state'
        | 'failure_count'
        | 'last_checked_at'
        | 'last_failure_at'
        | 'metadata'
      >
    > = [];

    if (healthResult.error) {
      if (!isMissingTableError(healthResult.error, 'provider_health')) {
        throw new Error(healthResult.error.message);
      }
    } else {
      healthRows = healthResult.data ?? [];
    }

    const healthByProviderId = new Map(healthRows.map((row) => [row.provider_id, row]));

    const manager = CircuitBreakerManager.getInstance();
    const knownSnapshots = manager.getAllSnapshots();

    const items = providerRows.map((provider) => {
      const health = healthByProviderId.get(provider.id) ?? null;
      const runtimeConfig = parseProviderRuntimeConfig(
        providerConfigColumnAvailable ? provider.config : null,
      );

      const hasInMemorySnapshot = Object.prototype.hasOwnProperty.call(
        knownSnapshots,
        provider.slug,
      );
      if (!hasInMemorySnapshot && health?.circuit_state) {
        manager.forceState(provider.slug, health.circuit_state as CircuitState);
      }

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

      return {
        id: provider.id,
        name: provider.name,
        slug: provider.slug,
        enabled: provider.enabled,
        weight: provider.weight,
        priority: provider.priority,
        state,
        health_status: health?.status ?? 'healthy',
        failure_count: snapshot.failureCount,
        failure_threshold: runtimeConfig.circuitBreaker.failureThreshold,
        last_state_change_at: lastStateChangeAt,
        cooldown_remaining_seconds: resolveCooldownRemaining(
          state,
          runtimeConfig.circuitBreaker.cooldownPeriodMs,
          health,
          snapshot.lastFailureAt,
        ),
        time_in_state_seconds: Number.isFinite(timeInStateSeconds) ? timeInStateSeconds : 0,
        last_checked_at: health?.last_checked_at ?? null,
        config: runtimeConfig.circuitBreaker,
        monitor_window_seconds: Math.floor(runtimeConfig.circuitBreaker.monitorWindow / 1000),
        timeout_ms: provider.timeout_ms,
      };
    });

    return jsonSuccess({
      providers: items,
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[GET /api/admin/circuit-breaker] Failed to load circuit breaker status:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load circuit breaker controls.', 500);
  }
}
