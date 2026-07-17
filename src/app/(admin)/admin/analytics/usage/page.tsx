'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Gauge, Mic, RefreshCw, Sparkles, Users } from 'lucide-react';

import { DailyTrafficPatternChart } from '@/components/admin/daily-traffic-pattern-chart';
import { FeatureAdoptionChart } from '@/components/admin/feature-adoption-chart';
import { GenerationVolumeChart } from '@/components/admin/generation-volume-chart';
import { PlanComparisonChart } from '@/components/admin/plan-comparison-chart';
import { PopularVoicesChart } from '@/components/admin/popular-voices-chart';
import { StatCard } from '@/components/admin/stat-card';
import { StylePopularityChart } from '@/components/admin/style-popularity-chart';
import { SuccessRateDonut } from '@/components/admin/success-rate-donut';
import { TtsPipelineMetricsCards } from '@/components/admin/tts-pipeline-metrics-cards';
import { UsageHeatmap } from '@/components/admin/usage-heatmap';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAdminRealtimeRefresh } from '@/hooks/use-admin-realtime-refresh';
import type { UsageAnalyticsResponseData, UsageVoicesResponseData } from '@/types/usage-analytics';

type RangePreset = 'today' | '7d' | '30d' | 'custom';
type AnalyticsTab = 'overview' | 'voices' | 'styles' | 'features';

interface UsageAnalyticsApiResponse {
  success: boolean;
  data: UsageAnalyticsResponseData;
  error?: { code: string; message: string };
}

interface UsageVoicesApiResponse {
  success: boolean;
  data: UsageVoicesResponseData;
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

function formatCount(value: number) {
  return new Intl.NumberFormat('en-US').format(value);
}

const INITIAL_RANGE = calculatePresetRange('30d');

export default function AdminUsageAnalyticsPage() {
  const [analyticsData, setAnalyticsData] = useState<UsageAnalyticsResponseData | null>(null);
  const [voicesData, setVoicesData] = useState<UsageVoicesResponseData | null>(null);

  const [isLoadingAnalytics, setIsLoadingAnalytics] = useState(true);
  const [isLoadingVoices, setIsLoadingVoices] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AnalyticsTab>('overview');

  const [rangePreset, setRangePreset] = useState<RangePreset>('30d');
  const [fromDate, setFromDate] = useState(INITIAL_RANGE.from);
  const [toDate, setToDate] = useState(INITIAL_RANGE.to);
  const [granularity, setGranularity] = useState<'day' | 'hour'>('day');

  const applyPreset = useCallback((preset: RangePreset) => {
    setRangePreset(preset);

    if (preset !== 'custom') {
      const range = calculatePresetRange(preset);
      setFromDate(range.from);
      setToDate(range.to);
    }
  }, []);

  const fetchAnalytics = useCallback(async () => {
    setIsLoadingAnalytics(true);

    try {
      const query = new URLSearchParams({
        from: fromDate,
        to: toDate,
        granularity,
        tab: activeTab,
      });

      const response = await fetch(`/api/admin/analytics/usage?${query.toString()}`, {
        method: 'GET',
        cache: 'no-store',
      });

      const body: UsageAnalyticsApiResponse = await response.json();
      if (!response.ok || !body.success) {
        throw new Error(body.error?.message ?? 'Failed to load usage analytics.');
      }

      setAnalyticsData(body.data);
      setError(null);
    } catch (fetchError) {
      const message =
        fetchError instanceof Error ? fetchError.message : 'Failed to load usage analytics.';
      setError(message);
      setAnalyticsData(null);
    } finally {
      setIsLoadingAnalytics(false);
    }
  }, [activeTab, fromDate, granularity, toDate]);

  const fetchVoices = useCallback(async () => {
    setIsLoadingVoices(true);

    try {
      const query = new URLSearchParams({
        from: fromDate,
        to: toDate,
      });

      const response = await fetch(`/api/admin/analytics/usage/voices?${query.toString()}`, {
        method: 'GET',
        cache: 'no-store',
      });

      const body: UsageVoicesApiResponse = await response.json();
      if (!response.ok || !body.success) {
        throw new Error(body.error?.message ?? 'Failed to load usage voices analytics.');
      }

      setVoicesData(body.data);
      setError(null);
    } catch (fetchError) {
      const message =
        fetchError instanceof Error ? fetchError.message : 'Failed to load usage voices analytics.';
      setError(message);
      setVoicesData(null);
    } finally {
      setIsLoadingVoices(false);
    }
  }, [fromDate, toDate]);

  const refreshAll = useCallback(async () => {
    await Promise.all([fetchAnalytics(), fetchVoices()]);
  }, [fetchAnalytics, fetchVoices]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useAdminRealtimeRefresh({
    tables: [
      'usage_logs',
      'tts_jobs',
      'profiles',
      'subscriptions',
      'provider_config',
      'voice_profiles',
      'style_presets',
      'system_voices',
    ],
    onChange: refreshAll,
    debounceMs: 900,
  });

  const summary = analyticsData?.summary ?? null;

  const heatmapCells = useMemo(
    () =>
      (analyticsData?.heatmap ?? []).map((cell) => ({
        day_of_week: cell.day_of_week,
        day_label: cell.day_label,
        hour: cell.hour,
        tokens: cell.generation_count,
      })),
    [analyticsData?.heatmap],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h2 mb-1">Usage Analytics</h1>
          <p className="text-body-sm text-foreground-muted">
            Generation volume, voice/style popularity, pipeline performance, and feature adoption.
          </p>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => void refreshAll()}
          disabled={isLoadingAnalytics || isLoadingVoices}
        >
          <RefreshCw
            className={`h-4 w-4 ${isLoadingAnalytics || isLoadingVoices ? 'animate-spin' : ''}`}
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
            }}
            className="border-border bg-surface-card h-10 rounded-md border px-3 text-sm"
          />
          <input
            type="date"
            value={toDate}
            onChange={(event) => {
              setToDate(event.target.value);
              setRangePreset('custom');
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

      <Card className="flex flex-wrap gap-2 p-3">
        <Button
          size="sm"
          variant={activeTab === 'overview' ? 'primary' : 'ghost'}
          onClick={() => setActiveTab('overview')}
        >
          Overview
        </Button>
        <Button
          size="sm"
          variant={activeTab === 'voices' ? 'primary' : 'ghost'}
          onClick={() => setActiveTab('voices')}
        >
          Voices
        </Button>
        <Button
          size="sm"
          variant={activeTab === 'styles' ? 'primary' : 'ghost'}
          onClick={() => setActiveTab('styles')}
        >
          Styles
        </Button>
        <Button
          size="sm"
          variant={activeTab === 'features' ? 'primary' : 'ghost'}
          onClick={() => setActiveTab('features')}
        >
          Features
        </Button>
      </Card>

      {error ? (
        <Card className="border-red-500/30 bg-red-500/5 p-4">
          <p className="text-body-sm text-red-700">{error}</p>
        </Card>
      ) : null}

      {summary ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          <StatCard
            label="Total Generations"
            value={formatCount(summary.total_generations)}
            description="All generation logs in period"
            icon={Activity}
            tone="default"
          />
          <StatCard
            label="Standard TTS"
            value={formatCount(summary.standard_tts_count)}
            description="Type: tts"
            icon={Gauge}
            tone="success"
          />
          <StatCard
            label="Clone TTS"
            value={formatCount(summary.clone_tts_count)}
            description="Type: clone"
            icon={Mic}
            tone="warning"
          />
          <StatCard
            label="Styled TTS"
            value={formatCount(summary.styled_tts_count)}
            description="Type: style"
            icon={Sparkles}
            tone="default"
          />
          <StatCard
            label="Active Jobs"
            value={formatCount(summary.active_tts_jobs_count)}
            description="Current processing queue"
            icon={Users}
            tone="danger"
          />
        </div>
      ) : (
        <Card className="p-6">
          <p className="text-body-sm text-foreground-muted">
            {isLoadingAnalytics ? 'Loading usage summary...' : 'No usage summary data available.'}
          </p>
        </Card>
      )}

      {activeTab === 'overview' && analyticsData ? (
        <div className="space-y-4">
          <GenerationVolumeChart
            data={analyticsData.generation_series}
            granularity={analyticsData.period.granularity}
          />

          <div className="grid gap-4 xl:grid-cols-2">
            <SuccessRateDonut distribution={analyticsData.status_distribution} />
            <PlanComparisonChart data={analyticsData.plan_comparison} />
          </div>

          <TtsPipelineMetricsCards
            metrics={analyticsData.pipeline_metrics}
            providers={analyticsData.provider_distribution}
          />

          <UsageHeatmap
            cells={heatmapCells}
            title="Peak Usage Heatmap"
            description="Generation concentration by day of week and hour (UTC)."
            valueLabel="generations"
          />

          <DailyTrafficPatternChart
            selectedDay={analyticsData.daily_pattern.selected_day}
            points={analyticsData.daily_pattern.points}
          />
        </div>
      ) : null}

      {activeTab === 'voices' ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <PopularVoicesChart
            title="Top System Voices"
            description="Top 10 system voices by completed generation count."
            items={voicesData?.system_voices ?? []}
          />
          <PopularVoicesChart
            title="Top Clone Voices"
            description="Top 10 cloned voices by completed generation count."
            items={voicesData?.clone_voices ?? []}
          />
        </div>
      ) : null}

      {activeTab === 'styles' ? (
        <StylePopularityChart items={voicesData?.style_popularity ?? []} />
      ) : null}

      {activeTab === 'features' && analyticsData ? (
        <FeatureAdoptionChart
          metrics={analyticsData.feature_adoption}
          adoptionSeries={analyticsData.adoption_over_time}
        />
      ) : null}

      <div className="text-caption text-foreground-muted">
        Generated at:{' '}
        {analyticsData
          ? new Date(analyticsData.generated_at).toLocaleString()
          : voicesData
            ? new Date(voicesData.generated_at).toLocaleString()
            : '--'}
      </div>
    </div>
  );
}
