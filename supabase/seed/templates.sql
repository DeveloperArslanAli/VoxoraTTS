-- ============================================================
-- Seed: Media Templates
-- Sprint:    S4.03 — System Media Templates
-- Purpose:   Seed 20+ pre-built templates across 8 categories
-- ============================================================

-- Note: These templates reference placeholder paths in the video bucket.
-- Actual template files should be uploaded to: video/templates/{category}/{filename}
-- Thumbnails should be uploaded to: video/templates/{category}/thumbnails/{filename}

-- ============================================================
-- Business Templates (4)
-- ============================================================

INSERT INTO media_templates (name, description, category, storage_path, thumbnail_path, width, height, is_animated, is_premium, tags, sort_order) VALUES
(
  'Corporate Blue Gradient',
  'Professional blue gradient background, perfect for business presentations and corporate videos',
  'business',
  'templates/business/corporate-blue-gradient.png',
  'templates/business/thumbnails/corporate-blue-gradient.png',
  1920, 1080,
  false, false,
  ARRAY['gradient', 'blue', 'corporate', 'professional'],
  1
),
(
  'Executive Dark',
  'Elegant dark background with subtle texture for executive communications',
  'business',
  'templates/business/executive-dark.png',
  'templates/business/thumbnails/executive-dark.png',
  1920, 1080,
  false, false,
  ARRAY['dark', 'elegant', 'executive', 'minimal'],
  2
),
(
  'Modern Office',
  'Animated office environment with subtle motion, ideal for company updates',
  'business',
  'templates/business/modern-office.mp4',
  'templates/business/thumbnails/modern-office.png',
  1920, 1080,
  true, true,
  ARRAY['office', 'animated', 'modern', 'workspace'],
  3
),
(
  'Data Analytics',
  'Dynamic chart and graph visualization background',
  'business',
  'templates/business/data-analytics.mp4',
  'templates/business/thumbnails/data-analytics.png',
  1920, 1080,
  true, true,
  ARRAY['data', 'charts', 'analytics', 'animated'],
  4
);

-- ============================================================
-- Education Templates (3)
-- ============================================================

INSERT INTO media_templates (name, description, category, storage_path, thumbnail_path, width, height, is_animated, is_premium, tags, sort_order) VALUES
(
  'Chalkboard Classic',
  'Traditional green chalkboard background with chalk texture',
  'education',
  'templates/education/chalkboard-classic.png',
  'templates/education/thumbnails/chalkboard-classic.png',
  1920, 1080,
  false, false,
  ARRAY['chalkboard', 'school', 'classic', 'teaching'],
  1
),
(
  'Whiteboard Clean',
  'Clean whiteboard background perfect for tutorials and explanations',
  'education',
  'templates/education/whiteboard-clean.png',
  'templates/education/thumbnails/whiteboard-clean.png',
  1920, 1080,
  false, false,
  ARRAY['whiteboard', 'clean', 'tutorial', 'minimal'],
  2
),
(
  'Digital Classroom',
  'Modern digital classroom environment with animated elements',
  'education',
  'templates/education/digital-classroom.mp4',
  'templates/education/thumbnails/digital-classroom.png',
  1920, 1080,
  true, true,
  ARRAY['classroom', 'digital', 'animated', 'modern'],
  3
);

-- ============================================================
-- Social Media Templates (3)
-- ============================================================

INSERT INTO media_templates (name, description, category, storage_path, thumbnail_path, width, height, is_animated, is_premium, tags, sort_order) VALUES
(
  'Story Gradient',
  'Vibrant gradient optimized for vertical story format (9:16)',
  'social-media',
  'templates/social-media/story-gradient.png',
  'templates/social-media/thumbnails/story-gradient.png',
  1080, 1920,
  false, false,
  ARRAY['story', 'vertical', 'gradient', 'vibrant'],
  1
),
(
  'Square Minimal',
  'Clean minimal background for square social posts (1:1)',
  'social-media',
  'templates/social-media/square-minimal.png',
  'templates/social-media/thumbnails/square-minimal.png',
  1080, 1080,
  false, false,
  ARRAY['square', 'minimal', 'clean', 'instagram'],
  2
),
(
  'Neon Glow',
  'Animated neon glow effects for eye-catching social content',
  'social-media',
  'templates/social-media/neon-glow.mp4',
  'templates/social-media/thumbnails/neon-glow.png',
  1920, 1080,
  true, true,
  ARRAY['neon', 'glow', 'animated', 'trendy'],
  3
);

-- ============================================================
-- Podcast Templates (3)
-- ============================================================

INSERT INTO media_templates (name, description, category, storage_path, thumbnail_path, width, height, is_animated, is_premium, tags, sort_order) VALUES
(
  'Audio Waveform',
  'Dynamic audio waveform visualization that reacts to sound',
  'podcast',
  'templates/podcast/audio-waveform.mp4',
  'templates/podcast/thumbnails/audio-waveform.png',
  1920, 1080,
  true, false,
  ARRAY['waveform', 'audio', 'visualization', 'dynamic'],
  1
),
(
  'Studio Microphone',
  'Professional podcast studio setup with microphone iconography',
  'podcast',
  'templates/podcast/studio-microphone.png',
  'templates/podcast/thumbnails/studio-microphone.png',
  1920, 1080,
  false, false,
  ARRAY['studio', 'microphone', 'podcast', 'professional'],
  2
),
(
  'Sound Studio',
  'Animated recording studio environment with equalizer effects',
  'podcast',
  'templates/podcast/sound-studio.mp4',
  'templates/podcast/thumbnails/sound-studio.png',
  1920, 1080,
  true, true,
  ARRAY['studio', 'animated', 'equalizer', 'recording'],
  3
);

-- ============================================================
-- Storytelling Templates (3)
-- ============================================================

INSERT INTO media_templates (name, description, category, storage_path, thumbnail_path, width, height, is_animated, is_premium, tags, sort_order) VALUES
(
  'Book Pages',
  'Vintage book pages with elegant typography styling',
  'storytelling',
  'templates/storytelling/book-pages.png',
  'templates/storytelling/thumbnails/book-pages.png',
  1920, 1080,
  false, false,
  ARRAY['book', 'vintage', 'pages', 'literary'],
  1
),
(
  'Campfire Night',
  'Cozy campfire scene with flickering flames animation',
  'storytelling',
  'templates/storytelling/campfire-night.mp4',
  'templates/storytelling/thumbnails/campfire-night.png',
  1920, 1080,
  true, false,
  ARRAY['campfire', 'night', 'cozy', 'animated'],
  2
),
(
  'Starry Night Sky',
  'Dreamy starry night with twinkling stars animation',
  'storytelling',
  'templates/storytelling/starry-night.mp4',
  'templates/storytelling/thumbnails/starry-night.png',
  1920, 1080,
  true, true,
  ARRAY['stars', 'night', 'dreamy', 'animated'],
  3
);

-- ============================================================
-- News Templates (2)
-- ============================================================

INSERT INTO media_templates (name, description, category, storage_path, thumbnail_path, width, height, is_animated, is_premium, tags, sort_order) VALUES
(
  'Breaking News',
  'Professional news broadcast style with ticker animation',
  'news',
  'templates/news/breaking-news.mp4',
  'templates/news/thumbnails/breaking-news.png',
  1920, 1080,
  true, false,
  ARRAY['news', 'breaking', 'broadcast', 'ticker'],
  1
),
(
  'News Desk',
  'Clean news desk background for anchor-style presentations',
  'news',
  'templates/news/news-desk.png',
  'templates/news/thumbnails/news-desk.png',
  1920, 1080,
  false, false,
  ARRAY['desk', 'anchor', 'professional', 'broadcast'],
  2
);

-- ============================================================
-- Abstract Templates (2)
-- ============================================================

INSERT INTO media_templates (name, description, category, storage_path, thumbnail_path, width, height, is_animated, is_premium, tags, sort_order) VALUES
(
  'Particle Flow',
  'Mesmerizing particle system with flowing motion',
  'abstract',
  'templates/abstract/particle-flow.mp4',
  'templates/abstract/thumbnails/particle-flow.png',
  1920, 1080,
  true, true,
  ARRAY['particles', 'flow', 'animated', 'mesmerizing'],
  1
),
(
  'Geometric Patterns',
  'Modern geometric pattern with subtle animation',
  'abstract',
  'templates/abstract/geometric-patterns.mp4',
  'templates/abstract/thumbnails/geometric-patterns.png',
  1920, 1080,
  true, false,
  ARRAY['geometric', 'patterns', 'modern', 'animated'],
  2
);

-- ============================================================
-- Nature Templates (2)
-- ============================================================

INSERT INTO media_templates (name, description, category, storage_path, thumbnail_path, width, height, is_animated, is_premium, tags, sort_order) VALUES
(
  'Forest Canopy',
  'Serene forest canopy with gentle sunlight filtering through',
  'nature',
  'templates/nature/forest-canopy.png',
  'templates/nature/thumbnails/forest-canopy.png',
  1920, 1080,
  false, false,
  ARRAY['forest', 'nature', 'serene', 'green'],
  1
),
(
  'Ocean Waves',
  'Calming ocean waves with gentle motion loop',
  'nature',
  'templates/nature/ocean-waves.mp4',
  'templates/nature/thumbnails/ocean-waves.png',
  1920, 1080,
  true, true,
  ARRAY['ocean', 'waves', 'calming', 'animated'],
  2
);

-- ============================================================
-- Summary: 22 templates total
-- Free: 12 templates
-- Premium: 10 templates
-- Static: 10 templates
-- Animated: 12 templates
-- ============================================================
