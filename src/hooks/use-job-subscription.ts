/**
 * useJobSubscription — Supabase Realtime Hook for TTS Job Status
 *
 * Subscribes to Postgres changes on the tts_jobs table for a specific
 * job ID. Automatically unsubscribes when the job reaches a terminal
 * state (completed, failed, timeout) or when the component unmounts.
 *
 * Usage:
 *   const { status, audioUrl, error, isTerminal } = useJobSubscription(jobId);
 *
 * @see docs/sprints/phase-2-core-tts/S2.07-async-job-system.md §3.5
 * Sprint: S2.07 — Async Job System
 */

'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { Database } from '@/types/database';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type TtsJobStatus = Database['public']['Enums']['tts_job_status'];

const TERMINAL_STATUSES: ReadonlySet<TtsJobStatus> = new Set(['completed', 'failed', 'timeout']);

export interface JobSubscriptionState {
  /** Current job status */
  status: TtsJobStatus | null;
  /** Audio URL (available when completed) */
  audioUrl: string | null;
  /** Audio duration in seconds (available when completed) */
  audioDurationSeconds: number | null;
  /** Error message (available when failed/timeout) */
  error: string | null;
  /** Whether the job has reached a terminal state */
  isTerminal: boolean;
  /** Whether the subscription is active */
  isSubscribed: boolean;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useJobSubscription(jobId: string | null): JobSubscriptionState {
  const [state, setState] = useState<JobSubscriptionState>({
    status: null,
    audioUrl: null,
    audioDurationSeconds: null,
    error: null,
    isTerminal: false,
    isSubscribed: false,
  });

  const channelRef = useRef<ReturnType<ReturnType<typeof createClient>['channel']> | null>(null);

  const unsubscribe = useCallback(() => {
    if (channelRef.current) {
      const supabase = createClient();
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
      setState((prev) => ({ ...prev, isSubscribed: false }));
    }
  }, []);

  useEffect(() => {
    if (!jobId) {
      return;
    }

    const supabase = createClient();

    // Create a channel scoped to this specific job
    const channel = supabase
      .channel(`tts-job-${jobId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'tts_jobs',
          filter: `id=eq.${jobId}`,
        },
        (payload) => {
          const newRecord = payload.new as Record<string, unknown>;
          const newStatus = newRecord.status as TtsJobStatus;
          const isTerminal = TERMINAL_STATUSES.has(newStatus);

          setState({
            status: newStatus,
            audioUrl: (newRecord.audio_url as string) ?? null,
            audioDurationSeconds: (newRecord.audio_duration_seconds as number) ?? null,
            error: (newRecord.error_message as string) ?? null,
            isTerminal,
            isSubscribed: !isTerminal,
          });

          // Auto-unsubscribe on terminal state
          if (isTerminal && channelRef.current) {
            supabase.removeChannel(channelRef.current);
            channelRef.current = null;
          }
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setState((prev) => ({ ...prev, isSubscribed: true }));
        }
      });

    channelRef.current = channel;

    // Cleanup on unmount or jobId change
    return () => {
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [jobId]);

  // Also unsubscribe externally if needed — exposed via state
  // (the auto-unsubscribe on terminal handles most cases)
  void unsubscribe; // Keep reference alive for potential future use

  return state;
}
