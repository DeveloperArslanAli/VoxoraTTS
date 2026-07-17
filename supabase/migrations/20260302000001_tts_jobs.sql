-- ============================================================
-- Migration: tts_jobs
-- Sprint:    S2.07 — Async Job System
-- Purpose:   Create tts_jobs table with state machine for
--            asynchronous TTS processing
-- ============================================================

-- 1. Create tts_job_status enum (extends base statuses with 'timeout')
--    We intentionally create a separate enum rather than altering the
--    existing job_status_enum so the TTS job state machine is independent.
CREATE TYPE tts_job_status AS ENUM (
  'pending',
  'processing',
  'completed',
  'failed',
  'timeout'
);

-- 2. tts_jobs table
CREATE TABLE tts_jobs (
  id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  subscription_id       UUID        NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  status                tts_job_status NOT NULL DEFAULT 'pending',
  priority              INTEGER     NOT NULL DEFAULT 0,   -- Higher = processed first (premium=10, basic=0)

  -- Input parameters
  input_text            TEXT        NOT NULL,
  input_chars           INTEGER     NOT NULL,
  voice_id              UUID,  -- FK to voice_profiles added in Phase 3
  style_id              TEXT,
  output_format         TEXT        NOT NULL DEFAULT 'mp3',
  quality               TEXT        NOT NULL DEFAULT 'standard',

  -- Token tracking
  tokens_charged        INTEGER     NOT NULL,
  idempotency_key       TEXT        UNIQUE NOT NULL,

  -- Processing results
  provider_id           UUID        REFERENCES provider_config(id) ON DELETE SET NULL,
  audio_url             TEXT,
  audio_duration_seconds NUMERIC(8,2),
  error_message         TEXT,

  -- Retry tracking
  attempts              INTEGER     NOT NULL DEFAULT 0,
  max_attempts          INTEGER     NOT NULL DEFAULT 3,

  -- Timestamps
  started_at            TIMESTAMPTZ,
  completed_at          TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Indexes for efficient queries
CREATE INDEX idx_tts_jobs_status      ON tts_jobs(status);
CREATE INDEX idx_tts_jobs_user        ON tts_jobs(user_id);
CREATE INDEX idx_tts_jobs_priority    ON tts_jobs(priority DESC, created_at ASC);
CREATE INDEX idx_tts_jobs_idempotency ON tts_jobs(idempotency_key);
CREATE INDEX idx_tts_jobs_stale       ON tts_jobs(status, started_at)
  WHERE status = 'processing';

-- 4. Auto-update updated_at trigger
CREATE OR REPLACE FUNCTION update_tts_jobs_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER tts_jobs_updated_at
  BEFORE UPDATE ON tts_jobs
  FOR EACH ROW
  EXECUTE FUNCTION update_tts_jobs_updated_at();

-- 5. Row-Level Security
ALTER TABLE tts_jobs ENABLE ROW LEVEL SECURITY;

-- Users can read their own jobs
CREATE POLICY "Users can view own jobs"
  ON tts_jobs FOR SELECT
  USING (auth.uid() = user_id);

-- Users can insert their own jobs
CREATE POLICY "Users can create own jobs"
  ON tts_jobs FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Admins can view all jobs
CREATE POLICY "Admins can view all jobs"
  ON tts_jobs FOR SELECT
  USING (public.is_admin());

-- Admins can update all jobs (for processing, status changes)
CREATE POLICY "Admins can update all jobs"
  ON tts_jobs FOR UPDATE
  USING (public.is_admin());

-- Service role bypasses RLS (used by cron processor via admin client)

-- 6. Enable Realtime on tts_jobs
ALTER PUBLICATION supabase_realtime ADD TABLE tts_jobs;
