-- ============================================================
-- Migration: Media Templates
-- Sprint:    S4.03 — System Media Templates
-- Purpose:   Create media_templates table for pre-built background
--            templates used in video generation
-- ============================================================

-- 1. Template category enum
--    Categories for organizing templates by use case
CREATE TYPE template_category AS ENUM (
  'business',       -- Corporate, professional backgrounds
  'education',      -- Classroom, whiteboard, learning
  'social-media',   -- Story formats, social optimized
  'podcast',        -- Audio/waveform visuals, studio
  'storytelling',   -- Narrative, creative backgrounds
  'news',           -- Broadcast, ticker, journalism
  'abstract',       -- Geometric, particles, artistic
  'nature'          -- Outdoor, landscapes, organic
);

-- 2. Media templates table
--    Stores system-provided background templates for video composition
CREATE TABLE media_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Template metadata
  name TEXT NOT NULL,
  description TEXT,
  category template_category NOT NULL,
  
  -- Storage paths (relative to video bucket)
  storage_path TEXT NOT NULL,        -- Full template file path
  thumbnail_path TEXT NOT NULL,      -- Thumbnail image path
  
  -- Media properties
  media_type media_type NOT NULL DEFAULT 'template',
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  duration_seconds NUMERIC(8,2),     -- NULL for static images
  
  -- Template flags
  is_animated BOOLEAN DEFAULT false, -- Has animation/video
  is_premium BOOLEAN DEFAULT false,  -- Requires premium plan
  
  -- Organization
  tags TEXT[] DEFAULT '{}',          -- Searchable tags
  sort_order INTEGER DEFAULT 0,      -- Display order within category
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Indexes for efficient querying
CREATE INDEX idx_templates_category ON media_templates(category);
CREATE INDEX idx_templates_premium ON media_templates(is_premium);
CREATE INDEX idx_templates_animated ON media_templates(is_animated);
CREATE INDEX idx_templates_sort ON media_templates(category, sort_order);

-- 4. Full-text search on name, description, tags
CREATE INDEX idx_templates_search ON media_templates 
  USING gin(to_tsvector('english', coalesce(name, '') || ' ' || coalesce(description, '') || ' ' || array_to_string(tags, ' ')));

-- 5. Updated at trigger
CREATE TRIGGER update_media_templates_updated_at
  BEFORE UPDATE ON media_templates
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================================
-- Row Level Security
-- ============================================================

ALTER TABLE media_templates ENABLE ROW LEVEL SECURITY;

-- All authenticated users can read templates (system content)
CREATE POLICY "Authenticated users can read templates"
  ON media_templates
  FOR SELECT
  TO authenticated
  USING (true);

-- Only service role can insert/update/delete (admin only)
-- No RLS policy for INSERT/UPDATE/DELETE means only service role can modify

-- ============================================================
-- Comments
-- ============================================================

COMMENT ON TABLE media_templates IS 'System-provided background templates for video composition (S4.03)';
COMMENT ON COLUMN media_templates.storage_path IS 'Path to template file in video bucket (templates/...)';
COMMENT ON COLUMN media_templates.thumbnail_path IS 'Path to thumbnail image in video bucket';
COMMENT ON COLUMN media_templates.is_animated IS 'True if template has animation or is a video loop';
COMMENT ON COLUMN media_templates.is_premium IS 'True if template requires premium subscription';
COMMENT ON COLUMN media_templates.sort_order IS 'Display order within category (lower = first)';
