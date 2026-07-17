'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, HardDrive, Loader2, Sparkles, Users, Wallet } from 'lucide-react';

import { Card } from '@/components/ui/card';
import { StatCard } from '@/components/admin/stat-card';
import { useAdminRealtimeRefresh } from '@/hooks/use-admin-realtime-refresh';

type SystemHealth = 'healthy' | 'degraded' | 'unhealthy' | 'offline' | 'unknown';

type OverviewData = {
  summary: {
    totalUsers: number;
    activeSubscriptions: number;
    tokenUsageToday: number;
    systemHealth: SystemHealth;
  };
  quickStats: {
    generationsToday: number;
    activeTtsJobs: number;
    storageUsedMb: number;
    storageBudgetMb: number;
    storageUsagePct: number;
  };
  recentActivity: Array<{
    id: string;
    userId: string;
    userDisplayName: string;
    type: string;
    status: string;
    tokensConsumed: number;
    inputChars: number;
    providerUsed: string | null;
    errorMessage: string | null;
    createdAt: string;
  }>;
};

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-US').format(value);
}

function healthTone(health: SystemHealth): 'success' | 'warning' | 'danger' {
  if (health === 'healthy') return 'success';
  if (health === 'degraded' || health === 'unknown') return 'warning';
  return 'danger';
}

function healthLabel(health: SystemHealth) {
  if (health === 'unknown') return 'Unknown';
  return health.charAt(0).toUpperCase() + health.slice(1);
}

/* -----------------------------------------------------------------
 * Admin Dashboard Page
 * Sprint: S5.01 — Admin Layout & Auth
 * ----------------------------------------------------------------- */

export default function AdminDashboardPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchOverview = useCallback(async (signal?: AbortSignal) => {
    try {
      setIsLoading(true);
      setError(null);

      const response = await fetch('/api/admin/overview', {
        method: 'GET',
        signal,
        cache: 'no-store',
      });

      const body = await response.json();

      if (!response.ok || !body.success) {
        throw new Error(body?.error?.message ?? 'Failed to load admin overview.');
      }

      setData(body.data as OverviewData);
    } catch (fetchError) {
      if ((fetchError as Error).name === 'AbortError') return;
      setError(fetchError instanceof Error ? fetchError.message : 'Failed to load admin overview.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    void fetchOverview(controller.signal);

    return () => controller.abort();
  }, [fetchOverview]);

  useAdminRealtimeRefresh({
    tables: [
      'profiles',
      'subscriptions',
      'credit_transactions',
      'usage_logs',
      'tts_jobs',
      'provider_health',
    ],
    onChange: fetchOverview,
    debounceMs: 800,
  });

  const summary = data?.summary;
  const quickStats = data?.quickStats;
  const recentActivity = useMemo(() => data?.recentActivity ?? [], [data]);

  return (
    <>
      <h1 className="text-h2 mb-1">Admin Dashboard</h1>
      <p className="text-body-sm text-foreground-muted mb-8">
        Platform analytics and system health overview for Phase 5 operations.
      </p>

      {error ? (
        <Card className="border-red-500/30 bg-red-500/5 p-5">
          <p className="text-body-sm text-red-700">{error}</p>
        </Card>
      ) : null}

      <div className="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {isLoading ? (
          <Card className="col-span-full p-6">
            <div className="text-foreground-muted inline-flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading overview metrics...
            </div>
          </Card>
        ) : (
          <>
            <StatCard
              label="Total Users"
              value={formatNumber(summary?.totalUsers ?? 0)}
              description="Registered user accounts"
              icon={Users}
            />
            <StatCard
              label="Active Subscriptions"
              value={formatNumber(summary?.activeSubscriptions ?? 0)}
              description="Users on active plans"
              icon={Wallet}
            />
            <StatCard
              label="Token Usage Today"
              value={formatNumber(summary?.tokenUsageToday ?? 0)}
              description="Tokens deducted today"
              icon={Sparkles}
            />
            <StatCard
              label="System Health"
              value={healthLabel(summary?.systemHealth ?? 'unknown')}
              description="Aggregated provider status"
              icon={Activity}
              tone={healthTone(summary?.systemHealth ?? 'unknown')}
            />
          </>
        )}
      </div>

      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <p className="text-caption text-foreground-muted font-semibold tracking-wider uppercase">
            Generations Today
          </p>
          <p className="text-h3 mt-1">{formatNumber(quickStats?.generationsToday ?? 0)}</p>
        </Card>

        <Card className="p-5">
          <p className="text-caption text-foreground-muted font-semibold tracking-wider uppercase">
            Active TTS Jobs
          </p>
          <p className="text-h3 mt-1">{formatNumber(quickStats?.activeTtsJobs ?? 0)}</p>
        </Card>

        <Card className="p-5">
          <div className="mb-1 inline-flex items-center gap-2">
            <HardDrive className="text-foreground-muted h-4 w-4" />
            <p className="text-caption text-foreground-muted font-semibold tracking-wider uppercase">
              Storage Usage
            </p>
          </div>
          <p className="text-h3 mt-1">{(quickStats?.storageUsagePct ?? 0).toFixed(1)}%</p>
          <p className="text-body-sm text-foreground-muted mt-1">
            {(quickStats?.storageUsedMb ?? 0).toFixed(1)} MB /{' '}
            {(quickStats?.storageBudgetMb ?? 0).toFixed(1)} MB
          </p>
        </Card>
      </div>

      <Card className="p-5">
        <h2 className="text-h4 mb-3">Recent Activity</h2>

        {recentActivity.length === 0 ? (
          <p className="text-body-sm text-foreground-muted">No activity has been recorded yet.</p>
        ) : (
          <div className="space-y-2">
            {recentActivity.map((entry) => (
              <div
                key={entry.id}
                className="border-border bg-surface-elevated/50 flex flex-col gap-1 rounded-md border p-3 md:flex-row md:items-center md:justify-between"
              >
                <div>
                  <p className="text-body-sm font-medium">{entry.userDisplayName}</p>
                  <p className="text-caption text-foreground-muted">
                    {entry.type} · {entry.status} · {entry.tokensConsumed} tokens
                  </p>
                </div>

                <div className="text-caption text-foreground-muted md:text-right">
                  <p>{new Date(entry.createdAt).toLocaleString()}</p>
                  <p>{entry.inputChars} chars</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
