'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Loader2, RefreshCw, ShieldAlert } from 'lucide-react';

import {
  BreakerConfigForm,
  type CircuitBreakerConfigValue,
} from '@/components/admin/breaker-config-form';
import {
  BreakerHistoryTable,
  type BreakerHistoryEventType,
  type BreakerHistoryItem,
  type BreakerHistoryPagination,
  type BreakerHistoryTrigger,
} from '@/components/admin/breaker-history-table';
import { BreakerStateDiagram } from '@/components/admin/breaker-state-diagram';
import { BreakerStatusCard, type BreakerStatusItem } from '@/components/admin/breaker-status-card';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAdminRealtimeRefresh } from '@/hooks/use-admin-realtime-refresh';

interface CircuitBreakerStatusResponse {
  providers: (BreakerStatusItem & {
    config: CircuitBreakerConfigValue;
    monitor_window_seconds: number;
    timeout_ms: number;
  })[];
  generated_at: string;
}

interface CircuitBreakerHistoryResponse {
  items: BreakerHistoryItem[];
  pagination: BreakerHistoryPagination;
  generated_at: string;
}

function copyConfig(value: CircuitBreakerConfigValue): CircuitBreakerConfigValue {
  return {
    failureThreshold: value.failureThreshold,
    cooldownPeriodMs: value.cooldownPeriodMs,
    halfOpenMaxAttempts: value.halfOpenMaxAttempts,
    monitorWindow: value.monitorWindow,
  };
}

function areConfigsEqual(a: CircuitBreakerConfigValue, b: CircuitBreakerConfigValue) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export default function AdminCircuitBreakerPage() {
  const [providers, setProviders] = useState<CircuitBreakerStatusResponse['providers']>([]);
  const [configDrafts, setConfigDrafts] = useState<Record<string, CircuitBreakerConfigValue>>({});
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(true);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);
  const [actingProviderId, setActingProviderId] = useState<string | null>(null);
  const [savingConfigProviderId, setSavingConfigProviderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [historyItems, setHistoryItems] = useState<BreakerHistoryItem[]>([]);
  const [historyPagination, setHistoryPagination] = useState<BreakerHistoryPagination | null>(null);
  const [historyPage, setHistoryPage] = useState(1);

  const [providerFilter, setProviderFilter] = useState('all');
  const [eventTypeFilter, setEventTypeFilter] = useState<BreakerHistoryEventType>('all');
  const [triggerFilter, setTriggerFilter] = useState<BreakerHistoryTrigger>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [appliedFilters, setAppliedFilters] = useState({
    providerFilter: 'all',
    eventTypeFilter: 'all' as BreakerHistoryEventType,
    triggerFilter: 'all' as BreakerHistoryTrigger,
    fromDate: '',
    toDate: '',
  });

  const hasDirtyConfig = useMemo(
    () =>
      providers.some((provider) => {
        const draft = configDrafts[provider.id] ?? provider.config;
        return !areConfigsEqual(draft, provider.config);
      }),
    [configDrafts, providers],
  );

  const providerOptions = useMemo(
    () =>
      providers.map((provider) => ({ id: provider.id, name: provider.name, slug: provider.slug })),
    [providers],
  );

  const fetchStatus = useCallback(async () => {
    try {
      setIsLoadingStatus((prev) => (providers.length === 0 ? true : prev));

      const response = await fetch('/api/admin/circuit-breaker', {
        method: 'GET',
        cache: 'no-store',
      });
      const body = await response.json();

      if (!response.ok || !body.success) {
        throw new Error(body?.error?.message ?? 'Failed to load circuit breaker status.');
      }

      const payload = body.data as CircuitBreakerStatusResponse;
      const nextProviders = payload.providers ?? [];

      setProviders(nextProviders);
      setGeneratedAt(payload.generated_at ?? null);
      setConfigDrafts((current) => {
        const nextDrafts: Record<string, CircuitBreakerConfigValue> = { ...current };

        for (const provider of nextProviders) {
          const currentDraft = current[provider.id];
          const draftIsDirty = currentDraft
            ? !areConfigsEqual(currentDraft, provider.config)
            : false;
          if (!draftIsDirty) {
            nextDrafts[provider.id] = copyConfig(provider.config);
          }
        }

        return nextDrafts;
      });

      setError(null);
    } catch (fetchError) {
      setError(
        fetchError instanceof Error ? fetchError.message : 'Failed to load circuit breaker status.',
      );
    } finally {
      setIsLoadingStatus(false);
    }
  }, [providers.length]);

  const fetchHistory = useCallback(async () => {
    try {
      setIsLoadingHistory(true);

      const query = new URLSearchParams({
        view: 'history',
        page: String(historyPage),
        limit: '20',
      });

      if (appliedFilters.providerFilter !== 'all')
        query.set('providerId', appliedFilters.providerFilter);
      if (appliedFilters.eventTypeFilter !== 'all')
        query.set('eventType', appliedFilters.eventTypeFilter);
      if (appliedFilters.triggerFilter !== 'all')
        query.set('trigger', appliedFilters.triggerFilter);
      if (appliedFilters.fromDate) query.set('from', `${appliedFilters.fromDate}T00:00:00.000Z`);
      if (appliedFilters.toDate) query.set('to', `${appliedFilters.toDate}T23:59:59.999Z`);

      const response = await fetch(`/api/admin/circuit-breaker?${query.toString()}`, {
        method: 'GET',
        cache: 'no-store',
      });
      const body = await response.json();

      if (!response.ok || !body.success) {
        throw new Error(body?.error?.message ?? 'Failed to load breaker history.');
      }

      const payload = body.data as CircuitBreakerHistoryResponse;
      setHistoryItems(payload.items ?? []);
      setHistoryPagination(payload.pagination ?? null);
      setError(null);
    } catch (fetchError) {
      setError(
        fetchError instanceof Error ? fetchError.message : 'Failed to load breaker history.',
      );
    } finally {
      setIsLoadingHistory(false);
    }
  }, [
    appliedFilters.eventTypeFilter,
    appliedFilters.fromDate,
    appliedFilters.providerFilter,
    appliedFilters.toDate,
    appliedFilters.triggerFilter,
    historyPage,
  ]);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!hasDirtyConfig) {
        void fetchStatus();
      }
    }, 10_000);

    return () => window.clearInterval(timer);
  }, [fetchStatus, hasDirtyConfig]);

  useAdminRealtimeRefresh({
    tables: ['provider_config', 'provider_health', 'provider_health_logs', 'admin_audit_logs'],
    onChange: async () => {
      if (!hasDirtyConfig) {
        await fetchStatus();
      }
      await fetchHistory();
    },
    debounceMs: 700,
  });

  const applyHistoryFilters = useCallback(() => {
    setHistoryPage(1);
    setAppliedFilters({
      providerFilter,
      eventTypeFilter,
      triggerFilter,
      fromDate,
      toDate,
    });
  }, [eventTypeFilter, fromDate, providerFilter, toDate, triggerFilter]);

  const resetHistoryFilters = useCallback(() => {
    setProviderFilter('all');
    setEventTypeFilter('all');
    setTriggerFilter('all');
    setFromDate('');
    setToDate('');
    setHistoryPage(1);
    setAppliedFilters({
      providerFilter: 'all',
      eventTypeFilter: 'all',
      triggerFilter: 'all',
      fromDate: '',
      toDate: '',
    });
  }, []);

  const runOverride = useCallback(
    async (providerId: string, action: 'open' | 'close' | 'reset') => {
      const provider = providers.find((item) => item.id === providerId);
      if (!provider) return;

      if (action === 'open' && provider.state !== 'open') {
        const availableProviders = providers.filter(
          (item) => item.enabled && item.state !== 'open',
        ).length;
        if (availableProviders <= 1) {
          setError('Cannot force-open the last available provider circuit.');
          return;
        }
      }

      const confirmMessage =
        action === 'open'
          ? `This will block all traffic to ${provider.name}. Continue?`
          : action === 'close'
            ? `This will immediately resume traffic to ${provider.name}. Continue?`
            : `This will reset ${provider.name} to CLOSED with failure count cleared. Continue?`;

      const confirmed = window.confirm(confirmMessage);
      if (!confirmed) return;

      setActingProviderId(providerId);

      try {
        const response = await fetch(`/api/admin/circuit-breaker/${providerId}/override`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action }),
        });
        const body = await response.json();

        if (!response.ok || !body.success) {
          throw new Error(body?.error?.message ?? 'Failed to apply circuit override.');
        }

        setSuccess(`Applied ${action.toUpperCase()} override for ${provider.name}.`);
        setError(null);

        await Promise.all([fetchStatus(), fetchHistory()]);
      } catch (actionError) {
        setError(
          actionError instanceof Error ? actionError.message : 'Failed to apply circuit override.',
        );
      } finally {
        setActingProviderId(null);
      }
    },
    [fetchHistory, fetchStatus, providers],
  );

  const saveConfig = useCallback(
    async (providerId: string) => {
      const provider = providers.find((item) => item.id === providerId);
      if (!provider) return;

      const draft = configDrafts[providerId] ?? provider.config;

      setSavingConfigProviderId(providerId);
      try {
        const response = await fetch(`/api/admin/circuit-breaker/${providerId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(draft),
        });

        const body = await response.json();
        if (!response.ok || !body.success) {
          throw new Error(body?.error?.message ?? 'Failed to save circuit breaker thresholds.');
        }

        setSuccess(`Saved threshold configuration for ${provider.name}.`);
        setError(null);

        await fetchStatus();
      } catch (saveError) {
        setError(
          saveError instanceof Error
            ? saveError.message
            : 'Failed to save circuit breaker thresholds.',
        );
      } finally {
        setSavingConfigProviderId(null);
      }
    },
    [configDrafts, fetchStatus, providers],
  );

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h2 mb-1">Circuit Breaker Controls</h1>
          <p className="text-body-sm text-foreground-muted">
            Monitor provider circuit state, apply manual overrides, and tune recovery thresholds.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void fetchStatus()}
            disabled={isLoadingStatus}
          >
            <RefreshCw className={`h-4 w-4 ${isLoadingStatus ? 'animate-spin' : ''}`} />
            Refresh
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

      <Card className="mb-4 p-4">
        <div className="text-caption text-foreground-muted inline-flex items-center gap-1.5">
          <ShieldAlert className="h-3.5 w-3.5" />
          {generatedAt
            ? `Last updated: ${new Date(generatedAt).toLocaleString()} · Live updates enabled (10s fallback refresh)`
            : 'Waiting for first circuit snapshot...'}
        </div>
      </Card>

      {error ? (
        <Card className="mb-4 border-red-500/30 bg-red-500/5 p-4">
          <p className="text-body-sm text-red-700">{error}</p>
        </Card>
      ) : null}

      {success ? (
        <Card className="mb-4 border-emerald-500/30 bg-emerald-500/5 p-4">
          <p className="text-body-sm text-emerald-700">{success}</p>
        </Card>
      ) : null}

      {isLoadingStatus && providers.length === 0 ? (
        <Card className="mb-4 p-6">
          <div className="text-foreground-muted inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading circuit breaker controls...
          </div>
        </Card>
      ) : (
        <>
          <div className="mb-4">
            <BreakerStateDiagram />
          </div>

          <div className="mb-6 grid gap-4 xl:grid-cols-2">
            {providers.map((provider) => {
              const draftConfig = configDrafts[provider.id] ?? provider.config;
              const isDirty = !areConfigsEqual(draftConfig, provider.config);

              return (
                <BreakerStatusCard
                  key={provider.id}
                  item={provider}
                  isActing={actingProviderId === provider.id}
                  onOverride={runOverride}
                >
                  <BreakerConfigForm
                    value={draftConfig}
                    isDirty={isDirty}
                    isSaving={savingConfigProviderId === provider.id}
                    disabled={actingProviderId === provider.id}
                    onChange={(next) =>
                      setConfigDrafts((current) => ({
                        ...current,
                        [provider.id]: copyConfig(next),
                      }))
                    }
                    onSave={() => void saveConfig(provider.id)}
                  />
                </BreakerStatusCard>
              );
            })}
          </div>
        </>
      )}

      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-h3">Breaker Event History</h2>
        <p className="text-caption text-foreground-muted">Latest 200 events with filters</p>
      </div>

      <BreakerHistoryTable
        items={historyItems}
        pagination={historyPagination}
        isLoading={isLoadingHistory}
        providers={providerOptions}
        providerFilter={providerFilter}
        eventTypeFilter={eventTypeFilter}
        triggerFilter={triggerFilter}
        fromDate={fromDate}
        toDate={toDate}
        onProviderFilterChange={setProviderFilter}
        onEventTypeFilterChange={setEventTypeFilter}
        onTriggerFilterChange={setTriggerFilter}
        onFromDateChange={setFromDate}
        onToDateChange={setToDate}
        onApplyFilters={applyHistoryFilters}
        onResetFilters={resetHistoryFilters}
        onPageChange={setHistoryPage}
      />
    </>
  );
}
