-- =============================================================================
-- Migration: System Voices Table + Seed Data
-- Sprint: S3.10 — Voice Library
-- Description: Creates the system_voices table with built-in voice catalog
--              and RLS policies for read access by authenticated users.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Create system_voices table
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS system_voices (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name              TEXT NOT NULL,
    provider_name     TEXT NOT NULL,
    provider_voice_id TEXT NOT NULL,
    language          TEXT NOT NULL DEFAULT 'en-US',
    gender            TEXT NOT NULL DEFAULT 'neutral'
                      CHECK (gender IN ('male', 'female', 'neutral')),
    description       TEXT,
    preview_url       TEXT,
    tags              TEXT[] NOT NULL DEFAULT '{}',
    is_active         BOOLEAN NOT NULL DEFAULT true,
    sort_order        INTEGER NOT NULL DEFAULT 0,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_system_voices_active ON system_voices (is_active);
CREATE INDEX IF NOT EXISTS idx_system_voices_gender ON system_voices (gender);
CREATE INDEX IF NOT EXISTS idx_system_voices_sort ON system_voices (sort_order);

-- ---------------------------------------------------------------------------
-- 2. RLS policies — readable by all authenticated users
-- ---------------------------------------------------------------------------

ALTER TABLE system_voices ENABLE ROW LEVEL SECURITY;

CREATE POLICY system_voices_read ON system_voices
    FOR SELECT
    USING (auth.role() = 'authenticated');

-- ---------------------------------------------------------------------------
-- 3. Seed system voices
-- ---------------------------------------------------------------------------

INSERT INTO system_voices (name, provider_name, provider_voice_id, language, gender, description, tags, sort_order)
VALUES
  ('Alex',     'primary',  'alex-en-us',     'en-US', 'male',    'Clear, professional male voice',              ARRAY['professional', 'clear'],     1),
  ('Sarah',    'primary',  'sarah-en-us',    'en-US', 'female',  'Warm, friendly female voice',                 ARRAY['warm', 'friendly'],          2),
  ('James',    'primary',  'james-en-us',    'en-US', 'male',    'Deep, authoritative male voice',              ARRAY['deep', 'authoritative'],     3),
  ('Emma',     'primary',  'emma-en-us',     'en-US', 'female',  'Natural, conversational female voice',        ARRAY['natural', 'conversational'], 4),
  ('River',    'primary',  'river-en-us',    'en-US', 'neutral', 'Calm, soothing neutral voice',                ARRAY['calm', 'soothing'],          5),
  ('Marcus',   'primary',  'marcus-en-us',   'en-US', 'male',    'Energetic, youthful male voice',              ARRAY['energetic', 'youthful'],     6),
  ('Aria',     'primary',  'aria-en-us',     'en-US', 'female',  'Elegant, expressive female voice',            ARRAY['elegant', 'expressive'],     7),
  ('Jordan',   'primary',  'jordan-en-us',   'en-US', 'neutral', 'Balanced, versatile neutral voice',           ARRAY['balanced', 'versatile'],     8),
  ('David',    'primary',  'david-en-us',    'en-US', 'male',    'Smooth, radio-quality male voice',            ARRAY['smooth', 'radio'],           9),
  ('Sophie',   'primary',  'sophie-en-us',   'en-US', 'female',  'Bright, cheerful female voice',               ARRAY['bright', 'cheerful'],       10),
  ('Morgan',   'primary',  'morgan-en-us',   'en-US', 'neutral', 'Professional, modern neutral voice',          ARRAY['professional', 'modern'],   11),
  ('Michael',  'primary',  'michael-en-us',  'en-US', 'male',    'Warm, storytelling male voice',               ARRAY['warm', 'storytelling'],     12);
