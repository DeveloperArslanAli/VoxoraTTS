'use client';

import { useEffect, useRef } from 'react';

import { useAuth } from '@/hooks/use-auth';
import { createClient } from '@/lib/supabase/client';

export interface UseAdminRealtimeRefreshOptions {
  tables: string[];
  onChange: () => void | Promise<void>;
  enabled?: boolean;
  debounceMs?: number;
}

/**
 * Subscribes admin pages to Postgres change events and triggers a refresh.
 *
 * - Runs only for authenticated admins.
 * - Debounces refresh calls to avoid request storms during burst updates.
 */
export function useAdminRealtimeRefresh({
  tables,
  onChange,
  enabled = true,
  debounceMs = 500,
}: UseAdminRealtimeRefreshOptions): void {
  const { profile, isLoading } = useAuth();

  const callbackRef = useRef(onChange);
  useEffect(() => {
    callbackRef.current = onChange;
  }, [onChange]);

  const tablesKey = tables
    .map((table) => table.trim())
    .filter(Boolean)
    .sort()
    .join('|');

  useEffect(() => {
    const role = profile?.role;
    if (!enabled || isLoading || role !== 'admin' || !tablesKey) {
      return;
    }

    const supabase = createClient();
    const uniqueTables = Array.from(new Set(tablesKey.split('|').filter(Boolean)));

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
      }

      debounceTimer = setTimeout(() => {
        void callbackRef.current();
      }, debounceMs);
    };

    const channel = supabase.channel(
      `admin-live-${uniqueTables.join('-')}-${Math.random().toString(36).slice(2, 8)}`,
    );

    for (const table of uniqueTables) {
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table,
        },
        () => {
          scheduleRefresh();
        },
      );
    }

    channel.subscribe((status) => {
      if (status === 'CHANNEL_ERROR') {
        console.error('[useAdminRealtimeRefresh] Failed to subscribe to admin realtime channel.');
      }
    });

    return () => {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
      }

      supabase.removeChannel(channel);
    };
  }, [debounceMs, enabled, isLoading, profile?.role, tablesKey]);
}
