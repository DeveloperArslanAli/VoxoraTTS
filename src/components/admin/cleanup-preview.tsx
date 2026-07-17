'use client';

import { AlertTriangle, RefreshCw, Trash2 } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { CleanupPreview, StorageBucket } from '@/types/storage-management';

interface CleanupPreviewProps {
  bucket: StorageBucket;
  preview: CleanupPreview | null;
  loading: boolean;
  running: boolean;
  error: string | null;
  onRefresh: () => void;
  onRun: (emergency: boolean) => void;
}

function formatMb(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function CleanupPreviewCard({
  bucket,
  preview,
  loading,
  running,
  error,
  onRefresh,
  onRun,
}: CleanupPreviewProps) {
  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-h4">Cleanup Preview — /{bucket}/</h3>
          <p className="text-caption text-foreground-muted mt-1">
            Review eligible files before executing cleanup.
          </p>
        </div>

        <Button size="sm" variant="ghost" onClick={onRefresh} disabled={loading || running}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {error ? (
        <div className="border-error/30 bg-error/5 rounded-md border p-3">
          <p className="text-body-sm text-error">{error}</p>
        </div>
      ) : null}

      <div className="grid gap-3 md:grid-cols-4">
        <div className="border-border bg-surface-elevated rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Eligible Files</p>
          <p className="text-h4 mt-1">{preview?.eligible_count ?? '--'}</p>
        </div>

        <div className="border-border bg-surface-elevated rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Eligible Size</p>
          <p className="text-h4 mt-1">{preview ? formatMb(preview.eligible_size_bytes) : '--'}</p>
        </div>

        <div className="border-border bg-surface-elevated rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Protected Files</p>
          <p className="text-h4 mt-1">{preview?.protected_count ?? '--'}</p>
        </div>

        <div className="border-border bg-surface-elevated rounded-md border p-3">
          <p className="text-caption text-foreground-muted">Protected Size</p>
          <p className="text-h4 mt-1">{preview ? formatMb(preview.protected_size_bytes) : '--'}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={!preview || preview.eligible_count === 0 || loading || running}
          onClick={() => onRun(false)}
        >
          <Trash2 className="h-4 w-4" />
          Run Cleanup
        </Button>

        {bucket === 'tmp' ? (
          <Button
            size="sm"
            variant="danger"
            disabled={loading || running}
            onClick={() => onRun(true)}
          >
            <AlertTriangle className="h-4 w-4" />
            Emergency Cleanup
          </Button>
        ) : null}

        {preview?.policy.protect_premium ? (
          <Badge variant="info">Premium retention protection enabled</Badge>
        ) : null}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-175 text-left text-sm">
          <thead>
            <tr className="border-border border-b">
              <th className="py-2 pr-3 font-semibold">Path</th>
              <th className="py-2 pr-3 font-semibold">Size</th>
              <th className="py-2 pr-3 font-semibold">Created</th>
              <th className="py-2 pr-3 font-semibold">Reason</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="text-foreground-muted py-3" colSpan={4}>
                  Preparing cleanup preview...
                </td>
              </tr>
            ) : !preview || preview.candidates.length === 0 ? (
              <tr>
                <td className="text-foreground-muted py-3" colSpan={4}>
                  No cleanup candidates.
                </td>
              </tr>
            ) : (
              preview.candidates.map((candidate) => (
                <tr key={candidate.path} className="border-border border-b align-top">
                  <td className="py-2 pr-3">
                    <p className="font-medium">{candidate.path}</p>
                  </td>
                  <td className="py-2 pr-3">{formatMb(candidate.size_bytes)}</td>
                  <td className="py-2 pr-3">
                    {candidate.created_at
                      ? new Date(candidate.created_at).toLocaleString('en-US')
                      : '--'}
                  </td>
                  <td className="py-2 pr-3">
                    <Badge variant="default">{candidate.reason}</Badge>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
