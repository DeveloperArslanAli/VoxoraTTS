'use client';

import { AlertTriangle, TrendingDown, TrendingUp } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import type {
  TokenAnalyticsSummary,
  TokenPlanUtilizationSummary,
  TokenProviderCostSummary,
} from '@/types/token-analytics';

interface TrendSummaryProps {
  summary: TokenAnalyticsSummary;
  planUtilization: TokenPlanUtilizationSummary[];
  providerCosts: TokenProviderCostSummary[];
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-US').format(value);
}

function formatCurrency(value: number) {
  return `PKR ${new Intl.NumberFormat('en-US').format(Math.round(value))}`;
}

export function TrendSummary({ summary, planUtilization, providerCosts }: TrendSummaryProps) {
  const growthPositive = summary.month_over_month_growth_pct >= 0;

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="space-y-3 p-5 xl:col-span-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-h4">Month-over-Month</h3>
          <Badge variant={growthPositive ? 'success' : 'warning'}>
            {growthPositive ? (
              <TrendingUp className="h-3.5 w-3.5" />
            ) : (
              <TrendingDown className="h-3.5 w-3.5" />
            )}
            {growthPositive ? 'Growth' : 'Decline'}
          </Badge>
        </div>

        <div className="space-y-1">
          <p className="text-caption text-foreground-muted">Current Month Tokens</p>
          <p className="text-body font-semibold">{formatNumber(summary.current_month_tokens)}</p>
        </div>

        <div className="space-y-1">
          <p className="text-caption text-foreground-muted">Previous Month Tokens</p>
          <p className="text-body font-semibold">{formatNumber(summary.previous_month_tokens)}</p>
        </div>

        <div className="space-y-1">
          <p className="text-caption text-foreground-muted">Growth Rate</p>
          <p className="text-body font-semibold">
            {summary.month_over_month_growth_pct.toFixed(2)}%
          </p>
        </div>

        <div className="space-y-1">
          <p className="text-caption text-foreground-muted">Projected Month Tokens</p>
          <p className="text-body font-semibold">{formatNumber(summary.projected_month_tokens)}</p>
        </div>
      </Card>

      <Card className="space-y-3 p-5 xl:col-span-1">
        <h3 className="text-h4">Plan Utilization</h3>

        {planUtilization.length === 0 ? (
          <p className="text-body-sm text-foreground-muted">
            No active plan utilization data found.
          </p>
        ) : (
          <div className="space-y-2">
            {planUtilization.map((plan) => (
              <div
                key={`plan-util-${plan.plan_slug}`}
                className="border-border rounded-md border p-3"
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <p className="text-body-sm font-semibold">{plan.plan_name}</p>
                  <Badge variant={plan.exhausted_pct >= 30 ? 'warning' : 'success'}>
                    {plan.exhausted_pct.toFixed(1)}% exhaust
                  </Badge>
                </div>
                <p className="text-caption text-foreground-muted">
                  Avg utilization {plan.avg_utilization_pct.toFixed(1)}% · Users {plan.users}
                </p>
                <p className="text-caption text-foreground-muted">
                  Avg days to exhaustion:{' '}
                  {plan.avg_days_to_exhaustion === null
                    ? '--'
                    : plan.avg_days_to_exhaustion.toFixed(1)}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="space-y-3 p-5 xl:col-span-1">
        <h3 className="text-h4">Cost and Margin</h3>

        <div className="space-y-1">
          <p className="text-caption text-foreground-muted">Estimated Provider Cost</p>
          <p className="text-body font-semibold">
            {formatCurrency(summary.estimated_provider_cost_pkr)}
          </p>
        </div>

        <div className="space-y-1">
          <p className="text-caption text-foreground-muted">Estimated Subscription Revenue</p>
          <p className="text-body font-semibold">
            {formatCurrency(summary.estimated_subscription_revenue_pkr)}
          </p>
        </div>

        <div className="space-y-1">
          <p className="text-caption text-foreground-muted">Estimated Margin</p>
          <p className="text-body font-semibold">{formatCurrency(summary.estimated_margin_pkr)}</p>
        </div>

        {providerCosts.length > 0 ? (
          <div className="border-border space-y-2 rounded-md border p-3">
            <p className="text-caption text-foreground-muted">Top Cost Contributors</p>
            {providerCosts.slice(0, 3).map((provider) => (
              <div
                key={`provider-cost-${provider.provider_slug}`}
                className="flex items-center justify-between gap-2"
              >
                <span className="text-body-sm font-medium">{provider.provider_name}</span>
                <span className="text-caption text-foreground-muted">
                  {provider.token_share_pct.toFixed(1)}% ·{' '}
                  {formatCurrency(provider.estimated_cost_pkr)}
                </span>
              </div>
            ))}
          </div>
        ) : null}

        <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3">
          <div className="mb-1 flex items-start gap-1.5">
            <AlertTriangle className="text-warning mt-0.5 h-4 w-4" />
            <p className="text-caption font-semibold">Recommendation</p>
          </div>
          <p className="text-body-sm text-foreground-muted">{summary.recommendation}</p>
        </div>
      </Card>
    </div>
  );
}
