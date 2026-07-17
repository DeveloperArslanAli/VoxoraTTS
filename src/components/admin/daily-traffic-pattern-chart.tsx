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
import type { UsageDailyPatternPoint } from '@/types/usage-analytics';

interface DailyTrafficPatternChartProps {
  selectedDay: string | null;
  points: UsageDailyPatternPoint[];
}

function formatHour(hour: number) {
  return `${String(hour).padStart(2, '0')}:00`;
}

function selectedDayLabel(selectedDay: string | null) {
  if (!selectedDay) return 'No peak day available';

  const date = new Date(`${selectedDay}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return selectedDay;

  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function DailyTrafficPatternChart({ selectedDay, points }: DailyTrafficPatternChartProps) {
  return (
    <Card className="p-5">
      <div className="mb-4">
        <h3 className="text-h4">Daily Traffic Pattern</h3>
        <p className="text-caption text-foreground-muted mt-1">
          Peak-day hourly usage against period average. Selected: {selectedDayLabel(selectedDay)}
        </p>
      </div>

      {points.length === 0 ? (
        <p className="text-body-sm text-foreground-muted">
          No daily traffic pattern data available.
        </p>
      ) : (
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis
                dataKey="hour"
                tickFormatter={(value) => formatHour(Number(value))}
                minTickGap={12}
                className="text-caption"
              />
              <YAxis className="text-caption" width={48} />
              <Tooltip
                labelFormatter={(value) => formatHour(Number(value))}
                formatter={(value: number, key) => [
                  new Intl.NumberFormat('en-US').format(value),
                  key,
                ]}
              />
              <Legend />
              <Line
                type="monotone"
                dataKey="generation_count"
                stroke="#2563eb"
                strokeWidth={2}
                dot={false}
                connectNulls
                name="Selected Day"
              />
              <Line
                type="monotone"
                dataKey="average_generation_count"
                stroke="#94a3b8"
                strokeWidth={2}
                dot={false}
                connectNulls
                name="Period Average"
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
