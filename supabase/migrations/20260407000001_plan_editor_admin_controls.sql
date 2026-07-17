-- =============================================================================
-- Migration: Extend admin audit action enum for plan configuration updates
-- Sprint: S5.06 — Subscription Plan Editor
-- =============================================================================

ALTER TABLE admin_audit_logs DROP CONSTRAINT IF EXISTS admin_audit_logs_action_check;

ALTER TABLE admin_audit_logs
ADD CONSTRAINT admin_audit_logs_action_check
CHECK (
  action IN (
    'role_changed',
    'status_changed',
    'provider_config_updated',
    'provider_circuit_config_updated',
    'provider_circuit_override',
    'plan_config_updated'
  )
);
