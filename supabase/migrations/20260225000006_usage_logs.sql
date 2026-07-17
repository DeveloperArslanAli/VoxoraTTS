-- =============================================================================
-- Migration 006: Usage Logs Table
-- Sprint: S1.04 — Database Schema v1
-- Description: Records every TTS/clone/style/video generation attempt
-- =============================================================================

CREATE TABLE usage_logs (
  id                UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID            NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  type              gen_type_enum   NOT NULL,
  tokens_consumed   INTEGER         NOT NULL DEFAULT 0,
  provider_used     VARCHAR(50),
  latency_ms        INTEGER,
  status            gen_status_enum NOT NULL DEFAULT 'pending',
  input_chars       INTEGER         NOT NULL DEFAULT 0,
  output_format     VARCHAR(10),
  voice_profile_id  UUID,
  style_preset      VARCHAR(50),
  style_params      JSONB,
  error_message     TEXT,
  metadata          JSONB           DEFAULT '{}',
  created_at        TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- Indexes for usage queries
CREATE INDEX idx_usage_logs_user_id    ON usage_logs(user_id, created_at DESC);
CREATE INDEX idx_usage_logs_type       ON usage_logs(type);
CREATE INDEX idx_usage_logs_status     ON usage_logs(status);
CREATE INDEX idx_usage_logs_created_at ON usage_logs(created_at DESC);

-- =============================================================================
-- RLS Policies
-- =============================================================================

ALTER TABLE usage_logs ENABLE ROW LEVEL SECURITY;

-- Users can read their own usage logs
CREATE POLICY "Users can read own usage logs"
  ON usage_logs FOR SELECT
  USING (auth.uid() = user_id);

-- Admins can read all usage logs
CREATE POLICY "Admins can read all usage logs"
  ON usage_logs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

-- No direct INSERT from client — only via server-side functions
