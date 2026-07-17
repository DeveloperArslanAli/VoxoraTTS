-- =============================================================================
-- Migration: circuit_breaker_admin_controls
-- Sprint: S5.05 — Circuit Breaker Controls
-- Purpose:
--   1) Persist circuit breaker thresholds in provider_config.config JSONB.
--   2) Extend provider_health_logs for breaker event history.
--   3) Extend admin audit action set for circuit breaker admin operations.
-- =============================================================================

ALTER TABLE provider_config
ALTER COLUMN config SET DEFAULT '{
  "cost": {
    "maxPerRequest": 0.05,
    "dailyCap": 10.0,
    "alertThreshold": 0.8
  },
  "failover": {
    "maxConsecutiveFailures": 5,
    "cooldownSeconds": 30,
    "autoRecovery": true
  },
  "circuitBreaker": {
    "failureThreshold": 5,
    "cooldownPeriodMs": 30000,
    "halfOpenMaxAttempts": 2,
    "monitorWindow": 60000
  }
}'::jsonb;

UPDATE provider_config
SET config = jsonb_set(
  COALESCE(config, '{}'::jsonb),
  '{circuitBreaker}',
  '{
    "failureThreshold": 5,
    "cooldownPeriodMs": 30000,
    "halfOpenMaxAttempts": 2,
    "monitorWindow": 60000
  }'::jsonb,
  true
)
WHERE config IS NULL OR (config -> 'circuitBreaker') IS NULL;

ALTER TABLE provider_health_logs
ADD COLUMN IF NOT EXISTS event_type VARCHAR(40) NOT NULL DEFAULT 'health_check',
ADD COLUMN IF NOT EXISTS trigger_mode VARCHAR(20) NOT NULL DEFAULT 'auto',
ADD COLUMN IF NOT EXISTS details JSONB NOT NULL DEFAULT '{}'::jsonb;

UPDATE provider_health_logs
SET event_type = 'health_check'
WHERE event_type IS NULL OR event_type = '';

UPDATE provider_health_logs
SET trigger_mode = 'auto'
WHERE trigger_mode IS NULL OR trigger_mode = '';

UPDATE provider_health_logs
SET details = '{}'::jsonb
WHERE details IS NULL;

ALTER TABLE provider_health_logs DROP CONSTRAINT IF EXISTS provider_health_logs_event_type_check;
ALTER TABLE provider_health_logs
ADD CONSTRAINT provider_health_logs_event_type_check
CHECK (
  event_type IN (
    'health_check',
    'opened',
    'closed',
    'half_open',
    'manual_open',
    'manual_close',
    'reset'
  )
);

ALTER TABLE provider_health_logs DROP CONSTRAINT IF EXISTS provider_health_logs_trigger_mode_check;
ALTER TABLE provider_health_logs
ADD CONSTRAINT provider_health_logs_trigger_mode_check
CHECK (trigger_mode IN ('auto', 'manual'));

CREATE INDEX IF NOT EXISTS idx_provider_health_logs_event_type_checked_at
  ON provider_health_logs (event_type, checked_at DESC);

CREATE INDEX IF NOT EXISTS idx_provider_health_logs_provider_event_checked_at
  ON provider_health_logs (provider_id, event_type, checked_at DESC);

ALTER TABLE admin_audit_logs DROP CONSTRAINT IF EXISTS admin_audit_logs_action_check;
ALTER TABLE admin_audit_logs
ADD CONSTRAINT admin_audit_logs_action_check
CHECK (
  action IN (
    'role_changed',
    'status_changed',
    'provider_config_updated',
    'provider_circuit_config_updated',
    'provider_circuit_override'
  )
);
