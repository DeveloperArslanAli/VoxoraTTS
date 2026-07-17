-- =============================================================================
-- Migration 005: Credit Transactions Table
-- Sprint: S1.04 — Database Schema v1
-- Description: Immutable ledger of all token operations
-- =============================================================================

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

-- Indexes for ledger queries
CREATE INDEX idx_credit_transactions_user_id    ON credit_transactions(user_id, created_at DESC);
CREATE INDEX idx_credit_transactions_reference  ON credit_transactions(reference_id) WHERE reference_id IS NOT NULL;
CREATE INDEX idx_credit_transactions_type       ON credit_transactions(type);

-- =============================================================================
-- RLS Policies
-- =============================================================================

ALTER TABLE credit_transactions ENABLE ROW LEVEL SECURITY;

-- Users can read their own transactions
CREATE POLICY "Users can read own transactions"
  ON credit_transactions FOR SELECT
  USING (auth.uid() = user_id);

-- Admins can read all transactions
CREATE POLICY "Admins can read all transactions"
  ON credit_transactions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

-- No direct INSERT from client — only via server-side functions
-- (SECURITY DEFINER functions bypass RLS)
