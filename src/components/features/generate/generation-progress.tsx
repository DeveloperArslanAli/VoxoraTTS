/**
 * Generation Progress Component
 *
 * Displays the current state of an async TTS generation job.
 * Uses Supabase Realtime (via useJobSubscription) for instant updates
 * with HTTP polling as fallback every JOB_POLL_INTERVAL_MS.
 *
 * States: Submitting → Processing → Completing → Done / Failed
 *
 * Sprint: S2.09 — TTS Generation UI
 * @see docs/sprints/phase-2-core-tts/S2.09-tts-generation-ui.md §3.4
 */

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, CheckCircle2, XCircle, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Button } from '@/components/ui/button';
import { useJobSubscription } from '@/hooks/use-job-subscription';
import { JOB_POLL_INTERVAL_MS, JOB_TIMEOUT_MS } from '@/config/constants';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type DisplayState = 'submitting' | 'pending' | 'processing' | 'completed' | 'failed';

export interface GenerationProgressProps {
  /** Job ID returned from the generate API */
  jobId: string;
  /** Called when the job completes with an audio URL */
  onComplete?: (audioUrl: string, durationSec: number | null) => void;
  /** Called when the job fails */
  onFailed?: (error: string) => void;
  /** Called when the user cancels (stops watching, doesn't cancel server-side) */
  onCancel?: () => void;
  /** Additional class names */
  className?: string;
}

interface PollData {
  status: string;
  audio_url?: string | null;
  audio_duration_seconds?: number | null;
  error_message?: string | null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const stateConfig: Record<
  DisplayState,
  {
    label: string;
    icon: typeof Loader2;
    progress: number;
    variant: 'default' | 'success' | 'error';
  }
> = {
  submitting: { label: 'Submitting…', icon: Loader2, progress: 10, variant: 'default' },
  pending: {
    label: 'Queued — waiting for processing slot',
    icon: Clock,
    progress: 25,
    variant: 'default',
  },
  processing: { label: 'Generating audio…', icon: Loader2, progress: 60, variant: 'default' },
  completed: {
    label: 'Generation complete!',
    icon: CheckCircle2,
    progress: 100,
    variant: 'success',
  },
  failed: { label: 'Generation failed', icon: XCircle, progress: 100, variant: 'error' },
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function GenerationProgress({
  jobId,
  onComplete,
  onFailed,
  onCancel,
  className,
}: GenerationProgressProps) {
  // ----- Polling-derived state (set only from async fetch callbacks) -----
  const [pollStatus, setPollStatus] = useState<DisplayState>('submitting');
  const [pollAudioUrl, setPollAudioUrl] = useState<string | null>(null);
  const [pollDuration, setPollDuration] = useState<number | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);

  const firedRef = useRef(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ----- Realtime subscription -----
  const rt = useJobSubscription(jobId);

  // ----- Derive display state: Realtime takes priority over polling -----
  const displayState: DisplayState = useMemo(() => {
    if (rt.status === 'completed') return 'completed';
    if (rt.status === 'failed' || rt.status === 'timeout') return 'failed';
    if (rt.status === 'processing') return 'processing';
    if (rt.status === 'pending') return 'pending';
    return pollStatus;
  }, [rt.status, pollStatus]);

  // Derive audio URL, duration, and error from either source
  const audioUrl = rt.audioUrl ?? pollAudioUrl;
  const audioDuration = rt.audioDurationSeconds ?? pollDuration;
  const errorMsg = displayState === 'failed' ? (rt.error ?? pollError ?? 'Job failed') : null;

  // ----- Fire callbacks exactly once on terminal state -----
  useEffect(() => {
    if (firedRef.current) return;

    if (displayState === 'completed' && audioUrl) {
      firedRef.current = true;
      onComplete?.(audioUrl, audioDuration);
    } else if (displayState === 'failed') {
      firedRef.current = true;
      onFailed?.(errorMsg ?? 'Job failed');
    }
  }, [displayState, audioUrl, audioDuration, errorMsg, onComplete, onFailed]);

  // ----- HTTP polling fallback -----
  const poll = useCallback(async () => {
    if (firedRef.current) return;

    try {
      const res = await fetch(`/api/tts/jobs/${jobId}`);
      if (!res.ok) return;

      const json = (await res.json()) as { success: boolean; data?: PollData };
      const d = json.data;
      if (!d) return;

      if (d.status === 'completed' && d.audio_url) {
        setPollStatus('completed');
        setPollAudioUrl(d.audio_url);
        setPollDuration(d.audio_duration_seconds ?? null);
      } else if (d.status === 'failed' || d.status === 'timeout') {
        setPollStatus('failed');
        setPollError(d.error_message ?? 'Job failed');
      } else if (d.status === 'processing') {
        setPollStatus('processing');
      } else if (d.status === 'pending') {
        setPollStatus('pending');
      }
    } catch {
      // Polling failure is non-critical — Realtime may still deliver
    }
  }, [jobId]);

  useEffect(() => {
    // Start polling
    pollRef.current = setInterval(poll, JOB_POLL_INTERVAL_MS);
    // Initial poll after a short delay (give Realtime time to connect first)
    const initialTimer = setTimeout(poll, 1000);

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      clearTimeout(initialTimer);
    };
  }, [poll]);

  // ----- Global timeout -----
  useEffect(() => {
    timeoutRef.current = setTimeout(() => {
      if (!firedRef.current) {
        setPollStatus('failed');
        setPollError('Generation timed out. Please try again.');
      }
    }, JOB_TIMEOUT_MS);

    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  // ----- Stop all watchers on terminal state -----
  useEffect(() => {
    const isTerminal = displayState === 'completed' || displayState === 'failed';
    if (isTerminal && pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (isTerminal && timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, [displayState]);

  // ----- Render -----
  const config = stateConfig[displayState];
  const Icon = config.icon;
  const spinning = displayState === 'submitting' || displayState === 'processing';

  return (
    <div className={cn('space-y-3', className)} role="status" aria-live="polite">
      <div className="flex items-center gap-3">
        <Icon
          className={cn(
            'h-5 w-5 shrink-0',
            displayState === 'completed' && 'text-success',
            displayState === 'failed' && 'text-error',
            spinning && 'text-primary animate-spin',
            displayState === 'pending' && 'text-foreground-muted',
          )}
        />
        <span className="text-body-sm font-medium">{config.label}</span>
      </div>

      <ProgressBar
        value={config.progress}
        variant={config.variant}
        size="md"
        aria-label="Generation progress"
      />

      {errorMsg && displayState === 'failed' && (
        <p className="text-caption text-error">{errorMsg}</p>
      )}

      {displayState !== 'completed' && displayState !== 'failed' && onCancel && (
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      )}
    </div>
  );
}
