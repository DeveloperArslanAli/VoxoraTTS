'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAdminRealtimeRefresh } from '@/hooks/use-admin-realtime-refresh';
import type {
  AlertRule,
  MonitoringAlertsResponseData,
  MonitoringAlertRulesResponseData,
  MonitoringHealthResponseData,
  MonitoringMetricsResponseData,
  MonitoringPeriod,
} from '@/types/monitoring';

interface ApiErrorPayload {
  code: string;
  message: string;
}

interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

interface ApiErrorResponse {
  success: false;
  error: ApiErrorPayload;
}

type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

function sectionLoadingFallback() {
  return (
    <Card className="p-5">
      <p className="text-body-sm text-foreground-muted">Loading dashboard section...</p>
    </Card>
  );
}

const AlertFeed = dynamic(
  () => import('@/components/admin/alert-feed').then((mod) => mod.AlertFeed),
  {
    ssr: false,
    loading: sectionLoadingFallback,
  },
);

const AlertRulesEditor = dynamic(
  () => import('@/components/admin/alert-rules-editor').then((mod) => mod.AlertRulesEditor),
  {
    ssr: false,
    loading: sectionLoadingFallback,
  },
);

const ErrorRateCards = dynamic(
  () => import('@/components/admin/error-rate-cards').then((mod) => mod.ErrorRateCards),
  {
    ssr: false,
    loading: sectionLoadingFallback,
  },
);

const ErrorTimeline = dynamic(
  () => import('@/components/admin/error-timeline').then((mod) => mod.ErrorTimeline),
  {
    ssr: false,
    loading: sectionLoadingFallback,
  },
);

const ErrorsTable = dynamic(
  () => import('@/components/admin/errors-table').then((mod) => mod.ErrorsTable),
  {
    ssr: false,
    loading: sectionLoadingFallback,
  },
);

const HealthStatusGrid = dynamic(
  () => import('@/components/admin/health-status-grid').then((mod) => mod.HealthStatusGrid),
  {
    ssr: false,
    loading: sectionLoadingFallback,
  },
);

const LatencyMetrics = dynamic(
  () => import('@/components/admin/latency-metrics').then((mod) => mod.LatencyMetrics),
  {
    ssr: false,
    loading: sectionLoadingFallback,
  },
);

const LatencyTimeline = dynamic(
  () => import('@/components/admin/latency-timeline').then((mod) => mod.LatencyTimeline),
  {
    ssr: false,
    loading: sectionLoadingFallback,
  },
);

async function requestApi<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    cache: 'no-store',
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  const body = (await response.json().catch(() => null)) as ApiResponse<T> | null;

  if (!response.ok || !body || !body.success) {
    const message =
      body && !body.success ? body.error.message : `Request failed with status ${response.status}.`;
    throw new Error(message);
  }

  return body.data;
}

export default function AdminMonitoringPage() {
  const [period, setPeriod] = useState<MonitoringPeriod>('24h');

  const [healthData, setHealthData] = useState<MonitoringHealthResponseData | null>(null);
  const [metricsData, setMetricsData] = useState<MonitoringMetricsResponseData | null>(null);
  const [alertsData, setAlertsData] = useState<MonitoringAlertsResponseData | null>(null);
  const [rulesData, setRulesData] = useState<MonitoringAlertRulesResponseData | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isCheckingAll, setIsCheckingAll] = useState(false);
  const [isSavingRules, setIsSavingRules] = useState(false);
  const [isUpdatingAlert, setIsUpdatingAlert] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchHealth = useCallback(async (method: 'GET' | 'POST' = 'GET') => {
    return requestApi<MonitoringHealthResponseData>('/api/admin/monitoring/health', {
      method,
    });
  }, []);

  const fetchMetrics = useCallback(async () => {
    return requestApi<MonitoringMetricsResponseData>(
      `/api/admin/monitoring/metrics?period=${period}`,
    );
  }, [period]);

  const fetchAlerts = useCallback(async () => {
    return requestApi<MonitoringAlertsResponseData>('/api/admin/monitoring/alerts');
  }, []);

  const fetchRules = useCallback(async () => {
    return requestApi<MonitoringAlertRulesResponseData>('/api/admin/monitoring/alerts/config');
  }, []);

  const loadDashboard = useCallback(
    async (silent = false) => {
      try {
        if (silent) setIsRefreshing(true);
        else setIsLoading(true);

        const [health, metrics, alerts, rules] = await Promise.all([
          fetchHealth('GET'),
          fetchMetrics(),
          fetchAlerts(),
          fetchRules(),
        ]);

        setHealthData(health);
        setMetricsData(metrics);
        setAlertsData(alerts);
        setRulesData(rules);
        setError(null);
      } catch (loadError) {
        setError(
          loadError instanceof Error ? loadError.message : 'Failed to load monitoring dashboard.',
        );
      } finally {
        setIsRefreshing(false);
        setIsLoading(false);
      }
    },
    [fetchAlerts, fetchHealth, fetchMetrics, fetchRules],
  );

  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadDashboard(true);
    }, 60_000);

    return () => window.clearInterval(timer);
  }, [loadDashboard]);

  useAdminRealtimeRefresh({
    tables: [
      'provider_health',
      'provider_health_logs',
      'monitoring_health_checks',
      'monitoring_alerts',
      'monitoring_alert_rules',
      'tts_jobs',
      'usage_logs',
    ],
    onChange: () => loadDashboard(true),
    debounceMs: 900,
  });

  const handleCheckAll = useCallback(async () => {
    setIsCheckingAll(true);

    try {
      const health = await fetchHealth('POST');
      setHealthData(health);

      const [metrics, alerts] = await Promise.all([fetchMetrics(), fetchAlerts()]);
      setMetricsData(metrics);
      setAlertsData(alerts);

      setError(null);
    } catch (checkError) {
      setError(
        checkError instanceof Error ? checkError.message : 'Failed to run monitoring checks.',
      );
    } finally {
      setIsCheckingAll(false);
    }
  }, [fetchAlerts, fetchHealth, fetchMetrics]);

  const handleSaveRules = useCallback(async (rules: AlertRule[]) => {
    setIsSavingRules(true);

    try {
      const updated = await requestApi<MonitoringAlertRulesResponseData>(
        '/api/admin/monitoring/alerts/config',
        {
          method: 'PUT',
          body: JSON.stringify({ rules }),
        },
      );

      setRulesData(updated);
      setError(null);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to save alert rules.');
      throw saveError;
    } finally {
      setIsSavingRules(false);
    }
  }, []);

  const mutateAlert = useCallback(
    async (alertId: string, action: 'acknowledge' | 'resolve', note?: string) => {
      setIsUpdatingAlert(true);

      try {
        await requestApi('/api/admin/monitoring/alerts', {
          method: 'POST',
          body: JSON.stringify({
            alert_id: alertId,
            action,
            note,
          }),
        });

        const alerts = await fetchAlerts();
        setAlertsData(alerts);
        setError(null);
      } catch (updateError) {
        setError(updateError instanceof Error ? updateError.message : 'Failed to update alert.');
        throw updateError;
      } finally {
        setIsUpdatingAlert(false);
      }
    },
    [fetchAlerts],
  );

  const ready = Boolean(healthData && metricsData && alertsData && rulesData);

  const summaryLabel = useMemo(() => {
    if (period === '1h') return 'last 1 hour';
    if (period === '24h') return 'last 24 hours';
    return 'last 7 days';
  }, [period]);

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h2 mb-1">Operational Monitoring</h1>
          <p className="text-body-sm text-foreground-muted">
            Real-time health checks, latency, error telemetry, and incident management.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={period}
            onChange={(event) => setPeriod(event.target.value as MonitoringPeriod)}
            className="border-border bg-surface-card h-9 rounded-md border px-3 text-sm"
          >
            <option value="1h">1h</option>
            <option value="24h">24h</option>
            <option value="7d">7d</option>
          </select>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadDashboard(true)}
            disabled={isRefreshing || isLoading}
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      <p className="text-caption text-foreground-muted mb-4">
        Dashboard window: {summaryLabel}. Live updates enabled (60s fallback refresh).
      </p>

      {error ? (
        <Card className="mb-4 border-red-500/30 bg-red-500/5 p-4">
          <p className="text-body-sm text-red-700">{error}</p>
        </Card>
      ) : null}

      {isLoading && !ready ? (
        <Card className="p-6">
          <div className="text-foreground-muted inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading monitoring dashboard...
          </div>
        </Card>
      ) : !ready ? (
        <Card className="p-8 text-center">
          <p className="text-body-sm text-foreground-muted">Monitoring data is unavailable.</p>
        </Card>
      ) : (
        <>
          <HealthStatusGrid
            overallStatus={healthData!.overall_status}
            checkedAt={healthData!.checked_at}
            components={healthData!.components}
            isChecking={isCheckingAll}
            onCheckAll={handleCheckAll}
          />

          <div className="mb-4 grid gap-4 xl:grid-cols-2">
            <LatencyMetrics cards={metricsData!.latency_cards} />
            <ErrorRateCards cards={metricsData!.error_rate_cards} />
          </div>

          <div className="mb-4 grid gap-4 xl:grid-cols-2">
            <LatencyTimeline data={metricsData!.latency_timeline} />
            <ErrorTimeline data={metricsData!.error_timeline} />
          </div>

          <div className="mb-4">
            <ErrorsTable items={metricsData!.recent_errors} isLoading={isRefreshing} />
          </div>

          <div className="mb-4">
            <AlertRulesEditor
              rules={rulesData!.rules}
              isSaving={isSavingRules}
              onSave={handleSaveRules}
            />
          </div>

          <AlertFeed
            activeAlerts={alertsData!.active_alerts}
            historyAlerts={alertsData!.history_alerts}
            isUpdating={isUpdatingAlert}
            onAcknowledge={(alertId, note) => mutateAlert(alertId, 'acknowledge', note)}
            onResolve={(alertId, note) => mutateAlert(alertId, 'resolve', note)}
          />
        </>
      )}
    </>
  );
}
