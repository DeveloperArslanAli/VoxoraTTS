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
import type { UsageGenerationSeriesPoint } from '@/types/usage-analytics';

interface GenerationVolumeChartProps {
  data: UsageGenerationSeriesPoint[];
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

export function GenerationVolumeChart({ data, granularity }: GenerationVolumeChartProps) {
  return (
    <Card className="p-5">
      <div className="mb-4">
        <h3 className="text-h4">Generation Volume</h3>
        <p className="text-caption text-foreground-muted mt-1">
          Daily and hourly generation counts by mode.
        </p>
      </div>

      {data.length === 0 ? (
        <p className="text-body-sm text-foreground-muted">
          No generation activity found in the selected period.
        </p>
      ) : (
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data}>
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
              <Line
                type="monotone"
                dataKey="tts_count"
                stroke="#2563eb"
                strokeWidth={2}
                dot={false}
                connectNulls
                name="Standard"
              />
              <Line
                type="monotone"
                dataKey="clone_count"
                stroke="#f59e0b"
                strokeWidth={2}
                dot={false}
                connectNulls
                name="Clone"
              />
              <Line
                type="monotone"
                dataKey="style_count"
                stroke="#10b981"
                strokeWidth={2}
                dot={false}
                connectNulls
                name="Styled"
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
