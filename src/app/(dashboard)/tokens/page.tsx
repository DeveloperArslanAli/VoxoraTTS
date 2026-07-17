/**
 * Token Usage Dashboard Page
 *
 * /tokens — Shows token balance, usage progress, consumption chart,
 * and paginated transaction history.
 *
 * @see docs/sprints/phase-2-core-tts/S2.03-token-ui-balance.md — 3.2
 *
 * Sprint: S2.03 — Token UI & Balance
 */

'use client';

import { useState } from 'react';
import { ArrowLeft, ArrowRight, Coins, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import { useRouter } from 'next/navigation';

import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Skeleton } from '@/components/ui/skeleton';
import { ConsumptionChart } from '@/components/features/token/consumption-chart';
import { useUsageStats, type UsageTransaction } from '@/hooks/use-usage-stats';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fmt(n: number): string {
  return new Intl.NumberFormat('en-US').format(n);
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

type TxnType = UsageTransaction['type'];

const txnTypeLabels: Record<TxnType, string> = {
  deduction: 'Deduction',
  refund: 'Refund',
  monthly_reset: 'Monthly Reset',
  manual_adjustment: 'Adjustment',
};

const txnTypeColors: Record<TxnType, string> = {
  deduction: 'text-error',
  refund: 'text-success',
  monthly_reset: 'text-info',
  manual_adjustment: 'text-warning',
};

const txnTypeIcons: Record<TxnType, typeof TrendingDown> = {
  deduction: TrendingDown,
  refund: TrendingUp,
  monthly_reset: RefreshCw,
  manual_adjustment: Coins,
};

// ---------------------------------------------------------------------------
// Filter options
// ---------------------------------------------------------------------------

const TYPE_FILTERS: { label: string; value: TxnType | null }[] = [
  { label: 'All', value: null },
  { label: 'Deductions', value: 'deduction' },
  { label: 'Refunds', value: 'refund' },
  { label: 'Resets', value: 'monthly_reset' },
];

// ---------------------------------------------------------------------------
// Page Component
// ---------------------------------------------------------------------------

export default function TokensPage() {
  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState<TxnType | null>(null);
  const router = useRouter();

  const { data, isLoading, error, refresh } = useUsageStats({
    page,
    limit: 20,
    type: typeFilter,
  });

  const balance = data?.balance;
  const aggregates = data?.aggregates;
  const transactions = data?.transactions ?? [];
  const pagination = data?.pagination ?? { page: 1, limit: 20, total: 0 };
  const totalPages = Math.ceil(pagination.total / pagination.limit) || 1;

  // --- Loading state ---
  if (isLoading && !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
        <Skeleton className="h-64" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  // --- Error state ---
  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-20">
        <p className="text-error text-body">{error}</p>
        <Button variant="secondary" size="sm" onClick={refresh}>
          Try Again
        </Button>
      </div>
    );
  }

  // --- No subscription ---
  if (!data?.hasActiveSubscription || !balance) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-20">
        <Coins className="text-foreground-muted h-12 w-12" />
        <h2 className="text-h3 text-foreground font-semibold">No Active Subscription</h2>
        <p className="text-body-sm text-foreground-muted">
          Subscribe to a plan to start using tokens.
        </p>
        <Button onClick={() => router.push('/plans')}>View Plans</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-h2 text-foreground font-bold">Token Usage</h1>
          <p className="text-body-sm text-foreground-muted">
            {balance.planName} plan &middot; Resets on day {balance.billingCycleDay}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={refresh} aria-label="Refresh usage data">
          <RefreshCw className="mr-1.5 h-4 w-4" />
          Refresh
        </Button>
      </div>

      {/* ---- Summary Cards ---- */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Balance card */}
        <Card>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-body-sm text-foreground-muted">Available Balance</span>
              <Coins className="text-primary h-5 w-5" />
            </div>
            <p className="text-h2 text-foreground font-bold">{fmt(balance.tokenBalance)}</p>
            <ProgressBar
              value={balance.tokensUsed}
              max={balance.monthlyTokens}
              variant="auto"
              size="md"
            />
            <p className="text-caption text-foreground-muted">
              {fmt(balance.tokensUsed)} / {fmt(balance.monthlyTokens)} used (
              {balance.usagePercentage}%)
            </p>
          </div>
        </Card>

        {/* Today's usage */}
        <Card>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-body-sm text-foreground-muted">Today</span>
              <TrendingDown className="text-warning h-5 w-5" />
            </div>
            <p className="text-h2 text-foreground font-bold">{fmt(aggregates?.tokensToday ?? 0)}</p>
            <p className="text-caption text-foreground-muted">tokens consumed today</p>
          </div>
        </Card>

        {/* This month's usage */}
        <Card>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-body-sm text-foreground-muted">This Month</span>
              <TrendingDown className="text-error h-5 w-5" />
            </div>
            <p className="text-h2 text-foreground font-bold">
              {fmt(aggregates?.tokensThisMonth ?? 0)}
            </p>
            <p className="text-caption text-foreground-muted">
              of {fmt(balance.monthlyTokens)} allocated
            </p>
          </div>
        </Card>
      </div>

      {/* ---- Consumption Chart ---- */}
      <Card>
        <ConsumptionChart />
      </Card>

      {/* ---- Transaction History ---- */}
      <Card padding="none">
        <div className="border-border border-b px-6 py-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-h4 text-foreground font-semibold">Transaction History</h3>

            {/* Type filter buttons */}
            <div className="flex gap-1.5">
              {TYPE_FILTERS.map((filter) => (
                <button
                  key={filter.label}
                  type="button"
                  onClick={() => {
                    setTypeFilter(filter.value);
                    setPage(1);
                  }}
                  className={cn(
                    'text-caption rounded-md px-2.5 py-1 font-medium transition-colors',
                    typeFilter === filter.value
                      ? 'bg-primary/10 text-primary'
                      : 'text-foreground-muted hover:bg-surface-elevated hover:text-foreground',
                  )}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Transaction list */}
        {transactions.length === 0 ? (
          <div className="text-body-sm text-foreground-muted px-6 py-12 text-center">
            No transactions found.
          </div>
        ) : (
          <div className="divide-border divide-y">
            {transactions.map((tx) => {
              const Icon = txnTypeIcons[tx.type];
              return (
                <div
                  key={tx.id}
                  className="hover:bg-surface-elevated/50 flex items-center gap-4 px-6 py-3 transition-colors"
                >
                  <div
                    className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
                      tx.type === 'deduction' && 'bg-error/10',
                      tx.type === 'refund' && 'bg-success/10',
                      tx.type === 'monthly_reset' && 'bg-info/10',
                      tx.type === 'manual_adjustment' && 'bg-warning/10',
                    )}
                  >
                    <Icon className={cn('h-4 w-4', txnTypeColors[tx.type])} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-body-sm text-foreground truncate font-medium">
                      {tx.description ?? txnTypeLabels[tx.type]}
                    </p>
                    <p className="text-caption text-foreground-muted">
                      {formatDate(tx.created_at)}
                    </p>
                  </div>

                  <div className="text-right">
                    <p
                      className={cn(
                        'text-body-sm font-semibold',
                        tx.amount < 0 ? 'text-error' : 'text-success',
                      )}
                    >
                      {tx.amount > 0 ? '+' : ''}
                      {fmt(tx.amount)}
                    </p>
                    <p className="text-caption text-foreground-muted">
                      Bal: {fmt(tx.balance_after)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="border-border flex items-center justify-between border-t px-6 py-3">
            <p className="text-caption text-foreground-muted">
              Page {page} of {totalPages} ({pagination.total} total)
            </p>

            <div className="flex gap-1.5">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
              >
                <ArrowLeft className="mr-1 h-3.5 w-3.5" />
                Prev
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
              >
                Next
                <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
