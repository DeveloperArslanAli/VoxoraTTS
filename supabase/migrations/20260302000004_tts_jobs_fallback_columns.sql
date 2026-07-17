-- ============================================================
-- Migration: tts_jobs_fallback_columns
-- Sprint:    S2.10 — Second Provider + Fallback
-- Purpose:   Add fallback tracking columns to tts_jobs
-- ============================================================

-- Track which provider was originally tried and which was the fallback
ALTER TABLE tts_jobs
  ADD COLUMN IF NOT EXISTS fallback_from TEXT,
  ADD COLUMN IF NOT EXISTS fallback_to   TEXT,
  ADD COLUMN IF NOT EXISTS fallback_reason TEXT;

-- Index for querying fallback events (admin dashboard / analytics)
CREATE INDEX IF NOT EXISTS idx_tts_jobs_fallback
  ON tts_jobs(fallback_from)
  WHERE fallback_from IS NOT NULL;
