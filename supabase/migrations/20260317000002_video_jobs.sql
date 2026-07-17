-- ============================================================
-- Migration: video_jobs Table
-- Sprint:    S4.01 — Video Schema & Storage
-- Purpose:   Create video_jobs table for async video generation
--            pipeline with full state machine support
-- Depends:   20260317000001_video_enums.sql
-- ============================================================

-- 1. Create video_jobs table
CREATE TABLE video_jobs (
  id                  UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID          NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,

  -- Source audio (optional - can be provided as input_text for TTS generation)
  audio_file_id       UUID          REFERENCES audio_files(id) ON DELETE SET NULL,

  -- Job status and configuration
  status              video_job_status NOT NULL DEFAULT 'pending',
  resolution          video_resolution NOT NULL DEFAULT '720p',

  -- Content
  title               TEXT,                    -- User-provided title for the video
  input_text          TEXT,                    -- Original text (for TTS generation within video job)

  -- Media references
  media_asset_id      UUID,                    -- FK to media_assets (user upload or system template)
  template_id         UUID,                    -- FK to system templates (future)

  -- Text overlay settings
  text_overlay        TEXT,                    -- Text to display as overlay
  text_position       text_position DEFAULT 'bottom-center',

  -- Output
  output_url          TEXT,                    -- Signed URL to generated video
  output_size_bytes   BIGINT,                  -- Output file size in bytes
  duration_seconds    NUMERIC(8,2),            -- Video duration in seconds

  -- Token tracking
  tokens_charged      INTEGER       NOT NULL DEFAULT 0,

  -- Error handling
  error_message       TEXT,

  -- Timestamps
  started_at          TIMESTAMPTZ,
  completed_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- 2. Indexes for efficient queries
CREATE INDEX idx_video_jobs_user        ON video_jobs(user_id);
CREATE INDEX idx_video_jobs_status      ON video_jobs(status);
CREATE INDEX idx_video_jobs_created     ON video_jobs(created_at DESC);
CREATE INDEX idx_video_jobs_media       ON video_jobs(media_asset_id) WHERE media_asset_id IS NOT NULL;
CREATE INDEX idx_video_jobs_audio       ON video_jobs(audio_file_id) WHERE audio_file_id IS NOT NULL;

-- Composite index for user's active jobs
CREATE INDEX idx_video_jobs_user_status ON video_jobs(user_id, status) WHERE status IN ('pending', 'processing', 'rendering');

-- 3. Auto-update updated_at trigger
CREATE OR REPLACE FUNCTION update_video_jobs_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER video_jobs_updated_at
  BEFORE UPDATE ON video_jobs
  FOR EACH ROW
  EXECUTE FUNCTION update_video_jobs_updated_at();

-- 4. State machine validation trigger
CREATE OR REPLACE FUNCTION validate_video_job_transition()
RETURNS TRIGGER AS $$
BEGIN
  -- Define valid state transitions
  -- pending -> processing, cancelled
  -- processing -> rendering, failed, cancelled
  -- rendering -> complete, failed
  -- complete -> (terminal)
  -- failed -> pending (retry)
  -- cancelled -> (terminal)

  IF OLD.status = 'pending' AND NEW.status NOT IN ('processing', 'cancelled') THEN
    RAISE EXCEPTION 'Invalid state transition from pending to %', NEW.status;
  END IF;

  IF OLD.status = 'processing' AND NEW.status NOT IN ('rendering', 'failed', 'cancelled') THEN
    RAISE EXCEPTION 'Invalid state transition from processing to %', NEW.status;
  END IF;

  IF OLD.status = 'rendering' AND NEW.status NOT IN ('complete', 'failed') THEN
    RAISE EXCEPTION 'Invalid state transition from rendering to %', NEW.status;
  END IF;

  IF OLD.status = 'complete' THEN
    RAISE EXCEPTION 'Cannot transition from complete state';
  END IF;

  IF OLD.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cannot transition from cancelled state';
  END IF;

  -- failed -> pending is allowed (retry)
  IF OLD.status = 'failed' AND NEW.status NOT IN ('pending') THEN
    RAISE EXCEPTION 'Invalid state transition from failed to %, only pending (retry) is allowed', NEW.status;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER video_jobs_state_transition
  BEFORE UPDATE OF status ON video_jobs
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION validate_video_job_transition();

-- 5. Row-Level Security
ALTER TABLE video_jobs ENABLE ROW LEVEL SECURITY;

-- Users can view their own jobs
CREATE POLICY "Users can view own video jobs"
  ON video_jobs FOR SELECT
  USING (auth.uid() = user_id);

-- Users can create their own jobs
CREATE POLICY "Users can create own video jobs"
  ON video_jobs FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Users can cancel their own pending jobs
CREATE POLICY "Users can cancel own pending jobs"
  ON video_jobs FOR UPDATE
  USING (auth.uid() = user_id AND status = 'pending')
  WITH CHECK (status = 'cancelled');

-- Admins can view all jobs
CREATE POLICY "Admins can view all video jobs"
  ON video_jobs FOR SELECT
  USING (public.is_admin());

-- Admins can update all jobs (for processing, status changes)
CREATE POLICY "Admins can update all video jobs"
  ON video_jobs FOR UPDATE
  USING (public.is_admin());

-- 6. Enable Realtime on video_jobs
ALTER PUBLICATION supabase_realtime ADD TABLE video_jobs;

-- 7. Comments for documentation
COMMENT ON TABLE video_jobs IS 'Tracks video generation jobs and their async processing status (S4.01)';
COMMENT ON COLUMN video_jobs.status IS 'Job state: pending -> processing -> rendering -> complete/failed/cancelled';
COMMENT ON COLUMN video_jobs.resolution IS 'Output resolution: 720p (default) or 1080p (premium)';
COMMENT ON COLUMN video_jobs.text_position IS 'Position for text overlay: top-left, center, bottom-center, etc.';
COMMENT ON COLUMN video_jobs.tokens_charged IS 'Number of tokens deducted for this video generation';
