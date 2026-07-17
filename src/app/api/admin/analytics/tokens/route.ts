import { NextRequest, NextResponse } from 'next/server';

import type { Database } from '@/types/database';
import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';

type Granularity = 'day' | 'hour';

type UsageLogRow = Pick<
  Database['public']['Tables']['usage_logs']['Row'],
  'user_id' | 'type' | 'tokens_consumed' | 'provider_used' | 'created_at' | 'status'
>;

type SubscriptionRow = Pick<
  Database['public']['Tables']['subscriptions']['Row'],
  'user_id' | 'token_balance' | 'tokens_used' | 'started_at'
> & {
  plans:
    | Pick<
        Database['public']['Tables']['plans']['Row'],
        'id' | 'name' | 'slug' | 'price_pkr' | 'monthly_tokens'
      >
    | Array<
        Pick<
          Database['public']['Tables']['plans']['Row'],
          'id' | 'name' | 'slug' | 'price_pkr' | 'monthly_tokens'
        >
      >
    | null;
};

type ProviderCostRow = Pick<
  Database['public']['Tables']['provider_config']['Row'],
  'slug' | 'name' | 'cost_per_token'
>;

interface ActiveSubscriptionSnapshot {
  userId: string;
  tokensUsed: number;
  tokenBalance: number;
  startedAt: string;
  plan: {
    id: string;
    name: string;
    slug: string;
    price_pkr: number;
    monthly_tokens: number;
  };
}

interface BucketAccumulator {
  bucket: string;
  total_tokens: number;
  tts_tokens: number;
  clone_tokens: number;
  style_tokens: number;
  basic_tokens: number;
  premium_tokens: number;
  unique_users: Set<string>;
  estimated_cost_pkr: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MAX_RANGE_DAYS = 93;

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

function roundTo(value: number, digits: number) {
  return Number(value.toFixed(digits));
}

function startOfUtcDay(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function endOfUtcDay(date: Date) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999),
  );
}

function startOfUtcHour(date: Date) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), date.getUTCHours()),
  );
}

function parseDateInput(raw: string, boundary: 'start' | 'end'): Date | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const dateOnlyMatch = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);

  const parsed = dateOnlyMatch ? new Date(`${trimmed}T00:00:00.000Z`) : new Date(trimmed);

  if (Number.isNaN(parsed.getTime())) return null;

  return boundary === 'start' ? startOfUtcDay(parsed) : endOfUtcDay(parsed);
}

function parseRange(searchParams: URLSearchParams) {
  const now = new Date();

  const rawFrom = searchParams.get('from');
  const rawTo = searchParams.get('to');

  const defaultTo = endOfUtcDay(now);
  const defaultFrom = startOfUtcDay(new Date(defaultTo.getTime() - 29 * DAY_MS));

  const from = rawFrom ? parseDateInput(rawFrom, 'start') : defaultFrom;
  const to = rawTo ? parseDateInput(rawTo, 'end') : defaultTo;

  if (!from || !to) {
    return {
      from: defaultFrom,
      to: defaultTo,
      error: jsonError('BAD_REQUEST', 'Invalid date range parameters.', 400),
    };
  }

  if (from.getTime() > to.getTime()) {
    return {
      from,
      to,
      error: jsonError('BAD_REQUEST', '`from` must be earlier than or equal to `to`.', 400),
    };
  }

  const totalDays = Math.ceil((to.getTime() - from.getTime() + 1) / DAY_MS);
  if (totalDays > MAX_RANGE_DAYS) {
    return {
      from,
      to,
      error: jsonError(
        'RANGE_TOO_LARGE',
        `Maximum range is ${MAX_RANGE_DAYS} days for token analytics queries.`,
        422,
      ),
    };
  }

  return { from, to, error: null };
}

function parseGranularity(searchParams: URLSearchParams) {
  const raw = (searchParams.get('granularity') ?? 'day').toLowerCase();
  if (raw === 'day' || raw === 'hour') {
    return { granularity: raw as Granularity, error: null };
  }

  return {
    granularity: 'day' as Granularity,
    error: jsonError('BAD_REQUEST', 'granularity must be one of: day, hour.', 400),
  };
}

function normalizePlan(raw: SubscriptionRow['plans']): ActiveSubscriptionSnapshot['plan'] | null {
  const candidate = Array.isArray(raw) ? (raw[0] ?? null) : raw;
  if (!candidate) return null;

  return {
    id: candidate.id,
    name: candidate.name,
    slug: candidate.slug,
    price_pkr: candidate.price_pkr,
    monthly_tokens: candidate.monthly_tokens,
  };
}

function formatBucket(date: Date, granularity: Granularity) {
  if (granularity === 'day') {
    return date.toISOString().slice(0, 10);
  }

  const startHour = startOfUtcHour(date);
  return startHour.toISOString();
}

function buildBucketKeys(from: Date, to: Date, granularity: Granularity) {
  const step = granularity === 'day' ? DAY_MS : HOUR_MS;
  const cursor = granularity === 'day' ? startOfUtcDay(from) : startOfUtcHour(from);
  const end = granularity === 'day' ? startOfUtcDay(to) : startOfUtcHour(to);

  const keys: string[] = [];
  while (cursor.getTime() <= end.getTime()) {
    keys.push(formatBucket(cursor, granularity));
    cursor.setTime(cursor.getTime() + step);
  }

  return keys;
}

async function fetchTotalTokensInRange(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  from: Date,
  to: Date,
) {
  const { data, error } = await admin
    .from('usage_logs')
    .select('tokens_consumed')
    .eq('status', 'completed')
    .gte('created_at', from.toISOString())
    .lte('created_at', to.toISOString());

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).reduce((sum, row) => sum + Math.max(0, row.tokens_consumed ?? 0), 0);
}

function compareByStartedAtDesc(a: ActiveSubscriptionSnapshot, b: ActiveSubscriptionSnapshot) {
  const aTime = new Date(a.startedAt).getTime();
  const bTime = new Date(b.startedAt).getTime();
  return bTime - aTime;
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { searchParams } = request.nextUrl;

  const rangeResult = parseRange(searchParams);
  if (rangeResult.error) return rangeResult.error;

  const granularityResult = parseGranularity(searchParams);
  if (granularityResult.error) return granularityResult.error;

  const { from, to } = rangeResult;
  const { granularity } = granularityResult;

  try {
    const admin = await createAdminClient();

    const [usageResult, subscriptionsResult, providersResult] = await Promise.all([
      admin
        .from('usage_logs')
        .select('user_id, type, tokens_consumed, provider_used, created_at, status')
        .eq('status', 'completed')
        .gte('created_at', from.toISOString())
        .lte('created_at', to.toISOString()),
      admin
        .from('subscriptions')
        .select(
          'user_id, token_balance, tokens_used, started_at, plans(id, name, slug, price_pkr, monthly_tokens)',
        )
        .eq('status', 'active'),
      admin.from('provider_config').select('slug, name, cost_per_token'),
    ]);

    const firstError = usageResult.error ?? subscriptionsResult.error ?? providersResult.error;
    if (firstError) {
      throw new Error(firstError.message);
    }

    const usageRows = (usageResult.data ?? []) as UsageLogRow[];
    const subscriptionRows = (subscriptionsResult.data ?? []) as SubscriptionRow[];
    const providerRows = (providersResult.data ?? []) as ProviderCostRow[];

    const providerBySlug = new Map(providerRows.map((provider) => [provider.slug, provider]));

    const subscriptionsByUser = new Map<string, ActiveSubscriptionSnapshot>();
    for (const row of subscriptionRows) {
      const plan = normalizePlan(row.plans);
      if (!plan) continue;

      const snapshot: ActiveSubscriptionSnapshot = {
        userId: row.user_id,
        tokensUsed: row.tokens_used,
        tokenBalance: row.token_balance,
        startedAt: row.started_at,
        plan,
      };

      const existing = subscriptionsByUser.get(row.user_id);
      if (!existing) {
        subscriptionsByUser.set(row.user_id, snapshot);
        continue;
      }

      if (compareByStartedAtDesc(snapshot, existing) < 0) {
        continue;
      }

      subscriptionsByUser.set(row.user_id, snapshot);
    }

    const buckets = buildBucketKeys(from, to, granularity);
    const bucketMap = new Map<string, BucketAccumulator>();
    const dailyTotals = new Map<string, number>();
    const heatmap = new Map<string, number>();
    const providerTotals = new Map<
      string,
      {
        provider_slug: string;
        provider_name: string;
        cost_per_token: number;
        tokens: number;
        estimated_cost_pkr: number;
      }
    >();

    const uniqueUsers = new Set<string>();

    for (const row of usageRows) {
      const createdAt = new Date(row.created_at);
      if (Number.isNaN(createdAt.getTime())) continue;

      const consumed = Math.max(0, row.tokens_consumed ?? 0);
      if (consumed <= 0) continue;

      uniqueUsers.add(row.user_id);

      const bucket = formatBucket(createdAt, granularity);
      const currentBucket =
        bucketMap.get(bucket) ??
        ({
          bucket,
          total_tokens: 0,
          tts_tokens: 0,
          clone_tokens: 0,
          style_tokens: 0,
          basic_tokens: 0,
          premium_tokens: 0,
          unique_users: new Set<string>(),
          estimated_cost_pkr: 0,
        } satisfies BucketAccumulator);

      currentBucket.total_tokens += consumed;
      currentBucket.unique_users.add(row.user_id);

      if (row.type === 'tts') {
        currentBucket.tts_tokens += consumed;
      } else if (row.type === 'clone') {
        currentBucket.clone_tokens += consumed;
      } else if (row.type === 'style') {
        currentBucket.style_tokens += consumed;
      }

      const activeSubscription = subscriptionsByUser.get(row.user_id);
      if (activeSubscription?.plan.slug === 'basic') {
        currentBucket.basic_tokens += consumed;
      } else if (activeSubscription?.plan.slug === 'premium') {
        currentBucket.premium_tokens += consumed;
      }

      const provider = row.provider_used ? providerBySlug.get(row.provider_used) : undefined;
      const providerCost = consumed * (provider?.cost_per_token ?? 0);
      currentBucket.estimated_cost_pkr += providerCost;

      bucketMap.set(bucket, currentBucket);

      const dayBucket = formatBucket(createdAt, 'day');
      dailyTotals.set(dayBucket, (dailyTotals.get(dayBucket) ?? 0) + consumed);

      const dayOfWeek = createdAt.getUTCDay();
      const hour = createdAt.getUTCHours();
      const heatmapKey = `${dayOfWeek}:${hour}`;
      heatmap.set(heatmapKey, (heatmap.get(heatmapKey) ?? 0) + consumed);

      if (provider) {
        const currentProvider = providerTotals.get(provider.slug) ?? {
          provider_slug: provider.slug,
          provider_name: provider.name,
          cost_per_token: provider.cost_per_token,
          tokens: 0,
          estimated_cost_pkr: 0,
        };

        currentProvider.tokens += consumed;
        currentProvider.estimated_cost_pkr += providerCost;
        providerTotals.set(provider.slug, currentProvider);
      }
    }

    const series = buckets.map((bucket) => {
      const entry = bucketMap.get(bucket);
      return {
        bucket,
        total_tokens: entry?.total_tokens ?? 0,
        tts_tokens: entry?.tts_tokens ?? 0,
        clone_tokens: entry?.clone_tokens ?? 0,
        style_tokens: entry?.style_tokens ?? 0,
        basic_tokens: entry?.basic_tokens ?? 0,
        premium_tokens: entry?.premium_tokens ?? 0,
        unique_users: entry?.unique_users.size ?? 0,
        estimated_cost_pkr: roundTo(entry?.estimated_cost_pkr ?? 0, 3),
      };
    });

    const peakDay = [...dailyTotals.entries()].sort((a, b) => b[1] - a[1])[0];

    const totalTokensConsumed = series.reduce((sum, row) => sum + row.total_tokens, 0);
    const averageTokensPerUser = uniqueUsers.size > 0 ? totalTokensConsumed / uniqueUsers.size : 0;

    const totalAllocatedTokens = [...subscriptionsByUser.values()].reduce(
      (sum, subscription) => sum + Math.max(0, subscription.plan.monthly_tokens),
      0,
    );

    const tokenUtilizationRate =
      totalAllocatedTokens > 0 ? (totalTokensConsumed / totalAllocatedTokens) * 100 : 0;

    const providerCostRows = [...providerTotals.values()]
      .map((row) => ({
        provider_slug: row.provider_slug,
        provider_name: row.provider_name,
        cost_per_1000_tokens: roundTo(row.cost_per_token * 1000, 3),
        tokens: row.tokens,
        token_share_pct:
          totalTokensConsumed > 0 ? roundTo((row.tokens / totalTokensConsumed) * 100, 2) : 0,
        estimated_cost_pkr: roundTo(row.estimated_cost_pkr, 3),
      }))
      .sort((a, b) => b.estimated_cost_pkr - a.estimated_cost_pkr);

    const totalEstimatedCost = providerCostRows.reduce(
      (sum, row) => sum + row.estimated_cost_pkr,
      0,
    );
    const estimatedRevenue = [...subscriptionsByUser.values()].reduce(
      (sum, subscription) => sum + subscription.plan.price_pkr,
      0,
    );

    const now = new Date();
    const currentMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const previousMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const previousMonthEnd = new Date(currentMonthStart.getTime() - 1);

    const [currentMonthTokens, previousMonthTokens] = await Promise.all([
      fetchTotalTokensInRange(admin, currentMonthStart, now),
      fetchTotalTokensInRange(admin, previousMonthStart, previousMonthEnd),
    ]);

    const growthRatePct =
      previousMonthTokens > 0
        ? ((currentMonthTokens - previousMonthTokens) / previousMonthTokens) * 100
        : currentMonthTokens > 0
          ? 100
          : 0;

    const daysElapsedInMonth = Math.max(
      1,
      Math.floor((now.getTime() - currentMonthStart.getTime()) / DAY_MS) + 1,
    );
    const daysInMonth = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0),
    ).getUTCDate();

    const projectedMonthTokens = (currentMonthTokens / daysElapsedInMonth) * daysInMonth;

    const planUtilizationMap = new Map<
      string,
      {
        plan_slug: string;
        plan_name: string;
        users: number;
        exhausted_users: number;
        utilization_sum: number;
        days_to_exhaust_sum: number;
        days_to_exhaust_count: number;
      }
    >();

    for (const subscription of subscriptionsByUser.values()) {
      const monthlyTokens = Math.max(1, subscription.plan.monthly_tokens);
      const consumed = Math.max(0, subscription.tokensUsed);
      const utilizationPct = (consumed / monthlyTokens) * 100;

      const startedAt = new Date(subscription.startedAt);
      const elapsedDays = Number.isNaN(startedAt.getTime())
        ? 1
        : Math.max(1, Math.ceil((now.getTime() - startedAt.getTime()) / DAY_MS));

      const burnRate = consumed / elapsedDays;
      const predictedDaysToExhaust =
        consumed >= monthlyTokens ? elapsedDays : burnRate > 0 ? monthlyTokens / burnRate : null;

      const willExhaustBeforeCycleEnd =
        predictedDaysToExhaust !== null && predictedDaysToExhaust <= 30;

      const entry = planUtilizationMap.get(subscription.plan.slug) ?? {
        plan_slug: subscription.plan.slug,
        plan_name: subscription.plan.name,
        users: 0,
        exhausted_users: 0,
        utilization_sum: 0,
        days_to_exhaust_sum: 0,
        days_to_exhaust_count: 0,
      };

      entry.users += 1;
      entry.utilization_sum += utilizationPct;

      if (willExhaustBeforeCycleEnd) {
        entry.exhausted_users += 1;
        entry.days_to_exhaust_sum += predictedDaysToExhaust ?? 0;
        entry.days_to_exhaust_count += 1;
      }

      planUtilizationMap.set(subscription.plan.slug, entry);
    }

    const plan_utilization = [...planUtilizationMap.values()]
      .map((entry) => {
        const exhaustedPct = entry.users > 0 ? (entry.exhausted_users / entry.users) * 100 : 0;
        const avgUtilizationPct = entry.users > 0 ? entry.utilization_sum / entry.users : 0;

        return {
          plan_slug: entry.plan_slug,
          plan_name: entry.plan_name,
          users: entry.users,
          exhausted_users: entry.exhausted_users,
          exhausted_pct: roundTo(exhaustedPct, 2),
          avg_utilization_pct: roundTo(avgUtilizationPct, 2),
          avg_days_to_exhaustion:
            entry.days_to_exhaust_count > 0
              ? roundTo(entry.days_to_exhaust_sum / entry.days_to_exhaust_count, 2)
              : null,
        };
      })
      .sort((a, b) => a.plan_name.localeCompare(b.plan_name, 'en', { sensitivity: 'base' }));

    const totalExhaustedUsers = plan_utilization.reduce((sum, row) => sum + row.exhausted_users, 0);
    const totalActiveUsers = plan_utilization.reduce((sum, row) => sum + row.users, 0);

    const usersExhaustingPct =
      totalActiveUsers > 0 ? (totalExhaustedUsers / totalActiveUsers) * 100 : 0;

    const avgDaysToExhaustion = (() => {
      const totals = plan_utilization.reduce(
        (acc, row) => {
          if (row.avg_days_to_exhaustion === null) return acc;
          return {
            weightedSum: acc.weightedSum + row.avg_days_to_exhaustion * row.exhausted_users,
            users: acc.users + row.exhausted_users,
          };
        },
        { weightedSum: 0, users: 0 },
      );

      if (totals.users === 0) return null;
      return roundTo(totals.weightedSum / totals.users, 2);
    })();

    const basicPlanSummary = plan_utilization.find((row) => row.plan_slug === 'basic');

    const recommendation =
      basicPlanSummary && basicPlanSummary.exhausted_pct >= 30
        ? `${roundTo(basicPlanSummary.exhausted_pct, 1)}% of Basic users are projected to exhaust tokens before cycle end; consider basic allotment review.`
        : usersExhaustingPct >= 20
          ? `${roundTo(usersExhaustingPct, 1)}% of active users are projected to exhaust monthly tokens; monitor plan consumption thresholds.`
          : 'Current utilization is within expected range across active plans.';

    const heatmapRows = DAY_LABELS.flatMap((dayLabel, dayIndex) =>
      Array.from({ length: 24 }, (_, hour) => {
        const key = `${dayIndex}:${hour}`;
        return {
          day_of_week: dayIndex,
          day_label: dayLabel,
          hour,
          tokens: heatmap.get(key) ?? 0,
        };
      }),
    );

    return jsonSuccess({
      period: {
        from: from.toISOString(),
        to: to.toISOString(),
        granularity,
      },
      summary: {
        total_tokens_consumed: totalTokensConsumed,
        average_tokens_per_user: roundTo(averageTokensPerUser, 2),
        peak_consumption_day: peakDay?.[0] ?? null,
        peak_consumption_tokens: peakDay?.[1] ?? 0,
        token_utilization_rate_pct: roundTo(tokenUtilizationRate, 2),
        month_over_month_growth_pct: roundTo(growthRatePct, 2),
        projected_month_tokens: roundTo(projectedMonthTokens, 2),
        current_month_tokens: currentMonthTokens,
        previous_month_tokens: previousMonthTokens,
        users_exhausting_before_cycle_pct: roundTo(usersExhaustingPct, 2),
        average_days_to_exhaustion: avgDaysToExhaustion,
        recommendation,
        estimated_provider_cost_pkr: roundTo(totalEstimatedCost, 3),
        estimated_subscription_revenue_pkr: estimatedRevenue,
        estimated_margin_pkr: roundTo(estimatedRevenue - totalEstimatedCost, 3),
      },
      series,
      heatmap: heatmapRows,
      plan_utilization,
      provider_costs: providerCostRows,
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[GET /api/admin/analytics/tokens] Failed to build token analytics:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load token analytics.', 500);
  }
}
