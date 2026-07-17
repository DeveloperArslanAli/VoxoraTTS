-- =============================================================================
-- Migration: storage_retention_policies
-- Sprint: S5.09 — Storage Management
-- Purpose:
--   1) Persist editable retention rules for admin storage management.
--   2) Seed defaults for audio, voices, and tmp buckets.
-- =============================================================================

CREATE TABLE IF NOT EXISTS storage_retention_policies (
  bucket text PRIMARY KEY CHECK (bucket IN ('audio', 'voices', 'tmp')),
  max_age_days integer NOT NULL CHECK (max_age_days >= 0 AND max_age_days <= 3650),
  max_size_mb integer NOT NULL CHECK (max_size_mb > 0 AND max_size_mb <= 5000),
  auto_cleanup boolean NOT NULL DEFAULT false,
  cleanup_schedule text NOT NULL CHECK (cleanup_schedule IN ('hourly', 'daily', 'weekly', 'manual')),
  protect_premium boolean NOT NULL DEFAULT false,
  updated_by uuid NULL REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION update_storage_retention_policies_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_storage_retention_policies_updated_at ON storage_retention_policies;

CREATE TRIGGER trg_storage_retention_policies_updated_at
  BEFORE UPDATE ON storage_retention_policies
  FOR EACH ROW
  EXECUTE FUNCTION update_storage_retention_policies_updated_at();

INSERT INTO storage_retention_policies (
  bucket,
  max_age_days,
  max_size_mb,
  auto_cleanup,
  cleanup_schedule,
  protect_premium
)
VALUES
  ('audio', 30, 400, true, 'daily', true),
  ('voices', 0, 150, false, 'manual', false),
  ('tmp', 1, 100, true, 'hourly', false)
ON CONFLICT (bucket) DO NOTHING;

ALTER TABLE storage_retention_policies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS storage_retention_policies_select ON storage_retention_policies;
DROP POLICY IF EXISTS storage_retention_policies_insert ON storage_retention_policies;
DROP POLICY IF EXISTS storage_retention_policies_update ON storage_retention_policies;

CREATE POLICY storage_retention_policies_select ON storage_retention_policies
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY storage_retention_policies_insert ON storage_retention_policies
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY storage_retention_policies_update ON storage_retention_policies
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
