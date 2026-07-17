-- ============================================================
-- Migration: Video Enums
-- Sprint:    S4.01 — Video Schema & Storage
-- Purpose:   Create video-specific enum types for the video
--            generation pipeline
-- ============================================================

-- 1. Video job status enum (extends base job_status with additional states)
--    States: pending -> processing -> rendering -> complete -> failed/cancelled
CREATE TYPE video_job_status AS ENUM (
  'pending',      -- Job created, waiting to be picked up
  'processing',   -- Job being processed (extracting audio, preparing media)
  'rendering',    -- Video composition in progress (FFmpeg/cloud rendering)
  'complete',     -- Job finished successfully
  'failed',       -- Job failed with error
  'cancelled'     -- Job cancelled by user
);

-- 2. Video resolution enum
--    Supported output resolutions for video generation
CREATE TYPE video_resolution AS ENUM (
  '720p',         -- 1280x720 (HD) - default, lower cost
  '1080p'         -- 1920x1080 (Full HD) - premium
);

-- 3. Media type enum
--    Types of media assets that can be used in video composition
CREATE TYPE media_type AS ENUM (
  'image',        -- Static image (JPEG, PNG, WebP)
  'video',        -- Video clip (MP4, WebM)
  'template'      -- Pre-built template with placeholders
);

-- 4. Text position enum for overlays
CREATE TYPE text_position AS ENUM (
  'top-left',
  'top-center',
  'top-right',
  'center-left',
  'center',
  'center-right',
  'bottom-left',
  'bottom-center',
  'bottom-right'
);
