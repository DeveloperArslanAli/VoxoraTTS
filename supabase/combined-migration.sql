-- =============================================================================
-- TTS Platform — Combined Database Migration
-- Sprint: S1.04 — Database Schema v1
-- Run this ONCE in Supabase Dashboard → SQL Editor
-- =============================================================================

-- ===================== Migration 001: Enum Types ============================

CREATE TYPE role_enum AS ENUM ('user', 'admin');
CREATE TYPE status_enum AS ENUM ('active', 'disabled');
CREATE TYPE sub_status_enum AS ENUM ('active', 'paused', 'cancelled', 'expired');
CREATE TYPE txn_type_enum AS ENUM ('deduction', 'refund', 'monthly_reset', 'manual_adjustment');
CREATE TYPE voice_status_enum AS ENUM ('processing', 'ready', 'failed');
CREATE TYPE gen_type_enum AS ENUM ('tts', 'clone', 'style', 'video');
CREATE TYPE gen_status_enum AS ENUM ('pending', 'processing', 'completed', 'failed');
CREATE TYPE job_status_enum AS ENUM ('pending', 'processing', 'completed', 'failed');
CREATE TYPE health_status_enum AS ENUM ('healthy', 'degraded', 'unhealthy', 'offline');
CREATE TYPE circuit_enum AS ENUM ('closed', 'open', 'half_open');

-- ===================== Migration 002: Profiles Table ========================

CREATE TABLE profiles (
  id            UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name  VARCHAR(100),
  avatar_url    TEXT,
  role          role_enum   NOT NULL DEFAULT 'user',
  status        status_enum NOT NULL DEFAULT 'active',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_profiles_role ON profiles(role);

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name'),
    COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', NEW.raw_user_meta_data ->> 'picture')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION handle_new_user();

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own profile"
  ON profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Admins can read all profiles"
  ON profiles FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

CREATE POLICY "Users can update own profile"
  ON profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Admins can update all profiles"
  ON profiles FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

-- ===================== Migration 003: Plans Table ===========================

CREATE TABLE plans (
  id                  UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  name                VARCHAR(50)   NOT NULL,
  slug                VARCHAR(30)   NOT NULL UNIQUE,
  price_pkr           INTEGER       NOT NULL,
  monthly_tokens      INTEGER       NOT NULL,
  max_voice_profiles  INTEGER       NOT NULL,
  provider_quality    VARCHAR(20)   NOT NULL DEFAULT 'standard',
  queue_priority      VARCHAR(20)   NOT NULL DEFAULT 'normal',
  features            JSONB         NOT NULL DEFAULT '{}',
  is_active           BOOLEAN       NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_plans_updated_at
  BEFORE UPDATE ON plans
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read active plans"
  ON plans FOR SELECT
  TO authenticated
  USING (is_active = TRUE);

CREATE POLICY "Admins can read all plans"
  ON plans FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

CREATE POLICY "Admins can insert plans"
  ON plans FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

CREATE POLICY "Admins can update plans"
  ON plans FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

INSERT INTO plans (name, slug, price_pkr, monthly_tokens, max_voice_profiles, provider_quality, queue_priority, features)
VALUES
  ('Basic', 'basic', 2000, 10000, 3, 'standard', 'normal', '{"tts": true, "clone": false, "style": false, "video": false}'),
  ('Premium', 'premium', 5600, 30000, 10, 'high', 'priority', '{"tts": true, "clone": true, "style": true, "video": true}');

-- ===================== Migration 004: Subscriptions Table ===================

CREATE TABLE subscriptions (
  id                UUID              PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID              NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  plan_id           UUID              NOT NULL REFERENCES plans(id),
  token_balance     INTEGER           NOT NULL DEFAULT 0,
  tokens_used       INTEGER           NOT NULL DEFAULT 0,
  billing_cycle_day INTEGER           NOT NULL CHECK (billing_cycle_day BETWEEN 1 AND 28),
  status            sub_status_enum   NOT NULL DEFAULT 'active',
  started_at        TIMESTAMPTZ       NOT NULL DEFAULT NOW(),
  expires_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ       NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ       NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_subscriptions_user_id ON subscriptions(user_id);
CREATE INDEX idx_subscriptions_plan_id ON subscriptions(plan_id);
CREATE INDEX idx_subscriptions_status  ON subscriptions(status);

CREATE TRIGGER trg_subscriptions_updated_at
  BEFORE UPDATE ON subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own subscription"
  ON subscriptions FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Admins can read all subscriptions"
  ON subscriptions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

CREATE POLICY "Admins can update all subscriptions"
  ON subscriptions FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

CREATE POLICY "Admins can insert subscriptions"
  ON subscriptions FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

-- ===================== Migration 005: Credit Transactions ===================

CREATE TABLE credit_transactions (
  id              UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID            NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  type            txn_type_enum   NOT NULL,
  amount          INTEGER         NOT NULL,
  balance_after   INTEGER         NOT NULL,
  reference_id    UUID,
  description     TEXT,
  created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_credit_transactions_user_id    ON credit_transactions(user_id, created_at DESC);
CREATE INDEX idx_credit_transactions_reference  ON credit_transactions(reference_id) WHERE reference_id IS NOT NULL;
CREATE INDEX idx_credit_transactions_type       ON credit_transactions(type);

ALTER TABLE credit_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own transactions"
  ON credit_transactions FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Admins can read all transactions"
  ON credit_transactions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

-- ===================== Migration 006: Usage Logs ============================

CREATE TABLE usage_logs (
  id                UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID            NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  type              gen_type_enum   NOT NULL,
  tokens_consumed   INTEGER         NOT NULL DEFAULT 0,
  provider_used     VARCHAR(50),
  latency_ms        INTEGER,
  status            gen_status_enum NOT NULL DEFAULT 'pending',
  input_chars       INTEGER         NOT NULL DEFAULT 0,
  output_format     VARCHAR(10),
  voice_profile_id  UUID,
  style_preset      VARCHAR(50),
  style_params      JSONB,
  error_message     TEXT,
  metadata          JSONB           DEFAULT '{}',
  created_at        TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_usage_logs_user_id    ON usage_logs(user_id, created_at DESC);
CREATE INDEX idx_usage_logs_type       ON usage_logs(type);
CREATE INDEX idx_usage_logs_status     ON usage_logs(status);
CREATE INDEX idx_usage_logs_created_at ON usage_logs(created_at DESC);

ALTER TABLE usage_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own usage logs"
  ON usage_logs FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Admins can read all usage logs"
  ON usage_logs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

-- ===================== Migration 007: Token Functions =======================

CREATE OR REPLACE FUNCTION deduct_tokens(
  p_user_id UUID,
  p_amount INTEGER,
  p_reference_id UUID DEFAULT NULL,
  p_description TEXT DEFAULT NULL
)
RETURNS TABLE(success BOOLEAN, new_balance INTEGER, message TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_balance INTEGER;
  v_new_balance INTEGER;
BEGIN
  SELECT token_balance INTO v_current_balance
  FROM subscriptions
  WHERE user_id = p_user_id AND status = 'active'
  FOR UPDATE;

  IF v_current_balance IS NULL THEN
    RETURN QUERY SELECT FALSE, 0, 'No active subscription found'::TEXT;
    RETURN;
  END IF;

  IF v_current_balance < p_amount THEN
    RETURN QUERY SELECT FALSE, v_current_balance,
      FORMAT('Insufficient token balance: %s available, %s required', v_current_balance, p_amount)::TEXT;
    RETURN;
  END IF;

  v_new_balance := v_current_balance - p_amount;

  UPDATE subscriptions
  SET token_balance = v_new_balance,
      tokens_used = tokens_used + p_amount,
      updated_at = NOW()
  WHERE user_id = p_user_id AND status = 'active';

  INSERT INTO credit_transactions (user_id, type, amount, balance_after, reference_id, description)
  VALUES (p_user_id, 'deduction', -p_amount, v_new_balance, p_reference_id, COALESCE(p_description, 'Token deduction'));

  RETURN QUERY SELECT TRUE, v_new_balance, 'Tokens deducted successfully'::TEXT;
END;
$$;

CREATE OR REPLACE FUNCTION refund_tokens(
  p_user_id UUID,
  p_amount INTEGER,
  p_reference_id UUID DEFAULT NULL,
  p_description TEXT DEFAULT 'Generation failed — tokens refunded'
)
RETURNS TABLE(success BOOLEAN, new_balance INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_balance INTEGER;
BEGIN
  UPDATE subscriptions
  SET token_balance = token_balance + p_amount,
      tokens_used = GREATEST(tokens_used - p_amount, 0),
      updated_at = NOW()
  WHERE user_id = p_user_id AND status = 'active'
  RETURNING token_balance INTO v_new_balance;

  IF v_new_balance IS NULL THEN
    RETURN QUERY SELECT FALSE, 0;
    RETURN;
  END IF;

  INSERT INTO credit_transactions (user_id, type, amount, balance_after, reference_id, description)
  VALUES (p_user_id, 'refund', p_amount, v_new_balance, p_reference_id, p_description);

  RETURN QUERY SELECT TRUE, v_new_balance;
END;
$$;

CREATE OR REPLACE FUNCTION reset_monthly_tokens()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE subscriptions s
  SET token_balance = p.monthly_tokens,
      tokens_used = 0,
      updated_at = NOW()
  FROM plans p
  WHERE s.plan_id = p.id
    AND s.status = 'active'
    AND s.billing_cycle_day = EXTRACT(DAY FROM NOW());

  INSERT INTO credit_transactions (user_id, type, amount, balance_after, description)
  SELECT s.user_id, 'monthly_reset', p.monthly_tokens, p.monthly_tokens,
         'Monthly token reset for ' || p.name || ' plan'
  FROM subscriptions s
  JOIN plans p ON s.plan_id = p.id
  WHERE s.status = 'active'
    AND s.billing_cycle_day = EXTRACT(DAY FROM NOW());
END;
$$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'audio_files'
  ) THEN
    EXECUTE '
      CREATE OR REPLACE FUNCTION public.get_audio_storage_bytes()
      RETURNS BIGINT
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public
      AS $$
        SELECT COALESCE(SUM(file_size_bytes), 0)::BIGINT
        FROM public.audio_files;
      $$
    ';

    EXECUTE 'REVOKE ALL ON FUNCTION public.get_audio_storage_bytes() FROM PUBLIC';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_audio_storage_bytes() TO service_role';
  END IF;
END;
$$;

-- =============================================================================
-- VERIFICATION: List all created objects
-- =============================================================================

SELECT 'ENUMS' AS category, typname AS name
FROM pg_type
WHERE typname IN ('role_enum','status_enum','sub_status_enum','txn_type_enum','voice_status_enum','gen_type_enum','gen_status_enum','job_status_enum','health_status_enum','circuit_enum')

UNION ALL

SELECT 'TABLES', tablename
FROM pg_tables
WHERE schemaname = 'public' AND tablename IN ('profiles','plans','subscriptions','credit_transactions','usage_logs')

UNION ALL

SELECT 'FUNCTIONS', routine_name
FROM information_schema.routines
WHERE routine_schema = 'public' AND routine_name IN ('deduct_tokens','refund_tokens','reset_monthly_tokens','get_audio_storage_bytes','handle_new_user','update_updated_at_column')

ORDER BY category, name;
