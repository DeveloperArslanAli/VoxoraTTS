'use client';

import { Activity, RefreshCw } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { MonitoringComponentHealth, MonitoringOverallStatus } from '@/types/monitoring';

interface HealthStatusGridProps {
  overallStatus: MonitoringOverallStatus;
  checkedAt: string;
  components: MonitoringComponentHealth[];
  isChecking?: boolean;
  onCheckAll: () => void;
}

function formatLatency(value: number | null) {
  if (value === null) return '--';
  return `${value.toFixed(1)} ms`;
}

function formatUptime(value: number | null) {
  if (value === null) return '--';
  return `${value.toFixed(2)}%`;
}

function formatCheckedAt(value: string | null) {
  if (!value) return '--';
  return new Date(value).toLocaleString();
}

function statusVariant(status: 'healthy' | 'degraded' | 'down') {
  if (status === 'healthy') return 'success' as const;
  if (status === 'degraded') return 'warning' as const;
  return 'error' as const;
}

function statusLabel(status: 'healthy' | 'degraded' | 'down') {
  if (status === 'down') return 'Down';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function overallVariant(status: MonitoringOverallStatus) {
  if (status === 'healthy') return 'success' as const;
  if (status === 'degraded') return 'warning' as const;
  return 'error' as const;
}

function titleFromComponent(component: MonitoringComponentHealth) {
  return component.label;
}

export function HealthStatusGrid({
  overallStatus,
  checkedAt,
  components,
  isChecking = false,
  onCheckAll,
}: HealthStatusGridProps) {
  return (
    <Card className="mb-4 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <Activity className="text-primary h-5 w-5" />
            <h2 className="text-h3">System Health</h2>
            <Badge variant={overallVariant(overallStatus)}>{overallStatus.toUpperCase()}</Badge>
          </div>
          <p className="text-caption text-foreground-muted">
            Last checked: {new Date(checkedAt).toLocaleString()}
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={onCheckAll} disabled={isChecking}>
          <RefreshCw className={`h-4 w-4 ${isChecking ? 'animate-spin' : ''}`} />
          Check All
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {components.map((component) => {
          const details = component.details ?? {};
          const message =
            typeof details.error === 'string'
              ? details.error
              : typeof details.warning === 'string'
                ? details.warning
                : null;

          return (
            <div
              key={component.id}
              className="border-border bg-surface-elevated/30 rounded-md border p-4"
            >
              <div className="mb-3 flex items-start justify-between gap-2">
                <p className="text-body-sm font-semibold">{titleFromComponent(component)}</p>
                <Badge variant={statusVariant(component.status)}>
                  {statusLabel(component.status)}
                </Badge>
              </div>

              <div className="space-y-1.5">
                <p className="text-caption text-foreground-muted">
                  Latency:{' '}
                  <span className="text-foreground font-medium">
                    {formatLatency(component.latency_ms)}
                  </span>
                </p>
                <p className="text-caption text-foreground-muted">
                  Uptime (24h):{' '}
                  <span className="text-foreground font-medium">
                    {formatUptime(component.uptime_pct_24h)}
                  </span>
                </p>
                <p className="text-caption text-foreground-muted">
                  Last check:{' '}
                  <span className="text-foreground font-medium">
                    {formatCheckedAt(component.last_checked_at)}
                  </span>
                </p>
              </div>

              {message ? (
                <p className="text-caption text-foreground-muted border-border mt-3 border-t pt-2">
                  {message}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
