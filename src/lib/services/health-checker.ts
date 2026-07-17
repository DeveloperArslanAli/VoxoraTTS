import { createAdminClient } from '@/lib/supabase/server';
import type { Database, Json } from '@/types/database';
import type {
  AlertRule,
  MonitoringAlertItem,
  MonitoringAlertsResponseData,
  MonitoringAlertRulesResponseData,
  MonitoringComponentHealth,
  MonitoringComponentId,
  MonitoringErrorTimelinePoint,
  MonitoringHealthResponseData,
  MonitoringLatencyTimelinePoint,
  MonitoringMetricsResponseData,
  MonitoringOverallStatus,
  MonitoringPeriod,
  MonitoringRecentErrorItem,
} from '@/types/monitoring';
import { getStorageDashboardData } from '@/lib/services/storage-cleanup';

const FIVE_MINUTES_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

type AdminClient = Awaited<ReturnType<typeof createAdminClient>>;

type MonitoringHealthCheckRow = Database['public']['Tables']['monitoring_health_checks']['Row'];
type MonitoringAlertRuleRow = Database['public']['Tables']['monitoring_alert_rules']['Row'];
type MonitoringAlertRow = Database['public']['Tables']['monitoring_alerts']['Row'];

type MonitoringAlertUpdate = Database['public']['Tables']['monitoring_alerts']['Update'];

type MonitoringAlertInsert = Database['public']['Tables']['monitoring_alerts']['Insert'];
type MonitoringAlertRuleMutation = Pick<
  Database['public']['Tables']['monitoring_alert_rules']['Row'],
  'id' | 'component' | 'metric' | 'operator' | 'threshold' | 'unit' | 'severity' | 'enabled'
>;

type ProviderConfigRow = Pick<
  Database['public']['Tables']['provider_config']['Row'],
  'id' | 'name' | 'slug' | 'enabled' | 'priority' | 'timeout_ms'
>;

type ProviderHealthRow = Pick<
  Database['public']['Tables']['provider_health']['Row'],
  | 'provider_id'
  | 'status'
  | 'latency_ms'
  | 'success_rate'
  | 'failure_count'
  | 'circuit_state'
  | 'last_checked_at'
>;

type ProviderHealthLogRow = Pick<
  Database['public']['Tables']['provider_health_logs']['Row'],
  'provider_id' | 'is_healthy' | 'latency_ms' | 'checked_at' | 'error_message'
>;

type UsageLogRow = Pick<
  Database['public']['Tables']['usage_logs']['Row'],
  'id' | 'user_id' | 'status' | 'latency_ms' | 'error_message' | 'created_at'
>;

type TtsJobStatusRow = Pick<
  Database['public']['Tables']['tts_jobs']['Row'],
  'status' | 'created_at'
>;
type ProfileDisplayRow = Pick<
  Database['public']['Tables']['profiles']['Row'],
  'id' | 'display_name'
>;

interface ComponentCheckResult {
  id: MonitoringComponentId;
  label: string;
  status: 'healthy' | 'degraded' | 'down';
  latency_ms: number | null;
  last_checked_at: string;
  details: Record<string, unknown>;
}

interface RunHealthCheckOptions {
  baseUrl?: string | null;
  actorUserId?: string | null;
  trigger: 'auto' | 'manual';
  admin?: AdminClient;
}

interface TimelineAggregate {
  sum: number;
  count: number;
}

interface ErrorTimelineAggregate {
  tts_error_count: number;
  auth_error_count: number;
  storage_error_count: number;
  other_error_count: number;
}

interface RuleMetricValues {
  database_latency_ms: number | null;
  auth_error_rate_pct: number | null;
  storage_usage_pct: number | null;
  tts_provider_latency_ms: number | null;
  tts_provider_error_rate_pct: number | null;
  api_error_rate_pct: number | null;
  queue_depth_count: number | null;
}

type SupabaseErrorLike = {
  code?: string | null;
  message?: string | null;
};

type SchemaDependencyError = Error & {
  code: 'SCHEMA_DEPENDENCY_MISSING';
  dependency: {
    type: 'table';
    name: string;
  };
};

function nowIso() {
  return new Date().toISOString();
}

function agoIso(ms: number) {
  return new Date(Date.now() - ms).toISOString();
}

function asRecord(value: unknown): Record<string, unknown> {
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

function schemaDependencyError(tableName: string, operation: string): SchemaDependencyError {
  const error = new Error(
    `Required database object public.${tableName} is missing. Apply pending migrations before attempting to ${operation}.`,
  ) as SchemaDependencyError;

  error.name = 'SchemaDependencyError';
  error.code = 'SCHEMA_DEPENDENCY_MISSING';
  error.dependency = {
    type: 'table',
    name: `public.${tableName}`,
  };

  return error;
}

function roundTo(value: number, digits: number) {
  return Number(value.toFixed(digits));
}

function average(values: number[]) {
  if (values.length === 0) return null;
  return roundTo(values.reduce((sum, value) => sum + value, 0) / values.length, 2);
}

function percentile(values: number[], fraction: number) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.max(0, Math.ceil(sorted.length * fraction) - 1);
  const value = sorted[index] ?? sorted[sorted.length - 1] ?? 0;
  return roundTo(value, 2);
}

function rate(numerator: number, denominator: number) {
  if (denominator <= 0) return null;
  return roundTo((numerator / denominator) * 100, 2);
}

function componentStatusFromProvider(
  status: ProviderHealthRow['status'] | null | undefined,
): 'healthy' | 'degraded' | 'down' {
  if (status === 'healthy') return 'healthy';
  if (status === 'degraded') return 'degraded';
  return 'down';
}

function buildBucketStart(timestampIso: string) {
  const timestamp = new Date(timestampIso).getTime();
  return Math.floor(timestamp / FIVE_MINUTES_MS) * FIVE_MINUTES_MS;
}

function initTimeline(fromIso: string, toIso: string) {
  const from = new Date(fromIso).getTime();
  const to = new Date(toIso).getTime();

  const points: number[] = [];
  for (let ts = from; ts <= to; ts += FIVE_MINUTES_MS) {
    points.push(ts);
  }

  return points;
}

function deriveOverallStatus(components: MonitoringComponentHealth[]): MonitoringOverallStatus {
  if (components.some((component) => component.status === 'down')) return 'down';
  if (components.some((component) => component.status === 'degraded')) return 'degraded';
  return 'healthy';
}

function toMonitoringComponent(
  result: ComponentCheckResult,
  uptime: number | null,
): MonitoringComponentHealth {
  return {
    id: result.id,
    label: result.label,
    status: result.status,
    latency_ms: result.latency_ms,
    uptime_pct_24h: uptime,
    last_checked_at: result.last_checked_at,
    details: result.details,
  };
}

function compareAgainstThreshold(
  current: number,
  operator: AlertRule['operator'],
  threshold: number,
) {
  if (operator === '>') return current > threshold;
  if (operator === '>=') return current >= threshold;
  return current < threshold;
}

function ruleValue(rule: MonitoringAlertRuleRow, values: RuleMetricValues): number | null {
  if (rule.component === 'database' && rule.metric === 'latency') {
    return values.database_latency_ms;
  }

  if (rule.component === 'auth' && rule.metric === 'error_rate') {
    return values.auth_error_rate_pct;
  }

  if (rule.component === 'storage_any' && rule.metric === 'storage') {
    return values.storage_usage_pct;
  }

  if (rule.component === 'tts_provider' && rule.metric === 'latency') {
    return values.tts_provider_latency_ms;
  }

  if (rule.component === 'tts_provider' && rule.metric === 'error_rate') {
    return values.tts_provider_error_rate_pct;
  }

  if (rule.component === 'api' && rule.metric === 'error_rate') {
    return values.api_error_rate_pct;
  }

  if (rule.component === 'queue' && rule.metric === 'queue_depth') {
    return values.queue_depth_count;
  }

  return null;
}

function ruleMessage(rule: MonitoringAlertRuleRow, current: number) {
  return (
    `${rule.component} ${rule.metric} reached ${current.toFixed(2)}${rule.unit} ` +
    `(threshold ${rule.operator} ${rule.threshold}${rule.unit}).`
  );
}

function mapAlertRow(row: MonitoringAlertRow): MonitoringAlertItem {
  return {
    id: row.id,
    rule_id: row.rule_id,
    component: row.component,
    metric: row.metric,
    current_value: Number(row.current_value),
    threshold: Number(row.threshold),
    unit: row.unit,
    severity: row.severity,
    status: row.status,
    message: row.message,
    note: row.note,
    triggered_at: row.triggered_at,
    acknowledged_at: row.acknowledged_at,
    acknowledged_by: row.acknowledged_by,
    resolved_at: row.resolved_at,
    resolved_by: row.resolved_by,
    updated_at: row.updated_at,
  };
}

function mapRuleRow(row: MonitoringAlertRuleRow): AlertRule {
  return {
    id: row.id,
    component: row.component,
    metric: row.metric,
    operator: row.operator,
    threshold: Number(row.threshold),
    unit: row.unit,
    severity: row.severity,
    enabled: row.enabled,
    created_at: row.created_at,
    updated_at: row.updated_at,
    updated_by: row.updated_by,
  };
}

async function getProviderChecks(admin: AdminClient): Promise<ComponentCheckResult[]> {
  const [providerResult, providerHealthResult] = await Promise.all([
    admin
      .from('provider_config')
      .select('id, name, slug, enabled, priority, timeout_ms')
      .order('priority', { ascending: true })
      .limit(2),
    admin
      .from('provider_health')
      .select(
        'provider_id, status, latency_ms, success_rate, failure_count, circuit_state, last_checked_at',
      ),
  ]);

  const firstError = providerResult.error ?? providerHealthResult.error;
  if (firstError) {
    throw new Error(firstError.message);
  }

  const providers = (providerResult.data ?? []) as ProviderConfigRow[];
  const providerHealthRows = (providerHealthResult.data ?? []) as ProviderHealthRow[];

  const providerIds = providers.map((provider) => provider.id);

  let providerLogs: ProviderHealthLogRow[] = [];
  if (providerIds.length > 0) {
    const { data, error } = await admin
      .from('provider_health_logs')
      .select('provider_id, is_healthy, latency_ms, checked_at, error_message')
      .in('provider_id', providerIds)
      .gte('checked_at', agoIso(DAY_MS));

    if (error) throw new Error(error.message);
    providerLogs = (data ?? []) as ProviderHealthLogRow[];
  }

  const providerHealthById = new Map(providerHealthRows.map((row) => [row.provider_id, row]));
  const logsByProviderId = new Map<string, ProviderHealthLogRow[]>();

  for (const row of providerLogs) {
    const list = logsByProviderId.get(row.provider_id) ?? [];
    list.push(row);
    logsByProviderId.set(row.provider_id, list);
  }

  const checks: ComponentCheckResult[] = [];

  for (const slot of [0, 1] as const) {
    const provider = providers[slot] ?? null;
    const id: MonitoringComponentId = slot === 0 ? 'tts_provider_primary' : 'tts_provider_backup';
    const label = slot === 0 ? 'TTS Provider 1 (Primary)' : 'TTS Provider 2 (Backup)';

    if (!provider) {
      checks.push({
        id,
        label,
        status: 'down',
        latency_ms: null,
        last_checked_at: nowIso(),
        details: {
          reason: 'Provider slot not configured.',
        },
      });
      continue;
    }

    const health = providerHealthById.get(provider.id) ?? null;
    const logs = logsByProviderId.get(provider.id) ?? [];
    const healthyCount = logs.filter((row) => row.is_healthy).length;
    const uptime = rate(healthyCount, logs.length);

    checks.push({
      id,
      label,
      status: !provider.enabled ? 'down' : componentStatusFromProvider(health?.status),
      latency_ms: health?.latency_ms ?? null,
      last_checked_at: health?.last_checked_at ?? nowIso(),
      details: {
        provider_id: provider.id,
        provider_name: provider.name,
        provider_slug: provider.slug,
        provider_priority: provider.priority,
        timeout_ms: provider.timeout_ms,
        success_rate: health?.success_rate ?? null,
        failure_count: health?.failure_count ?? 0,
        circuit_state: health?.circuit_state ?? 'closed',
        uptime_pct_24h: uptime,
      },
    });
  }

  return checks;
}

async function checkDatabase(admin: AdminClient): Promise<ComponentCheckResult> {
  const startedAt = Date.now();

  try {
    const { error } = await admin.from('plans').select('id').limit(1);
    if (error) throw new Error(error.message);

    const latencyMs = Date.now() - startedAt;

    return {
      id: 'supabase_database',
      label: 'Supabase Database',
      status: latencyMs > 2000 ? 'degraded' : 'healthy',
      latency_ms: latencyMs,
      last_checked_at: nowIso(),
      details: {
        query: 'plans.select(id).limit(1)',
      },
    };
  } catch (error) {
    return {
      id: 'supabase_database',
      label: 'Supabase Database',
      status: 'down',
      latency_ms: Date.now() - startedAt,
      last_checked_at: nowIso(),
      details: {
        error: error instanceof Error ? error.message : 'Database check failed.',
      },
    };
  }
}

async function checkAuth(admin: AdminClient): Promise<ComponentCheckResult> {
  const startedAt = Date.now();

  try {
    const { error } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 1,
    });

    if (error) throw new Error(error.message);

    const latencyMs = Date.now() - startedAt;

    return {
      id: 'supabase_auth',
      label: 'Supabase Auth',
      status: latencyMs > 2000 ? 'degraded' : 'healthy',
      latency_ms: latencyMs,
      last_checked_at: nowIso(),
      details: {
        endpoint: 'auth.admin.listUsers',
      },
    };
  } catch (error) {
    return {
      id: 'supabase_auth',
      label: 'Supabase Auth',
      status: 'down',
      latency_ms: Date.now() - startedAt,
      last_checked_at: nowIso(),
      details: {
        error: error instanceof Error ? error.message : 'Auth check failed.',
      },
    };
  }
}

async function checkStorage(admin: AdminClient): Promise<ComponentCheckResult> {
  const startedAt = Date.now();

  try {
    const { error } = await admin.storage.from('audio').list('', {
      limit: 1,
      offset: 0,
    });

    if (error) throw new Error(error.message);

    const latencyMs = Date.now() - startedAt;

    return {
      id: 'supabase_storage',
      label: 'Supabase Storage',
      status: latencyMs > 2000 ? 'degraded' : 'healthy',
      latency_ms: latencyMs,
      last_checked_at: nowIso(),
      details: {
        bucket: 'audio',
      },
    };
  } catch (error) {
    return {
      id: 'supabase_storage',
      label: 'Supabase Storage',
      status: 'down',
      latency_ms: Date.now() - startedAt,
      last_checked_at: nowIso(),
      details: {
        error: error instanceof Error ? error.message : 'Storage check failed.',
      },
    };
  }
}

async function checkVercelFunction(
  baseUrl: string | null | undefined,
): Promise<ComponentCheckResult> {
  const startedAt = Date.now();

  if (!baseUrl) {
    return {
      id: 'vercel_functions',
      label: 'Vercel Functions',
      status: 'degraded',
      latency_ms: null,
      last_checked_at: nowIso(),
      details: {
        warning: 'Unable to derive base URL for internal health probe.',
      },
    };
  }

  try {
    const response = await fetch(`${baseUrl}/api/health`, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'x-monitoring-probe': 'true',
      },
    });

    const latencyMs = Date.now() - startedAt;
    const payload = await response
      .json()
      .catch(() => ({ status: response.ok ? 'healthy' : 'unhealthy' }));

    const status =
      response.ok && payload.status !== 'unhealthy'
        ? payload.status === 'degraded'
          ? 'degraded'
          : 'healthy'
        : 'down';

    return {
      id: 'vercel_functions',
      label: 'Vercel Functions',
      status,
      latency_ms: latencyMs,
      last_checked_at: nowIso(),
      details: {
        url: '/api/health',
        http_status: response.status,
        health_status: payload.status ?? null,
      },
    };
  } catch (error) {
    return {
      id: 'vercel_functions',
      label: 'Vercel Functions',
      status: 'down',
      latency_ms: Date.now() - startedAt,
      last_checked_at: nowIso(),
      details: {
        error: error instanceof Error ? error.message : 'Function probe failed.',
      },
    };
  }
}

async function persistHealthChecks(
  admin: AdminClient,
  checks: ComponentCheckResult[],
  trigger: 'auto' | 'manual',
  actorUserId: string | null | undefined,
) {
  const rows: Database['public']['Tables']['monitoring_health_checks']['Insert'][] = checks.map(
    (check) => ({
      component: check.id,
      is_healthy: check.status !== 'down',
      latency_ms: check.latency_ms,
      checked_at: check.last_checked_at,
      details: {
        ...check.details,
        trigger,
        actor_user_id: actorUserId ?? null,
        status: check.status,
      } as unknown as Json,
    }),
  );

  const { error } = await admin.from('monitoring_health_checks').insert(rows);
  if (error) {
    if (isMissingTableError(error, 'monitoring_health_checks')) {
      return;
    }

    throw new Error(error.message);
  }
}

async function uptimeByComponent(admin: AdminClient) {
  const { data, error } = await admin
    .from('monitoring_health_checks')
    .select('component, is_healthy')
    .gte('checked_at', agoIso(DAY_MS));

  if (error) {
    if (isMissingTableError(error, 'monitoring_health_checks')) {
      return new Map<MonitoringComponentId, number | null>();
    }

    throw new Error(error.message);
  }

  const map = new Map<MonitoringComponentId, { healthy: number; total: number }>();

  for (const row of (data ?? []) as MonitoringHealthCheckRow[]) {
    const current = map.get(row.component as MonitoringComponentId) ?? { healthy: 0, total: 0 };
    current.total += 1;
    if (row.is_healthy) current.healthy += 1;
    map.set(row.component as MonitoringComponentId, current);
  }

  const uptime = new Map<MonitoringComponentId, number | null>();

  for (const [component, values] of map.entries()) {
    uptime.set(component, rate(values.healthy, values.total));
  }

  return uptime;
}

async function collectRuleMetricValues(
  admin: AdminClient,
  checks: ComponentCheckResult[],
): Promise<RuleMetricValues> {
  const componentMap = new Map(checks.map((check) => [check.id, check]));

  const databaseLatency = componentMap.get('supabase_database')?.latency_ms ?? null;

  const authChecksResult = await admin
    .from('monitoring_health_checks')
    .select('is_healthy')
    .eq('component', 'supabase_auth')
    .gte('checked_at', agoIso(DAY_MS));

  let authRows: Array<{ is_healthy: boolean }> = [];
  if (authChecksResult.error) {
    if (!isMissingTableError(authChecksResult.error, 'monitoring_health_checks')) {
      throw new Error(authChecksResult.error.message);
    }
  } else {
    authRows = (authChecksResult.data ?? []) as Array<{ is_healthy: boolean }>;
  }

  const authFailures = authRows.filter((row) => !row.is_healthy).length;

  const apiChecksResult = await admin
    .from('monitoring_health_checks')
    .select('is_healthy')
    .eq('component', 'vercel_functions')
    .gte('checked_at', agoIso(DAY_MS));

  let apiRows: Array<{ is_healthy: boolean }> = [];
  if (apiChecksResult.error) {
    if (!isMissingTableError(apiChecksResult.error, 'monitoring_health_checks')) {
      throw new Error(apiChecksResult.error.message);
    }
  } else {
    apiRows = (apiChecksResult.data ?? []) as Array<{ is_healthy: boolean }>;
  }

  const apiFailures = apiRows.filter((row) => !row.is_healthy).length;

  const providerIds = checks
    .filter((check) => check.id === 'tts_provider_primary' || check.id === 'tts_provider_backup')
    .map((check) => check.details.provider_id)
    .filter((value): value is string => typeof value === 'string');

  let ttsProviderErrorRate: number | null = null;

  if (providerIds.length > 0) {
    const providerLogsResult = await admin
      .from('provider_health_logs')
      .select('is_healthy')
      .in('provider_id', providerIds)
      .gte('checked_at', agoIso(DAY_MS));

    if (providerLogsResult.error) throw new Error(providerLogsResult.error.message);

    const providerLogs = (providerLogsResult.data ?? []) as Array<{ is_healthy: boolean }>;
    const unhealthyLogs = providerLogs.filter((row) => !row.is_healthy).length;
    ttsProviderErrorRate = rate(unhealthyLogs, providerLogs.length);
  }

  let storageUsagePct: number | null = null;
  try {
    const storageDashboard = await getStorageDashboardData(admin);
    const maxBucketUsagePct = storageDashboard.buckets.reduce(
      (max, bucket) => Math.max(max, bucket.usage_pct),
      0,
    );
    storageUsagePct = roundTo(maxBucketUsagePct, 2);
  } catch (error) {
    console.warn(
      '[Monitoring] Storage dashboard metrics are unavailable. Storage alert evaluation will be skipped for this cycle.',
      error,
    );
  }

  const queueDepthResult = await admin
    .from('tts_jobs')
    .select('*', { count: 'exact', head: true })
    .in('status', ['pending', 'processing']);

  if (queueDepthResult.error) throw new Error(queueDepthResult.error.message);

  const ttsLatencyMs =
    [
      componentMap.get('tts_provider_primary')?.latency_ms,
      componentMap.get('tts_provider_backup')?.latency_ms,
    ]
      .filter((value): value is number => typeof value === 'number')
      .sort((a, b) => b - a)[0] ?? null;

  return {
    database_latency_ms: databaseLatency,
    auth_error_rate_pct: rate(authFailures, authRows.length),
    storage_usage_pct: storageUsagePct,
    tts_provider_latency_ms: ttsLatencyMs,
    tts_provider_error_rate_pct: ttsProviderErrorRate,
    api_error_rate_pct: rate(apiFailures, apiRows.length),
    queue_depth_count: queueDepthResult.count ?? 0,
  };
}

async function evaluateAndPersistAlerts(
  admin: AdminClient,
  checks: ComponentCheckResult[],
  actorUserId: string | null | undefined,
) {
  const [rulesResult, openAlertsResult] = await Promise.all([
    admin
      .from('monitoring_alert_rules')
      .select('*')
      .order('severity', { ascending: false })
      .order('component', { ascending: true }),
    admin.from('monitoring_alerts').select('*').in('status', ['active', 'acknowledged']),
  ]);

  const firstError = rulesResult.error ?? openAlertsResult.error;
  if (firstError) {
    if (
      isMissingTableError(firstError, 'monitoring_alert_rules') ||
      isMissingTableError(firstError, 'monitoring_alerts')
    ) {
      return;
    }

    throw new Error(firstError.message);
  }

  const rules = (rulesResult.data ?? []) as MonitoringAlertRuleRow[];
  const openAlerts = (openAlertsResult.data ?? []) as MonitoringAlertRow[];

  const openByRuleId = new Map<string, MonitoringAlertRow[]>();
  for (const alert of openAlerts) {
    if (!alert.rule_id) continue;
    const list = openByRuleId.get(alert.rule_id) ?? [];
    list.push(alert);
    openByRuleId.set(alert.rule_id, list);
  }

  const metricValues = await collectRuleMetricValues(admin, checks);
  const now = nowIso();

  for (const rule of rules) {
    const openForRule = openByRuleId.get(rule.id) ?? [];
    const currentValue = ruleValue(rule, metricValues);

    const shouldResolveBecauseDisabled = !rule.enabled;

    if (currentValue === null) {
      if (shouldResolveBecauseDisabled && openForRule.length > 0) {
        for (const alert of openForRule) {
          const updates: MonitoringAlertUpdate = {
            status: 'resolved',
            resolved_at: now,
            resolved_by: actorUserId ?? null,
            note: 'Rule disabled by admin.',
            updated_at: now,
          };

          const { error } = await admin
            .from('monitoring_alerts')
            .update(updates)
            .eq('id', alert.id);
          if (error) {
            if (isMissingTableError(error, 'monitoring_alerts')) {
              return;
            }

            throw new Error(error.message);
          }
        }
      }

      continue;
    }

    const breached = rule.enabled
      ? compareAgainstThreshold(currentValue, rule.operator, Number(rule.threshold))
      : false;

    if (breached) {
      if (openForRule.length > 0) {
        for (const alert of openForRule) {
          const updates: MonitoringAlertUpdate = {
            current_value: currentValue,
            threshold: Number(rule.threshold),
            severity: rule.severity,
            message: ruleMessage(rule, currentValue),
            updated_at: now,
          };

          const { error } = await admin
            .from('monitoring_alerts')
            .update(updates)
            .eq('id', alert.id);
          if (error) {
            if (isMissingTableError(error, 'monitoring_alerts')) {
              return;
            }

            throw new Error(error.message);
          }
        }
      } else {
        const insert: MonitoringAlertInsert = {
          rule_id: rule.id,
          component: rule.component,
          metric: rule.metric,
          current_value: currentValue,
          threshold: Number(rule.threshold),
          unit: rule.unit,
          severity: rule.severity,
          status: 'active',
          message: ruleMessage(rule, currentValue),
          triggered_at: now,
          updated_at: now,
        };

        const { error } = await admin.from('monitoring_alerts').insert(insert);
        if (error) {
          if (isMissingTableError(error, 'monitoring_alerts')) {
            return;
          }

          throw new Error(error.message);
        }
      }
    } else if (openForRule.length > 0) {
      for (const alert of openForRule) {
        const updates: MonitoringAlertUpdate = {
          status: 'resolved',
          resolved_at: now,
          resolved_by: actorUserId ?? null,
          note: alert.note ?? 'Auto-resolved after metric recovered.',
          updated_at: now,
        };

        const { error } = await admin.from('monitoring_alerts').update(updates).eq('id', alert.id);
        if (error) {
          if (isMissingTableError(error, 'monitoring_alerts')) {
            return;
          }

          throw new Error(error.message);
        }
      }
    }
  }
}

export async function runMonitoringHealthCheck(
  options: RunHealthCheckOptions,
): Promise<MonitoringHealthResponseData> {
  const admin = options.admin ?? (await createAdminClient());

  const [databaseCheck, authCheck, storageCheck, vercelCheck, providerChecks] = await Promise.all([
    checkDatabase(admin),
    checkAuth(admin),
    checkStorage(admin),
    checkVercelFunction(options.baseUrl),
    getProviderChecks(admin),
  ]);

  const checks = [databaseCheck, authCheck, storageCheck, ...providerChecks, vercelCheck];

  await persistHealthChecks(admin, checks, options.trigger, options.actorUserId ?? null);

  const uptimeMap = await uptimeByComponent(admin);

  const components = checks.map((check) =>
    toMonitoringComponent(check, uptimeMap.get(check.id) ?? null),
  );

  await evaluateAndPersistAlerts(admin, checks, options.actorUserId ?? null);

  return {
    overall_status: deriveOverallStatus(components),
    checked_at: nowIso(),
    components,
  };
}

function aggregateTimeline(rows: Array<{ timestamp: string; value: number | null }>) {
  const map = new Map<number, TimelineAggregate>();

  for (const row of rows) {
    if (typeof row.value !== 'number') continue;

    const bucket = buildBucketStart(row.timestamp);
    const current = map.get(bucket) ?? { sum: 0, count: 0 };
    current.sum += row.value;
    current.count += 1;
    map.set(bucket, current);
  }

  return map;
}

function aggregateErrorTimeline(
  rows: Array<{ timestamp: string; type: keyof ErrorTimelineAggregate }>,
) {
  const map = new Map<number, ErrorTimelineAggregate>();

  for (const row of rows) {
    const bucket = buildBucketStart(row.timestamp);
    const current =
      map.get(bucket) ??
      ({
        tts_error_count: 0,
        auth_error_count: 0,
        storage_error_count: 0,
        other_error_count: 0,
      } as ErrorTimelineAggregate);

    current[row.type] += 1;
    map.set(bucket, current);
  }

  return map;
}

function periodStart(period: MonitoringPeriod) {
  if (period === '1h') return agoIso(60 * 60 * 1000);
  if (period === '24h') return agoIso(DAY_MS);
  return agoIso(7 * DAY_MS);
}

function buildLatencyTimeline(
  fromIso: string,
  toIso: string,
  apiRows: Array<{ timestamp: string; value: number | null }>,
  dbRows: Array<{ timestamp: string; value: number | null }>,
  ttsRows: Array<{ timestamp: string; value: number | null }>,
): MonitoringLatencyTimelinePoint[] {
  const buckets = initTimeline(fromIso, toIso);
  const apiAggregate = aggregateTimeline(apiRows);
  const dbAggregate = aggregateTimeline(dbRows);
  const ttsAggregate = aggregateTimeline(ttsRows);

  return buckets.map((bucket) => {
    const api = apiAggregate.get(bucket);
    const db = dbAggregate.get(bucket);
    const tts = ttsAggregate.get(bucket);

    return {
      timestamp: new Date(bucket).toISOString(),
      api_latency_ms: api ? roundTo(api.sum / api.count, 2) : null,
      db_latency_ms: db ? roundTo(db.sum / db.count, 2) : null,
      tts_latency_ms: tts ? roundTo(tts.sum / tts.count, 2) : null,
    };
  });
}

function buildErrorTimeline(
  fromIso: string,
  toIso: string,
  rows: Array<{ timestamp: string; type: keyof ErrorTimelineAggregate }>,
): MonitoringErrorTimelinePoint[] {
  const buckets = initTimeline(fromIso, toIso);
  const aggregate = aggregateErrorTimeline(rows);

  return buckets.map((bucket) => {
    const value =
      aggregate.get(bucket) ??
      ({
        tts_error_count: 0,
        auth_error_count: 0,
        storage_error_count: 0,
        other_error_count: 0,
      } as ErrorTimelineAggregate);

    return {
      timestamp: new Date(bucket).toISOString(),
      ...value,
    };
  });
}

async function recentErrors(admin: AdminClient, monitoringChecks: MonitoringHealthCheckRow[]) {
  const { data: usageErrorRows, error } = await admin
    .from('usage_logs')
    .select('id, user_id, status, error_message, created_at')
    .eq('status', 'failed')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) throw new Error(error.message);

  const usageRows = (usageErrorRows ?? []) as UsageLogRow[];

  const userIds = [...new Set(usageRows.map((row) => row.user_id))];
  let profiles: ProfileDisplayRow[] = [];

  if (userIds.length > 0) {
    const profilesResult = await admin
      .from('profiles')
      .select('id, display_name')
      .in('id', userIds);

    if (profilesResult.error) throw new Error(profilesResult.error.message);
    profiles = (profilesResult.data ?? []) as ProfileDisplayRow[];
  }

  const profileMap = new Map(profiles.map((profile) => [profile.id, profile.display_name]));

  const usageErrors: MonitoringRecentErrorItem[] = usageRows.map((row) => ({
    id: `usage-${row.id}`,
    timestamp: row.created_at,
    type: 'tts_error',
    user_id: row.user_id,
    user_display_name: profileMap.get(row.user_id) ?? null,
    message: row.error_message ?? 'TTS generation failed.',
  }));

  const componentErrors: MonitoringRecentErrorItem[] = monitoringChecks
    .filter((row) => !row.is_healthy)
    .map((row) => {
      const details = asRecord(row.details);
      const message =
        typeof details.error === 'string'
          ? details.error
          : typeof details.warning === 'string'
            ? details.warning
            : 'Component health check failed.';

      const type: MonitoringRecentErrorItem['type'] =
        row.component === 'supabase_auth'
          ? 'auth_error'
          : row.component === 'supabase_storage'
            ? 'storage_error'
            : 'other_error';

      return {
        id: `check-${row.id}`,
        timestamp: row.checked_at,
        type,
        user_id: null,
        user_display_name: null,
        message,
      };
    });

  return [...usageErrors, ...componentErrors]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 50);
}

export async function getMonitoringMetrics(
  period: MonitoringPeriod,
  adminClient?: AdminClient,
): Promise<MonitoringMetricsResponseData> {
  const admin = adminClient ?? (await createAdminClient());

  const start = periodStart(period);
  const oneHourStart = agoIso(60 * 60 * 1000);
  const dayStart = agoIso(DAY_MS);
  const now = nowIso();

  const [
    monitoringChecksResult,
    ttsLatencyResult,
    ttsFailureTimelineResult,
    ttsJobs1hTotalResult,
    ttsJobs1hFailedResult,
    ttsJobs24hTotalResult,
    ttsJobs24hFailedResult,
  ] = await Promise.all([
    admin
      .from('monitoring_health_checks')
      .select('id, component, is_healthy, latency_ms, details, checked_at')
      .gte('checked_at', start)
      .order('checked_at', { ascending: false })
      .limit(2000),
    admin
      .from('usage_logs')
      .select('created_at, latency_ms')
      .not('latency_ms', 'is', null)
      .gte('created_at', start)
      .order('created_at', { ascending: true })
      .limit(10000),
    admin
      .from('tts_jobs')
      .select('status, created_at')
      .in('status', ['failed', 'timeout'])
      .gte('created_at', start)
      .order('created_at', { ascending: true })
      .limit(10000),
    admin
      .from('tts_jobs')
      .select('*', { head: true, count: 'exact' })
      .gte('created_at', oneHourStart),
    admin
      .from('tts_jobs')
      .select('*', { head: true, count: 'exact' })
      .in('status', ['failed', 'timeout'])
      .gte('created_at', oneHourStart),
    admin.from('tts_jobs').select('*', { head: true, count: 'exact' }).gte('created_at', dayStart),
    admin
      .from('tts_jobs')
      .select('*', { head: true, count: 'exact' })
      .in('status', ['failed', 'timeout'])
      .gte('created_at', dayStart),
  ]);

  const firstError =
    monitoringChecksResult.error ??
    ttsLatencyResult.error ??
    ttsFailureTimelineResult.error ??
    ttsJobs1hTotalResult.error ??
    ttsJobs1hFailedResult.error ??
    ttsJobs24hTotalResult.error ??
    ttsJobs24hFailedResult.error;

  const monitoringChecksMissing = isMissingTableError(
    monitoringChecksResult.error,
    'monitoring_health_checks',
  );

  if (
    ttsLatencyResult.error ||
    ttsFailureTimelineResult.error ||
    ttsJobs1hTotalResult.error ||
    ttsJobs1hFailedResult.error ||
    ttsJobs24hTotalResult.error ||
    ttsJobs24hFailedResult.error
  ) {
    throw new Error(firstError?.message ?? 'Failed to load monitoring metrics.');
  }

  if (monitoringChecksResult.error && !monitoringChecksMissing) {
    throw new Error(monitoringChecksResult.error.message);
  }

  const monitoringChecks = monitoringChecksMissing
    ? ([] as MonitoringHealthCheckRow[])
    : ((monitoringChecksResult.data ?? []) as MonitoringHealthCheckRow[]);
  const ttsLatencyRows = (ttsLatencyResult.data ?? []) as Array<{
    created_at: string;
    latency_ms: number;
  }>;
  const ttsFailureRows = (ttsFailureTimelineResult.data ?? []) as TtsJobStatusRow[];

  const apiChecks1h = monitoringChecks.filter(
    (row) => row.component === 'vercel_functions' && row.checked_at >= oneHourStart,
  );
  const apiChecks24h = monitoringChecks.filter(
    (row) => row.component === 'vercel_functions' && row.checked_at >= dayStart,
  );
  const authChecks24h = monitoringChecks.filter(
    (row) => row.component === 'supabase_auth' && row.checked_at >= dayStart,
  );
  const dbChecks1h = monitoringChecks.filter(
    (row) => row.component === 'supabase_database' && row.checked_at >= oneHourStart,
  );

  const apiLatencies1h = apiChecks1h
    .map((row) => row.latency_ms)
    .filter((value): value is number => typeof value === 'number');

  const dbLatencies1h = dbChecks1h
    .map((row) => row.latency_ms)
    .filter((value): value is number => typeof value === 'number');

  const ttsLatencies1h = ttsLatencyRows
    .filter((row) => row.created_at >= oneHourStart)
    .map((row) => row.latency_ms)
    .filter((value): value is number => typeof value === 'number');

  const latencyTimeline = buildLatencyTimeline(
    start,
    now,
    monitoringChecks
      .filter((row) => row.component === 'vercel_functions')
      .map((row) => ({ timestamp: row.checked_at, value: row.latency_ms })),
    monitoringChecks
      .filter((row) => row.component === 'supabase_database')
      .map((row) => ({ timestamp: row.checked_at, value: row.latency_ms })),
    ttsLatencyRows.map((row) => ({ timestamp: row.created_at, value: row.latency_ms })),
  );

  const errorTimelineRows: Array<{ timestamp: string; type: keyof ErrorTimelineAggregate }> = [];

  for (const row of ttsFailureRows) {
    errorTimelineRows.push({ timestamp: row.created_at, type: 'tts_error_count' });
  }

  for (const row of monitoringChecks) {
    if (row.is_healthy) continue;

    if (row.component === 'supabase_auth') {
      errorTimelineRows.push({ timestamp: row.checked_at, type: 'auth_error_count' });
      continue;
    }

    if (row.component === 'supabase_storage') {
      errorTimelineRows.push({ timestamp: row.checked_at, type: 'storage_error_count' });
      continue;
    }

    errorTimelineRows.push({ timestamp: row.checked_at, type: 'other_error_count' });
  }

  const errorTimeline = buildErrorTimeline(start, now, errorTimelineRows);

  const recentErrorItems = await recentErrors(admin, monitoringChecks);

  return {
    period,
    generated_at: nowIso(),
    latency_cards: {
      avg_api_response_ms_1h: average(apiLatencies1h),
      tts_p50_ms: percentile(ttsLatencies1h, 0.5),
      tts_p95_ms: percentile(ttsLatencies1h, 0.95),
      db_p95_ms: percentile(dbLatencies1h, 0.95),
    },
    error_rate_cards: {
      tts_failure_rate_1h: rate(ttsJobs1hFailedResult.count ?? 0, ttsJobs1hTotalResult.count ?? 0),
      tts_failure_rate_24h: rate(
        ttsJobs24hFailedResult.count ?? 0,
        ttsJobs24hTotalResult.count ?? 0,
      ),
      api_5xx_rate_1h: rate(
        apiChecks1h.filter((row) => !row.is_healthy).length,
        apiChecks1h.length,
      ),
      api_5xx_rate_24h: rate(
        apiChecks24h.filter((row) => !row.is_healthy).length,
        apiChecks24h.length,
      ),
      auth_failure_rate_24h: rate(
        authChecks24h.filter((row) => !row.is_healthy).length,
        authChecks24h.length,
      ),
    },
    latency_timeline: latencyTimeline,
    error_timeline: errorTimeline,
    recent_errors: recentErrorItems,
  };
}

export async function getMonitoringAlertRules(
  adminClient?: AdminClient,
): Promise<MonitoringAlertRulesResponseData> {
  const admin = adminClient ?? (await createAdminClient());

  const { data, error } = await admin
    .from('monitoring_alert_rules')
    .select('*')
    .order('severity', { ascending: false })
    .order('component', { ascending: true })
    .order('metric', { ascending: true });

  if (error) {
    if (isMissingTableError(error, 'monitoring_alert_rules')) {
      return {
        rules: [],
        generated_at: nowIso(),
      };
    }

    throw new Error(error.message);
  }

  return {
    rules: ((data ?? []) as MonitoringAlertRuleRow[]).map(mapRuleRow),
    generated_at: nowIso(),
  };
}

export async function updateMonitoringAlertRules(
  rules: MonitoringAlertRuleMutation[],
  actorUserId: string,
  adminClient?: AdminClient,
): Promise<MonitoringAlertRulesResponseData> {
  const admin = adminClient ?? (await createAdminClient());

  for (const rule of rules) {
    const updates: Database['public']['Tables']['monitoring_alert_rules']['Update'] = {
      component: rule.component,
      metric: rule.metric,
      operator: rule.operator,
      threshold: rule.threshold,
      unit: rule.unit,
      severity: rule.severity,
      enabled: rule.enabled,
      updated_by: actorUserId,
      updated_at: nowIso(),
    };

    const { error } = await admin.from('monitoring_alert_rules').update(updates).eq('id', rule.id);
    if (error) {
      if (isMissingTableError(error, 'monitoring_alert_rules')) {
        throw schemaDependencyError('monitoring_alert_rules', 'update monitoring alert rules');
      }

      throw new Error(error.message);
    }
  }

  return getMonitoringAlertRules(admin);
}

export async function getMonitoringAlerts(
  adminClient?: AdminClient,
): Promise<MonitoringAlertsResponseData> {
  const admin = adminClient ?? (await createAdminClient());

  const [activeResult, historyResult] = await Promise.all([
    admin
      .from('monitoring_alerts')
      .select('*')
      .in('status', ['active', 'acknowledged'])
      .order('triggered_at', { ascending: false })
      .limit(100),
    admin
      .from('monitoring_alerts')
      .select('*')
      .eq('status', 'resolved')
      .order('triggered_at', { ascending: false })
      .limit(100),
  ]);

  const firstError = activeResult.error ?? historyResult.error;
  if (firstError) {
    if (isMissingTableError(firstError, 'monitoring_alerts')) {
      return {
        active_alerts: [],
        history_alerts: [],
        generated_at: nowIso(),
      };
    }

    throw new Error(firstError.message);
  }

  return {
    active_alerts: ((activeResult.data ?? []) as MonitoringAlertRow[]).map(mapAlertRow),
    history_alerts: ((historyResult.data ?? []) as MonitoringAlertRow[]).map(mapAlertRow),
    generated_at: nowIso(),
  };
}

export async function updateMonitoringAlertStatus(
  alertId: string,
  action: 'acknowledge' | 'resolve',
  actorUserId: string,
  note?: string,
  adminClient?: AdminClient,
): Promise<MonitoringAlertItem> {
  const admin = adminClient ?? (await createAdminClient());

  const { data: existing, error: existingError } = await admin
    .from('monitoring_alerts')
    .select('*')
    .eq('id', alertId)
    .maybeSingle();

  if (existingError) {
    if (isMissingTableError(existingError, 'monitoring_alerts')) {
      throw schemaDependencyError('monitoring_alerts', 'update monitoring alert status');
    }

    throw new Error(existingError.message);
  }

  if (!existing) throw new Error('ALERT_NOT_FOUND');

  const now = nowIso();

  const updates: MonitoringAlertUpdate = {
    note: note ?? existing.note,
    updated_at: now,
  };

  if (action === 'acknowledge') {
    if (existing.status === 'resolved') {
      throw new Error('ALERT_ALREADY_RESOLVED');
    }

    updates.status = 'acknowledged';
    updates.acknowledged_at = now;
    updates.acknowledged_by = actorUserId;
  } else {
    updates.status = 'resolved';
    updates.resolved_at = now;
    updates.resolved_by = actorUserId;
  }

  const { data: updated, error } = await admin
    .from('monitoring_alerts')
    .update(updates)
    .eq('id', alertId)
    .select('*')
    .single();

  if (error) {
    if (isMissingTableError(error, 'monitoring_alerts')) {
      throw schemaDependencyError('monitoring_alerts', 'update monitoring alert status');
    }

    throw new Error(error.message);
  }

  return mapAlertRow(updated as MonitoringAlertRow);
}
