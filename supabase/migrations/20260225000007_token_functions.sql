-- =============================================================================
-- Migration 007: Atomic Token Functions
-- Sprint: S1.04 — Database Schema v1
-- Description: Atomic deduct_tokens and refund_tokens with ledger logging
-- =============================================================================

-- =============================================================================
-- deduct_tokens: Atomically deducts tokens from a user's subscription
-- Uses SELECT FOR UPDATE to prevent race conditions
-- =============================================================================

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
  INSERT INTO credit_transactions (user_id, type, amount, balance_after, reference_id, description)
  VALUES (p_user_id, 'deduction', -p_amount, v_new_balance, p_reference_id, COALESCE(p_description, 'Token deduction'));

  RETURN QUERY SELECT TRUE, v_new_balance, 'Tokens deducted successfully'::TEXT;
END;
$$;

-- =============================================================================
-- refund_tokens: Atomically refunds tokens to a user's subscription
-- =============================================================================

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
  INSERT INTO credit_transactions (user_id, type, amount, balance_after, reference_id, description)
  VALUES (p_user_id, 'refund', p_amount, v_new_balance, p_reference_id, p_description);

  RETURN QUERY SELECT TRUE, v_new_balance;
END;
$$;

-- =============================================================================
-- reset_monthly_tokens: Resets tokens for all active subscriptions on their
-- billing cycle day. Called by cron (Vercel Cron → API route).
-- =============================================================================

CREATE OR REPLACE FUNCTION reset_monthly_tokens()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Reset token balance and usage for subscriptions whose billing day matches today
  UPDATE subscriptions s
  SET token_balance = p.monthly_tokens,
      tokens_used = 0,
      updated_at = NOW()
  FROM plans p
  WHERE s.plan_id = p.id
    AND s.status = 'active'
    AND s.billing_cycle_day = EXTRACT(DAY FROM NOW());

  -- Log all resets in the ledger
  INSERT INTO credit_transactions (user_id, type, amount, balance_after, description)
  SELECT s.user_id, 'monthly_reset', p.monthly_tokens, p.monthly_tokens,
         'Monthly token reset for ' || p.name || ' plan'
  FROM subscriptions s
  JOIN plans p ON s.plan_id = p.id
  WHERE s.status = 'active'
    AND s.billing_cycle_day = EXTRACT(DAY FROM NOW());
END;
$$;
