'use client';

/**
 * Plan Info Card
 *
 * Displays the user's current subscription plan: name, token balance
 * with usage bar, and renewal/expiration date.
 *
 * Token balance is placeholder until Phase 2 (S2.03) wires up real balances.
 * This component receives data from the parent settings page.
 *
 * Sprint: S1.09 — Profile Management
 * @see docs/09-UI-UX-SPECIFICATION.md Section 7.6
 */

import { CreditCard, Coins, CalendarDays } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SubscriptionData {
  id: string;
  plan_name: string;
  plan_slug: string;
  monthly_tokens: number;
  token_balance: number;
  tokens_used: number;
  billing_cycle_day: number;
  status: string;
  started_at: string;
  expires_at: string | null;
}

export interface PlanInfoProps {
  subscription: SubscriptionData | null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-US').format(n);
}

function getNextRenewalDate(billingCycleDay: number): string {
  const now = new Date();
  let renewalDate = new Date(now.getFullYear(), now.getMonth(), billingCycleDay);

  // If the renewal day has passed this month, move to next month
  if (renewalDate <= now) {
    renewalDate = new Date(now.getFullYear(), now.getMonth() + 1, billingCycleDay);
  }

  return renewalDate.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function getUsagePercentage(used: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.round((used / total) * 100));
}

function getBarColor(percentage: number): string {
  if (percentage >= 90) return 'bg-error';
  if (percentage >= 75) return 'bg-warning';
  return 'bg-success';
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function PlanInfo({ subscription }: PlanInfoProps) {
  // No subscription — show placeholder
  if (!subscription) {
    return (
      <Card className="overflow-hidden p-0">
        <div className="border-border border-b px-6 py-4">
          <h2 className="text-h4">Subscription</h2>
          <p className="text-caption text-foreground-muted mt-0.5">Your plan and token usage</p>
        </div>
        <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
          <CreditCard className="text-foreground-muted h-8 w-8" />
          <p className="text-body-sm text-foreground-muted">
            No active subscription. Plans will be available soon.
          </p>
        </div>
      </Card>
    );
  }

  const usagePct = getUsagePercentage(subscription.tokens_used, subscription.monthly_tokens);
  const remaining = Math.max(0, subscription.token_balance);

  return (
    <Card className="overflow-hidden p-0">
      {/* Header */}
      <div className="border-border border-b px-6 py-4">
        <h2 className="text-h4">Subscription</h2>
        <p className="text-caption text-foreground-muted mt-0.5">Your plan and token usage</p>
      </div>

      <div className="space-y-6 p-6">
        {/* Plan name + status */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-primary/10 rounded-lg p-2.5">
              <CreditCard className="text-primary h-5 w-5" />
            </div>
            <div>
              <p className="text-body font-semibold">{subscription.plan_name} Plan</p>
              <p className="text-caption text-foreground-muted">
                {formatNumber(subscription.monthly_tokens)} tokens/month
              </p>
            </div>
          </div>
          <Badge variant={subscription.status === 'active' ? 'success' : 'warning'}>
            {subscription.status}
          </Badge>
        </div>

        {/* Token usage bar */}
        <div className="space-y-2">
          <div className="text-body-sm flex items-center justify-between">
            <span className="text-foreground-muted flex items-center gap-1.5">
              <Coins className="h-4 w-4" />
              Token Usage
            </span>
            <span className="font-medium">
              {formatNumber(subscription.tokens_used)} / {formatNumber(subscription.monthly_tokens)}
            </span>
          </div>

          {/* Progress bar */}
          <div className="bg-surface-elevated h-2.5 w-full overflow-hidden rounded-full">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-500',
                getBarColor(usagePct),
              )}
              style={{ width: `${usagePct}%` }}
              role="progressbar"
              aria-valuenow={usagePct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${usagePct}% of monthly tokens used`}
            />
          </div>

          <div className="text-caption text-foreground-muted flex justify-between">
            <span>{usagePct}% used</span>
            <span>{formatNumber(remaining)} remaining</span>
          </div>
        </div>

        {/* Renewal date */}
        <div className="text-body-sm text-foreground-muted border-border flex items-center gap-2 border-t pt-4">
          <CalendarDays className="h-4 w-4 shrink-0" />
          <span>Next renewal: {getNextRenewalDate(subscription.billing_cycle_day)}</span>
        </div>
      </div>
    </Card>
  );
}
