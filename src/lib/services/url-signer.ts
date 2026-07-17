/**
 * URL Signer Service
 *
 * Generates time-limited signed URLs for audio files stored in
 * Supabase Storage. Each call produces a fresh signed URL — expired
 * URLs are never cached or reused.
 *
 * @see docs/sprints/phase-2-core-tts/S2.08-audio-storage-delivery.md §3.3
 * Sprint: S2.08 — Audio Storage & Delivery
 */

import { createAdminClient } from '@/lib/supabase/server';
import { AUDIO_BUCKET, SIGNED_URL_EXPIRY_SECONDS } from '@/config/constants';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SignedUrlResult {
  /** The time-limited signed URL */
  signedUrl: string;
  /** Absolute expiry timestamp (ISO 8601) */
  expiresAt: string;
}

// ---------------------------------------------------------------------------
// Core functions
// ---------------------------------------------------------------------------

/**
 * Generate a fresh signed URL for an audio file in Supabase Storage.
 *
 * @param storagePath — Path within the `audio` bucket (e.g. `{userId}/{fileId}.mp3`)
 * @param expiresIn — Lifetime in seconds (default 3600 = 1 hour)
 * @returns Signed URL + expiry timestamp
 */
export async function getSignedAudioUrl(
  storagePath: string,
  expiresIn: number = SIGNED_URL_EXPIRY_SECONDS,
): Promise<SignedUrlResult> {
  const admin = await createAdminClient();

  const { data, error } = await admin.storage
    .from(AUDIO_BUCKET)
    .createSignedUrl(storagePath, expiresIn);

  if (error || !data?.signedUrl) {
    throw new Error(
      `Failed to create signed URL for "${storagePath}": ${error?.message ?? 'No URL returned'}`,
    );
  }

  const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();

  return {
    signedUrl: data.signedUrl,
    expiresAt,
  };
}

/**
 * Generate signed URLs for multiple storage paths in a single call.
 * Useful for listing pages where multiple audio files need URLs.
 *
 * @param storagePaths — Array of paths within the `audio` bucket
 * @param expiresIn — Lifetime in seconds (default 3600 = 1 hour)
 * @returns Map of storagePath → SignedUrlResult
 */
export async function getSignedAudioUrls(
  storagePaths: string[],
  expiresIn: number = SIGNED_URL_EXPIRY_SECONDS,
): Promise<Map<string, SignedUrlResult>> {
  if (storagePaths.length === 0) return new Map();

  const admin = await createAdminClient();

  const { data, error } = await admin.storage
    .from(AUDIO_BUCKET)
    .createSignedUrls(storagePaths, expiresIn);

  if (error) {
    throw new Error(`Failed to create signed URLs: ${error.message}`);
  }

  const expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString();
  const result = new Map<string, SignedUrlResult>();

  for (const item of data ?? []) {
    if (item.signedUrl && item.path) {
      result.set(item.path, { signedUrl: item.signedUrl, expiresAt });
    }
  }

  return result;
}
