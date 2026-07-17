-- ============================================================
-- Migration: voice_profiles
-- Sprint:    S3.01 — Voice Profile Schema
-- Purpose:   Create voice_profiles table, enums, RLS policies,
--            and plan-limit enforcement function.
-- Requires:  001_enums (voice_status_enum), 003_plans (plans table),
--            004_subscriptions (subscriptions table)
-- ============================================================

-- 1. Add 'pending' to existing voice_status_enum
--    The original migration created ('processing', 'ready', 'failed').
--    Voice profiles start in 'pending' before extraction begins.
ALTER TYPE voice_status_enum ADD VALUE IF NOT EXISTS 'pending' BEFORE 'processing';

-- 2. Create voice_model_type enum (new)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'voice_model_type') THEN
    CREATE TYPE voice_model_type AS ENUM ('cloned', 'system', 'imported');
  END IF;
END$$;

-- 3. Create voice_profiles table
CREATE TABLE IF NOT EXISTS voice_profiles (
  id                      UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                 UUID          NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name                    TEXT          NOT NULL,
  description             TEXT,
  model_type              voice_model_type NOT NULL DEFAULT 'cloned',
  status                  voice_status_enum NOT NULL DEFAULT 'pending',
  sample_storage_path     TEXT,
  sample_duration_seconds NUMERIC(8,2),
  embedding_data          JSONB,
  provider_voice_id       TEXT,
  provider_id             UUID          REFERENCES provider_config(id) ON DELETE SET NULL,
  is_favorite             BOOLEAN       NOT NULL DEFAULT false,
  usage_count             INTEGER       NOT NULL DEFAULT 0,
  last_used_at            TIMESTAMPTZ,
  metadata                JSONB,
  created_at              TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- 4. Indexes for efficient queries
CREATE INDEX IF NOT EXISTS idx_voice_profiles_user
  ON voice_profiles(user_id);

CREATE INDEX IF NOT EXISTS idx_voice_profiles_status
  ON voice_profiles(status);

CREATE INDEX IF NOT EXISTS idx_voice_profiles_user_favorite
  ON voice_profiles(user_id, is_favorite)
  WHERE is_favorite = true;

-- 5. Auto-update updated_at trigger
CREATE OR REPLACE FUNCTION update_voice_profiles_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER voice_profiles_updated_at
  BEFORE UPDATE ON voice_profiles
  FOR EACH ROW
  EXECUTE FUNCTION update_voice_profiles_updated_at();

-- 6. Plan-limit enforcement function
--    Returns TRUE if the user can still create more voice profiles.
--    Falls back to max_allowed = 3 if no active subscription is found.
CREATE OR REPLACE FUNCTION check_voice_profile_limit(p_user_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
  current_count INTEGER;
  max_allowed   INTEGER;
BEGIN
  SELECT COUNT(*) INTO current_count
  FROM voice_profiles
  WHERE user_id = p_user_id;

  SELECT p.max_voice_profiles INTO max_allowed
  FROM subscriptions s
  JOIN plans p ON s.plan_id = p.id
  WHERE s.user_id = p_user_id
    AND s.status = 'active';

  RETURN current_count < COALESCE(max_allowed, 3);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 7. Row-Level Security
ALTER TABLE voice_profiles ENABLE ROW LEVEL SECURITY;

-- Users can view their own voice profiles
CREATE POLICY "Users can view own voice profiles"
  ON voice_profiles FOR SELECT
  USING (auth.uid() = user_id);

-- Users can insert voice profiles (subject to plan limit)
CREATE POLICY "Users can create voice profiles"
  ON voice_profiles FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND check_voice_profile_limit(auth.uid())
  );

-- Users can update their own voice profiles (name, description, is_favorite)
CREATE POLICY "Users can update own voice profiles"
  ON voice_profiles FOR UPDATE
  USING (auth.uid() = user_id);

-- Users can delete their own voice profiles
CREATE POLICY "Users can delete own voice profiles"
  ON voice_profiles FOR DELETE
  USING (auth.uid() = user_id);

-- Admins can view all voice profiles
CREATE POLICY "Admins can view all voice profiles"
  ON voice_profiles FOR SELECT
  USING (public.is_admin());

-- Admins can update all voice profiles
CREATE POLICY "Admins can update all voice profiles"
  ON voice_profiles FOR UPDATE
  USING (public.is_admin());

-- Admins can delete all voice profiles
CREATE POLICY "Admins can delete all voice profiles"
  ON voice_profiles FOR DELETE
  USING (public.is_admin());

-- 8. Add FK from tts_jobs.voice_id → voice_profiles.id
--    The tts_jobs migration left this as a bare UUID column.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE constraint_name = 'tts_jobs_voice_id_fkey'
      AND table_name = 'tts_jobs'
  ) THEN
    ALTER TABLE tts_jobs
      ADD CONSTRAINT tts_jobs_voice_id_fkey
      FOREIGN KEY (voice_id) REFERENCES voice_profiles(id) ON DELETE SET NULL;
  END IF;
END$$;
