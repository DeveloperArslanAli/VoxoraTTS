-- ============================================================
-- Migration: performance_indexes
-- Sprint:    S6.04 - Performance Optimization
-- Purpose:   Add composite indexes for high-frequency dashboard and history
--            query patterns observed in production routes.
-- ============================================================

-- Improves user transaction history and usage aggregation filters
-- where both user_id and type are constrained and rows are ordered by recency.
CREATE INDEX IF NOT EXISTS idx_credit_transactions_user_type_created_at
  ON credit_transactions(user_id, type, created_at DESC);

-- Improves active-plan subscriber counting used by admin plan surfaces.
CREATE INDEX IF NOT EXISTS idx_subscriptions_status_plan_id
  ON subscriptions(status, plan_id);

-- Improves TTS history and monitoring queries that filter by user/status
-- and then order by created_at descending.
CREATE INDEX IF NOT EXISTS idx_tts_jobs_user_status_created_at
  ON tts_jobs(user_id, status, created_at DESC);

-- Improves monitoring counters for failed/timeout queries over time windows.
CREATE INDEX IF NOT EXISTS idx_tts_jobs_status_created_at
  ON tts_jobs(status, created_at DESC);
