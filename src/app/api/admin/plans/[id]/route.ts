import { NextRequest, NextResponse } from 'next/server';

import type { Database, Json } from '@/types/database';
import { requireAdmin } from '@/lib/auth/api-guard';
import { invalidateCacheKey } from '@/lib/cache';
import { createAdminClient } from '@/lib/supabase/server';
import { CACHE_KEYS, PLAN_ADMIN_SELECT_FIELDS } from '@/lib/utils/query-optimization';
import {
  buildPersistedPlanFeatures,
  formatPlanForInvariantChecks,
  normalizePlanFeatures,
  planConfigUpdateSchema,
  validateBasicPremiumInvariants,
} from '@/lib/validations/plan-config';

type PlanRow = Database['public']['Tables']['plans']['Row'];
type AdminAuditInsert = Database['public']['Tables']['admin_audit_logs']['Insert'];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

function isValidUuid(value: string) {
  return UUID_REGEX.test(value);
}

function serializePlan(plan: PlanRow, activeSubscribers: number) {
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
    estimated_monthly_revenue_pkr: plan.price_pkr * activeSubscribers,
  };
}

function trackedSnapshot(plan: PlanRow) {
  const normalizedFeatures = normalizePlanFeatures(plan.features, plan.slug);

  return {
    price_pkr: plan.price_pkr,
    monthly_tokens: plan.monthly_tokens,
    max_voice_profiles: plan.max_voice_profiles,
    features: {
      voiceCloning: normalizedFeatures.voiceCloning,
      stylePresets: normalizedFeatures.stylePresets,
      customStyles: normalizedFeatures.customStyles,
      ttsPriorityQueue: normalizedFeatures.ttsPriorityQueue,
      priorityQueue: normalizedFeatures.priorityQueue,
      exportFormats: normalizedFeatures.exportFormats,
      shareLinks: normalizedFeatures.shareLinks,
      maxCharactersPerRequest: normalizedFeatures.maxCharactersPerRequest,
      concurrentTtsJobs: normalizedFeatures.concurrentTtsJobs,
      audioRetentionDays: normalizedFeatures.audioRetentionDays,
    },
  };
}

async function countActiveSubscribers(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  planId: string,
) {
  const { count, error } = await admin
    .from('subscriptions')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'active')
    .eq('plan_id', planId);

  if (error) {
    throw new Error(error.message);
  }

  return count ?? 0;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id: planId } = await params;

  if (!isValidUuid(planId)) {
    return jsonError('BAD_REQUEST', 'Invalid plan id.', 400);
  }

  try {
    const admin = await createAdminClient();

    const { data: plan, error } = await admin
      .from('plans')
      .select(PLAN_ADMIN_SELECT_FIELDS)
      .eq('id', planId)
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }

    if (!plan) {
      return jsonError('NOT_FOUND', 'Plan not found.', 404);
    }

    const activeSubscribers = await countActiveSubscribers(admin, planId);

    return jsonSuccess({
      plan: serializePlan(plan as PlanRow, activeSubscribers),
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[GET /api/admin/plans/[id]] Failed to load plan:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load plan details.', 500);
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id: planId } = await params;

  if (!isValidUuid(planId)) {
    return jsonError('BAD_REQUEST', 'Invalid plan id.', 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('BAD_REQUEST', 'Invalid JSON payload.', 400);
  }

  const parsed = planConfigUpdateSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Validation failed.';
    return jsonError('VALIDATION_ERROR', message, 422);
  }

  if (parsed.data.monthly_tokens % 1000 !== 0) {
    return jsonError(
      'VALIDATION_ERROR',
      'Monthly token allotment must be in increments of 1,000.',
      422,
    );
  }

  try {
    const admin = await createAdminClient();

    const { data: currentPlan, error: currentPlanError } = await admin
      .from('plans')
      .select(PLAN_ADMIN_SELECT_FIELDS)
      .eq('id', planId)
      .maybeSingle();

    if (currentPlanError) {
      throw new Error(currentPlanError.message);
    }

    if (!currentPlan) {
      return jsonError('NOT_FOUND', 'Plan not found.', 404);
    }

    const nextFeatures = buildPersistedPlanFeatures(
      currentPlan.features,
      parsed.data.features,
      currentPlan.slug,
    );

    const candidatePlan: PlanRow = {
      ...(currentPlan as PlanRow),
      price_pkr: parsed.data.price_pkr,
      monthly_tokens: parsed.data.monthly_tokens,
      max_voice_profiles: parsed.data.max_voice_profiles,
      features: nextFeatures as Json,
    };

    const { data: invariantRows, error: invariantError } = await admin
      .from('plans')
      .select('id, name, slug, monthly_tokens, max_voice_profiles, features')
      .in('slug', ['basic', 'premium']);

    if (invariantError) {
      throw new Error(invariantError.message);
    }

    const invariantMap = new Map<string, ReturnType<typeof formatPlanForInvariantChecks>>();
    for (const row of invariantRows ?? []) {
      if (row.id === candidatePlan.id) {
        invariantMap.set(
          row.slug,
          formatPlanForInvariantChecks({
            slug: row.slug,
            name: row.name,
            monthly_tokens: candidatePlan.monthly_tokens,
            max_voice_profiles: candidatePlan.max_voice_profiles,
            features: candidatePlan.features,
          }),
        );
        continue;
      }

      invariantMap.set(
        row.slug,
        formatPlanForInvariantChecks({
          slug: row.slug,
          name: row.name,
          monthly_tokens: row.monthly_tokens,
          max_voice_profiles: row.max_voice_profiles,
          features: row.features,
        }),
      );
    }

    const invariantViolations = validateBasicPremiumInvariants({
      basic: invariantMap.get('basic'),
      premium: invariantMap.get('premium'),
    });

    if (invariantViolations.length > 0) {
      const firstViolation = invariantViolations[0] ?? 'Plan invariants were violated.';
      return jsonError('INVARIANT_VIOLATION', firstViolation, 409);
    }

    const previousSnapshot = trackedSnapshot(currentPlan as PlanRow);
    const nextSnapshot = trackedSnapshot(candidatePlan);

    if (JSON.stringify(previousSnapshot) === JSON.stringify(nextSnapshot)) {
      const activeSubscribers = await countActiveSubscribers(admin, planId);
      return jsonSuccess({
        plan: serializePlan(currentPlan as PlanRow, activeSubscribers),
        changed: false,
      });
    }

    const { data: updatedPlan, error: updateError } = await admin
      .from('plans')
      .update({
        price_pkr: parsed.data.price_pkr,
        monthly_tokens: parsed.data.monthly_tokens,
        max_voice_profiles: parsed.data.max_voice_profiles,
        features: nextFeatures as Json,
        updated_at: new Date().toISOString(),
      })
      .eq('id', planId)
      .select(PLAN_ADMIN_SELECT_FIELDS)
      .single();

    if (updateError || !updatedPlan) {
      throw new Error(updateError?.message ?? 'Failed to update plan.');
    }

    const auditRow: AdminAuditInsert = {
      admin_user_id: auth.user.id,
      target_user_id: auth.user.id,
      action: 'plan_config_updated',
      before_value: JSON.stringify(previousSnapshot),
      after_value: JSON.stringify(nextSnapshot),
      metadata: {
        source: '/api/admin/plans/[id]#PUT',
        plan_id: updatedPlan.id,
        plan_slug: updatedPlan.slug,
      },
    };

    const { error: auditError } = await admin.from('admin_audit_logs').insert(auditRow);

    if (auditError) {
      await admin
        .from('plans')
        .update({
          price_pkr: currentPlan.price_pkr,
          monthly_tokens: currentPlan.monthly_tokens,
          max_voice_profiles: currentPlan.max_voice_profiles,
          features: currentPlan.features,
          updated_at: new Date().toISOString(),
        })
        .eq('id', planId);

      return jsonError(
        'AUDIT_LOG_FAILED',
        'Failed to record plan update audit trail. Changes were reverted.',
        500,
      );
    }

    invalidateCacheKey(CACHE_KEYS.plans.active);

    const activeSubscribers = await countActiveSubscribers(admin, planId);

    return jsonSuccess({
      plan: serializePlan(updatedPlan as PlanRow, activeSubscribers),
      changed: true,
      updated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[PUT /api/admin/plans/[id]] Failed to update plan:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to update plan.', 500);
  }
}
