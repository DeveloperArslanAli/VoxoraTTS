'use client';

import { Card } from '@/components/ui/card';
import type { MonitoringLatencyCards } from '@/types/monitoring';

interface LatencyMetricsProps {
  cards: MonitoringLatencyCards;
}

function formatMilliseconds(value: number | null) {
  if (value === null) return '--';
  return `${value.toFixed(1)} ms`;
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-border bg-surface-elevated/30 rounded-md border p-4">
      <p className="text-caption text-foreground-muted">{label}</p>
      <p className="text-h3 mt-2">{value}</p>
    </div>
  );
}

export function LatencyMetrics({ cards }: LatencyMetricsProps) {
  return (
    <Card className="p-5">
      <div className="mb-4">
        <h3 className="text-h4">Latency Metrics</h3>
        <p className="text-caption text-foreground-muted mt-1">
          API and generation latency KPIs with 1-hour aggregation.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Avg API Response (1h)"
          value={formatMilliseconds(cards.avg_api_response_ms_1h)}
        />
        <MetricCard label="TTS P50 (1h)" value={formatMilliseconds(cards.tts_p50_ms)} />
        <MetricCard label="TTS P95 (1h)" value={formatMilliseconds(cards.tts_p95_ms)} />
        <MetricCard label="DB Query P95 (1h)" value={formatMilliseconds(cards.db_p95_ms)} />
      </div>
    </Card>
  );
}
