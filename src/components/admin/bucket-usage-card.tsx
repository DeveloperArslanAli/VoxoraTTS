'use client';

import { Database, HardDrive, Package } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import type { StorageBucketUsage } from '@/types/storage-management';
import { cn } from '@/lib/utils';

const BUCKET_ICONS = {
  audio: HardDrive,
  voices: Database,
  tmp: Package,
} as const;

interface BucketUsageCardProps {
  usage: StorageBucketUsage;
}

function formatMegabytes(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatCount(value: number | null) {
  if (value === null) return '--';
  return new Intl.NumberFormat('en-US').format(value);
}

function toneByUsage(usagePct: number) {
  if (usagePct < 60) {
    return {
      bar: 'bg-green-500',
      badge: 'success' as const,
      label: 'Healthy',
    };
  }

  if (usagePct < 80) {
    return {
      bar: 'bg-yellow-500',
      badge: 'warning' as const,
      label: 'Moderate',
    };
  }

  if (usagePct < 95) {
    return {
      bar: 'bg-orange-500',
      badge: 'warning' as const,
      label: 'High',
    };
  }

  return {
    bar: 'bg-red-500',
    badge: 'error' as const,
    label: 'Critical',
  };
}

export function BucketUsageCard({ usage }: BucketUsageCardProps) {
  const tone = toneByUsage(usage.usage_pct);
  const Icon = BUCKET_ICONS[usage.bucket];
  const currentMb = formatMegabytes(usage.total_size_bytes);
  const maxMb = `${usage.max_size_mb} MB`;

  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-caption text-foreground-muted font-semibold tracking-wide uppercase">
            {usage.label}
          </p>
          <h3 className="text-h3 mt-1">{currentMb}</h3>
          <p className="text-body-sm text-foreground-muted mt-0.5">Limit: {maxMb}</p>
        </div>

        <div className="bg-primary/10 rounded-lg p-2.5">
          <Icon className="text-primary h-5 w-5" />
        </div>
      </div>

      <div className="space-y-2">
        <div className="bg-border/40 h-2 w-full overflow-hidden rounded-full">
          <div
            className={cn('h-full rounded-full transition-all duration-300', tone.bar)}
            style={{ width: `${Math.min(usage.usage_pct, 100)}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-caption text-foreground-muted">{usage.usage_pct.toFixed(1)}% used</p>
          <Badge variant={tone.badge}>{tone.label}</Badge>
        </div>
      </div>

      <div className="grid gap-2 text-sm md:grid-cols-2">
        <div>
          <p className="text-caption text-foreground-muted">Files</p>
          <p className="text-body-sm font-semibold">{formatCount(usage.file_count)}</p>
        </div>

        <div>
          <p className="text-caption text-foreground-muted">
            {usage.bucket === 'voices' ? 'Profiles' : 'Oldest File'}
          </p>
          <p className="text-body-sm font-semibold">
            {usage.bucket === 'voices'
              ? formatCount(usage.profile_count)
              : usage.oldest_file_at
                ? new Date(usage.oldest_file_at).toLocaleDateString('en-US')
                : '--'}
          </p>
        </div>
      </div>
    </Card>
  );
}
