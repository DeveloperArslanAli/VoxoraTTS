-- =============================================================================
-- Seed Data
-- Sprint: S1.04 — Database Schema v1
-- Description: Initial seed for plans table (Basic + Premium)
-- =============================================================================

-- NOTE: This file is run via `npx supabase db reset` for local development.
-- For cloud, the plans are seeded as part of migration 003_plans.sql.
-- This file serves as documentation and local dev convenience.

INSERT INTO plans (name, slug, price_pkr, monthly_tokens, max_voice_profiles, provider_quality, queue_priority, features)
VALUES
  ('Basic', 'basic', 2000, 10000, 3, 'standard', 'normal', '{"tts": true, "clone": false, "style": false, "video": false}'),
  ('Premium', 'premium', 5600, 30000, 10, 'high', 'priority', '{"tts": true, "clone": true, "style": true, "video": true}')
ON CONFLICT (slug) DO NOTHING;
