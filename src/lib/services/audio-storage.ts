/**
 * Audio Storage Service
 *
 * Uploads generated audio buffers to Supabase Storage, creates metadata
 * records in the `audio_files` table, and returns signed URLs for delivery.
 *
 * Directory structure: `audio/{userId}/{fileId}.{format}`
 *
 * @see docs/sprints/phase-2-core-tts/S2.08-audio-storage-delivery.md §3.2
 * Sprint: S2.08 — Audio Storage & Delivery
 */

import { createAdminClient } from '@/lib/supabase/server';
import {
  AUDIO_BUCKET,
  AUDIO_CONTENT_TYPES,
  AUDIO_RETENTION_DAYS,
  SIGNED_URL_EXPIRY_SECONDS,
} from '@/config/constants';
import type { Tables, InsertTables } from '@/types/database';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AudioFileRow = Tables<'audio_files'>;
export type AudioFileInsert = InsertTables<'audio_files'>;

export interface StoreAudioParams {
  /** Owner user ID */
  userId: string;
  /** Reference to the usage_log entry for this generation */
  usageLogId: string;
  /** Raw audio bytes */
  audioBuffer: Buffer;
  /** Audio format: mp3, wav */
  format: 'mp3' | 'wav';
  /** Duration in seconds (from orchestrator) */
  durationSeconds: number;
}

export interface StoreAudioResult {
  /** Database record ID */
  fileId: string;
  /** Storage path within the bucket */
  storagePath: string;
  /** Time-limited signed URL for immediate playback */
  signedUrl: string;
  /** File size in bytes */
  sizeBytes: number;
  /** Expiry timestamp for the file itself (30-day retention) */
  expiresAt: string;
}

// ---------------------------------------------------------------------------
// Core functions
// ---------------------------------------------------------------------------

/**
 * Upload audio buffer to Supabase Storage and create a metadata record.
 *
 * 1. Upload buffer to `audio/{userId}/{id}.{format}`
 * 2. Insert row into `audio_files`
 * 3. Generate a signed URL (1-hour expiry)
 * 4. Return file ID + signed URL for the caller to store
 *
 * Uses admin client (service role) to bypass RLS for server-side uploads.
 */
export async function storeAudio(params: StoreAudioParams): Promise<StoreAudioResult> {
  const { userId, usageLogId, audioBuffer, format, durationSeconds } = params;
  const admin = await createAdminClient();

  // Generate a unique file ID
  const fileId = crypto.randomUUID();
  const storagePath = `${userId}/${fileId}.${format}`;
  const contentType = AUDIO_CONTENT_TYPES[format] ?? 'application/octet-stream';

  // 1. Upload to Supabase Storage
  const { error: uploadError } = await admin.storage
    .from(AUDIO_BUCKET)
    .upload(storagePath, audioBuffer, {
      contentType,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Audio upload failed: ${uploadError.message}`);
  }

  // 2. Calculate expiry date
  const expiresAt = new Date(Date.now() + AUDIO_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();

  // 3. Insert metadata record
  const { data: fileRecord, error: insertError } = await admin
    .from('audio_files')
    .insert({
      id: fileId,
      user_id: userId,
      usage_log_id: usageLogId,
      storage_path: storagePath,
      format,
      duration_sec: durationSeconds,
      file_size_bytes: audioBuffer.byteLength,
      expires_at: expiresAt,
    } satisfies AudioFileInsert)
    .select('id, storage_path, expires_at')
    .single();

  if (insertError) {
    // Attempt to clean up the uploaded file
    await admin.storage.from(AUDIO_BUCKET).remove([storagePath]);
    throw new Error(`Audio metadata insert failed: ${insertError.message}`);
  }

  // 4. Generate signed URL (1-hour expiry)
  const { data: signedData, error: signError } = await admin.storage
    .from(AUDIO_BUCKET)
    .createSignedUrl(storagePath, SIGNED_URL_EXPIRY_SECONDS);

  if (signError || !signedData?.signedUrl) {
    throw new Error(`Signed URL generation failed: ${signError?.message ?? 'No URL returned'}`);
  }

  return {
    fileId: fileRecord.id,
    storagePath: fileRecord.storage_path,
    signedUrl: signedData.signedUrl,
    sizeBytes: audioBuffer.byteLength,
    expiresAt: fileRecord.expires_at,
  };
}

/**
 * Get an audio file metadata record by ID.
 * Returns null if not found.
 */
export async function getAudioFile(fileId: string): Promise<AudioFileRow | null> {
  const admin = await createAdminClient();

  const { data, error } = await admin
    .from('audio_files')
    .select('*')
    .eq('id', fileId)
    .maybeSingle();

  if (error) throw new Error(`Failed to fetch audio file: ${error.message}`);
  return data;
}

/**
 * Get an audio file by ID, scoped to a specific user.
 * Returns null if not found or user doesn't own it.
 */
export async function getAudioFileForUser(
  fileId: string,
  userId: string,
): Promise<AudioFileRow | null> {
  const admin = await createAdminClient();

  const { data, error } = await admin
    .from('audio_files')
    .select('*')
    .eq('id', fileId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new Error(`Failed to fetch audio file: ${error.message}`);
  return data;
}

/**
 * Delete audio files from storage and mark them in the database.
 * Used by the retention cleanup cron.
 *
 * @returns Count of files successfully deleted
 */
export async function deleteExpiredAudioFiles(): Promise<number> {
  const admin = await createAdminClient();

  // 1. Query expired files
  const { data: expired, error: queryError } = await admin
    .from('audio_files')
    .select('id, storage_path')
    .lt('expires_at', new Date().toISOString());

  if (queryError) throw new Error(`Failed to query expired files: ${queryError.message}`);
  if (!expired || expired.length === 0) return 0;

  // 2. Delete from storage in batches
  const paths = expired.map((f) => f.storage_path);
  const { error: removeError } = await admin.storage.from(AUDIO_BUCKET).remove(paths);

  if (removeError) {
    console.error('[deleteExpiredAudioFiles] Storage removal error:', removeError.message);
    // Continue to delete metadata even if some storage deletes fail
  }

  // 3. Delete metadata records
  const ids = expired.map((f) => f.id);
  const { error: deleteError } = await admin.from('audio_files').delete().in('id', ids);

  if (deleteError) {
    throw new Error(`Failed to delete audio file records: ${deleteError.message}`);
  }

  return expired.length;
}
