'use client';

import { Clock3, Layers3, TimerReset, Waves, Workflow } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import type { UsagePipelineMetrics, UsageProviderDistributionItem } from '@/types/usage-analytics';

interface TtsPipelineMetricsCardsProps {
  metrics: UsagePipelineMetrics;
  providers: UsageProviderDistributionItem[];
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-US').format(value);
}

export function TtsPipelineMetricsCards({ metrics, providers }: TtsPipelineMetricsCardsProps) {
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="space-y-3 p-5 xl:col-span-2">
        <h3 className="text-h4">TTS Pipeline Metrics</h3>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="border-border rounded-md border p-3">
            <div className="mb-1 flex items-center gap-1.5">
              <Workflow className="text-primary h-4 w-4" />
              <p className="text-caption text-foreground-muted">Total Jobs</p>
            </div>
            <p className="text-h4">{formatNumber(metrics.total_jobs)}</p>
          </div>

          <div className="border-border rounded-md border p-3">
            <div className="mb-1 flex items-center gap-1.5">
              <Clock3 className="text-primary h-4 w-4" />
              <p className="text-caption text-foreground-muted">Avg Synthesis</p>
            </div>
            <p className="text-h4">{metrics.avg_synthesis_duration_sec.toFixed(2)}s</p>
          </div>

          <div className="border-border rounded-md border p-3">
            <div className="mb-1 flex items-center gap-1.5">
              <TimerReset className="text-primary h-4 w-4" />
              <p className="text-caption text-foreground-muted">Avg Queue Wait</p>
            </div>
            <p className="text-h4">{metrics.avg_queue_wait_sec.toFixed(2)}s</p>
          </div>

          <div className="border-border rounded-md border p-3">
            <div className="mb-1 flex items-center gap-1.5">
              <Layers3 className="text-primary h-4 w-4" />
              <p className="text-caption text-foreground-muted">Queue Depth</p>
            </div>
            <p className="text-h4">{formatNumber(metrics.queue_depth)}</p>
          </div>

          <div className="border-border rounded-md border p-3">
            <div className="mb-1 flex items-center gap-1.5">
              <Waves className="text-primary h-4 w-4" />
              <p className="text-caption text-foreground-muted">Completed / Hour</p>
            </div>
            <p className="text-h4">{metrics.jobs_completed_per_hour.toFixed(3)}</p>
          </div>

          <div className="border-border rounded-md border p-3">
            <p className="text-caption text-foreground-muted mb-1">Failure Rate</p>
            <Badge variant={metrics.failure_rate_pct > 5 ? 'warning' : 'success'}>
              {metrics.failure_rate_pct.toFixed(2)}%
            </Badge>
          </div>
        </div>
      </Card>

      <Card className="space-y-3 p-5 xl:col-span-1">
        <h3 className="text-h4">Provider Distribution</h3>

        {providers.length === 0 ? (
          <p className="text-body-sm text-foreground-muted">
            No completed provider jobs available.
          </p>
        ) : (
          <div className="space-y-2">
            {providers.slice(0, 6).map((provider) => (
              <div key={`usage-provider-${provider.provider_slug}`} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-body-sm font-medium">{provider.provider_name}</p>
                  <span className="text-caption text-foreground-muted">
                    {provider.jobs} ({provider.share_pct.toFixed(1)}%)
                  </span>
                </div>
                <div className="bg-surface-elevated h-2 rounded-full">
                  <div
                    className="bg-primary h-2 rounded-full"
                    style={{ width: `${Math.min(100, provider.share_pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
