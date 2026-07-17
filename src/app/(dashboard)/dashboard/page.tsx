'use client';

import { useRouter } from 'next/navigation';
import { CalendarDays, CreditCard, LayoutDashboard, Mic } from 'lucide-react';

import { useCurrentSubscription } from '@/hooks';
import { getDaysUntilRenewal } from '@/lib/subscriptions/utils';
import { Button } from '@/components/ui/button';
import { TokenBadge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';

/* -----------------------------------------------------------------
 * Dashboard Home Page
 * Sprint: S1.08 — Dashboard Shell
 * Real content: S2.03 (token bar), S2.09 (quick generate)
 * ----------------------------------------------------------------- */

export default function DashboardPage() {
  const router = useRouter();
  const { subscription } = useCurrentSubscription();

  const usagePercent = subscription
    ? Math.min(
        100,
        Math.round((subscription.tokens_used / Math.max(subscription.monthly_tokens, 1)) * 100),
      )
    : 0;

  const daysUntilRenewal = subscription
    ? getDaysUntilRenewal(subscription.billing_cycle_day)
    : null;

  return (
    <>
      <h1 className="text-h2 mb-1">Dashboard</h1>
      <p className="text-body-sm text-foreground-muted mb-8">
        Welcome to Voxora — your AI text-to-speech platform.
      </p>

      <Card className="mb-6 space-y-4 p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          {subscription ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <CreditCard className="text-primary h-5 w-5" />
                <h2 className="text-h4">{subscription.plan_name} Plan</h2>
              </div>
              <p className="text-body-sm text-foreground-muted capitalize">
                Status: {subscription.status}
              </p>
              <TokenBadge
                balance={subscription.token_balance}
                limit={subscription.monthly_tokens}
              />
            </div>
          ) : (
            <div className="space-y-2">
              <h2 className="text-h4">No Active Subscription</h2>
              <p className="text-body-sm text-foreground-muted">
                Activate a plan to unlock token-based generation.
              </p>
            </div>
          )}

          <Button variant="secondary" onClick={() => router.push('/plans')}>
            View Plans
          </Button>
        </div>

        {subscription ? (
          <>
            <div className="space-y-2">
              <div className="text-body-sm flex items-center justify-between">
                <span className="text-foreground-muted">Token usage</span>
                <span className="font-medium">
                  {new Intl.NumberFormat('en-US').format(subscription.tokens_used)} /{' '}
                  {new Intl.NumberFormat('en-US').format(subscription.monthly_tokens)}
                </span>
              </div>
              <div className="bg-surface-elevated h-2.5 w-full overflow-hidden rounded-full">
                <div
                  className="bg-primary h-full rounded-full transition-all duration-300"
                  style={{ width: `${usagePercent}%` }}
                />
              </div>
            </div>

            <div className="text-body-sm text-foreground-muted flex items-center gap-2">
              <CalendarDays className="h-4 w-4" />
              <span>
                {daysUntilRenewal ?? 0} day{(daysUntilRenewal ?? 0) === 1 ? '' : 's'} until renewal
              </span>
            </div>
          </>
        ) : null}
      </Card>

      {/* Quick-action cards */}
      <div className="grid gap-6 sm:grid-cols-2">
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <div className="bg-primary/10 rounded-xl p-3">
            <Mic className="text-primary h-6 w-6" />
          </div>
          <h2 className="text-h4">Generate Speech</h2>
          <p className="text-body-sm text-foreground-muted">
            Convert text into natural-sounding audio.
          </p>
        </Card>

        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <div className="bg-secondary/10 rounded-xl p-3">
            <LayoutDashboard className="text-secondary h-6 w-6" />
          </div>
          <h2 className="text-h4">Quick Stats</h2>
          <p className="text-body-sm text-foreground-muted">
            Token usage and generation history at a glance.
          </p>
        </Card>
      </div>
    </>
  );
}
