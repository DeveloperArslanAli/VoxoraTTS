'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { FeatureMatrix } from '@/components/features/subscription/feature-matrix';
import { PlanCard } from '@/components/features/subscription/plan-card';
import { Card } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast';
import { useCurrentSubscription } from '@/hooks';
import type { PlanSummary } from '@/types/subscription';

interface PlansApiResponse {
  success: boolean;
  data: PlanSummary[];
  error?: { code: string; message: string };
}

interface ActivateSubscriptionApiResponse {
  success: boolean;
  data: { plan_name: string };
  error?: { code: string; message: string };
}

export default function PlansPage() {
  const { toast } = useToast();
  const { subscription, refresh: refreshSubscription } = useCurrentSubscription();

  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submittingPlanId, setSubmittingPlanId] = useState<string | null>(null);

  const currentPlanId = subscription?.plan_id ?? null;

  const fetchPlans = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);

      const response = await fetch('/api/plans', { cache: 'no-store' });
      const json: PlansApiResponse = await response.json();

      if (!response.ok || !json.success) {
        throw new Error(json.error?.message ?? 'Failed to load plans.');
      }

      setPlans(json.data ?? []);
    } catch (fetchError) {
      const message = fetchError instanceof Error ? fetchError.message : 'Failed to load plans.';
      setError(message);
      setPlans([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  const handleSubscribe = useCallback(
    async (planId: string) => {
      try {
        setSubmittingPlanId(planId);

        const response = await fetch('/api/subscriptions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ planId }),
        });

        const json: ActivateSubscriptionApiResponse = await response.json();

        if (!response.ok || !json.success) {
          throw new Error(json.error?.message ?? 'Failed to activate subscription.');
        }

        await refreshSubscription();

        toast({
          title: 'Subscription updated',
          description: `${json.data.plan_name} plan is now active.`,
          variant: 'success',
        });
      } catch (activateError) {
        const message =
          activateError instanceof Error
            ? activateError.message
            : 'Failed to activate subscription.';
        toast({ title: 'Subscription failed', description: message, variant: 'error' });
      } finally {
        setSubmittingPlanId(null);
      }
    },
    [refreshSubscription, toast],
  );

  const sortedPlans = useMemo(() => [...plans].sort((a, b) => a.price_pkr - b.price_pkr), [plans]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-h2 mb-1">Plans</h1>
        <p className="text-body-sm text-foreground-muted">
          Compare plans and activate the subscription that matches your workload.
        </p>
      </div>

      {isLoading ? (
        <Card className="p-6">
          <p className="text-body-sm text-foreground-muted">Loading plans...</p>
        </Card>
      ) : error ? (
        <Card className="p-6">
          <p className="text-body-sm text-error">{error}</p>
        </Card>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            {sortedPlans.map((plan) => (
              <PlanCard
                key={plan.id}
                plan={plan}
                isCurrentPlan={currentPlanId === plan.id}
                isSubmitting={submittingPlanId === plan.id}
                onSubscribe={handleSubscribe}
              />
            ))}
          </div>

          <FeatureMatrix plans={sortedPlans} />
        </>
      )}
    </div>
  );
}
