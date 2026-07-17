-- =============================================================================
-- Migration: monitoring_alerts
-- Sprint: S5.10 — Operational Monitoring
-- Purpose:
--   1) Persist health-check history for monitoring components.
--   2) Persist configurable alert rules.
--   3) Persist alert incidents with acknowledge/resolve lifecycle.
-- =============================================================================

CREATE TABLE IF NOT EXISTS monitoring_health_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  component text NOT NULL CHECK (
    component IN (
      'supabase_database',
      'supabase_auth',
      'supabase_storage',
      'tts_provider_primary',
      'tts_provider_backup',
      'vercel_functions'
    )
  ),
  is_healthy boolean NOT NULL,
  latency_ms integer NULL CHECK (latency_ms IS NULL OR latency_ms >= 0),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  checked_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_monitoring_health_checks_component_checked_at
  ON monitoring_health_checks (component, checked_at DESC);

CREATE INDEX IF NOT EXISTS idx_monitoring_health_checks_checked_at
  ON monitoring_health_checks (checked_at DESC);

CREATE TABLE IF NOT EXISTS monitoring_alert_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  component text NOT NULL CHECK (
    component IN ('database', 'auth', 'storage_any', 'tts_provider', 'api', 'queue')
  ),
  metric text NOT NULL CHECK (metric IN ('latency', 'error_rate', 'storage', 'queue_depth')),
  operator text NOT NULL CHECK (operator IN ('>', '<', '>=')),
  threshold numeric NOT NULL CHECK (threshold >= 0),
  unit text NOT NULL CHECK (unit IN ('ms', '%', 'MB', 'count')),
  severity text NOT NULL CHECK (severity IN ('warning', 'critical')),
  enabled boolean NOT NULL DEFAULT true,
  created_by uuid NULL REFERENCES profiles(id) ON DELETE SET NULL,
  updated_by uuid NULL REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_monitoring_alert_rules_signature
    UNIQUE (component, metric, operator, threshold, severity)
);

CREATE TABLE IF NOT EXISTS monitoring_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id uuid NULL REFERENCES monitoring_alert_rules(id) ON DELETE SET NULL,
  component text NOT NULL,
  metric text NOT NULL CHECK (metric IN ('latency', 'error_rate', 'storage', 'queue_depth')),
  current_value numeric NOT NULL,
  threshold numeric NOT NULL,
  unit text NOT NULL CHECK (unit IN ('ms', '%', 'MB', 'count')),
  severity text NOT NULL CHECK (severity IN ('warning', 'critical')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'acknowledged', 'resolved')),
  message text NOT NULL,
  note text NULL,
  triggered_at timestamptz NOT NULL DEFAULT now(),
  acknowledged_at timestamptz NULL,
  acknowledged_by uuid NULL REFERENCES profiles(id) ON DELETE SET NULL,
  resolved_at timestamptz NULL,
  resolved_by uuid NULL REFERENCES profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_monitoring_alerts_status_triggered_at
  ON monitoring_alerts (status, triggered_at DESC);

CREATE INDEX IF NOT EXISTS idx_monitoring_alerts_component_metric_status
  ON monitoring_alerts (component, metric, status);

CREATE OR REPLACE FUNCTION update_monitoring_alert_rules_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_monitoring_alert_rules_updated_at ON monitoring_alert_rules;

CREATE TRIGGER trg_monitoring_alert_rules_updated_at
  BEFORE UPDATE ON monitoring_alert_rules
  FOR EACH ROW
  EXECUTE FUNCTION update_monitoring_alert_rules_updated_at();

CREATE OR REPLACE FUNCTION update_monitoring_alerts_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_monitoring_alerts_updated_at ON monitoring_alerts;

CREATE TRIGGER trg_monitoring_alerts_updated_at
  BEFORE UPDATE ON monitoring_alerts
  FOR EACH ROW
  EXECUTE FUNCTION update_monitoring_alerts_updated_at();

INSERT INTO monitoring_alert_rules (
  component,
  metric,
  operator,
  threshold,
  unit,
  severity,
  enabled
)
VALUES
  ('tts_provider', 'latency', '>', 5000, 'ms', 'warning', true),
  ('tts_provider', 'error_rate', '>', 10, '%', 'critical', true),
  ('storage_any', 'storage', '>', 80, '%', 'warning', true),
  ('storage_any', 'storage', '>', 95, '%', 'critical', true),
  ('database', 'latency', '>', 2000, 'ms', 'warning', true)
ON CONFLICT ON CONSTRAINT uq_monitoring_alert_rules_signature DO NOTHING;

ALTER TABLE monitoring_health_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE monitoring_alert_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE monitoring_alerts ENABLE ROW LEVEL SECURITY;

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
  USING (
    EXISTS (
      SELECT 1
      FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY monitoring_health_checks_insert ON monitoring_health_checks
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY monitoring_alert_rules_select ON monitoring_alert_rules
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY monitoring_alert_rules_insert ON monitoring_alert_rules
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY monitoring_alert_rules_update ON monitoring_alert_rules
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY monitoring_alerts_select ON monitoring_alerts
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY monitoring_alerts_insert ON monitoring_alerts
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY monitoring_alerts_update ON monitoring_alerts
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );
