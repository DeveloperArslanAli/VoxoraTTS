-- =============================================================================
-- Migration 010: Provider Config & Provider Health Tables
-- Sprint: S2.04 — Provider Interface Contract
-- Description: Create provider_config and provider_health tables for TTS
--   provider management, health monitoring, and circuit-breaker state tracking.
-- Uses existing enums: health_status_enum, circuit_enum
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. provider_config — registered TTS providers and their configuration
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS provider_config (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text        NOT NULL,
  slug          text        NOT NULL UNIQUE,
  enabled       boolean     NOT NULL DEFAULT false,
  weight        integer     NOT NULL DEFAULT 100
                            CHECK (weight >= 0 AND weight <= 1000),
  priority      integer     NOT NULL DEFAULT 10
                            CHECK (priority >= 0),
  quality_tier  text        NOT NULL DEFAULT 'standard'
                            CHECK (quality_tier IN ('standard', 'high')),
  cost_per_token numeric(10,4) NOT NULL DEFAULT 1.0
                            CHECK (cost_per_token >= 0),
  api_endpoint  text,
  capabilities  jsonb       NOT NULL DEFAULT '{
    "tts": true,
    "voiceCloning": false,
    "styleSynthesis": false,
    "supportedFormats": ["mp3"],
    "maxCharacters": 5000,
    "estimatedLatencyMs": 1000
  }'::jsonb,
  timeout_ms    integer     NOT NULL DEFAULT 8000
                            CHECK (timeout_ms >= 1000 AND timeout_ms <= 60000),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Index for routing queries (filter enabled → sort priority → weight)
CREATE INDEX IF NOT EXISTS idx_provider_config_routing
  ON provider_config (enabled, priority, weight DESC)
  WHERE enabled = true;

-- Index for slug lookups (already covered by UNIQUE, but explicit)
-- The UNIQUE constraint creates an implicit index.

-- auto-update updated_at
CREATE OR REPLACE FUNCTION update_provider_config_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_provider_config_updated_at
  BEFORE UPDATE ON provider_config
  FOR EACH ROW
  EXECUTE FUNCTION update_provider_config_updated_at();

-- ---------------------------------------------------------------------------
-- 2. provider_health — real-time health state for each provider
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS provider_health (
  id              uuid              PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id     uuid              NOT NULL UNIQUE
                                    REFERENCES provider_config(id) ON DELETE CASCADE,
  status          health_status_enum NOT NULL DEFAULT 'healthy',
  latency_ms      integer,
  success_rate    numeric(5,2)      CHECK (success_rate IS NULL OR (success_rate >= 0 AND success_rate <= 100)),
  failure_count   integer           NOT NULL DEFAULT 0,
  circuit_state   circuit_enum      NOT NULL DEFAULT 'closed',
  last_checked_at timestamptz,
  last_failure_at timestamptz,
  metadata        jsonb,
  created_at      timestamptz       NOT NULL DEFAULT now()
);

-- Index for health-based routing (filter by circuit state)
CREATE INDEX IF NOT EXISTS idx_provider_health_circuit
  ON provider_health (provider_id, circuit_state);

-- ---------------------------------------------------------------------------
-- 3. Row-Level Security (RLS)
-- ---------------------------------------------------------------------------

-- Enable RLS on both tables
ALTER TABLE provider_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE provider_health ENABLE ROW LEVEL SECURITY;

-- provider_config: read by authenticated users, write by admins only
CREATE POLICY provider_config_select ON provider_config
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY provider_config_insert ON provider_config
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY provider_config_update ON provider_config
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE POLICY provider_config_delete ON provider_config
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

-- provider_health: read by authenticated users, write by service role only
-- (health updates come from server-side cron / orchestrator, not from users)
CREATE POLICY provider_health_select ON provider_health
  FOR SELECT TO authenticated
  USING (true);

-- Service-role bypasses RLS, so no INSERT/UPDATE/DELETE policies needed
-- for provider_health writes.

-- ---------------------------------------------------------------------------
-- 4. Seed: Mock provider for development/testing
-- ---------------------------------------------------------------------------
INSERT INTO provider_config (name, slug, enabled, weight, priority, quality_tier, cost_per_token, capabilities, timeout_ms)
VALUES (
  'Mock TTS Provider',
  'mock',
  true,
  100,
  10,
  'standard',
  1.0,
  '{
    "tts": true,
    "voiceCloning": true,
    "styleSynthesis": true,
    "supportedFormats": ["mp3", "wav"],
    "maxCharacters": 5000,
    "estimatedLatencyMs": 200
  }'::jsonb,
  8000
)
ON CONFLICT (slug) DO NOTHING;

-- Seed health record for mock provider
INSERT INTO provider_health (provider_id, status, circuit_state, last_checked_at)
SELECT id, 'healthy', 'closed', now()
FROM provider_config
WHERE slug = 'mock'
ON CONFLICT (provider_id) DO NOTHING;
