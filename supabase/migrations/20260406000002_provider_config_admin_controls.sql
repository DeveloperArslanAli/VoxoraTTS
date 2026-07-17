-- =============================================================================
-- Migration: provider_config_admin_controls
-- Sprint: S5.04 — Provider Configuration
-- Purpose:
--   1) Add JSONB config settings for provider cost/failover controls.
--   2) Extend admin audit actions to include provider configuration updates.
-- =============================================================================

ALTER TABLE provider_config
ADD COLUMN IF NOT EXISTS config JSONB NOT NULL DEFAULT '{
  "cost": {
    "maxPerRequest": 0.05,
    "dailyCap": 10.0,
    "alertThreshold": 0.8
  },
  "failover": {
    "maxConsecutiveFailures": 5,
    "cooldownSeconds": 30,
    "autoRecovery": true
  }
}'::jsonb;

UPDATE provider_config
SET config = '{
  "cost": {
    "maxPerRequest": 0.05,
    "dailyCap": 10.0,
    "alertThreshold": 0.8
  },
  "failover": {
    "maxConsecutiveFailures": 5,
    "cooldownSeconds": 30,
    "autoRecovery": true
  }
}'::jsonb
WHERE config IS NULL;

CREATE INDEX IF NOT EXISTS idx_provider_config_config_gin
  ON provider_config USING gin (config);

ALTER TABLE admin_audit_logs DROP CONSTRAINT IF EXISTS admin_audit_logs_action_check;

ALTER TABLE admin_audit_logs
ADD CONSTRAINT admin_audit_logs_action_check
CHECK (action IN ('role_changed', 'status_changed', 'provider_config_updated'));
