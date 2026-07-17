'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Loader2, PlugZap, RefreshCw } from 'lucide-react';
import { useParams } from 'next/navigation';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import {
  HealthLogTable,
  type HealthLogItem,
  type HealthLogPagination,
  type HealthLogStatusFilter,
} from '@/components/admin/health-log-table';
import { LatencyChart, type ProviderChartPoint } from '@/components/admin/latency-chart';
import { SuccessRateChart } from '@/components/admin/success-rate-chart';
import { UsageVolumeChart } from '@/components/admin/usage-volume-chart';
import { useAdminRealtimeRefresh } from '@/hooks/use-admin-realtime-refresh';

type HealthStatus = 'healthy' | 'degraded' | 'unhealthy' | 'offline' | 'unknown';
type CircuitState = 'closed' | 'open' | 'half_open';
type ConnectionMode = 'adapter' | 'probe';

interface ProviderDetailResponse {
  provider: {
    id: string;
    name: string;
    slug: string;
    enabled: boolean;
    api_endpoint: string | null;
    quality_tier: string;
    weight: number;
    priority: number;
    timeout_ms: number;
    capabilities: {
      tts: boolean;
      voiceCloning: boolean;
      styleSynthesis: boolean;
      supportedFormats: string[];
      maxCharacters: number | null;
      estimatedLatencyMs: number | null;
    };
    created_at: string;
    updated_at: string;
  };
  health: {
    status: HealthStatus;
    circuit_state: CircuitState;
    latency_ms: number | null;
    success_rate: number | null;
    failure_count: number;
    last_checked_at: string | null;
    last_failure_at: string | null;
  };
  metrics: {
    requests_24h: number;
    requests_7d: number;
    requests_30d: number;
    average_latency_24h_ms: number | null;
    average_latency_7d_ms: number | null;
    success_rate_24h: number | null;
    success_rate_7d: number | null;
    error_count_24h: number;
  };
  charts: {
    latency_success_24h: ProviderChartPoint[];
  };
}

interface HealthLogsResponse {
  items: HealthLogItem[];
  pagination: HealthLogPagination;
}

interface ProviderConnectionCheck {
  mode: ConnectionMode;
  healthy: boolean;
  latency_ms: number;
  message: string | null;
  status_code: number | null;
  checked_at: string;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-US').format(value);
}

function formatPercent(value: number | null) {
  if (value === null) return '--';
  return `${value.toFixed(1)}%`;
}

function formatLatency(value: number | null) {
  if (value === null) return '--';
  return `${value.toFixed(1)} ms`;
}

function healthBadgeVariant(status: HealthStatus) {
  if (status === 'healthy') return 'success' as const;
  if (status === 'degraded') return 'warning' as const;
  if (status === 'unknown') return 'info' as const;
  return 'error' as const;
}

function healthLabel(status: HealthStatus) {
  if (status === 'unhealthy') return 'Down';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function circuitBadgeVariant(state: CircuitState) {
  if (state === 'closed') return 'success' as const;
  if (state === 'half_open') return 'warning' as const;
  return 'error' as const;
}

function circuitLabel(state: CircuitState) {
  if (state === 'half_open') return 'HALF_OPEN';
  return state.toUpperCase();
}

export default function AdminProviderDetailPage() {
  const { toast } = useToast();

  const params = useParams<{ id: string }>();
  const providerId = typeof params.id === 'string' ? params.id : '';

  const [detail, setDetail] = useState<ProviderDetailResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCheckingNow, setIsCheckingNow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [healthLogs, setHealthLogs] = useState<HealthLogItem[]>([]);
  const [logsPagination, setLogsPagination] = useState<HealthLogPagination | null>(null);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [logsPage, setLogsPage] = useState(1);

  const [statusFilter, setStatusFilter] = useState<HealthLogStatusFilter>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [testMode, setTestMode] = useState<ConnectionMode>('adapter');
  const [testTimeoutMs, setTestTimeoutMs] = useState(5000);
  const [persistTestResult, setPersistTestResult] = useState(true);
  const [testConnectionError, setTestConnectionError] = useState<string | null>(null);
  const [lastConnectionCheck, setLastConnectionCheck] = useState<ProviderConnectionCheck | null>(
    null,
  );
  const [appliedFilters, setAppliedFilters] = useState({
    status: 'all' as HealthLogStatusFilter,
    from: '',
    to: '',
  });

  const canProbeApiEndpoint = Boolean(detail?.provider.api_endpoint);

  const fetchDetail = useCallback(async () => {
    if (!providerId) return;

    try {
      setIsLoading((prev) => (detail === null ? true : prev));

      const response = await fetch(`/api/admin/providers/${providerId}`, {
        method: 'GET',
        cache: 'no-store',
      });
      const body = await response.json();

      if (!response.ok || !body.success) {
        throw new Error(body?.error?.message ?? 'Failed to load provider detail.');
      }

      setDetail(body.data as ProviderDetailResponse);
      setError(null);
    } catch (fetchError) {
      setError(
        fetchError instanceof Error ? fetchError.message : 'Failed to load provider detail.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [detail, providerId]);

  const fetchHealthLogs = useCallback(async () => {
    if (!providerId) return;

    try {
      setIsLoadingLogs(true);

      const query = new URLSearchParams({
        page: String(logsPage),
        limit: '20',
      });

      if (appliedFilters.status !== 'all') query.set('status', appliedFilters.status);
      if (appliedFilters.from) query.set('from', `${appliedFilters.from}T00:00:00.000Z`);
      if (appliedFilters.to) query.set('to', `${appliedFilters.to}T23:59:59.999Z`);

      const response = await fetch(
        `/api/admin/providers/${providerId}/health?${query.toString()}`,
        {
          method: 'GET',
          cache: 'no-store',
        },
      );
      const body = await response.json();

      if (!response.ok || !body.success) {
        throw new Error(body?.error?.message ?? 'Failed to load health logs.');
      }

      const payload = body.data as HealthLogsResponse;
      setHealthLogs(payload.items ?? []);
      setLogsPagination(payload.pagination ?? null);
      setError(null);
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : 'Failed to load health logs.');
    } finally {
      setIsLoadingLogs(false);
    }
  }, [appliedFilters.from, appliedFilters.status, appliedFilters.to, logsPage, providerId]);

  useEffect(() => {
    void fetchDetail();
  }, [fetchDetail]);

  useEffect(() => {
    void fetchHealthLogs();
  }, [fetchHealthLogs]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void fetchDetail();
      void fetchHealthLogs();
    }, 30_000);

    return () => window.clearInterval(timer);
  }, [fetchDetail, fetchHealthLogs]);

  useEffect(() => {
    if (!canProbeApiEndpoint && testMode === 'probe') {
      setTestMode('adapter');
    }
  }, [canProbeApiEndpoint, testMode]);

  useAdminRealtimeRefresh({
    tables: ['provider_config', 'provider_health', 'provider_health_logs', 'usage_logs'],
    onChange: async () => {
      await Promise.all([fetchDetail(), fetchHealthLogs()]);
    },
    debounceMs: 600,
  });

  const applyLogFilters = useCallback(() => {
    setLogsPage(1);
    setAppliedFilters({ status: statusFilter, from: fromDate, to: toDate });
  }, [fromDate, statusFilter, toDate]);

  const resetLogFilters = useCallback(() => {
    setStatusFilter('all');
    setFromDate('');
    setToDate('');
    setLogsPage(1);
    setAppliedFilters({ status: 'all', from: '', to: '' });
  }, []);

  const runCheckNow = useCallback(async () => {
    if (!providerId) return;

    setIsCheckingNow(true);
    try {
      const response = await fetch(`/api/admin/providers/${providerId}/health`, {
        method: 'POST',
      });
      const body = await response.json();

      if (!response.ok || !body.success) {
        throw new Error(body?.error?.message ?? 'Failed to run provider health check.');
      }

      await Promise.all([fetchDetail(), fetchHealthLogs()]);
    } catch (checkError) {
      setError(
        checkError instanceof Error ? checkError.message : 'Failed to run provider health check.',
      );
    } finally {
      setIsCheckingNow(false);
    }
  }, [fetchDetail, fetchHealthLogs, providerId]);

  const runConnectionTest = useCallback(async () => {
    if (!providerId) return;

    setIsTestingConnection(true);
    setTestConnectionError(null);
    try {
      const response = await fetch(`/api/admin/providers/${providerId}/test-connection`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: testMode,
          timeout_ms: testTimeoutMs,
          persist_result: persistTestResult,
        }),
      });

      const body = await response.json();
      if (!response.ok || !body.success) {
        throw new Error(body?.error?.message ?? 'Failed to run provider connection test.');
      }

      const check = body?.data?.check as ProviderConnectionCheck | undefined;
      if (!check) {
        throw new Error('Connection test result is missing from the API response.');
      }

      setLastConnectionCheck(check);

      toast({
        title: check.healthy ? 'Connection test passed' : 'Connection test failed',
        description:
          check.message ??
          (check.status_code ? `HTTP ${check.status_code}` : `Latency ${check.latency_ms} ms`),
        variant: check.healthy ? 'success' : 'error',
      });

      if (persistTestResult) {
        await Promise.all([fetchDetail(), fetchHealthLogs()]);
      }
      setError(null);
    } catch (testError) {
      const message =
        testError instanceof Error ? testError.message : 'Failed to run provider connection test.';
      setTestConnectionError(message);
      toast({
        title: 'Connection test failed',
        description: message,
        variant: 'error',
      });
    } finally {
      setIsTestingConnection(false);
    }
  }, [fetchDetail, fetchHealthLogs, persistTestResult, providerId, testMode, testTimeoutMs, toast]);

  const charts = useMemo(() => detail?.charts.latency_success_24h ?? [], [detail]);

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h2 mb-1">Provider Detail</h1>
          <p className="text-body-sm text-foreground-muted">
            Operational metrics, health history, and configuration snapshot.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void runConnectionTest()}
            disabled={isTestingConnection || isLoading}
          >
            <PlugZap className={`h-4 w-4 ${isTestingConnection ? 'animate-pulse' : ''}`} />
            Test Connection
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => void runCheckNow()}
            disabled={isCheckingNow || isLoading}
          >
            <RefreshCw className={`h-4 w-4 ${isCheckingNow ? 'animate-spin' : ''}`} />
            Check Now
          </Button>

          <Link
            href="/admin/providers"
            className="text-body-sm text-foreground-muted hover:text-foreground inline-flex items-center gap-1.5 font-medium"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Providers
          </Link>
        </div>
      </div>

      {error ? (
        <Card className="mb-4 border-red-500/30 bg-red-500/5 p-4">
          <p className="text-body-sm text-red-700">{error}</p>
        </Card>
      ) : null}

      {isLoading ? (
        <Card className="p-6">
          <div className="text-foreground-muted inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading provider detail...
          </div>
        </Card>
      ) : !detail ? (
        <Card className="p-8 text-center">
          <p className="text-body-sm text-foreground-muted">Provider not found.</p>
        </Card>
      ) : (
        <>
          <Card className="mb-4 p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-h4">Connection Test</h2>
                <p className="text-body-sm text-foreground-muted">
                  Validate adapter health or endpoint probe connectivity with controlled timeout.
                </p>
              </div>

              <Button
                variant="primary"
                size="sm"
                onClick={() => void runConnectionTest()}
                disabled={isTestingConnection}
              >
                {isTestingConnection ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <PlugZap className="h-4 w-4" />
                )}
                Run Test
              </Button>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <label className="space-y-1">
                <span className="text-caption text-foreground-muted">Mode</span>
                <select
                  value={testMode}
                  onChange={(event) =>
                    setTestMode(event.target.value === 'probe' ? 'probe' : 'adapter')
                  }
                  className="border-border bg-surface-card h-10 w-full rounded-md border px-3 text-sm"
                  disabled={isTestingConnection}
                >
                  <option value="adapter">Adapter</option>
                  <option value="probe" disabled={!canProbeApiEndpoint}>
                    Probe
                  </option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-caption text-foreground-muted">Timeout (ms)</span>
                <input
                  type="number"
                  value={testTimeoutMs}
                  min={1000}
                  max={30000}
                  step={500}
                  onChange={(event) => {
                    const parsed = Number.parseInt(event.target.value, 10);
                    if (!Number.isFinite(parsed)) {
                      setTestTimeoutMs(5000);
                      return;
                    }

                    setTestTimeoutMs(Math.min(30000, Math.max(1000, parsed)));
                  }}
                  className="border-border bg-surface-card h-10 w-full rounded-md border px-3 text-sm"
                  disabled={isTestingConnection}
                />
              </label>

              <label className="text-body-sm inline-flex items-center gap-2 self-end pb-2 font-medium">
                <input
                  type="checkbox"
                  checked={persistTestResult}
                  onChange={(event) => setPersistTestResult(event.target.checked)}
                  className="h-4 w-4 rounded border"
                  disabled={isTestingConnection}
                />
                Persist result to health logs
              </label>
            </div>

            {testConnectionError ? (
              <div className="mt-4 rounded-md border border-red-500/30 bg-red-500/5 p-3">
                <p className="text-body-sm text-red-700">{testConnectionError}</p>
              </div>
            ) : null}

            {lastConnectionCheck ? (
              <div className="border-border bg-surface-elevated/50 mt-4 rounded-md border p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge variant={lastConnectionCheck.healthy ? 'success' : 'error'}>
                    {lastConnectionCheck.healthy ? 'Healthy' : 'Failed'}
                  </Badge>
                  <Badge variant="info">{lastConnectionCheck.mode.toUpperCase()}</Badge>
                  {lastConnectionCheck.status_code ? (
                    <Badge variant="default">HTTP {lastConnectionCheck.status_code}</Badge>
                  ) : null}
                </div>

                <p className="text-body-sm text-foreground-muted">
                  Latency: {lastConnectionCheck.latency_ms} ms
                  {lastConnectionCheck.message ? ` · ${lastConnectionCheck.message}` : ''}
                </p>
                <p className="text-caption text-foreground-muted mt-1">
                  Checked at: {new Date(lastConnectionCheck.checked_at).toLocaleString()}
                </p>
              </div>
            ) : null}
          </Card>

          <div className="mb-4 grid gap-4 lg:grid-cols-3">
            <Card className="p-5 lg:col-span-2">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h2 className="text-h3">{detail.provider.name}</h2>
                <Badge variant={healthBadgeVariant(detail.health.status)}>
                  {healthLabel(detail.health.status)}
                </Badge>
                <Badge variant={circuitBadgeVariant(detail.health.circuit_state)}>
                  {circuitLabel(detail.health.circuit_state)}
                </Badge>
                <Badge variant={detail.provider.enabled ? 'success' : 'default'}>
                  {detail.provider.enabled ? 'Enabled' : 'Disabled'}
                </Badge>
              </div>

              <p className="text-body-sm text-foreground-muted mb-4">
                Slug: {detail.provider.slug}
              </p>

              <div className="grid gap-3 md:grid-cols-2">
                <div className="border-border bg-surface-elevated/50 rounded-md border p-3">
                  <p className="text-caption text-foreground-muted">API Endpoint</p>
                  <p className="text-body-sm mt-1 font-medium break-all">
                    {detail.provider.api_endpoint ?? 'Not configured'}
                  </p>
                </div>

                <div className="border-border bg-surface-elevated/50 rounded-md border p-3">
                  <p className="text-caption text-foreground-muted">Routing</p>
                  <p className="text-body-sm mt-1 font-medium">
                    Weight {detail.provider.weight} · Priority {detail.provider.priority}
                  </p>
                </div>

                <div className="border-border bg-surface-elevated/50 rounded-md border p-3">
                  <p className="text-caption text-foreground-muted">Quality Tier</p>
                  <p className="text-body-sm mt-1 font-medium">{detail.provider.quality_tier}</p>
                </div>

                <div className="border-border bg-surface-elevated/50 rounded-md border p-3">
                  <p className="text-caption text-foreground-muted">Timeout</p>
                  <p className="text-body-sm mt-1 font-medium">{detail.provider.timeout_ms} ms</p>
                </div>
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="text-h4 mb-3">Capabilities</h3>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-body-sm">TTS</span>
                  <Badge variant={detail.provider.capabilities.tts ? 'success' : 'default'}>
                    {detail.provider.capabilities.tts ? 'Yes' : 'No'}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-body-sm">Voice Cloning</span>
                  <Badge
                    variant={detail.provider.capabilities.voiceCloning ? 'success' : 'default'}
                  >
                    {detail.provider.capabilities.voiceCloning ? 'Yes' : 'No'}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-body-sm">Style Synthesis</span>
                  <Badge
                    variant={detail.provider.capabilities.styleSynthesis ? 'success' : 'default'}
                  >
                    {detail.provider.capabilities.styleSynthesis ? 'Yes' : 'No'}
                  </Badge>
                </div>
                <div className="text-body-sm text-foreground-muted pt-2">
                  <p>
                    Formats:{' '}
                    {detail.provider.capabilities.supportedFormats.length > 0
                      ? detail.provider.capabilities.supportedFormats.join(', ')
                      : '--'}
                  </p>
                  <p>
                    Max chars: {detail.provider.capabilities.maxCharacters ?? '--'} · Estimated
                    latency: {detail.provider.capabilities.estimatedLatencyMs ?? '--'} ms
                  </p>
                </div>
              </div>
            </Card>
          </div>

          <div className="mb-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Card className="p-4">
              <p className="text-caption text-foreground-muted">Requests</p>
              <p className="text-h4 mt-1">{formatNumber(detail.metrics.requests_24h)}</p>
              <p className="text-caption text-foreground-muted mt-1">
                24h · {formatNumber(detail.metrics.requests_7d)} (7d) ·{' '}
                {formatNumber(detail.metrics.requests_30d)} (30d)
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-caption text-foreground-muted">Average Latency</p>
              <p className="text-h4 mt-1">{formatLatency(detail.metrics.average_latency_24h_ms)}</p>
              <p className="text-caption text-foreground-muted mt-1">
                7d: {formatLatency(detail.metrics.average_latency_7d_ms)}
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-caption text-foreground-muted">Success Rate</p>
              <p className="text-h4 mt-1">{formatPercent(detail.metrics.success_rate_24h)}</p>
              <p className="text-caption text-foreground-muted mt-1">
                7d: {formatPercent(detail.metrics.success_rate_7d)}
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-caption text-foreground-muted">Errors (24h)</p>
              <p className="text-h4 mt-1">{formatNumber(detail.metrics.error_count_24h)}</p>
              <p className="text-caption text-foreground-muted mt-1">
                Last checked:{' '}
                {detail.health.last_checked_at
                  ? new Date(detail.health.last_checked_at).toLocaleString()
                  : '--'}
              </p>
            </Card>
          </div>

          <div className="mb-4 grid gap-4 xl:grid-cols-2">
            <LatencyChart data={charts} />
            <SuccessRateChart data={charts} />
          </div>

          <div className="mb-4">
            <UsageVolumeChart data={charts} />
          </div>

          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-h3">Health History</h2>
            <p className="text-caption text-foreground-muted">Recent checks with status filters</p>
          </div>

          <HealthLogTable
            items={healthLogs}
            pagination={logsPagination}
            isLoading={isLoadingLogs}
            statusFilter={statusFilter}
            fromDate={fromDate}
            toDate={toDate}
            onStatusFilterChange={setStatusFilter}
            onFromDateChange={setFromDate}
            onToDateChange={setToDate}
            onApplyFilters={applyLogFilters}
            onResetFilters={resetLogFilters}
            onPageChange={setLogsPage}
          />
        </>
      )}
    </>
  );
}
