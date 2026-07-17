-- =============================================================================
-- Migration: Admin Realtime Publication Tables
-- Sprint: S5.11+ hardening
-- Description: Ensure admin RBAC/operations tables publish Postgres changes
--              to Supabase Realtime for live admin dashboard integration.
-- =============================================================================

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'profiles'
    )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
  END IF;

  IF to_regclass('public.subscriptions') IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'subscriptions'
    )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.subscriptions;
  END IF;

  IF to_regclass('public.plans') IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'plans'
    )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.plans;
  END IF;

  IF to_regclass('public.credit_transactions') IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'credit_transactions'
    )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.credit_transactions;
  END IF;

  IF to_regclass('public.usage_logs') IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'usage_logs'
    )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.usage_logs;
  END IF;

  IF to_regclass('public.provider_config') IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'provider_config'
    )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.provider_config;
  END IF;

  IF to_regclass('public.provider_health') IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'provider_health'
    )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.provider_health;
  END IF;

  IF to_regclass('public.provider_health_logs') IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'provider_health_logs'
    )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.provider_health_logs;
  END IF;

  IF to_regclass('public.monitoring_health_checks') IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'monitoring_health_checks'
    )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.monitoring_health_checks;
  END IF;

  IF to_regclass('public.monitoring_alerts') IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'monitoring_alerts'
    )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.monitoring_alerts;
  END IF;

  IF to_regclass('public.monitoring_alert_rules') IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'monitoring_alert_rules'
    )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.monitoring_alert_rules;
  END IF;
END;
$$;
