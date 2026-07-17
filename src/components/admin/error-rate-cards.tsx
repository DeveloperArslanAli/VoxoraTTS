'use client';

import { Card } from '@/components/ui/card';
import type { MonitoringErrorRateCards } from '@/types/monitoring';

interface ErrorRateCardsProps {
  cards: MonitoringErrorRateCards;
}

function formatPercent(value: number | null) {
  if (value === null) return '--';
  return `${value.toFixed(2)}%`;
}

function RateCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-border bg-surface-elevated/30 rounded-md border p-4">
      <p className="text-caption text-foreground-muted">{label}</p>
      <p className="text-h3 mt-2">{value}</p>
    </div>
  );
}

export function ErrorRateCards({ cards }: ErrorRateCardsProps) {
  return (
    <Card className="p-5">
      <div className="mb-4">
        <h3 className="text-h4">Error Rates</h3>
        <p className="text-caption text-foreground-muted mt-1">
          Core operational error rates over 1-hour and 24-hour windows.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        <RateCard label="TTS Failure Rate (1h)" value={formatPercent(cards.tts_failure_rate_1h)} />
        <RateCard
          label="TTS Failure Rate (24h)"
          value={formatPercent(cards.tts_failure_rate_24h)}
        />
        <RateCard label="API 5xx Rate (1h)" value={formatPercent(cards.api_5xx_rate_1h)} />
        <RateCard label="API 5xx Rate (24h)" value={formatPercent(cards.api_5xx_rate_24h)} />
        <RateCard
          label="Auth Failure Rate (24h)"
          value={formatPercent(cards.auth_failure_rate_24h)}
        />
      </div>
    </Card>
  );
}
