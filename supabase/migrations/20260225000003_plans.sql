-- =============================================================================
-- Migration 003: Plans Table
-- Sprint: S1.04 — Database Schema v1
-- Description: Subscription plan definitions with seed data
-- =============================================================================

CREATE TABLE plans (
  id                  UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  name                VARCHAR(50)   NOT NULL,
  slug                VARCHAR(30)   NOT NULL UNIQUE,
  price_pkr           INTEGER       NOT NULL,
  monthly_tokens      INTEGER       NOT NULL,
  max_voice_profiles  INTEGER       NOT NULL,
  provider_quality    VARCHAR(20)   NOT NULL DEFAULT 'standard',
  queue_priority      VARCHAR(20)   NOT NULL DEFAULT 'normal',
  features            JSONB         NOT NULL DEFAULT '{}',
  is_active           BOOLEAN       NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- Auto-update updated_at
CREATE TRIGGER trg_plans_updated_at
  BEFORE UPDATE ON plans
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- =============================================================================
-- RLS Policies
-- =============================================================================

ALTER TABLE plans ENABLE ROW LEVEL SECURITY;

-- All authenticated users can read active plans
CREATE POLICY "Authenticated users can read active plans"
  ON plans FOR SELECT
  TO authenticated
  USING (is_active = TRUE);

-- Admins can read all plans (including inactive)
CREATE POLICY "Admins can read all plans"
  ON plans FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

-- Admins can insert new plans
CREATE POLICY "Admins can insert plans"
  ON plans FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

-- Admins can update plans
CREATE POLICY "Admins can update plans"
  ON plans FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

-- =============================================================================
-- Seed Data
-- =============================================================================

INSERT INTO plans (name, slug, price_pkr, monthly_tokens, max_voice_profiles, provider_quality, queue_priority, features)
VALUES
  ('Basic', 'basic', 2000, 10000, 3, 'standard', 'normal', '{"tts": true, "clone": false, "style": false, "video": false}'),
  ('Premium', 'premium', 5600, 30000, 10, 'high', 'priority', '{"tts": true, "clone": true, "style": true, "video": true}');
