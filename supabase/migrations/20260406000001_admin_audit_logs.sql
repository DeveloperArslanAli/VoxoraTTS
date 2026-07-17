-- =============================================================================
-- Migration: admin_audit_logs
-- Sprint: S5.02 — User Management
-- Purpose: Track admin role/status changes for user accounts
-- =============================================================================

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  target_user_id UUID       NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  action        VARCHAR(50) NOT NULL CHECK (action IN ('role_changed', 'status_changed')),
  before_value  TEXT,
  after_value   TEXT,
  metadata      JSONB       NOT NULL DEFAULT '{}',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_target_created
  ON admin_audit_logs (target_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_admin_created
  ON admin_audit_logs (admin_user_id, created_at DESC);

ALTER TABLE admin_audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can read all admin audit logs"
  ON admin_audit_logs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

CREATE POLICY "Admins can insert admin audit logs"
  ON admin_audit_logs FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );
