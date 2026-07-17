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
import type { MonitoringErrorTimelinePoint } from '@/types/monitoring';

interface ErrorTimelineProps {
  data: MonitoringErrorTimelinePoint[];
}

function formatXAxis(value: string) {
  return new Date(value).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ErrorTimeline({ data }: ErrorTimelineProps) {
  return (
    <Card className="p-5">
      <div className="mb-4">
        <h3 className="text-h4">Error Timeline</h3>
        <p className="text-caption text-foreground-muted mt-1">
          Stacked 5-minute error events by category.
        </p>
      </div>

      {data.length === 0 ? (
        <p className="text-body-sm text-foreground-muted">
          No error timeline data available for the selected period.
        </p>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data}>
              <defs>
                <linearGradient id="ttsErrorGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#ef4444" stopOpacity={0.45} />
                  <stop offset="95%" stopColor="#ef4444" stopOpacity={0.05} />
                </linearGradient>
                <linearGradient id="authErrorGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f97316" stopOpacity={0.42} />
                  <stop offset="95%" stopColor="#f97316" stopOpacity={0.05} />
                </linearGradient>
                <linearGradient id="storageErrorGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0891b2" stopOpacity={0.38} />
                  <stop offset="95%" stopColor="#0891b2" stopOpacity={0.05} />
                </linearGradient>
                <linearGradient id="otherErrorGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#4b5563" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#4b5563" stopOpacity={0.05} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis
                dataKey="timestamp"
                tickFormatter={formatXAxis}
                minTickGap={28}
                className="text-caption"
              />
              <YAxis className="text-caption" width={44} />
              <Tooltip
                labelFormatter={(value) => new Date(String(value)).toLocaleString()}
                formatter={(value, key) => {
                  const numeric = typeof value === 'number' ? value : Number(value);
                  if (!Number.isFinite(numeric)) return ['0', String(key)];
                  return [numeric.toFixed(0), String(key)];
                }}
              />
              <Area
                type="monotone"
                dataKey="tts_error_count"
                stackId="errors"
                stroke="#dc2626"
                fill="url(#ttsErrorGradient)"
                name="TTS Error"
              />
              <Area
                type="monotone"
                dataKey="auth_error_count"
                stackId="errors"
                stroke="#ea580c"
                fill="url(#authErrorGradient)"
                name="Auth Error"
              />
              <Area
                type="monotone"
                dataKey="storage_error_count"
                stackId="errors"
                stroke="#0e7490"
                fill="url(#storageErrorGradient)"
                name="Storage Error"
              />
              <Area
                type="monotone"
                dataKey="other_error_count"
                stackId="errors"
                stroke="#374151"
                fill="url(#otherErrorGradient)"
                name="Other"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
