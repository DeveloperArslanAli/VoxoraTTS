'use client';

import { Card } from '@/components/ui/card';
import type { TokenHeatmapCell } from '@/types/token-analytics';

interface UsageHeatmapProps {
  cells: TokenHeatmapCell[];
  title?: string;
  description?: string;
  valueLabel?: string;
}

function formatHour(hour: number) {
  if (hour === 0) return '00';
  if (hour < 10) return `0${hour}`;
  return String(hour);
}

function backgroundForCell(tokens: number, maxTokens: number) {
  if (maxTokens <= 0 || tokens <= 0) {
    return {
      backgroundColor: 'rgba(148, 163, 184, 0.10)',
      color: '#334155',
    };
  }

  const intensity = Math.min(1, tokens / maxTokens);
  const alpha = 0.15 + intensity * 0.75;

  return {
    backgroundColor: `rgba(14, 116, 144, ${alpha})`,
    color: intensity > 0.5 ? '#ffffff' : '#0f172a',
  };
}

export function UsageHeatmap({
  cells,
  title = 'Hourly Usage Heatmap',
  description = 'Token concentration by day of week and hour (UTC).',
  valueLabel = 'tokens',
}: UsageHeatmapProps) {
  const maxTokens = cells.reduce((max, cell) => Math.max(max, cell.tokens), 0);

  const byDay = new Map<number, TokenHeatmapCell[]>();
  for (const cell of cells) {
    const rows = byDay.get(cell.day_of_week) ?? [];
    rows.push(cell);
    byDay.set(cell.day_of_week, rows);
  }

  const orderedDays = [...byDay.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([day, dayCells]) => ({
      day,
      label: dayCells[0]?.day_label ?? String(day),
      cells: [...dayCells].sort((a, b) => a.hour - b.hour),
    }));

  return (
    <Card className="p-5">
      <div className="mb-4">
        <h3 className="text-h4">{title}</h3>
        <p className="text-caption text-foreground-muted mt-1">{description}</p>
      </div>

      {cells.length === 0 ? (
        <p className="text-body-sm text-foreground-muted">No usage heatmap data available.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full border-separate border-spacing-1">
            <thead>
              <tr>
                <th className="text-caption text-foreground-muted pr-2 text-left">Day / Hour</th>
                {Array.from({ length: 24 }, (_, hour) => (
                  <th
                    key={`hour-header-${hour}`}
                    className="text-caption text-foreground-muted px-1.5 py-1 text-center"
                  >
                    {formatHour(hour)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {orderedDays.map((row) => (
                <tr key={`heatmap-row-${row.day}`}>
                  <td className="text-caption text-foreground-muted pr-2 font-semibold">
                    {row.label}
                  </td>
                  {row.cells.map((cell) => (
                    <td key={`heatmap-${row.day}-${cell.hour}`} className="px-0.5 py-0.5">
                      <div
                        className="rounded-sm px-1 py-1 text-center text-[10px] font-semibold"
                        style={backgroundForCell(cell.tokens, maxTokens)}
                        title={`${row.label} ${formatHour(cell.hour)}:00 — ${new Intl.NumberFormat('en-US').format(cell.tokens)} ${valueLabel}`}
                      >
                        {cell.tokens > 0 ? new Intl.NumberFormat('en-US').format(cell.tokens) : '0'}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
