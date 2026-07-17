import { NextRequest, NextResponse } from 'next/server';

import type { Database } from '@/types/database';
import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { adminUserUpdateSchema } from '@/lib/validators/admin-user';

type RoleEnum = Database['public']['Enums']['role_enum'];
type StatusEnum = Database['public']['Enums']['status_enum'];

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

function normalizePlan(
  rawPlan: unknown,
): { id: string; name: string; slug: string; monthly_tokens: number; price_pkr: number } | null {
  if (!rawPlan) return null;

  const plan = Array.isArray(rawPlan) ? rawPlan[0] : rawPlan;
  if (!plan || typeof plan !== 'object') return null;

  const candidate = plan as {
    id?: unknown;
    name?: unknown;
    slug?: unknown;
    monthly_tokens?: unknown;
    price_pkr?: unknown;
  };

  if (
    typeof candidate.id !== 'string' ||
    typeof candidate.name !== 'string' ||
    typeof candidate.slug !== 'string' ||
    typeof candidate.monthly_tokens !== 'number' ||
    typeof candidate.price_pkr !== 'number'
  ) {
    return null;
  }

  return {
    id: candidate.id,
    name: candidate.name,
    slug: candidate.slug,
    monthly_tokens: candidate.monthly_tokens,
    price_pkr: candidate.price_pkr,
  };
}

function monthStartUtcIso() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id: targetUserId } = await params;

  if (!isValidUuid(targetUserId)) {
    return jsonError('BAD_REQUEST', 'Invalid user id.', 400);
  }

  try {
    const admin = await createAdminClient();

    const [
      profileResult,
      subscriptionResult,
      usageHistoryResult,
      monthlyUsageResult,
      deductionsResult,
      voiceProfilesResult,
      ttsCountResult,
      recentJobsResult,
      authUserResult,
    ] = await Promise.all([
      admin
        .from('profiles')
        .select('id, display_name, avatar_url, role, status, created_at, updated_at')
        .eq('id', targetUserId)
        .single(),
      admin
        .from('subscriptions')
        .select(
          'id, plan_id, token_balance, tokens_used, billing_cycle_day, status, started_at, expires_at, plans(id, name, slug, monthly_tokens, price_pkr)',
        )
        .eq('user_id', targetUserId)
        .maybeSingle(),
      admin
        .from('usage_logs')
        .select(
          'id, type, status, tokens_consumed, input_chars, provider_used, error_message, created_at',
        )
        .eq('user_id', targetUserId)
        .order('created_at', { ascending: false })
        .limit(20),
      admin
        .from('usage_logs')
        .select('tokens_consumed')
        .eq('user_id', targetUserId)
        .gte('created_at', monthStartUtcIso()),
      admin
        .from('credit_transactions')
        .select('amount')
        .eq('user_id', targetUserId)
        .eq('type', 'deduction'),
      admin
        .from('voice_profiles')
        .select('id, name, status, created_at, last_used_at')
        .eq('user_id', targetUserId)
        .order('created_at', { ascending: false })
        .limit(50),
      admin
        .from('tts_jobs')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', targetUserId),
      admin
        .from('tts_jobs')
        .select('id, status, tokens_charged, created_at, completed_at, error_message')
        .eq('user_id', targetUserId)
        .order('created_at', { ascending: false })
        .limit(10),
      admin.auth.admin.getUserById(targetUserId),
    ]);

    if (profileResult.error || !profileResult.data) {
      return jsonError('NOT_FOUND', 'User profile not found.', 404);
    }

    const firstError =
      subscriptionResult.error ??
      usageHistoryResult.error ??
      monthlyUsageResult.error ??
      deductionsResult.error ??
      voiceProfilesResult.error ??
      ttsCountResult.error ??
      recentJobsResult.error;

    if (firstError) {
      throw new Error(firstError.message);
    }

    const profile = profileResult.data;
    const subscription = subscriptionResult.data;

    const plan = normalizePlan(subscription?.plans ?? null);

    const monthlyUsage = (monthlyUsageResult.data ?? []).reduce(
      (sum, row) => sum + (row.tokens_consumed ?? 0),
      0,
    );
    const totalConsumed = (deductionsResult.data ?? []).reduce(
      (sum, row) => sum + Math.abs(row.amount ?? 0),
      0,
    );

    const email = authUserResult.data?.user?.email ?? null;

    return jsonSuccess({
      user: {
        id: profile.id,
        display_name: profile.display_name,
        avatar_url: profile.avatar_url,
        email,
        role: profile.role,
        status: profile.status,
        created_at: profile.created_at,
        updated_at: profile.updated_at,
      },
      subscription: subscription
        ? {
            id: subscription.id,
            status: subscription.status,
            started_at: subscription.started_at,
            expires_at: subscription.expires_at,
            billing_cycle_day: subscription.billing_cycle_day,
            token_balance: subscription.token_balance,
            tokens_used: subscription.tokens_used,
            plan,
          }
        : null,
      token_summary: {
        current_balance: subscription?.token_balance ?? 0,
        total_consumed: totalConsumed,
        monthly_usage: monthlyUsage,
      },
      usage_history: usageHistoryResult.data ?? [],
      voice_profiles: {
        count: (voiceProfilesResult.data ?? []).length,
        items: (voiceProfilesResult.data ?? []).map((row) => ({
          id: row.id,
          name: row.name,
          status: row.status,
          created_at: row.created_at,
          last_used_at: row.last_used_at,
        })),
      },
      tts_jobs: {
        count: ttsCountResult.count ?? 0,
        recent: recentJobsResult.data ?? [],
      },
      is_self: auth.user.id === targetUserId,
    });
  } catch (error) {
    console.error('[GET /api/admin/users/[id]] Failed to load user detail:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load user detail.', 500);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id: targetUserId } = await params;

  if (!isValidUuid(targetUserId)) {
    return jsonError('BAD_REQUEST', 'Invalid user id.', 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('BAD_REQUEST', 'Invalid JSON body.', 400);
  }

  const parsed = adminUserUpdateSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Validation failed.';
    return jsonError('VALIDATION_ERROR', message, 422);
  }

  const requestedRole: RoleEnum | undefined = parsed.data.role;
  const requestedStatus: StatusEnum | undefined =
    parsed.data.status ??
    (parsed.data.is_active === undefined
      ? undefined
      : parsed.data.is_active
        ? 'active'
        : 'disabled');

  // Safety rail: prevent admin lockout.
  if (targetUserId === auth.user.id) {
    if (requestedRole === 'user') {
      return jsonError('LOCKOUT_PREVENTED', 'You cannot remove your own admin role.', 409);
    }
    if (requestedStatus === 'disabled') {
      return jsonError('LOCKOUT_PREVENTED', 'You cannot disable your own account.', 409);
    }
  }

  try {
    const admin = await createAdminClient();

    const { data: currentProfile, error: currentProfileError } = await admin
      .from('profiles')
      .select('id, role, status')
      .eq('id', targetUserId)
      .single();

    if (currentProfileError || !currentProfile) {
      return jsonError('NOT_FOUND', 'User profile not found.', 404);
    }

    const nextRole = requestedRole ?? currentProfile.role;
    const nextStatus = requestedStatus ?? currentProfile.status;

    const isCurrentActiveAdmin =
      currentProfile.role === 'admin' && currentProfile.status === 'active';
    const willRemainActiveAdmin = nextRole === 'admin' && nextStatus === 'active';

    if (isCurrentActiveAdmin && !willRemainActiveAdmin) {
      const { count: activeAdminCount, error: activeAdminCountError } = await admin
        .from('profiles')
        .select('*', { count: 'exact', head: true })
        .eq('role', 'admin')
        .eq('status', 'active');

      if (activeAdminCountError) {
        throw new Error(activeAdminCountError.message);
      }

      if ((activeAdminCount ?? 0) <= 1) {
        return jsonError(
          'LOCKOUT_PREVENTED',
          'Cannot remove or disable the last active admin account.',
          409,
        );
      }
    }

    const roleChanged = nextRole !== currentProfile.role;
    const statusChanged = nextStatus !== currentProfile.status;

    if (!roleChanged && !statusChanged) {
      return jsonSuccess({
        id: currentProfile.id,
        role: currentProfile.role,
        status: currentProfile.status,
        changed: false,
      });
    }

    const { data: updatedProfile, error: updateError } = await admin
      .from('profiles')
      .update({
        role: nextRole,
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', targetUserId)
      .select('id, role, status, updated_at')
      .single();

    if (updateError || !updatedProfile) {
      throw new Error(updateError?.message ?? 'Failed to update profile.');
    }

    const auditRows: Database['public']['Tables']['admin_audit_logs']['Insert'][] = [];

    if (roleChanged) {
      auditRows.push({
        admin_user_id: auth.user.id,
        target_user_id: targetUserId,
        action: 'role_changed',
        before_value: currentProfile.role,
        after_value: nextRole,
        metadata: {
          source: '/api/admin/users/[id]#PATCH',
        },
      });
    }

    if (statusChanged) {
      auditRows.push({
        admin_user_id: auth.user.id,
        target_user_id: targetUserId,
        action: 'status_changed',
        before_value: currentProfile.status,
        after_value: nextStatus,
        metadata: {
          source: '/api/admin/users/[id]#PATCH',
        },
      });
    }

    if (auditRows.length > 0) {
      const { error: auditError } = await admin.from('admin_audit_logs').insert(auditRows);

      if (auditError) {
        // Best effort rollback to keep behavior consistent with audit requirement.
        await admin
          .from('profiles')
          .update({
            role: currentProfile.role,
            status: currentProfile.status,
            updated_at: new Date().toISOString(),
          })
          .eq('id', targetUserId);

        return jsonError(
          'AUDIT_LOG_FAILED',
          'Failed to record admin audit trail. Update was reverted.',
          500,
        );
      }
    }

    return jsonSuccess({
      id: updatedProfile.id,
      role: updatedProfile.role,
      status: updatedProfile.status,
      updated_at: updatedProfile.updated_at,
      changed: true,
      role_changed: roleChanged,
      status_changed: statusChanged,
    });
  } catch (error) {
    console.error('[PATCH /api/admin/users/[id]] Failed to update user:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to update user.', 500);
  }
}
