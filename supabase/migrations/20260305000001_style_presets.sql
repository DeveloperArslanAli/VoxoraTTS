-- =============================================================================
-- Migration: Style Presets Table + Seed Data
-- Sprint: S3.06 — Style Presets System
-- Description: Creates the style_presets table with 6 system presets
--              and RLS policies for access control.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Create style_presets table
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS style_presets (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        TEXT NOT NULL,
    slug        TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    is_system   BOOLEAN NOT NULL DEFAULT true,
    is_premium_only BOOLEAN NOT NULL DEFAULT false,
    user_id     UUID REFERENCES profiles(id) ON DELETE CASCADE,
    parameters  JSONB NOT NULL DEFAULT '{}',
    icon        TEXT NOT NULL DEFAULT 'mic',
    sort_order  INTEGER NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- System presets have no user_id; custom presets must have one
    CONSTRAINT chk_system_or_user CHECK (
        (is_system = true AND user_id IS NULL) OR
        (is_system = false AND user_id IS NOT NULL)
    ),

    -- Unique name per user for custom presets (system presets unique by slug)
    CONSTRAINT uq_user_preset_name UNIQUE (user_id, name)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_style_presets_user_id ON style_presets (user_id);
CREATE INDEX IF NOT EXISTS idx_style_presets_slug ON style_presets (slug);
CREATE INDEX IF NOT EXISTS idx_style_presets_is_system ON style_presets (is_system);

-- ---------------------------------------------------------------------------
-- 2. RLS policies
-- ---------------------------------------------------------------------------

ALTER TABLE style_presets ENABLE ROW LEVEL SECURITY;

-- Everyone can read system presets
CREATE POLICY style_presets_system_read ON style_presets
    FOR SELECT
    USING (is_system = true);

-- Users can read their own custom presets
CREATE POLICY style_presets_user_read ON style_presets
    FOR SELECT
    USING (user_id = auth.uid() AND is_system = false);

-- Users can insert their own custom presets
CREATE POLICY style_presets_user_insert ON style_presets
    FOR INSERT
    WITH CHECK (user_id = auth.uid() AND is_system = false);

-- Users can update their own custom presets
CREATE POLICY style_presets_user_update ON style_presets
    FOR UPDATE
    USING (user_id = auth.uid() AND is_system = false);

-- Users can delete their own custom presets
CREATE POLICY style_presets_user_delete ON style_presets
    FOR DELETE
    USING (user_id = auth.uid() AND is_system = false);

-- ---------------------------------------------------------------------------
-- 3. Seed 6 system style presets
-- ---------------------------------------------------------------------------

INSERT INTO style_presets (name, slug, description, is_system, is_premium_only, parameters, icon, sort_order)
VALUES
  ('Podcast',        'podcast',        'Conversational, warm, natural pacing',            true, false, '{"pitch": 0, "speed": 1.0, "intensity": 60}',   'mic',            1),
  ('Documentary',    'documentary',    'Deep, authoritative, measured delivery',          true, false, '{"pitch": -10, "speed": 0.9, "intensity": 70}',  'film',           2),
  ('Motivational',   'motivational',   'Energetic, emphatic, dynamic range',              true, false, '{"pitch": 10, "speed": 1.1, "intensity": 90}',   'flame',          3),
  ('News',           'news',           'Neutral, clear, professional',                    true, false, '{"pitch": 0, "speed": 1.0, "intensity": 50}',    'newspaper',      4),
  ('Storytelling',   'storytelling',   'Expressive, varied pacing, emotional',            true, false, '{"pitch": 5, "speed": 0.85, "intensity": 80}',   'book-open',      5),
  ('Conversational', 'conversational', 'Casual, relaxed, natural',                        true, false, '{"pitch": 0, "speed": 1.05, "intensity": 40}',   'message-circle', 6)
ON CONFLICT (slug) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. Updated_at trigger
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION update_style_presets_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_style_presets_updated_at
    BEFORE UPDATE ON style_presets
    FOR EACH ROW
    EXECUTE FUNCTION update_style_presets_updated_at();
