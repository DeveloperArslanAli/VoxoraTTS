import { NextResponse } from 'next/server';

import { requireAuth } from '@/lib/auth/api-guard';
import { isSubscriptionExpired } from '@/lib/subscriptions/utils';
import { createAdminClient, createClient } from '@/lib/supabase/server';

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

// GET /api/subscriptions/current
export async function GET() {
  try {
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;

    const { user } = authResult;
    const supabase = await createClient();

    const { data: subscription, error } = await supabase
      .from('subscriptions')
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
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) {
      console.error('[GET /api/subscriptions/current] Query error:', error.message);
      return jsonError('INTERNAL_ERROR', 'Failed to load subscription.', 500);
    }

    if (!subscription) {
      return jsonSuccess(null);
    }

    let status = subscription.status;
    if (status === 'active' && isSubscriptionExpired(subscription.expires_at)) {
      const admin = await createAdminClient();
      const { error: updateError } = await admin
        .from('subscriptions')
        .update({ status: 'expired', updated_at: new Date().toISOString() })
        .eq('id', subscription.id)
        .eq('user_id', user.id);

      if (updateError) {
        console.error(
          '[GET /api/subscriptions/current] Expiration update failed:',
          updateError.message,
        );
      } else {
        status = 'expired';
      }
    }

    const plan = Array.isArray(subscription.plans)
      ? (subscription.plans[0] ?? null)
      : subscription.plans;

    return jsonSuccess({
      id: subscription.id,
      user_id: subscription.user_id,
      plan_id: subscription.plan_id,
      plan_name: plan?.name ?? 'Unknown',
      plan_slug: plan?.slug ?? 'unknown',
      price_pkr: plan?.price_pkr ?? 0,
      monthly_tokens: plan?.monthly_tokens ?? 0,
      max_voice_profiles: plan?.max_voice_profiles ?? 0,
      provider_quality: plan?.provider_quality ?? 'standard',
      queue_priority: plan?.queue_priority ?? 'normal',
      features: plan?.features ?? {},
      token_balance: subscription.token_balance,
      tokens_used: subscription.tokens_used,
      billing_cycle_day: subscription.billing_cycle_day,
      status,
      started_at: subscription.started_at,
      expires_at: subscription.expires_at,
    });
  } catch (error) {
    console.error('[GET /api/subscriptions/current] Unexpected error:', error);
    return jsonError('INTERNAL_ERROR', 'An unexpected error occurred.', 500);
  }
}
