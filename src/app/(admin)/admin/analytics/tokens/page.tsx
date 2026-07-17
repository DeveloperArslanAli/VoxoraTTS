'use client';

import { useCallback, useEffect, useState } from 'react';
import { Activity, BarChart3, Flame, RefreshCw, TrendingUp, Users } from 'lucide-react';

import { PlanUsageChart } from '@/components/admin/plan-usage-chart';
import { StatCard } from '@/components/admin/stat-card';
import { TokenConsumptionChart } from '@/components/admin/token-consumption-chart';
import { TrendSummary } from '@/components/admin/trend-summary';
import { UsageHeatmap } from '@/components/admin/usage-heatmap';
import { UserUsageTable } from '@/components/admin/user-usage-table';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAdminRealtimeRefresh } from '@/hooks/use-admin-realtime-refresh';
import type {
  TokenAnalyticsResponseData,
  TokenUsageUserPagination,
  TokenUsageUserItem,
  TokenUsageUsersResponseData,
} from '@/types/token-analytics';

type RangePreset = 'today' | '7d' | '30d' | 'custom';
type UserPlanFilter = 'all' | 'basic' | 'premium';
type UsageFilter = 'all' | 'high' | 'low';
type UserSortField = 'user' | 'plan' | 'allocated' | 'consumed' | 'remaining' | 'utilization';
type SortOrder = 'asc' | 'desc';

interface AnalyticsApiResponse {
  success: boolean;
  data: TokenAnalyticsResponseData;
  error?: { code: string; message: string };
}

interface UsersApiResponse {
  success: boolean;
  data: TokenUsageUsersResponseData;
  error?: { code: string; message: string };
}

function toDateInput(date: Date) {
  return date.toISOString().slice(0, 10);
}

function calculatePresetRange(preset: Exclude<RangePreset, 'custom'>) {
  const now = new Date();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  if (preset === 'today') {
    return {
      from: toDateInput(end),
      to: toDateInput(end),
    };
  }

  const offsetDays = preset === '7d' ? 6 : 29;
  const start = new Date(end.getTime() - offsetDays * 24 * 60 * 60 * 1000);

  return {
    from: toDateInput(start),
    to: toDateInput(end),
  };
}

function formatTokens(value: number) {
  return new Intl.NumberFormat('en-US').format(Math.round(value));
}

function formatPercent(value: number) {
  return `${value.toFixed(2)}%`;
}

const INITIAL_RANGE = calculatePresetRange('30d');

export default function AdminTokenAnalyticsPage() {
  const [analyticsData, setAnalyticsData] = useState<TokenAnalyticsResponseData | null>(null);
  const [userItems, setUserItems] = useState<TokenUsageUserItem[]>([]);
  const [userPagination, setUserPagination] = useState<TokenUsageUserPagination | null>(null);

  const [isLoadingAnalytics, setIsLoadingAnalytics] = useState(true);
  const [isLoadingUsers, setIsLoadingUsers] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [rangePreset, setRangePreset] = useState<RangePreset>('30d');
  const [fromDate, setFromDate] = useState(INITIAL_RANGE.from);
  const [toDate, setToDate] = useState(INITIAL_RANGE.to);
  const [granularity, setGranularity] = useState<'day' | 'hour'>('day');

  const [planFilter, setPlanFilter] = useState<UserPlanFilter>('all');
  const [usageFilter, setUsageFilter] = useState<UsageFilter>('all');
  const [sortField, setSortField] = useState<UserSortField>('consumed');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const applyPreset = useCallback((preset: RangePreset) => {
    setRangePreset(preset);

    if (preset !== 'custom') {
      const nextRange = calculatePresetRange(preset);
      setFromDate(nextRange.from);
      setToDate(nextRange.to);
    }

    setPage(1);
  }, []);

  const fetchAnalytics = useCallback(async () => {
    setIsLoadingAnalytics(true);
    try {
      const query = new URLSearchParams({
        from: fromDate,
        to: toDate,
        granularity,
      });

      const response = await fetch(`/api/admin/analytics/tokens?${query.toString()}`, {
        method: 'GET',
        cache: 'no-store',
      });

      const body: AnalyticsApiResponse = await response.json();
      if (!response.ok || !body.success) {
        throw new Error(body.error?.message ?? 'Failed to load token analytics summary.');
      }

      setAnalyticsData(body.data);
      setError(null);
    } catch (fetchError) {
      const message =
        fetchError instanceof Error
          ? fetchError.message
          : 'Failed to load token analytics summary.';
      setError(message);
      setAnalyticsData(null);
    } finally {
      setIsLoadingAnalytics(false);
    }
  }, [fromDate, granularity, toDate]);

  const fetchUsers = useCallback(async () => {
    setIsLoadingUsers(true);
    try {
      const query = new URLSearchParams({
        from: fromDate,
        to: toDate,
        plan: planFilter,
        usage: usageFilter,
        sort: sortField,
        order: sortOrder,
        page: String(page),
        limit: '25',
      });

      if (search.trim()) {
        query.set('search', search.trim());
      }

      const response = await fetch(`/api/admin/analytics/tokens/users?${query.toString()}`, {
        method: 'GET',
        cache: 'no-store',
      });

      const body: UsersApiResponse = await response.json();
      if (!response.ok || !body.success) {
        throw new Error(body.error?.message ?? 'Failed to load user token usage.');
      }

      setUserItems(body.data.items ?? []);
      setUserPagination(body.data.pagination ?? null);
      setError(null);
    } catch (fetchError) {
      const message =
        fetchError instanceof Error ? fetchError.message : 'Failed to load user token usage.';
      setError(message);
      setUserItems([]);
      setUserPagination(null);
    } finally {
      setIsLoadingUsers(false);
    }
  }, [fromDate, page, planFilter, search, sortField, sortOrder, toDate, usageFilter]);

  const refreshAll = useCallback(async () => {
    await Promise.all([fetchAnalytics(), fetchUsers()]);
  }, [fetchAnalytics, fetchUsers]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useAdminRealtimeRefresh({
    tables: ['usage_logs', 'subscriptions', 'profiles', 'provider_config'],
    onChange: refreshAll,
    debounceMs: 900,
  });

  const summary = analyticsData?.summary ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h2 mb-1">Token Analytics</h1>
          <p className="text-body-sm text-foreground-muted">
            Consumption trends, user utilization, and estimated provider margin analytics.
          </p>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => void refreshAll()}
          disabled={isLoadingAnalytics || isLoadingUsers}
        >
          <RefreshCw
            className={`h-4 w-4 ${isLoadingAnalytics || isLoadingUsers ? 'animate-spin' : ''}`}
          />
          Refresh
        </Button>
      </div>

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={rangePreset === 'today' ? 'primary' : 'ghost'}
            onClick={() => applyPreset('today')}
          >
            Today
          </Button>
          <Button
            size="sm"
            variant={rangePreset === '7d' ? 'primary' : 'ghost'}
            onClick={() => applyPreset('7d')}
          >
            7 Days
          </Button>
          <Button
            size="sm"
            variant={rangePreset === '30d' ? 'primary' : 'ghost'}
            onClick={() => applyPreset('30d')}
          >
            30 Days
          </Button>
          <Button
            size="sm"
            variant={rangePreset === 'custom' ? 'primary' : 'ghost'}
            onClick={() => applyPreset('custom')}
          >
            Custom
          </Button>
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          <input
            type="date"
            value={fromDate}
            onChange={(event) => {
              setFromDate(event.target.value);
              setRangePreset('custom');
              setPage(1);
            }}
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
          />
          <input
            type="date"
            value={toDate}
            onChange={(event) => {
              setToDate(event.target.value);
              setRangePreset('custom');
              setPage(1);
            }}
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
          />
          <select
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
            value={granularity}
            onChange={(event) => setGranularity(event.target.value as 'day' | 'hour')}
          >
            <option value="day">Granularity: Daily</option>
            <option value="hour">Granularity: Hourly</option>
          </select>
          <Button
            variant="secondary"
            size="sm"
            className="md:h-10"
            onClick={() => void refreshAll()}
          >
            Apply Range
          </Button>
        </div>
      </Card>

      {error ? (
        <Card className="border-red-500/30 bg-red-500/5 p-4">
          <p className="text-body-sm text-red-700">{error}</p>
        </Card>
      ) : null}

      {summary ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Total Tokens"
            value={formatTokens(summary.total_tokens_consumed)}
            description="Consumed in selected period"
            icon={Flame}
            tone="warning"
          />
          <StatCard
            label="Avg Tokens / User"
            value={formatTokens(summary.average_tokens_per_user)}
            description="Period average"
            icon={Users}
            tone="default"
          />
          <StatCard
            label="Peak Day"
            value={formatTokens(summary.peak_consumption_tokens)}
            description={summary.peak_consumption_day ?? 'No peak day available'}
            icon={TrendingUp}
            tone="success"
          />
          <StatCard
            label="Utilization Rate"
            value={formatPercent(summary.token_utilization_rate_pct)}
            description="Consumed / allocated"
            icon={Activity}
            tone="danger"
          />
        </div>
      ) : (
        <Card className="p-6">
          <p className="text-body-sm text-foreground-muted">
            {isLoadingAnalytics
              ? 'Loading token analytics summary...'
              : 'No summary data available.'}
          </p>
        </Card>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <TokenConsumptionChart
          data={analyticsData?.series ?? []}
          granularity={analyticsData?.period.granularity ?? granularity}
        />
        <PlanUsageChart
          data={analyticsData?.series ?? []}
          granularity={analyticsData?.period.granularity ?? granularity}
        />
      </div>

      <UsageHeatmap cells={analyticsData?.heatmap ?? []} />

      {summary ? (
        <TrendSummary
          summary={summary}
          planUtilization={analyticsData?.plan_utilization ?? []}
          providerCosts={analyticsData?.provider_costs ?? []}
        />
      ) : null}

      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-h3">Per-User Usage</h2>
          <span className="text-caption text-foreground-muted">
            {userPagination ? `${userPagination.total_items} users` : '--'}
          </span>
        </div>

        <div className="grid gap-3 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <Input
              placeholder="Search user or plan"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </div>

          <select
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
            value={planFilter}
            onChange={(event) => {
              setPlanFilter(event.target.value as UserPlanFilter);
              setPage(1);
            }}
          >
            <option value="all">All Plans</option>
            <option value="basic">Basic</option>
            <option value="premium">Premium</option>
          </select>

          <select
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
            value={usageFilter}
            onChange={(event) => {
              setUsageFilter(event.target.value as UsageFilter);
              setPage(1);
            }}
          >
            <option value="all">All Usage Bands</option>
            <option value="high">High Usage (&gt;80%)</option>
            <option value="low">Low Usage (&lt;20%)</option>
          </select>

          <select
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
            value={sortField}
            onChange={(event) => {
              setSortField(event.target.value as UserSortField);
              setPage(1);
            }}
          >
            <option value="consumed">Sort: Consumed</option>
            <option value="utilization">Sort: Utilization</option>
            <option value="remaining">Sort: Remaining</option>
            <option value="allocated">Sort: Allocated</option>
            <option value="user">Sort: User</option>
            <option value="plan">Sort: Plan</option>
          </select>

          <select
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
            value={sortOrder}
            onChange={(event) => {
              setSortOrder(event.target.value as SortOrder);
              setPage(1);
            }}
          >
            <option value="desc">Order: Desc</option>
            <option value="asc">Order: Asc</option>
          </select>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setSearch(searchInput.trim());
              setPage(1);
            }}
          >
            Apply Search
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setSearchInput('');
              setSearch('');
              setPage(1);
            }}
          >
            Clear Search
          </Button>
        </div>
      </Card>

      <UserUsageTable
        items={userItems}
        pagination={userPagination}
        isLoading={isLoadingUsers}
        onPageChange={setPage}
      />

      <div className="text-caption text-foreground-muted inline-flex items-center gap-1.5">
        <BarChart3 className="h-3.5 w-3.5" />
        Generated at: {analyticsData ? new Date(analyticsData.generated_at).toLocaleString() : '--'}
      </div>
    </div>
  );
}
