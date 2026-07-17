-- =============================================================================
-- Migration: Fix RLS Infinite Recursion
-- Date: 2026-02-28
-- Description: The admin RLS policies on profiles use a self-referencing
--   subquery (SELECT FROM profiles WHERE role = 'admin'), which causes
--   infinite recursion when PostgreSQL evaluates all policies. This also
--   cascades to other tables whose admin policies query profiles.
--
--   Fix: Create a SECURITY DEFINER function is_admin() that reads the
--   profiles table without going through RLS, then replace all admin
--   policy subqueries with is_admin().
-- =============================================================================

-- 1. Create SECURITY DEFINER function to check admin role (bypasses RLS)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- =============================================================================
-- 2. Fix profiles table policies (self-referencing → infinite recursion)
-- =============================================================================

DROP POLICY IF EXISTS "Admins can read all profiles" ON profiles;
CREATE POLICY "Admins can read all profiles"
  ON profiles FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can update all profiles" ON profiles;
CREATE POLICY "Admins can update all profiles"
  ON profiles FOR UPDATE
  USING (public.is_admin());

-- =============================================================================
-- 3. Fix plans table policies
-- =============================================================================

DROP POLICY IF EXISTS "Admins can read all plans" ON plans;
CREATE POLICY "Admins can read all plans"
  ON plans FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can insert plans" ON plans;
CREATE POLICY "Admins can insert plans"
  ON plans FOR INSERT
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can update plans" ON plans;
CREATE POLICY "Admins can update plans"
  ON plans FOR UPDATE
  USING (public.is_admin());

-- =============================================================================
-- 4. Fix subscriptions table policies
-- =============================================================================

DROP POLICY IF EXISTS "Admins can read all subscriptions" ON subscriptions;
CREATE POLICY "Admins can read all subscriptions"
  ON subscriptions FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can update all subscriptions" ON subscriptions;
CREATE POLICY "Admins can update all subscriptions"
  ON subscriptions FOR UPDATE
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can insert subscriptions" ON subscriptions;
CREATE POLICY "Admins can insert subscriptions"
  ON subscriptions FOR INSERT
  WITH CHECK (public.is_admin());

-- =============================================================================
-- 5. Fix credit_transactions table policies
-- =============================================================================

DROP POLICY IF EXISTS "Admins can read all transactions" ON credit_transactions;
CREATE POLICY "Admins can read all transactions"
  ON credit_transactions FOR SELECT
  USING (public.is_admin());

-- =============================================================================
-- 6. Fix usage_logs table policies
-- =============================================================================

DROP POLICY IF EXISTS "Admins can read all usage logs" ON usage_logs;
CREATE POLICY "Admins can read all usage logs"
  ON usage_logs FOR SELECT
  USING (public.is_admin());
