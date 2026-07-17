-- ============================================================
-- Migration: 20260302000002_audio_files.sql
-- Sprint: S2.08 — Audio Storage & Delivery
-- Purpose: Audio file metadata table for Supabase Storage
-- ============================================================

-- Table: audio_files
-- Tracks metadata for every audio file stored in Supabase Storage.
-- Links to usage_logs for audit trail, profiles for ownership.
CREATE TABLE IF NOT EXISTS audio_files (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  usage_log_id  UUID NOT NULL REFERENCES usage_logs(id) ON DELETE CASCADE,
  storage_path  TEXT NOT NULL,
  format        TEXT NOT NULL DEFAULT 'mp3',
  duration_sec  NUMERIC(8,2),
  file_size_bytes INTEGER,
  expires_at    TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '30 days',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index: lookup by user (ownership checks / listing)
CREATE INDEX idx_audio_files_user ON audio_files(user_id);

-- Index: retention cleanup (find expired files efficiently)
CREATE INDEX idx_audio_files_expires ON audio_files(expires_at)
  WHERE expires_at IS NOT NULL;

-- Index: unique storage path (prevent duplicate records)
CREATE UNIQUE INDEX idx_audio_files_storage_path ON audio_files(storage_path);

-- ─── RLS ────────────────────────────────────────────────────────
ALTER TABLE audio_files ENABLE ROW LEVEL SECURITY;

-- Users can SELECT their own files
CREATE POLICY "Users can read own audio files"
  ON audio_files FOR SELECT
  USING (auth.uid() = user_id);

-- Users can INSERT their own files (for sync path uploads)
CREATE POLICY "Users can insert own audio files"
  ON audio_files FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Admin can SELECT all files
CREATE POLICY "Admins can read all audio files"
  ON audio_files FOR SELECT
  USING (is_admin());

-- Admin can DELETE any file (for cleanup cron via service role)
CREATE POLICY "Admins can delete audio files"
  ON audio_files FOR DELETE
  USING (is_admin());

-- Admin can UPDATE any file (for setting deleted metadata)
CREATE POLICY "Admins can update audio files"
  ON audio_files FOR UPDATE
  USING (is_admin());
