-- ============================================================
-- Migration: provider_health_logs
-- Sprint:    S2.10 — Second Provider + Fallback
-- Purpose:   Historical health check logs for provider monitoring
-- ============================================================

CREATE TABLE provider_health_logs (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id    UUID        NOT NULL REFERENCES provider_config(id) ON DELETE CASCADE,
  is_healthy     BOOLEAN     NOT NULL,
  latency_ms     INTEGER,
  error_message  TEXT,
  checked_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index for querying recent health history per provider
CREATE INDEX idx_health_logs_provider
  ON provider_health_logs(provider_id, checked_at DESC);

-- Partition-friendly index for time-range queries
CREATE INDEX idx_health_logs_checked_at
  ON provider_health_logs(checked_at DESC);

-- RLS
ALTER TABLE provider_health_logs ENABLE ROW LEVEL SECURITY;

-- Admins can read health logs
CREATE POLICY "Admins can view health logs"
  ON provider_health_logs FOR SELECT
  USING (public.is_admin());

-- Service role inserts (bypasses RLS) — no INSERT policy needed for end users
