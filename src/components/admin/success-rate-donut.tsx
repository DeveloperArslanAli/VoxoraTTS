'use client';

import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';

import { Card } from '@/components/ui/card';
import type { UsageStatusDistribution } from '@/types/usage-analytics';

interface SuccessRateDonutProps {
  distribution: UsageStatusDistribution;
}

const COLORS = ['#10b981', '#ef4444', '#f59e0b', '#64748b', '#3b82f6'];

export function SuccessRateDonut({ distribution }: SuccessRateDonutProps) {
  const data = [
    { name: 'Completed', value: distribution.completed },
    { name: 'Failed', value: distribution.failed },
    { name: 'Timeout', value: distribution.timeout },
    { name: 'Pending', value: distribution.pending },
    { name: 'Processing', value: distribution.processing },
  ].filter((item) => item.value > 0);

  const total =
    distribution.completed +
    distribution.failed +
    distribution.timeout +
    distribution.pending +
    distribution.processing;

  const successRate = total > 0 ? (distribution.completed / total) * 100 : 0;

  return (
    <Card className="p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-h4">Generation Status Mix</h3>
          <p className="text-caption text-foreground-muted mt-1">
            TTS pipeline outcome breakdown for selected period.
          </p>
        </div>
        <div className="text-right">
          <p className="text-caption text-foreground-muted">Success Rate</p>
          <p className="text-h4">{successRate.toFixed(1)}%</p>
        </div>
      </div>

      {total === 0 ? (
        <p className="text-body-sm text-foreground-muted">No TTS jobs found in selected period.</p>
      ) : (
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={70}
                outerRadius={110}
                paddingAngle={2}
              >
                {data.map((entry, index) => (
                  <Cell key={`status-cell-${entry.name}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                formatter={(value: number) => new Intl.NumberFormat('en-US').format(value)}
              />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
