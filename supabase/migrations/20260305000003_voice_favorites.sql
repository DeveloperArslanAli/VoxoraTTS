-- =============================================================================
-- Migration: Voice Favorites Table
-- Sprint: S3.10 — Voice Library
-- Description: Creates the voice_favorites table for users to star/unstar
--              both system and cloned voices.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Create voice_favorites table
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS voice_favorites (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    voice_type TEXT NOT NULL CHECK (voice_type IN ('system', 'cloned')),
    voice_id   UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- Each user can favorite a voice only once
    CONSTRAINT uq_user_voice_favorite UNIQUE (user_id, voice_type, voice_id)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_voice_favorites_user ON voice_favorites (user_id);
CREATE INDEX IF NOT EXISTS idx_voice_favorites_voice ON voice_favorites (voice_type, voice_id);

-- ---------------------------------------------------------------------------
-- 2. RLS policies — users manage their own favorites only
-- ---------------------------------------------------------------------------

ALTER TABLE voice_favorites ENABLE ROW LEVEL SECURITY;

CREATE POLICY voice_favorites_select ON voice_favorites
    FOR SELECT
    USING (user_id = auth.uid());

CREATE POLICY voice_favorites_insert ON voice_favorites
    FOR INSERT
    WITH CHECK (user_id = auth.uid());

CREATE POLICY voice_favorites_delete ON voice_favorites
    FOR DELETE
    USING (user_id = auth.uid());
