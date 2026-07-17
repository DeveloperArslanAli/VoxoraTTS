/**
 * Storage Monitor Service
 *
 * Tracks total audio storage consumption and enforces budget limits.
 * Warns at 80% of the 400 MB audio budget and blocks uploads at 95%.
 *
 * @see docs/sprints/phase-2-core-tts/S2.08-audio-storage-delivery.md §3.7
 * Sprint: S2.08 — Audio Storage & Delivery
 */

import { createAdminClient } from '@/lib/supabase/server';
import {
  STORAGE_BUDGET_BYTES,
  STORAGE_WARN_THRESHOLD,
  STORAGE_BLOCK_THRESHOLD,
} from '@/config/constants';

type SupabaseErrorLike = {
  code?: string;
  message?: string;
};

function isMissingAudioFilesTableError(error: SupabaseErrorLike | null | undefined): boolean {
  if (!error) return false;

  const code = (error.code ?? '').toUpperCase();
  const message = (error.message ?? '').toLowerCase();

  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    message.includes("could not find the table 'public.audio_files'") ||
    message.includes('relation "audio_files" does not exist')
  );
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface StorageUsage {
  /** Total bytes used across all audio files */
  totalBytes: number;
  /** Budget in bytes */
  budgetBytes: number;
  /** Usage as a fraction 0..1 */
  usagePct: number;
  /** Whether a warning should be logged */
  isWarning: boolean;
  /** Whether new uploads should be blocked */
  isBlocked: boolean;
}

// ---------------------------------------------------------------------------
// Core function
// ---------------------------------------------------------------------------

/**
 * Calculate the current audio storage consumption.
 *
 * Queries the `audio_files` table for `SUM(file_size_bytes)`.
 * Compares against the 400 MB budget and returns warning/block flags.
 */
export async function getStorageUsage(): Promise<StorageUsage> {
  const admin = await createAdminClient();

  // Use a raw aggregation — Supabase JS doesn't natively support SUM,
  // so we use an RPC call or read all sizes. For efficiency, use rpc.
  const { data, error } = await admin.rpc('get_audio_storage_bytes');

  let totalBytes = 0;

  if (error || data === null || data === undefined) {
    // Fallback: manually sum if RPC doesn't exist yet
    const { data: files, error: fallbackErr } = await admin
      .from('audio_files')
      .select('file_size_bytes');

    if (fallbackErr) {
      if (isMissingAudioFilesTableError(fallbackErr)) {
        console.warn(
          '[StorageMonitor] audio_files table is missing in the current schema. Returning 0 usage. Apply migrations to enable storage metrics.',
        );
        totalBytes = 0;
      } else {
        throw new Error(`Failed to query storage usage: ${fallbackErr.message}`);
      }
    } else {
      totalBytes = (files ?? []).reduce((sum, f) => sum + (f.file_size_bytes ?? 0), 0);
    }
  } else {
    totalBytes = typeof data === 'number' ? data : Number(data) || 0;
  }

  const usagePct = STORAGE_BUDGET_BYTES > 0 ? totalBytes / STORAGE_BUDGET_BYTES : 0;
  const isWarning = usagePct >= STORAGE_WARN_THRESHOLD;
  const isBlocked = usagePct >= STORAGE_BLOCK_THRESHOLD;

  if (isWarning) {
    console.warn(
      `[StorageMonitor] Audio storage at ${(usagePct * 100).toFixed(1)}% ` +
        `(${(totalBytes / 1024 / 1024).toFixed(1)} MB / ${(STORAGE_BUDGET_BYTES / 1024 / 1024).toFixed(0)} MB)`,
    );
  }

  return {
    totalBytes,
    budgetBytes: STORAGE_BUDGET_BYTES,
    usagePct,
    isWarning,
    isBlocked,
  };
}

/**
 * Check if audio storage is within budget.
 * Throws if uploads should be blocked (>= 95% capacity).
 */
export async function assertStorageAvailable(): Promise<void> {
  const usage = await getStorageUsage();

  if (usage.isBlocked) {
    throw new StorageBudgetExceededError(
      `Audio storage budget exceeded: ${(usage.usagePct * 100).toFixed(1)}% used ` +
        `(${(usage.totalBytes / 1024 / 1024).toFixed(1)} MB / ${(usage.budgetBytes / 1024 / 1024).toFixed(0)} MB). ` +
        `Please wait for expired files to be cleaned up.`,
    );
  }
}

/**
 * Error thrown when audio storage budget is exceeded.
 */
export class StorageBudgetExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageBudgetExceededError';
  }
}
