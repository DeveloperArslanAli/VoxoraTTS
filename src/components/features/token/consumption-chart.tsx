/**
 * Token Consumption Chart
 *
 * Lightweight bar chart showing daily token consumption.
 * Uses custom SVG to avoid adding a charting library dependency.
 *
 * @see docs/sprints/phase-2-core-tts/S2.03-token-ui-balance.md — 3.3
 *
 * Sprint: S2.03 — Token UI & Balance
 */

'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ChartPeriod = '7d' | '30d';

export interface DailyConsumption {
  date: string; // YYYY-MM-DD
  consumed: number;
}

export interface ConsumptionChartProps {
  /** Default period to display */
  defaultPeriod?: ChartPeriod;
  /** Additional class names */
  className?: string;
}

interface StatsApiResponse {
  success: boolean;
  data: {
    period: string;
    days: DailyConsumption[];
    totalConsumed: number;
  };
  error?: { code: string; message: string };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatShortDate(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ConsumptionChart({ defaultPeriod = '7d', className }: ConsumptionChartProps) {
  const [period, setPeriod] = useState<ChartPeriod>(defaultPeriod);
  const [days, setDays] = useState<DailyConsumption[]>([]);
  const [totalConsumed, setTotalConsumed] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStats = useCallback(async (p: ChartPeriod) => {
    try {
      setIsLoading(true);
      setError(null);

      const res = await fetch(`/api/tokens/stats?period=${p}`, { cache: 'no-store' });
      const json: StatsApiResponse = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error?.message ?? 'Failed to load chart data.');
      }

      setDays(json.data.days);
      setTotalConsumed(json.data.totalConsumed);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load chart data.');
      setDays([]);
      setTotalConsumed(0);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStats(period);
  }, [period, fetchStats]);

  const maxValue = useMemo(() => Math.max(...days.map((d) => d.consumed), 1), [days]);

  return (
    <div className={cn('space-y-4', className)}>
      {/* Header with period selector */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-h4 text-foreground font-semibold">Token Consumption</h3>
          {!isLoading && (
            <p className="text-body-sm text-foreground-muted">
              {new Intl.NumberFormat('en-US').format(totalConsumed)} tokens consumed
            </p>
          )}
        </div>

        <div className="bg-surface-elevated rounded-lg p-0.5">
          <button
            type="button"
            onClick={() => setPeriod('7d')}
            className={cn(
              'text-caption rounded-md px-3 py-1.5 font-medium transition-colors',
              period === '7d'
                ? 'bg-surface-card text-foreground shadow-sm'
                : 'text-foreground-muted hover:text-foreground',
            )}
          >
            7 Days
          </button>
          <button
            type="button"
            onClick={() => setPeriod('30d')}
            className={cn(
              'text-caption rounded-md px-3 py-1.5 font-medium transition-colors',
              period === '30d'
                ? 'bg-surface-card text-foreground shadow-sm'
                : 'text-foreground-muted hover:text-foreground',
            )}
          >
            30 Days
          </button>
        </div>
      </div>

      {/* Chart area */}
      {isLoading ? (
        <div className="flex h-48 items-center justify-center">
          <div className="bg-border h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent" />
        </div>
      ) : error ? (
        <div className="text-body-sm text-error flex h-48 items-center justify-center">{error}</div>
      ) : days.length === 0 ? (
        <div className="text-body-sm text-foreground-muted flex h-48 items-center justify-center">
          No usage data for this period.
        </div>
      ) : (
        <div className="flex h-48 items-end gap-1" role="img" aria-label="Token consumption chart">
          {days.map((day) => {
            const heightPct = maxValue > 0 ? (day.consumed / maxValue) * 100 : 0;
            const isToday = day.date === new Date().toISOString().split('T')[0];

            return (
              <div key={day.date} className="group relative flex flex-1 flex-col items-center">
                {/* Tooltip */}
                <div className="pointer-events-none absolute -top-10 left-1/2 z-10 -translate-x-1/2 opacity-0 transition-opacity group-hover:opacity-100">
                  <div className="bg-foreground text-on-primary rounded-md px-2 py-1 text-[10px] font-medium whitespace-nowrap">
                    {new Intl.NumberFormat('en-US').format(day.consumed)} tokens
                  </div>
                </div>

                {/* Bar */}
                <div className="flex w-full flex-1 items-end justify-center">
                  <div
                    className={cn(
                      'w-full max-w-[24px] rounded-t-sm transition-all duration-200',
                      isToday ? 'bg-primary' : 'bg-primary/40',
                      heightPct === 0 && 'min-h-[2px]',
                    )}
                    style={{ height: `${Math.max(heightPct, 1)}%` }}
                    aria-label={`${formatShortDate(day.date)}: ${day.consumed} tokens`}
                  />
                </div>

                {/* Label — only show a subset to avoid crowding */}
                {(period === '7d' || days.indexOf(day) % 5 === 0 || isToday) && (
                  <span
                    className={cn(
                      'mt-1 text-[10px]',
                      isToday ? 'text-primary font-semibold' : 'text-foreground-muted',
                    )}
                  >
                    {isToday ? 'Today' : formatShortDate(day.date)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
