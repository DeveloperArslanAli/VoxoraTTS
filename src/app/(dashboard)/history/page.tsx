/**
 * Generation History Page
 *
 * Paginated list of past TTS generations with text preview, date,
 * tokens used, duration, play/download controls, and status filter.
 *
 * Sprint: S2.09 — TTS Generation UI
 * @see docs/sprints/phase-2-core-tts/S2.09-tts-generation-ui.md §3.7
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { Clock, Play, RefreshCw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { AudioPlayer } from '@/components/features/generate/audio-player';
import { DownloadButton } from '@/components/features/generate/download-button';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface HistoryItem {
  id: string;
  text_preview: string;
  status: string;
  tokens_charged: number;
  input_chars: number;
  output_format: string;
  audio_url: string | null;
  audio_duration_seconds: number | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
}

interface Pagination {
  page: number;
  limit: number;
  total_items: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
}

type StatusFilter = 'all' | 'completed' | 'failed';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const statusBadgeVariant: Record<string, 'success' | 'error' | 'warning' | 'default'> = {
  completed: 'success',
  failed: 'error',
  timeout: 'error',
  pending: 'warning',
  processing: 'warning',
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function HistoryPage() {
  const { toast } = useToast();

  const [items, setItems] = useState<HistoryItem[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchHistory = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '20',
        status: statusFilter,
      });

      const res = await fetch(`/api/tts/history?${params.toString()}`);
      const json = await res.json();

      if (!res.ok || !json.success) {
        toast({
          title: 'Failed to load history',
          description: json.error?.message ?? 'Please try again.',
          variant: 'error',
        });
        return;
      }

      setItems(json.data.items ?? []);
      setPagination(json.data.pagination ?? null);
    } catch {
      toast({
        title: 'Network error',
        description: 'Could not load generation history.',
        variant: 'error',
      });
    } finally {
      setIsLoading(false);
    }
  }, [page, statusFilter, toast]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  // Reset to page 1 when filter changes
  const handleFilterChange = useCallback((filter: StatusFilter) => {
    setStatusFilter(filter);
    setPage(1);
    setExpandedId(null);
  }, []);

  const toggleExpand = useCallback((id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  }, []);

  // ----- Render -----
  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-h2 mb-1">Generation History</h1>
          <p className="text-body-sm text-foreground-muted">
            Review and replay all your past generations.
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={fetchHistory} disabled={isLoading}>
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Status filter */}
      <div className="mb-6 flex gap-2">
        {(['all', 'completed', 'failed'] as const).map((f) => (
          <Button
            key={f}
            variant={statusFilter === f ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => handleFilterChange(f)}
          >
            {f === 'all' ? 'All' : f === 'completed' ? 'Completed' : 'Failed'}
          </Button>
        ))}
      </div>

      {/* Loading skeleton */}
      {isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Card key={i} padding="compact">
              <div className="flex items-center gap-4">
                <Skeleton className="h-10 w-10 shrink-0" circle />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Empty state */}
      {!isLoading && items.length === 0 && (
        <Card className="flex flex-col items-center gap-4 py-16 text-center">
          <div className="bg-secondary/10 rounded-xl p-4">
            <Clock className="text-secondary h-8 w-8" />
          </div>
          <h2 className="text-h3">No History Yet</h2>
          <p className="text-body-sm text-foreground-muted max-w-md">
            {statusFilter === 'all'
              ? 'Your generation history will appear here once you start creating audio.'
              : `No ${statusFilter} generations found.`}
          </p>
        </Card>
      )}

      {/* History list */}
      {!isLoading && items.length > 0 && (
        <div className="space-y-3">
          {items.map((item) => {
            const isExpanded = expandedId === item.id;
            const hasAudio = item.status === 'completed' && !!item.audio_url;

            return (
              <Card key={item.id} padding="compact">
                {/* Row header */}
                <button
                  type="button"
                  onClick={() => toggleExpand(item.id)}
                  className="flex w-full items-center gap-3 text-left"
                >
                  {/* Play indicator */}
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                      hasAudio
                        ? 'bg-primary/10 text-primary'
                        : 'bg-surface-elevated text-foreground-muted'
                    }`}
                  >
                    {hasAudio ? <Play className="ml-0.5 h-4 w-4" /> : <Clock className="h-4 w-4" />}
                  </div>

                  {/* Text + meta */}
                  <div className="min-w-0 flex-1">
                    <p className="text-body-sm truncate">{item.text_preview}</p>
                    <div className="text-caption text-foreground-muted mt-0.5 flex flex-wrap items-center gap-2">
                      <span>{formatDate(item.created_at)}</span>
                      <span>•</span>
                      <span>{item.tokens_charged} tokens</span>
                      {item.audio_duration_seconds != null && (
                        <>
                          <span>•</span>
                          <span>{item.audio_duration_seconds.toFixed(1)}s</span>
                        </>
                      )}
                      <span>•</span>
                      <span>{item.input_chars} chars</span>
                    </div>
                  </div>

                  {/* Status badge */}
                  <Badge variant={statusBadgeVariant[item.status] ?? 'default'}>
                    {item.status}
                  </Badge>
                </button>

                {/* Expanded: audio player + download */}
                {isExpanded && (
                  <div className="border-border mt-3 border-t pt-3">
                    {hasAudio ? (
                      <div className="space-y-3">
                        <AudioPlayer src={item.audio_url!} />
                        <DownloadButton directUrl={item.audio_url} format={item.output_format} />
                      </div>
                    ) : item.error_message ? (
                      <p className="text-caption text-error">{item.error_message}</p>
                    ) : (
                      <p className="text-caption text-foreground-muted">
                        No audio available for this generation.
                      </p>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {!isLoading && pagination && pagination.total_pages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setPage((p) => p - 1)}
            disabled={!pagination.has_prev}
          >
            Previous
          </Button>
          <span className="text-caption text-foreground-muted">
            Page {pagination.page} of {pagination.total_pages}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setPage((p) => p + 1)}
            disabled={!pagination.has_next}
          >
            Next
          </Button>
        </div>
      )}
    </>
  );
}
