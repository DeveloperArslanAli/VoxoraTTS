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

import { Card } from '@/components/ui/card';

export interface ProviderChartPoint {
  timestamp: string;
  avg_latency_ms: number | null;
  p95_latency_ms: number | null;
  success_rate: number | null;
  request_count: number;
}

interface LatencyChartProps {
  data: ProviderChartPoint[];
}

function formatXAxis(value: string) {
  return new Date(value).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function LatencyChart({ data }: LatencyChartProps) {
  return (
    <Card className="p-5">
      <div className="mb-4">
        <h3 className="text-h4">Latency Trend (24h)</h3>
        <p className="text-caption text-foreground-muted mt-1">
          5-minute buckets with average and p95 latency.
        </p>
      </div>

      {data.length === 0 ? (
        <p className="text-body-sm text-foreground-muted">No latency data in the last 24 hours.</p>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis
                dataKey="timestamp"
                tickFormatter={formatXAxis}
                minTickGap={28}
                className="text-caption"
              />
              <YAxis className="text-caption" unit="ms" width={46} />
              <Tooltip
                labelFormatter={(value) => new Date(String(value)).toLocaleString()}
                formatter={(value, key) => {
                  const numeric = typeof value === 'number' ? value : Number(value);
                  if (!Number.isFinite(numeric)) return ['--', String(key)];
                  return [`${numeric.toFixed(1)} ms`, String(key)];
                }}
              />
              <Legend />
              <Line
                type="monotone"
                dataKey="avg_latency_ms"
                stroke="#3b82f6"
                strokeWidth={2}
                dot={false}
                name="Avg Latency"
                connectNulls
              />
              <Line
                type="monotone"
                dataKey="p95_latency_ms"
                stroke="#ef4444"
                strokeWidth={2}
                dot={false}
                name="P95 Latency"
                connectNulls
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
