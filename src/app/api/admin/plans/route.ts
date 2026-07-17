import { NextResponse } from 'next/server';

import type { Database } from '@/types/database';
import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { PLAN_ADMIN_SELECT_FIELDS } from '@/lib/utils/query-optimization';
import { normalizePlanFeatures } from '@/lib/validations/plan-config';

type PlanRow = Database['public']['Tables']['plans']['Row'];

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

function serializePlan(plan: PlanRow, activeSubscribers: number) {
  const revenue = plan.price_pkr * activeSubscribers;

  return {
    id: plan.id,
    name: plan.name,
    slug: plan.slug,
    price_pkr: plan.price_pkr,
    monthly_tokens: plan.monthly_tokens,
    max_voice_profiles: plan.max_voice_profiles,
    provider_quality: plan.provider_quality,
    queue_priority: plan.queue_priority,
    features: normalizePlanFeatures(plan.features, plan.slug),
    is_active: plan.is_active,
    updated_at: plan.updated_at,
    active_subscribers: activeSubscribers,
    estimated_monthly_revenue_pkr: revenue,
  };
}

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const admin = await createAdminClient();

    const [plansResult, subscriptionsResult] = await Promise.all([
      admin.from('plans').select(PLAN_ADMIN_SELECT_FIELDS).order('price_pkr', { ascending: true }),
      admin.from('subscriptions').select('plan_id').eq('status', 'active'),
    ]);

    const firstError = plansResult.error ?? subscriptionsResult.error;
    if (firstError) {
      throw new Error(firstError.message);
    }

    const plans = (plansResult.data ?? []) as PlanRow[];
    const activeSubscriptions = subscriptionsResult.data ?? [];

    const countsByPlanId = new Map<string, number>();
    for (const subscription of activeSubscriptions) {
      const count = countsByPlanId.get(subscription.plan_id) ?? 0;
      countsByPlanId.set(subscription.plan_id, count + 1);
    }

    const serializedPlans = plans.map((plan) =>
      serializePlan(plan, countsByPlanId.get(plan.id) ?? 0),
    );

    return jsonSuccess({
      plans: serializedPlans,
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[GET /api/admin/plans] Failed to load plans:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load admin plans.', 500);
  }
}
