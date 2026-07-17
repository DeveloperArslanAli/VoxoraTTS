'use client';

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { Card } from '@/components/ui/card';
import type { ProviderChartPoint } from '@/components/admin/latency-chart';

interface SuccessRateChartProps {
  data: ProviderChartPoint[];
}

function formatXAxis(value: string) {
  return new Date(value).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SuccessRateChart({ data }: SuccessRateChartProps) {
  return (
    <Card className="p-5">
      <div className="mb-4">
        <h3 className="text-h4">Success Rate (24h)</h3>
        <p className="text-caption text-foreground-muted mt-1">
          Health-check success percentage in 5-minute buckets.
        </p>
      </div>

      {data.length === 0 ? (
        <p className="text-body-sm text-foreground-muted">
          No success-rate data in the last 24 hours.
        </p>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data}>
              <defs>
                <linearGradient id="successGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#22c55e" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#22c55e" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis
                dataKey="timestamp"
                tickFormatter={formatXAxis}
                minTickGap={28}
                className="text-caption"
              />
              <YAxis domain={[0, 100]} unit="%" width={44} className="text-caption" />
              <Tooltip
                labelFormatter={(value) => new Date(String(value)).toLocaleString()}
                formatter={(value) => {
                  const numeric = typeof value === 'number' ? value : Number(value);
                  if (!Number.isFinite(numeric)) return ['--', 'Success Rate'];
                  return [`${numeric.toFixed(1)}%`, 'Success Rate'];
                }}
              />
              <Area
                type="monotone"
                dataKey="success_rate"
                stroke="#16a34a"
                fill="url(#successGradient)"
                strokeWidth={2}
                connectNulls
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
