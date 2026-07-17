'use client';

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { Card } from '@/components/ui/card';
import type { ProviderChartPoint } from '@/components/admin/latency-chart';

interface UsageVolumeChartProps {
  data: ProviderChartPoint[];
}

function formatXAxis(value: string) {
  return new Date(value).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function toHourlyBuckets(data: ProviderChartPoint[]) {
  const hourlyMap = new Map<number, number>();

  for (const point of data) {
    const date = new Date(point.timestamp);
    const hourKey = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      date.getHours(),
      0,
      0,
      0,
    ).getTime();

    hourlyMap.set(hourKey, (hourlyMap.get(hourKey) ?? 0) + point.request_count);
  }

  return Array.from(hourlyMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([timestamp, requestCount]) => ({
      timestamp: new Date(timestamp).toISOString(),
      request_count: requestCount,
    }));
}

export function UsageVolumeChart({ data }: UsageVolumeChartProps) {
  const hourlyData = toHourlyBuckets(data);

  return (
    <Card className="p-5">
      <div className="mb-4">
        <h3 className="text-h4">Usage Volume (24h)</h3>
        <p className="text-caption text-foreground-muted mt-1">Request count aggregated by hour.</p>
      </div>

      {hourlyData.length === 0 ? (
        <p className="text-body-sm text-foreground-muted">No usage records in the last 24 hours.</p>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={hourlyData}>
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
                formatter={(value: number) => [String(value), 'Requests']}
              />
              <Bar dataKey="request_count" fill="#6366f1" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
