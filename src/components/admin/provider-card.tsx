'use client';

import Link from 'next/link';
import { ArrowRight, Clock3, PlugZap, RefreshCw } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export type ProviderStatus =
  | 'healthy'
  | 'degraded'
  | 'unhealthy'
  | 'offline'
  | 'disabled'
  | 'unknown';

export type CircuitState = 'closed' | 'open' | 'half_open';
export type ProviderType = 'primary' | 'backup' | 'mock';

export interface ProviderSummaryItem {
  id: string;
  name: string;
  slug: string;
  provider_type: ProviderType;
  enabled: boolean;
  status: ProviderStatus;
  circuit_state: CircuitState;
  weight: number;
  priority: number;
  quality_tier: string;
  api_endpoint: string | null;
  timeout_ms: number;
  last_checked_at: string | null;
  metrics_1h: {
    avg_latency_ms: number | null;
    success_rate: number | null;
    checks_count: number;
  };
}

interface ProviderCardProps {
  provider: ProviderSummaryItem;
  onCheckNow: (providerId: string) => void;
  onTestConnection: (providerId: string) => void;
  isChecking?: boolean;
  isTestingConnection?: boolean;
}

function formatLatency(value: number | null) {
  if (value === null) return '--';
  return `${value.toFixed(1)} ms`;
}

function formatSuccessRate(value: number | null) {
  if (value === null) return '--';
  return `${value.toFixed(1)}%`;
}

function formatCheckedAt(value: string | null) {
  if (!value) return 'Not checked yet';
  return new Date(value).toLocaleString();
}

function statusBadgeVariant(status: ProviderStatus) {
  if (status === 'healthy') return 'success' as const;
  if (status === 'degraded') return 'warning' as const;
  if (status === 'disabled') return 'default' as const;
  if (status === 'unknown') return 'info' as const;
  return 'error' as const;
}

function statusLabel(status: ProviderStatus) {
  if (status === 'unhealthy') return 'Down';
  if (status === 'offline') return 'Offline';
  if (status === 'disabled') return 'Disabled';
  if (status === 'unknown') return 'Unknown';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function circuitBadgeVariant(circuitState: CircuitState) {
  if (circuitState === 'closed') return 'success' as const;
  if (circuitState === 'half_open') return 'warning' as const;
  return 'error' as const;
}

function circuitLabel(circuitState: CircuitState) {
  if (circuitState === 'half_open') return 'HALF_OPEN';
  return circuitState.toUpperCase();
}

export function ProviderCard({
  provider,
  onCheckNow,
  onTestConnection,
  isChecking = false,
  isTestingConnection = false,
}: ProviderCardProps) {
  return (
    <Card className="flex h-full flex-col p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-h4">{provider.name}</p>
          <p className="text-caption text-foreground-muted">{provider.slug}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="info" className="uppercase">
            {provider.provider_type}
          </Badge>
          <Badge variant={statusBadgeVariant(provider.status)}>
            {statusLabel(provider.status)}
          </Badge>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3">
        <div className="border-border bg-surface-elevated/50 rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Circuit</p>
          <div className="mt-1">
            <Badge variant={circuitBadgeVariant(provider.circuit_state)}>
              {circuitLabel(provider.circuit_state)}
            </Badge>
          </div>
        </div>

        <div className="border-border bg-surface-elevated/50 rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Avg Latency (1h)</p>
          <p className="text-body-sm mt-1 font-semibold">
            {formatLatency(provider.metrics_1h.avg_latency_ms)}
          </p>
        </div>

        <div className="border-border bg-surface-elevated/50 rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Success Rate (1h)</p>
          <p className="text-body-sm mt-1 font-semibold">
            {formatSuccessRate(provider.metrics_1h.success_rate)}
          </p>
        </div>

        <div className="border-border bg-surface-elevated/50 rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Routing</p>
          <p className="text-body-sm mt-1 font-semibold">
            Weight {provider.weight} · Priority {provider.priority}
          </p>
        </div>
      </div>

      <div className="text-caption text-foreground-muted mb-4 flex items-center gap-1.5">
        <Clock3 className="h-3.5 w-3.5" />
        Last checked: {formatCheckedAt(provider.last_checked_at)}
      </div>

      <div className="mt-auto flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onCheckNow(provider.id)}
            disabled={isChecking || !provider.enabled}
          >
            <RefreshCw className={`h-4 w-4 ${isChecking ? 'animate-spin' : ''}`} />
            Check Now
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => onTestConnection(provider.id)}
            disabled={isTestingConnection}
          >
            <PlugZap className={`h-4 w-4 ${isTestingConnection ? 'animate-pulse' : ''}`} />
            Test Connection
          </Button>
        </div>

        <Link
          href={`/admin/providers/${provider.id}`}
          className="text-primary hover:text-primary-light text-body-sm inline-flex items-center gap-1 font-semibold"
        >
          View Details
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </Card>
  );
}
