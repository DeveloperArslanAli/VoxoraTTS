-- =============================================================================
-- Migration: Fix provider_config RLS Infinite Recursion
-- Date: 2026-02-28
-- Description: The admin RLS policies on provider_config use a direct
--   subquery (SELECT FROM profiles WHERE role = 'admin'), which causes
--   infinite recursion when PostgreSQL evaluates profiles' own RLS
--   policies. Replace with the is_admin() SECURITY DEFINER function
--   created in 20260228000001_fix_rls_recursion.sql.
--
-- Sprint: S2.11 — Phase 2 Integration & QA (Bug Fix)
-- =============================================================================

-- 1. Drop existing admin policies that cause recursion
DROP POLICY IF EXISTS provider_config_insert ON provider_config;
DROP POLICY IF EXISTS provider_config_update ON provider_config;
DROP POLICY IF EXISTS provider_config_delete ON provider_config;

-- 2. Recreate using is_admin() (SECURITY DEFINER — bypasses RLS)
CREATE POLICY provider_config_insert ON provider_config
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY provider_config_update ON provider_config
  FOR UPDATE TO authenticated
  USING (public.is_admin());

CREATE POLICY provider_config_delete ON provider_config
  FOR DELETE TO authenticated
  USING (public.is_admin());
