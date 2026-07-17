/**
 * useUsageStats Hook
 *
 * Fetches token usage data from GET /api/subscriptions/usage.
 * Returns balance, aggregates (today/week/month), paginated
 * transactions, and supports filtering + pagination.
 *
 * @see docs/sprints/phase-2-core-tts/S2.03-token-ui-balance.md
 *
 * Sprint: S2.03 — Token UI & Balance
 */

'use client';

import { useCallback, useEffect, useState } from 'react';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface UsageBalance {
  tokenBalance: number;
  tokensUsed: number;
  monthlyTokens: number;
  usagePercentage: number;
  planName: string;
  planSlug: string;
  billingCycleDay: number;
  expiresAt: string | null;
}

export interface UsageAggregates {
  tokensToday: number;
  tokensThisWeek: number;
  tokensThisMonth: number;
}

export interface UsageTransaction {
  id: string;
  type: 'deduction' | 'refund' | 'monthly_reset' | 'manual_adjustment';
  amount: number;
  balance_after: number;
  reference_id: string | null;
  description: string | null;
  created_at: string;
}

export interface UsagePagination {
  page: number;
  limit: number;
  total: number;
}

export interface UsageStats {
  hasActiveSubscription: boolean;
  balance: UsageBalance | null;
  aggregates: UsageAggregates | null;
  transactions: UsageTransaction[];
  pagination: UsagePagination;
}

interface UsageApiResponse {
  success: boolean;
  data: UsageStats;
  error?: { code: string; message: string };
}

export interface UseUsageStatsOptions {
  /** Items per page (1–100). Default: 20 */
  limit?: number;
  /** Current page (1-based). Default: 1 */
  page?: number;
  /** Filter by transaction type */
  type?: 'deduction' | 'refund' | 'monthly_reset' | 'manual_adjustment' | null;
}

export interface UseUsageStatsResult {
  data: UsageStats | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useUsageStats(options: UseUsageStatsOptions = {}): UseUsageStatsResult {
  const { limit = 20, page = 1, type = null } = options;

  const [data, setData] = useState<UsageStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      setIsLoading(true);

      const params = new URLSearchParams();
      params.set('limit', String(limit));
      params.set('page', String(page));
      if (type) params.set('type', type);

      const response = await fetch(`/api/subscriptions/usage?${params.toString()}`, {
        method: 'GET',
        cache: 'no-store',
      });

      const json: UsageApiResponse = await response.json();

      if (!response.ok || !json.success) {
        throw new Error(json.error?.message ?? 'Failed to load usage stats.');
      }

      setData(json.data);
    } catch (fetchError) {
      const message =
        fetchError instanceof Error ? fetchError.message : 'Failed to load usage stats.';
      setError(message);
      setData(null);
    } finally {
      setIsLoading(false);
    }
  }, [limit, page, type]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { data, isLoading, error, refresh };
}
