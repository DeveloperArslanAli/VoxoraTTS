'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { Card } from '@/components/ui/card';
import type { TokenSeriesPoint } from '@/types/token-analytics';

interface PlanUsageChartProps {
  data: TokenSeriesPoint[];
  granularity: 'day' | 'hour';
}

function formatXAxis(value: string, granularity: 'day' | 'hour') {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  if (granularity === 'day') {
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  }

  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  });
}

export function PlanUsageChart({ data, granularity }: PlanUsageChartProps) {
  return (
    <Card className="p-5">
      <div className="mb-4">
        <h3 className="text-h4">Plan Usage Comparison</h3>
        <p className="text-caption text-foreground-muted mt-1">
          Stacked usage by Basic and Premium plans.
        </p>
      </div>

      {data.length === 0 ? (
        <p className="text-body-sm text-foreground-muted">
          No plan usage data in the selected period.
        </p>
      ) : (
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis
                dataKey="bucket"
                tickFormatter={(value) => formatXAxis(String(value), granularity)}
                minTickGap={24}
                className="text-caption"
              />
              <YAxis className="text-caption" width={52} />
              <Tooltip
                labelFormatter={(value) =>
                  new Date(String(value)).toLocaleString('en-US', { timeZone: 'UTC' })
                }
                formatter={(value: number, key) => [
                  new Intl.NumberFormat('en-US').format(value),
                  key,
                ]}
              />
              <Legend />
              <Bar dataKey="basic_tokens" stackId="plans" fill="#0ea5e9" name="Basic" />
              <Bar dataKey="premium_tokens" stackId="plans" fill="#22c55e" name="Premium" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
