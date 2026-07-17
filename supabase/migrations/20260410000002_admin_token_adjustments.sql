-- =============================================================================
-- Migration: admin_token_adjustments
-- Sprint: S5.02 — User Management hardening
-- Purpose:
--   1) Extend admin audit actions for token adjustments.
--   2) Add atomic admin_adjust_tokens() function with idempotency support.
-- =============================================================================

ALTER TABLE admin_audit_logs DROP CONSTRAINT IF EXISTS admin_audit_logs_action_check;

ALTER TABLE admin_audit_logs
ADD CONSTRAINT admin_audit_logs_action_check
CHECK (
  action IN (
    'role_changed',
    'status_changed',
    'provider_config_updated',
    'provider_circuit_config_updated',
    'provider_circuit_override',
    'plan_config_updated',
    'tokens_adjusted'
  )
);

CREATE OR REPLACE FUNCTION admin_adjust_tokens(
  p_admin_user_id UUID,
  p_user_id UUID,
  p_amount INTEGER,
  p_reason TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_reference_id UUID DEFAULT NULL
)
RETURNS TABLE(
  success BOOLEAN,
  new_balance INTEGER,
  applied_amount INTEGER,
  transaction_id UUID,
  message TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_balance INTEGER;
  v_new_balance INTEGER;
  v_transaction_id UUID;
  v_existing_tx_id UUID;
  v_existing_user_id UUID;
  v_existing_amount INTEGER;
  v_existing_balance INTEGER;
  v_is_admin BOOLEAN;
BEGIN
  IF p_amount = 0 THEN
    RETURN QUERY SELECT FALSE, 0, 0, NULL::UUID, 'Amount must be non-zero'::TEXT;
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM profiles
    WHERE id = p_admin_user_id
      AND role = 'admin'
      AND status = 'active'
  )
  INTO v_is_admin;

  IF NOT v_is_admin THEN
    RETURN QUERY SELECT FALSE, 0, 0, NULL::UUID, 'Admin authorization failed'::TEXT;
    RETURN;
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT id, user_id, amount, balance_after
    INTO v_existing_tx_id, v_existing_user_id, v_existing_amount, v_existing_balance
    FROM credit_transactions
    WHERE idempotency_key = p_idempotency_key
    ORDER BY created_at DESC
    LIMIT 1;

    IF v_existing_tx_id IS NOT NULL THEN
      IF v_existing_user_id <> p_user_id THEN
        RETURN QUERY
        SELECT FALSE, 0, 0, NULL::UUID, 'Idempotency key already used for another user'::TEXT;
        RETURN;
      END IF;

      RETURN QUERY
      SELECT
        TRUE,
        v_existing_balance,
        v_existing_amount,
        v_existing_tx_id,
        'Duplicate request - returning existing result'::TEXT;
      RETURN;
    END IF;
  END IF;

  SELECT token_balance
  INTO v_current_balance
  FROM subscriptions
  WHERE user_id = p_user_id
    AND status = 'active'
  FOR UPDATE;

  IF v_current_balance IS NULL THEN
    RETURN QUERY SELECT FALSE, 0, 0, NULL::UUID, 'No active subscription found'::TEXT;
    RETURN;
  END IF;

  v_new_balance := v_current_balance + p_amount;

  IF v_new_balance < 0 THEN
    RETURN QUERY
    SELECT FALSE, v_current_balance, p_amount, NULL::UUID,
      FORMAT('Insufficient token balance: %s available, %s required', v_current_balance, ABS(p_amount))::TEXT;
    RETURN;
  END IF;

  UPDATE subscriptions
  SET token_balance = v_new_balance,
      updated_at = NOW()
  WHERE user_id = p_user_id
    AND status = 'active';

  INSERT INTO credit_transactions (
    user_id,
    type,
    amount,
    balance_after,
    reference_id,
    description,
    idempotency_key
  )
  VALUES (
    p_user_id,
    'manual_adjustment',
    p_amount,
    v_new_balance,
    p_reference_id,
    COALESCE(
      p_reason,
      CASE
        WHEN p_amount > 0 THEN 'Admin token grant'
        ELSE 'Admin token deduction'
      END
    ),
    p_idempotency_key
  )
  RETURNING id INTO v_transaction_id;

  INSERT INTO admin_audit_logs (
    admin_user_id,
    target_user_id,
    action,
    before_value,
    after_value,
    metadata
  )
  VALUES (
    p_admin_user_id,
    p_user_id,
    'tokens_adjusted',
    v_current_balance::TEXT,
    v_new_balance::TEXT,
    jsonb_build_object(
      'source', 'admin_adjust_tokens',
      'amount', p_amount,
      'reason', p_reason,
      'transaction_id', v_transaction_id,
      'idempotency_key', p_idempotency_key
    )
  );

  RETURN QUERY
  SELECT TRUE, v_new_balance, p_amount, v_transaction_id, 'Tokens adjusted successfully'::TEXT;
END;
$$;
