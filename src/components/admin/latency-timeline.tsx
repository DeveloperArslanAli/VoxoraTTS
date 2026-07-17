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
import type { MonitoringLatencyTimelinePoint } from '@/types/monitoring';

interface LatencyTimelineProps {
  data: MonitoringLatencyTimelinePoint[];
}

function formatXAxis(value: string) {
  return new Date(value).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function LatencyTimeline({ data }: LatencyTimelineProps) {
  return (
    <Card className="p-5">
      <div className="mb-4">
        <h3 className="text-h4">Latency Timeline</h3>
        <p className="text-caption text-foreground-muted mt-1">
          5-minute series for API, TTS, and database latency.
        </p>
      </div>

      {data.length === 0 ? (
        <p className="text-body-sm text-foreground-muted">
          No latency timeline data available for the selected period.
        </p>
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
              <YAxis className="text-caption" unit="ms" width={48} />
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
                dataKey="api_latency_ms"
                stroke="#2563eb"
                strokeWidth={2}
                dot={false}
                connectNulls
                name="API"
              />
              <Line
                type="monotone"
                dataKey="tts_latency_ms"
                stroke="#0f766e"
                strokeWidth={2}
                dot={false}
                connectNulls
                name="TTS"
              />
              <Line
                type="monotone"
                dataKey="db_latency_ms"
                stroke="#ef4444"
                strokeWidth={2}
                dot={false}
                connectNulls
                name="DB"
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
