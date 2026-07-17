-- ============================================================
-- Migration: media_assets Table
-- Sprint:    S4.01 — Video Schema & Storage
-- Purpose:   Create media_assets table for user uploads and
--            system templates used in video composition
-- Depends:   20260317000001_video_enums.sql
-- ============================================================

-- 1. Create media_assets table
CREATE TABLE media_assets (
  id                  UUID          PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Owner (NULL for system assets)
  user_id             UUID          REFERENCES profiles(id) ON DELETE CASCADE,

  -- Asset metadata
  type                media_type    NOT NULL,
  name                TEXT          NOT NULL,
  description         TEXT,

  -- Storage
  storage_path        TEXT          NOT NULL,       -- Path in Supabase Storage (e.g., media/user123/image.png)
  mime_type           TEXT          NOT NULL,       -- MIME type (image/jpeg, video/mp4, etc.)
  size_bytes          BIGINT        NOT NULL,       -- File size in bytes

  -- Media dimensions
  width               INTEGER,                      -- Width in pixels
  height              INTEGER,                      -- Height in pixels
  duration_seconds    NUMERIC(8,2),                 -- Duration for video assets

  -- Thumbnail
  thumbnail_path      TEXT,                         -- Path to generated thumbnail

  -- System asset flag
  is_system           BOOLEAN       NOT NULL DEFAULT FALSE,  -- True for system templates

  -- Categorization (for system templates)
  category            TEXT,                         -- Category slug (e.g., 'business', 'nature', 'abstract')
  tags                TEXT[],                       -- Tags for searchability

  -- Tracking
  usage_count         INTEGER       NOT NULL DEFAULT 0,      -- Times used in video generation
  created_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- 2. Add FK constraint to video_jobs.media_asset_id
ALTER TABLE video_jobs
  ADD CONSTRAINT video_jobs_media_asset_id_fkey
  FOREIGN KEY (media_asset_id) REFERENCES media_assets(id) ON DELETE SET NULL;

-- 3. Indexes for efficient queries
CREATE INDEX idx_media_assets_user      ON media_assets(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_media_assets_type      ON media_assets(type);
CREATE INDEX idx_media_assets_system    ON media_assets(is_system) WHERE is_system = TRUE;
CREATE INDEX idx_media_assets_category  ON media_assets(category) WHERE category IS NOT NULL;
CREATE INDEX idx_media_assets_tags      ON media_assets USING GIN(tags);

-- Composite index for user's media library
CREATE INDEX idx_media_assets_user_type ON media_assets(user_id, type) WHERE user_id IS NOT NULL;

-- 4. Auto-update updated_at trigger
CREATE OR REPLACE FUNCTION update_media_assets_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER media_assets_updated_at
  BEFORE UPDATE ON media_assets
  FOR EACH ROW
  EXECUTE FUNCTION update_media_assets_updated_at();

-- 5. Row-Level Security
ALTER TABLE media_assets ENABLE ROW LEVEL SECURITY;

-- Users can view their own assets
CREATE POLICY "Users can view own media assets"
  ON media_assets FOR SELECT
  USING (auth.uid() = user_id);

-- Users can view system assets (is_system = true)
CREATE POLICY "Users can view system media assets"
  ON media_assets FOR SELECT
  USING (is_system = TRUE);

-- Users can insert their own assets
CREATE POLICY "Users can create own media assets"
  ON media_assets FOR INSERT
  WITH CHECK (auth.uid() = user_id AND is_system = FALSE);

-- Users can update their own assets
CREATE POLICY "Users can update own media assets"
  ON media_assets FOR UPDATE
  USING (auth.uid() = user_id AND is_system = FALSE);

-- Users can delete their own assets
CREATE POLICY "Users can delete own media assets"
  ON media_assets FOR DELETE
  USING (auth.uid() = user_id AND is_system = FALSE);

-- Admins can view all assets
CREATE POLICY "Admins can view all media assets"
  ON media_assets FOR SELECT
  USING (public.is_admin());

-- Admins can manage all assets (including system assets)
CREATE POLICY "Admins can insert all media assets"
  ON media_assets FOR INSERT
  WITH CHECK (public.is_admin());

CREATE POLICY "Admins can update all media assets"
  ON media_assets FOR UPDATE
  USING (public.is_admin());

CREATE POLICY "Admins can delete all media assets"
  ON media_assets FOR DELETE
  USING (public.is_admin());

-- 6. Comments for documentation
COMMENT ON TABLE media_assets IS 'User uploads and system templates for video composition (S4.01)';
COMMENT ON COLUMN media_assets.is_system IS 'True for system-provided templates, false for user uploads';
COMMENT ON COLUMN media_assets.type IS 'Asset type: image, video, or template';
COMMENT ON COLUMN media_assets.storage_path IS 'Path within Supabase Storage bucket';
COMMENT ON COLUMN media_assets.thumbnail_path IS 'Auto-generated thumbnail for preview';
