'use client';

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { Card } from '@/components/ui/card';

interface DistributionRow {
  name: string;
  slug: string;
  weight: number;
  enabled: boolean;
}

interface WeightDistributionChartProps {
  data: DistributionRow[];
}

export function WeightDistributionChart({ data }: WeightDistributionChartProps) {
  return (
    <Card className="p-5">
      <div className="mb-3">
        <h3 className="text-h4">Weight Distribution</h3>
        <p className="text-caption text-foreground-muted mt-1">
          Normalized routing share across enabled providers.
        </p>
      </div>

      {data.length === 0 ? (
        <p className="text-body-sm text-foreground-muted">
          No providers available for distribution.
        </p>
      ) : (
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis dataKey="slug" className="text-caption" />
              <YAxis domain={[0, 100]} unit="%" width={42} className="text-caption" />
              <Tooltip
                formatter={(value: number, _name, payload) => [
                  `${value.toFixed(0)}%`,
                  payload?.payload?.enabled ? 'Enabled share' : 'Disabled',
                ]}
              />
              <Bar dataKey="weight" fill="#0f766e" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
