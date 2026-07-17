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
import type { StorageTrendPoint } from '@/types/storage-management';

interface StorageTrendChartProps {
  points: StorageTrendPoint[];
}

function formatDay(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function StorageTrendChart({ points }: StorageTrendChartProps) {
  return (
    <Card className="p-5">
      <div className="mb-4">
        <h3 className="text-h4">Storage Trend (30 Days)</h3>
        <p className="text-caption text-foreground-muted mt-1">
          Daily storage growth across audio, voices, and temp buckets.
        </p>
      </div>

      {points.length === 0 ? (
        <p className="text-body-sm text-foreground-muted">No trend data available.</p>
      ) : (
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis
                dataKey="date"
                tickFormatter={(value) => formatDay(String(value))}
                minTickGap={24}
                className="text-caption"
              />
              <YAxis width={56} className="text-caption" unit="MB" />
              <Tooltip
                formatter={(value: number, key) => [
                  `${new Intl.NumberFormat('en-US').format(value)} MB`,
                  key,
                ]}
              />
              <Legend />
              <Line
                type="monotone"
                dataKey="total_size_mb"
                stroke="#2563eb"
                strokeWidth={2.5}
                dot={false}
                name="Total"
              />
              <Line
                type="monotone"
                dataKey="audio_size_mb"
                stroke="#0ea5e9"
                strokeWidth={2}
                dot={false}
                name="Audio"
              />
              <Line
                type="monotone"
                dataKey="voices_size_mb"
                stroke="#f59e0b"
                strokeWidth={2}
                dot={false}
                name="Voices"
              />
              <Line
                type="monotone"
                dataKey="tmp_size_mb"
                stroke="#ef4444"
                strokeWidth={2}
                dot={false}
                name="Temp"
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
