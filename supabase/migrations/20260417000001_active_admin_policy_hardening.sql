-- =============================================================================
-- Migration: active_admin_policy_hardening
-- Date: 2026-04-17
-- Purpose:
--   1) Ensure DB-level admin authorization requires role='admin' AND status='active'.
--   2) Replace remaining role-only policy predicates with public.is_admin().
--   3) Restrict direct SELECT access to provider tables to admins only.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Harden canonical admin helper
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
      AND status = 'active'
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public;

-- -----------------------------------------------------------------------------
-- 2) provider_config / provider_health
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS provider_config_select ON provider_config;
CREATE POLICY provider_config_select ON provider_config
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS provider_health_select ON provider_health;
CREATE POLICY provider_health_select ON provider_health
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- -----------------------------------------------------------------------------
-- 3) storage_retention_policies
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS storage_retention_policies_select ON storage_retention_policies;
DROP POLICY IF EXISTS storage_retention_policies_insert ON storage_retention_policies;
DROP POLICY IF EXISTS storage_retention_policies_update ON storage_retention_policies;

CREATE POLICY storage_retention_policies_select ON storage_retention_policies
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY storage_retention_policies_insert ON storage_retention_policies
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY storage_retention_policies_update ON storage_retention_policies
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- -----------------------------------------------------------------------------
-- 4) monitoring_* tables
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS monitoring_health_checks_select ON monitoring_health_checks;
DROP POLICY IF EXISTS monitoring_health_checks_insert ON monitoring_health_checks;
DROP POLICY IF EXISTS monitoring_alert_rules_select ON monitoring_alert_rules;
DROP POLICY IF EXISTS monitoring_alert_rules_insert ON monitoring_alert_rules;
DROP POLICY IF EXISTS monitoring_alert_rules_update ON monitoring_alert_rules;
DROP POLICY IF EXISTS monitoring_alerts_select ON monitoring_alerts;
DROP POLICY IF EXISTS monitoring_alerts_insert ON monitoring_alerts;
DROP POLICY IF EXISTS monitoring_alerts_update ON monitoring_alerts;

CREATE POLICY monitoring_health_checks_select ON monitoring_health_checks
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY monitoring_health_checks_insert ON monitoring_health_checks
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY monitoring_alert_rules_select ON monitoring_alert_rules
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY monitoring_alert_rules_insert ON monitoring_alert_rules
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY monitoring_alert_rules_update ON monitoring_alert_rules
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY monitoring_alerts_select ON monitoring_alerts
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY monitoring_alerts_insert ON monitoring_alerts
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY monitoring_alerts_update ON monitoring_alerts
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- -----------------------------------------------------------------------------
-- 5) admin_audit_logs
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Admins can read all admin audit logs" ON admin_audit_logs;
DROP POLICY IF EXISTS "Admins can insert admin audit logs" ON admin_audit_logs;

CREATE POLICY "Admins can read all admin audit logs"
  ON admin_audit_logs FOR SELECT
  USING (public.is_admin());

CREATE POLICY "Admins can insert admin audit logs"
  ON admin_audit_logs FOR INSERT
  WITH CHECK (public.is_admin());
