'use client';

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { Card } from '@/components/ui/card';
import type { UsagePlanComparisonItem } from '@/types/usage-analytics';

interface PlanComparisonChartProps {
  data: UsagePlanComparisonItem[];
}

export function PlanComparisonChart({ data }: PlanComparisonChartProps) {
  return (
    <Card className="p-5">
      <div className="mb-4">
        <h3 className="text-h4">Plan Comparison</h3>
        <p className="text-caption text-foreground-muted mt-1">
          Generation volume split by active subscription plans.
        </p>
      </div>

      {data.length === 0 ? (
        <p className="text-body-sm text-foreground-muted">No plan comparison data available.</p>
      ) : (
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis dataKey="plan_name" className="text-caption" />
              <YAxis className="text-caption" width={50} />
              <Tooltip
                formatter={(value: number) => [
                  new Intl.NumberFormat('en-US').format(value),
                  'Generations',
                ]}
              />
              <Bar dataKey="generations" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
