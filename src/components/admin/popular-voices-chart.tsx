'use client';

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import type { UsageVoicePopularityItem } from '@/types/usage-analytics';

interface PopularVoicesChartProps {
  title: string;
  description: string;
  items: UsageVoicePopularityItem[];
}

function trendVariant(trendPct: number): 'success' | 'warning' | 'info' {
  if (trendPct > 0) return 'success';
  if (trendPct < 0) return 'warning';
  return 'info';
}

export function PopularVoicesChart({ title, description, items }: PopularVoicesChartProps) {
  return (
    <Card className="p-5">
      <div className="mb-4">
        <h3 className="text-h4">{title}</h3>
        <p className="text-caption text-foreground-muted mt-1">{description}</p>
      </div>

      {items.length === 0 ? (
        <p className="text-body-sm text-foreground-muted">
          No voice usage found in selected period.
        </p>
      ) : (
        <>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={items} layout="vertical" margin={{ left: 16 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis type="number" className="text-caption" />
                <YAxis
                  dataKey="voice_name"
                  type="category"
                  className="text-caption"
                  width={140}
                  tick={{ fontSize: 11 }}
                />
                <Tooltip
                  formatter={(value: number) => [
                    new Intl.NumberFormat('en-US').format(value),
                    'Usage',
                  ]}
                />
                <Bar dataKey="usage_count" fill="#3b82f6" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-3 space-y-2">
            {items.slice(0, 5).map((item) => (
              <div
                key={`voice-trend-${item.voice_id}`}
                className="border-border flex items-center justify-between rounded-md border px-3 py-2"
              >
                <p className="text-body-sm font-medium">{item.voice_name}</p>
                <div className="flex items-center gap-2">
                  <span className="text-caption text-foreground-muted">
                    {item.current_week_count} vs {item.previous_week_count}
                  </span>
                  <Badge variant={trendVariant(item.trend_pct)}>{item.trend_pct.toFixed(1)}%</Badge>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}
