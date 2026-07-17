'use client';

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import type {
  UsageFeatureAdoptionMetric,
  UsageFeatureAdoptionSeriesPoint,
} from '@/types/usage-analytics';

interface FeatureAdoptionChartProps {
  metrics: UsageFeatureAdoptionMetric[];
  adoptionSeries: UsageFeatureAdoptionSeriesPoint[];
}

function formatXAxis(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function metricVariant(rate: number): 'success' | 'warning' | 'info' {
  if (rate >= 50) return 'success';
  if (rate >= 20) return 'info';
  return 'warning';
}

export function FeatureAdoptionChart({ metrics, adoptionSeries }: FeatureAdoptionChartProps) {
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="space-y-3 p-5 xl:col-span-1">
        <h3 className="text-h4">Feature Adoption Rates</h3>

        {metrics.length === 0 ? (
          <p className="text-body-sm text-foreground-muted">No feature adoption data available.</p>
        ) : (
          <div className="space-y-2">
            {metrics.map((metric) => (
              <div
                key={`adoption-${metric.feature_key}`}
                className="border-border rounded-md border p-3"
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <p className="text-body-sm font-medium">{metric.label}</p>
                  <Badge variant={metricVariant(metric.adoption_rate_pct)}>
                    {metric.adoption_rate_pct.toFixed(1)}%
                  </Badge>
                </div>
                <p className="text-caption text-foreground-muted">
                  {metric.user_count} of {metric.total_users} users
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-5 xl:col-span-2">
        <div className="mb-4">
          <h3 className="text-h4">Adoption Over Time</h3>
          <p className="text-caption text-foreground-muted mt-1">
            Cumulative adoption of clone profiles and style usage.
          </p>
        </div>

        {adoptionSeries.length === 0 ? (
          <p className="text-body-sm text-foreground-muted">No adoption trend data available.</p>
        ) : (
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={adoptionSeries}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis
                  dataKey="bucket"
                  tickFormatter={formatXAxis}
                  minTickGap={24}
                  className="text-caption"
                />
                <YAxis className="text-caption" width={52} unit="%" />
                <Tooltip
                  labelFormatter={(value) =>
                    new Date(String(value)).toLocaleString('en-US', { timeZone: 'UTC' })
                  }
                  formatter={(value: number, key) => [`${value.toFixed(2)}%`, key]}
                />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="clone_adoption_pct"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                  name="Clone Adoption %"
                />
                <Line
                  type="monotone"
                  dataKey="style_adoption_pct"
                  stroke="#14b8a6"
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                  name="Style Adoption %"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}
