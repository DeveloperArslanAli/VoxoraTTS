'use client';

import { Check, Crown } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { PlanSummary } from '@/types/subscription';

interface PlanCardProps {
  plan: PlanSummary;
  isCurrentPlan: boolean;
  isSubmitting: boolean;
  onSubscribe: (planId: string) => void;
}

function formatCurrencyPkr(amount: number): string {
  return `PKR ${new Intl.NumberFormat('en-US').format(amount)}`;
}

export function PlanCard({ plan, isCurrentPlan, isSubmitting, onSubscribe }: PlanCardProps) {
  const featureFlags = [{ label: 'Text-to-Speech', enabled: !!plan.features?.tts }];

  return (
    <Card
      className={cn(
        'space-y-5 p-6',
        isCurrentPlan && 'border-primary ring-primary/20 border-2 ring-2',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-h3">{plan.name}</h2>
          <p className="text-body-sm text-foreground-muted">
            {formatCurrencyPkr(plan.price_pkr)} / month
          </p>
        </div>
        {isCurrentPlan ? (
          <Badge variant="success">
            <Crown className="h-3.5 w-3.5" />
            Current Plan
          </Badge>
        ) : null}
      </div>

      <div className="space-y-2">
        <p className="text-body-sm text-foreground-muted">Monthly tokens</p>
        <p className="text-h2 font-semibold">
          {new Intl.NumberFormat('en-US').format(plan.monthly_tokens)}
        </p>
      </div>

      <div className="text-body-sm text-foreground-muted grid grid-cols-2 gap-3">
        <div>
          <p className="text-caption">Provider quality</p>
          <p className="text-body font-semibold capitalize">{plan.provider_quality}</p>
        </div>
        <div>
          <p className="text-caption">Queue priority</p>
          <p className="text-body font-semibold capitalize">{plan.queue_priority}</p>
        </div>
      </div>

      <ul className="space-y-2">
        {featureFlags.map((feature) => (
          <li key={feature.label} className="text-body-sm flex items-center gap-2">
            <Check
              className={cn('h-4 w-4', feature.enabled ? 'text-success' : 'text-foreground-muted')}
            />
            <span className={cn(!feature.enabled && 'text-foreground-muted')}>{feature.label}</span>
          </li>
        ))}
      </ul>

      <Button
        className="w-full"
        variant={isCurrentPlan ? 'ghost' : 'primary'}
        onClick={() => onSubscribe(plan.id)}
        disabled={isCurrentPlan || isSubmitting}
      >
        {isCurrentPlan ? 'Current Plan' : isSubmitting ? 'Processing...' : 'Subscribe'}
      </Button>
    </Card>
  );
}
