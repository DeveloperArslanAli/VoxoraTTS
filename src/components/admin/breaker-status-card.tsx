'use client';

import type { ReactNode } from 'react';

import { AlertTriangle, Lock, RotateCcw, Unlock } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export type BreakerState = 'closed' | 'open' | 'half_open';

export interface BreakerStatusItem {
  id: string;
  name: string;
  slug: string;
  enabled: boolean;
  weight: number;
  priority: number;
  state: BreakerState;
  health_status: 'healthy' | 'degraded' | 'unhealthy' | 'offline';
  failure_count: number;
  failure_threshold: number;
  last_state_change_at: string;
  cooldown_remaining_seconds: number;
  time_in_state_seconds: number;
  last_checked_at: string | null;
}

interface BreakerStatusCardProps {
  item: BreakerStatusItem;
  isActing?: boolean;
  onOverride: (providerId: string, action: 'open' | 'close' | 'reset') => void;
  children?: ReactNode;
}

function stateVariant(state: BreakerState) {
  if (state === 'closed') return 'success' as const;
  if (state === 'half_open') return 'warning' as const;
  return 'error' as const;
}

function healthVariant(status: BreakerStatusItem['health_status']) {
  if (status === 'healthy') return 'success' as const;
  if (status === 'degraded') return 'warning' as const;
  return 'error' as const;
}

function healthLabel(status: BreakerStatusItem['health_status']) {
  if (status === 'unhealthy') return 'Down';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function formatDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--';
  if (seconds < 60) return `${seconds}s`;

  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins < 60) return `${mins}m ${secs}s`;

  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hours}h ${remMins}m`;
}

export function BreakerStatusCard({
  item,
  isActing = false,
  onOverride,
  children,
}: BreakerStatusCardProps) {
  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-h4">{item.name}</h3>
          <p className="text-caption text-foreground-muted">{item.slug}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={stateVariant(item.state)}>{item.state.toUpperCase()}</Badge>
          <Badge variant={healthVariant(item.health_status)}>
            {healthLabel(item.health_status)}
          </Badge>
          <Badge variant={item.enabled ? 'success' : 'default'}>
            {item.enabled ? 'Enabled' : 'Disabled'}
          </Badge>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <div className="border-border bg-surface-elevated/40 rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Failures</p>
          <p className="text-body-sm mt-1 font-semibold">
            {item.failure_count} / {item.failure_threshold}
          </p>
        </div>

        <div className="border-border bg-surface-elevated/40 rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Cooldown Remaining</p>
          <p className="text-body-sm mt-1 font-semibold">
            {item.state === 'open' ? formatDuration(item.cooldown_remaining_seconds) : '--'}
          </p>
        </div>

        <div className="border-border bg-surface-elevated/40 rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Time in State</p>
          <p className="text-body-sm mt-1 font-semibold">
            {formatDuration(item.time_in_state_seconds)}
          </p>
        </div>

        <div className="border-border bg-surface-elevated/40 rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Routing</p>
          <p className="text-body-sm mt-1 font-semibold">
            Weight {item.weight} · Priority {item.priority}
          </p>
        </div>
      </div>

      <div className="text-caption text-foreground-muted mt-3 space-y-1">
        <p>Last state change: {new Date(item.last_state_change_at).toLocaleString()}</p>
        <p>
          Last checked:{' '}
          {item.last_checked_at ? new Date(item.last_checked_at).toLocaleString() : '--'}
        </p>
      </div>

      {!item.enabled ? (
        <div className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700">
          <AlertTriangle className="h-3.5 w-3.5" />
          Provider is disabled. Circuit override affects internal routing state only.
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          variant="danger"
          size="sm"
          disabled={isActing || item.state === 'open'}
          onClick={() => onOverride(item.id, 'open')}
        >
          <Lock className="h-4 w-4" />
          Force Open
        </Button>

        <Button
          variant="secondary"
          size="sm"
          disabled={isActing || item.state !== 'open'}
          onClick={() => onOverride(item.id, 'close')}
        >
          <Unlock className="h-4 w-4" />
          Force Close
        </Button>

        <Button
          variant="ghost"
          size="sm"
          disabled={isActing}
          onClick={() => onOverride(item.id, 'reset')}
        >
          <RotateCcw className="h-4 w-4" />
          Reset
        </Button>
      </div>

      {children}
    </Card>
  );
}
