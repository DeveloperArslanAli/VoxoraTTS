import { NextResponse } from 'next/server';

import type { Database } from '@/types/database';
import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { getStorageUsage } from '@/lib/services/storage-monitor';

type HealthStatus = Database['public']['Enums']['health_status_enum'];
type SystemHealth = HealthStatus | 'unknown';

function startOfUtcDayIso() {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return start.toISOString();
}

function deriveSystemHealth(statuses: HealthStatus[]): SystemHealth {
  if (statuses.length === 0) return 'unknown';
  if (statuses.includes('offline') || statuses.includes('unhealthy')) return 'unhealthy';
  if (statuses.includes('degraded')) return 'degraded';
  return 'healthy';
}

function toMb(bytes: number) {
  return Number((bytes / 1024 / 1024).toFixed(1));
}

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const admin = await createAdminClient();
    const todayStart = startOfUtcDayIso();

    const [
      usersCountResult,
      subscriptionsCountResult,
      deductionsTodayResult,
      generationsTodayResult,
      activeJobsResult,
      providerHealthResult,
      recentActivityResult,
      storageUsage,
    ] = await Promise.all([
      admin.from('profiles').select('*', { count: 'exact', head: true }),
      admin
        .from('subscriptions')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'active'),
      admin
        .from('credit_transactions')
        .select('amount')
        .eq('type', 'deduction')
        .gte('created_at', todayStart),
      admin
        .from('usage_logs')
        .select('*', { count: 'exact', head: true })
        .gte('created_at', todayStart),
      admin.from('tts_jobs').select('*', { count: 'exact', head: true }).eq('status', 'processing'),
      admin.from('provider_health').select('status'),
      admin
        .from('usage_logs')
        .select(
          'id, user_id, type, status, tokens_consumed, input_chars, provider_used, error_message, created_at',
        )
        .order('created_at', { ascending: false })
        .limit(10),
      getStorageUsage(),
    ]);

    const firstError =
      usersCountResult.error ??
      subscriptionsCountResult.error ??
      deductionsTodayResult.error ??
      generationsTodayResult.error ??
      activeJobsResult.error ??
      providerHealthResult.error ??
      recentActivityResult.error;

    if (firstError) {
      throw new Error(firstError.message);
    }

    const recentRows = recentActivityResult.data ?? [];
    const userIds = [...new Set(recentRows.map((row) => row.user_id))];

    let profileMap = new Map<string, string>();
    if (userIds.length > 0) {
      const { data: profiles, error: profilesError } = await admin
        .from('profiles')
        .select('id, display_name')
        .in('id', userIds);

      if (profilesError) {
        throw new Error(profilesError.message);
      }

      profileMap = new Map(
        (profiles ?? []).map((profile) => [profile.id, profile.display_name ?? 'User']),
      );
    }

    const tokenUsageToday = (deductionsTodayResult.data ?? []).reduce(
      (sum, row) => sum + Math.abs(row.amount ?? 0),
      0,
    );

    const systemHealth = deriveSystemHealth(
      (providerHealthResult.data ?? []).map((row) => row.status),
    );

    const recentActivity = recentRows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      userDisplayName: profileMap.get(row.user_id) ?? 'User',
      type: row.type,
      status: row.status,
      tokensConsumed: row.tokens_consumed,
      inputChars: row.input_chars,
      providerUsed: row.provider_used,
      errorMessage: row.error_message,
      createdAt: row.created_at,
    }));

    return NextResponse.json({
      success: true,
      data: {
        summary: {
          totalUsers: usersCountResult.count ?? 0,
          activeSubscriptions: subscriptionsCountResult.count ?? 0,
          tokenUsageToday,
          systemHealth,
        },
        quickStats: {
          generationsToday: generationsTodayResult.count ?? 0,
          activeTtsJobs: activeJobsResult.count ?? 0,
          storageUsedMb: toMb(storageUsage.totalBytes),
          storageBudgetMb: toMb(storageUsage.budgetBytes),
          storageUsagePct: Number((storageUsage.usagePct * 100).toFixed(1)),
        },
        recentActivity,
      },
    });
  } catch (error) {
    console.error('[GET /api/admin/overview] Failed to build overview data:', error);
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Failed to load admin overview data.',
        },
      },
      { status: 500 },
    );
  }
}
