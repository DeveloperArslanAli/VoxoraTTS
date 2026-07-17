import { NextRequest, NextResponse } from 'next/server';

import { requireAuth } from '@/lib/auth/api-guard';
import { getBillingCycleDay, getExpiryDateIso } from '@/lib/subscriptions/utils';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { PLAN_PUBLIC_SELECT_FIELDS } from '@/lib/utils/query-optimization';
import { activateSubscriptionSchema } from '@/lib/validators/subscription';

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

// POST /api/subscriptions
export async function POST(request: NextRequest) {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;

    const { user } = authResult;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonError('BAD_REQUEST', 'Invalid JSON body.', 400);
    }

    const parsed = activateSubscriptionSchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return jsonError('VALIDATION_ERROR', firstIssue?.message ?? 'Validation failed.', 422);
    }

    const { planId, planSlug } = parsed.data;
    const supabase = await createClient();

    let planQuery = supabase.from('plans').select(PLAN_PUBLIC_SELECT_FIELDS).eq('is_active', true);
    if (planId) {
      planQuery = planQuery.eq('id', planId);
    } else {
      planQuery = planQuery.eq('slug', (planSlug ?? '').toLowerCase());
    }

    const { data: plan, error: planError } = await planQuery.single();

    if (planError || !plan) {
      return jsonError('NOT_FOUND', 'Plan not found or inactive.', 404);
    }

    const now = new Date();
    const startedAt = now.toISOString();
    const expiresAt = getExpiryDateIso(now, 30);
    const billingCycleDay = getBillingCycleDay(now);

    const admin = await createAdminClient();
    const { data: existingSub } = await admin
      .from('subscriptions')
      .select('id, plan_id')
      .eq('user_id', user.id)
      .maybeSingle();

    const { data: subscription, error: upsertError } = await admin
      .from('subscriptions')
      .upsert(
        {
          user_id: user.id,
          plan_id: plan.id,
          token_balance: plan.monthly_tokens,
          tokens_used: 0,
          billing_cycle_day: billingCycleDay,
          status: 'active',
          started_at: startedAt,
          expires_at: expiresAt,
          updated_at: startedAt,
        },
        { onConflict: 'user_id' },
      )
      .select(
        `
        id,
        user_id,
        plan_id,
        token_balance,
        tokens_used,
        billing_cycle_day,
        status,
        started_at,
        expires_at,
        plans (
          id,
          name,
          slug,
          price_pkr,
          monthly_tokens,
          max_voice_profiles,
          provider_quality,
          queue_priority,
          features
        )
      `,
      )
      .single();

    if (upsertError || !subscription) {
      console.error('[POST /api/subscriptions] Upsert error:', upsertError?.message);
      return jsonError('INTERNAL_ERROR', 'Failed to activate subscription.', 500);
    }

    const actionLabel = existingSub ? 'changed' : 'activated';

    const { error: txnError } = await admin.from('credit_transactions').insert({
      user_id: user.id,
      type: 'manual_adjustment',
      amount: plan.monthly_tokens,
      balance_after: plan.monthly_tokens,
      reference_id: subscription.id,
      description: `Subscription ${actionLabel} to ${plan.name} plan`,
    });

    if (txnError) {
      console.error('[POST /api/subscriptions] Credit transaction log failed:', txnError.message);
    }

    const joinedPlan = Array.isArray(subscription.plans)
      ? (subscription.plans[0] ?? null)
      : subscription.plans;

    return jsonSuccess(
      {
        id: subscription.id,
        plan_id: subscription.plan_id,
        plan_name: joinedPlan?.name ?? plan.name,
        plan_slug: joinedPlan?.slug ?? plan.slug,
        price_pkr: joinedPlan?.price_pkr ?? plan.price_pkr,
        monthly_tokens: joinedPlan?.monthly_tokens ?? plan.monthly_tokens,
        token_balance: subscription.token_balance,
        tokens_used: subscription.tokens_used,
        billing_cycle_day: subscription.billing_cycle_day,
        status: subscription.status,
        started_at: subscription.started_at,
        expires_at: subscription.expires_at,
      },
      existingSub ? 200 : 201,
    );
  } catch (error) {
    console.error('[POST /api/subscriptions] Unexpected error:', error);
    return jsonError('INTERNAL_ERROR', 'An unexpected error occurred.', 500);
  }
}
