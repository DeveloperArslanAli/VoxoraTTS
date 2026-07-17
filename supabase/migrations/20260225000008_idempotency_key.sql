-- =============================================================================
-- Migration 008: Idempotency Key Support
-- Sprint: S2.02 — Token Engine
-- Description: Adds idempotency_key column to credit_transactions and
--              updates deduct_tokens / refund_tokens to support idempotent calls.
-- =============================================================================

-- 1. Add idempotency_key column with UNIQUE constraint
ALTER TABLE credit_transactions
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE;

-- Index for fast idempotency look-ups
CREATE INDEX IF NOT EXISTS idx_credit_transactions_idempotency
  ON credit_transactions(idempotency_key) WHERE idempotency_key IS NOT NULL;

-- =============================================================================
-- 2. Update deduct_tokens to accept optional idempotency key.
--    If a transaction with the same key already exists, return the existing
--    result without performing another deduction (prevents double-charging).
-- =============================================================================

CREATE OR REPLACE FUNCTION deduct_tokens(
  p_user_id UUID,
  p_amount INTEGER,
  p_reference_id UUID DEFAULT NULL,
  p_description TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS TABLE(success BOOLEAN, new_balance INTEGER, message TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_balance INTEGER;
  v_new_balance INTEGER;
  v_existing_balance INTEGER;
BEGIN
  -- Idempotency check: if key provided and already exists, return existing result
  IF p_idempotency_key IS NOT NULL THEN
    SELECT ct.balance_after INTO v_existing_balance
    FROM credit_transactions ct
    WHERE ct.idempotency_key = p_idempotency_key
    LIMIT 1;

    IF FOUND THEN
      RETURN QUERY SELECT TRUE, v_existing_balance,
        'Duplicate request — original transaction returned'::TEXT;
      RETURN;
    END IF;
  END IF;

  -- Lock the subscription row for atomic update
  SELECT token_balance INTO v_current_balance
  FROM subscriptions
  WHERE user_id = p_user_id AND status = 'active'
  FOR UPDATE;

  -- No active subscription found
  IF v_current_balance IS NULL THEN
    RETURN QUERY SELECT FALSE, 0, 'No active subscription found'::TEXT;
    RETURN;
  END IF;

  -- Insufficient balance
  IF v_current_balance < p_amount THEN
    RETURN QUERY SELECT FALSE, v_current_balance,
      FORMAT('Insufficient token balance: %s available, %s required', v_current_balance, p_amount)::TEXT;
    RETURN;
  END IF;

  v_new_balance := v_current_balance - p_amount;

  -- Deduct tokens
  UPDATE subscriptions
  SET token_balance = v_new_balance,
      tokens_used = tokens_used + p_amount,
      updated_at = NOW()
  WHERE user_id = p_user_id AND status = 'active';

  -- Log the transaction in the immutable ledger
  INSERT INTO credit_transactions (user_id, type, amount, balance_after, reference_id, description, idempotency_key)
  VALUES (p_user_id, 'deduction', -p_amount, v_new_balance, p_reference_id, COALESCE(p_description, 'Token deduction'), p_idempotency_key);

  RETURN QUERY SELECT TRUE, v_new_balance, 'Tokens deducted successfully'::TEXT;
END;
$$;

-- =============================================================================
-- 3. Update refund_tokens to accept optional idempotency key.
-- =============================================================================

CREATE OR REPLACE FUNCTION refund_tokens(
  p_user_id UUID,
  p_amount INTEGER,
  p_reference_id UUID DEFAULT NULL,
  p_description TEXT DEFAULT 'Generation failed — tokens refunded',
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS TABLE(success BOOLEAN, new_balance INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_balance INTEGER;
  v_existing_balance INTEGER;
BEGIN
  -- Idempotency check
  IF p_idempotency_key IS NOT NULL THEN
    SELECT ct.balance_after INTO v_existing_balance
    FROM credit_transactions ct
    WHERE ct.idempotency_key = p_idempotency_key
    LIMIT 1;

    IF FOUND THEN
      RETURN QUERY SELECT TRUE, v_existing_balance;
      RETURN;
    END IF;
  END IF;

  -- Lock and update the subscription row
  UPDATE subscriptions
  SET token_balance = token_balance + p_amount,
      tokens_used = GREATEST(tokens_used - p_amount, 0),
      updated_at = NOW()
  WHERE user_id = p_user_id AND status = 'active'
  RETURNING token_balance INTO v_new_balance;

  -- No active subscription found
  IF v_new_balance IS NULL THEN
    RETURN QUERY SELECT FALSE, 0;
    RETURN;
  END IF;

  -- Log the refund in the immutable ledger
  INSERT INTO credit_transactions (user_id, type, amount, balance_after, reference_id, description, idempotency_key)
  VALUES (p_user_id, 'refund', p_amount, v_new_balance, p_reference_id, p_description, p_idempotency_key);

  RETURN QUERY SELECT TRUE, v_new_balance;
END;
$$;
