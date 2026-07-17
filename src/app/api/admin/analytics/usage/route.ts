import { NextRequest, NextResponse } from 'next/server';

import type { Database } from '@/types/database';
import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';

type Granularity = 'day' | 'hour';
type AnalyticsTab = 'overview' | 'voices' | 'styles' | 'features';

type UsageLogRow = Pick<
  Database['public']['Tables']['usage_logs']['Row'],
  | 'user_id'
  | 'type'
  | 'status'
  | 'created_at'
  | 'provider_used'
  | 'voice_profile_id'
  | 'style_preset'
  | 'style_params'
>;

type TtsJobRow = Pick<
  Database['public']['Tables']['tts_jobs']['Row'],
  | 'user_id'
  | 'status'
  | 'provider_id'
  | 'voice_id'
  | 'style_id'
  | 'created_at'
  | 'started_at'
  | 'completed_at'
>;

type ProfileRow = Pick<
  Database['public']['Tables']['profiles']['Row'],
  'id' | 'role' | 'status' | 'display_name'
>;

type SubscriptionRow = Pick<
  Database['public']['Tables']['subscriptions']['Row'],
  'user_id' | 'started_at' | 'status'
> & {
  plans:
    | Pick<Database['public']['Tables']['plans']['Row'], 'id' | 'name' | 'slug' | 'monthly_tokens'>
    | Array<
        Pick<
          Database['public']['Tables']['plans']['Row'],
          'id' | 'name' | 'slug' | 'monthly_tokens'
        >
      >
    | null;
};

type ProviderRow = Pick<
  Database['public']['Tables']['provider_config']['Row'],
  'id' | 'slug' | 'name'
>;

type VoiceProfileRow = Pick<
  Database['public']['Tables']['voice_profiles']['Row'],
  'user_id' | 'model_type' | 'created_at' | 'status'
>;

type StylePresetRow = Pick<
  Database['public']['Tables']['style_presets']['Row'],
  'slug' | 'is_system'
>;

interface PlanSnapshot {
  user_id: string;
  started_at: string;
  plan_slug: string;
  plan_name: string;
  monthly_tokens: number;
}

interface GenerationBucket {
  bucket: string;
  total_generations: number;
  tts_count: number;
  clone_count: number;
  style_count: number;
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
        `Maximum range is ${MAX_RANGE_DAYS} days for usage analytics queries.`,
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

function parseTab(searchParams: URLSearchParams) {
  const raw = (searchParams.get('tab') ?? 'overview').toLowerCase();
  if (raw === 'overview' || raw === 'voices' || raw === 'styles' || raw === 'features') {
    return { tab: raw as AnalyticsTab, error: null };
  }

  return {
    tab: 'overview' as AnalyticsTab,
    error: jsonError('BAD_REQUEST', 'tab must be one of: overview, voices, styles, features.', 400),
  };
}

function formatBucket(date: Date, granularity: Granularity) {
  if (granularity === 'day') {
    return date.toISOString().slice(0, 10);
  }

  return startOfUtcHour(date).toISOString();
}

function buildBucketKeys(from: Date, to: Date, granularity: Granularity) {
  const step = granularity === 'day' ? DAY_MS : HOUR_MS;
  const cursor = granularity === 'day' ? startOfUtcDay(from) : startOfUtcHour(from);
  const end = granularity === 'day' ? startOfUtcDay(to) : startOfUtcHour(to);

  const buckets: string[] = [];
  while (cursor.getTime() <= end.getTime()) {
    buckets.push(formatBucket(cursor, granularity));
    cursor.setTime(cursor.getTime() + step);
  }

  return buckets;
}

function isEligibleProfile(profile: ProfileRow) {
  return profile.role !== 'admin' && profile.status === 'active';
}

function normalizePlan(raw: SubscriptionRow['plans']) {
  const candidate = Array.isArray(raw) ? (raw[0] ?? null) : raw;
  if (!candidate) return null;

  return {
    id: candidate.id,
    name: candidate.name,
    slug: candidate.slug,
    monthly_tokens: candidate.monthly_tokens,
  };
}

function compareByStartedAtDesc(a: PlanSnapshot, b: PlanSnapshot) {
  return new Date(b.started_at).getTime() - new Date(a.started_at).getTime();
}

function averageOrZero(values: number[]) {
  if (values.length === 0) return 0;
  const sum = values.reduce((acc, value) => acc + value, 0);
  return sum / values.length;
}

function trendPct(currentCount: number, previousCount: number) {
  if (previousCount <= 0) return currentCount > 0 ? 100 : 0;
  return ((currentCount - previousCount) / previousCount) * 100;
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { searchParams } = request.nextUrl;

  const rangeResult = parseRange(searchParams);
  if (rangeResult.error) return rangeResult.error;

  const granularityResult = parseGranularity(searchParams);
  if (granularityResult.error) return granularityResult.error;

  const tabResult = parseTab(searchParams);
  if (tabResult.error) return tabResult.error;

  const { from, to } = rangeResult;
  const { granularity } = granularityResult;
  const { tab } = tabResult;

  try {
    const admin = await createAdminClient();

    const queueDepthResult = await admin
      .from('tts_jobs')
      .select('user_id, status')
      .in('status', ['pending', 'processing']);

    const [
      profilesResult,
      usageLogsResult,
      ttsJobsResult,
      subscriptionsResult,
      providersResult,
      voiceProfilesResult,
      stylePresetsResult,
    ] = await Promise.all([
      admin.from('profiles').select('id, role, status, display_name'),
      admin
        .from('usage_logs')
        .select(
          'user_id, type, status, created_at, provider_used, voice_profile_id, style_preset, style_params',
        )
        .gte('created_at', from.toISOString())
        .lte('created_at', to.toISOString()),
      admin
        .from('tts_jobs')
        .select(
          'user_id, status, provider_id, voice_id, style_id, created_at, started_at, completed_at',
        )
        .gte('created_at', from.toISOString())
        .lte('created_at', to.toISOString()),
      admin
        .from('subscriptions')
        .select('user_id, started_at, status, plans(id, name, slug, monthly_tokens)')
        .eq('status', 'active'),
      admin.from('provider_config').select('id, slug, name'),
      admin.from('voice_profiles').select('user_id, model_type, created_at, status'),
      admin.from('style_presets').select('slug, is_system'),
    ]);

    const firstError =
      queueDepthResult.error ??
      profilesResult.error ??
      usageLogsResult.error ??
      ttsJobsResult.error ??
      subscriptionsResult.error ??
      providersResult.error ??
      voiceProfilesResult.error ??
      stylePresetsResult.error;

    if (firstError) {
      throw new Error(firstError.message);
    }

    const profiles = (profilesResult.data ?? []) as ProfileRow[];
    const usageLogs = (usageLogsResult.data ?? []) as UsageLogRow[];
    const ttsJobs = (ttsJobsResult.data ?? []) as TtsJobRow[];
    const subscriptions = (subscriptionsResult.data ?? []) as SubscriptionRow[];
    const providers = (providersResult.data ?? []) as ProviderRow[];
    const voiceProfiles = (voiceProfilesResult.data ?? []) as VoiceProfileRow[];
    const stylePresets = (stylePresetsResult.data ?? []) as StylePresetRow[];
    const queueRows = (queueDepthResult.data ?? []) as Array<Pick<TtsJobRow, 'user_id' | 'status'>>;

    const eligibleUserIds = new Set(
      profiles.filter(isEligibleProfile).map((profile) => profile.id),
    );

    const filteredUsageLogs = usageLogs.filter((row) => eligibleUserIds.has(row.user_id));
    const filteredTtsJobs = ttsJobs.filter((row) => eligibleUserIds.has(row.user_id));
    const filteredQueueRows = queueRows.filter((row) => eligibleUserIds.has(row.user_id));

    const providersById = new Map(providers.map((provider) => [provider.id, provider]));

    const subscriptionsByUser = new Map<string, PlanSnapshot>();
    for (const row of subscriptions) {
      if (!eligibleUserIds.has(row.user_id)) continue;

      const plan = normalizePlan(row.plans);
      if (!plan) continue;

      const nextSnapshot: PlanSnapshot = {
        user_id: row.user_id,
        started_at: row.started_at,
        plan_slug: plan.slug,
        plan_name: plan.name,
        monthly_tokens: plan.monthly_tokens,
      };

      const existing = subscriptionsByUser.get(row.user_id);
      if (!existing) {
        subscriptionsByUser.set(row.user_id, nextSnapshot);
        continue;
      }

      if (compareByStartedAtDesc(nextSnapshot, existing) > 0) {
        subscriptionsByUser.set(row.user_id, nextSnapshot);
      }
    }

    const generationBuckets = buildBucketKeys(from, to, granularity);
    const bucketMap = new Map<string, GenerationBucket>();

    const dailyTotals = new Map<string, number>();
    const hourlyTotals = new Map<number, number>();
    const hourlySelectedDayTotals = new Map<number, number>();
    const heatmapTotals = new Map<string, number>();

    let ttsCount = 0;
    let cloneCount = 0;
    let styleCount = 0;

    for (const row of filteredUsageLogs) {
      const createdAt = new Date(row.created_at);
      if (Number.isNaN(createdAt.getTime())) continue;

      const bucketKey = formatBucket(createdAt, granularity);
      const existingBucket =
        bucketMap.get(bucketKey) ??
        ({
          bucket: bucketKey,
          total_generations: 0,
          tts_count: 0,
          clone_count: 0,
          style_count: 0,
        } satisfies GenerationBucket);

      existingBucket.total_generations += 1;

      if (row.type === 'tts') {
        existingBucket.tts_count += 1;
        ttsCount += 1;
      } else if (row.type === 'clone') {
        existingBucket.clone_count += 1;
        cloneCount += 1;
      } else if (row.type === 'style') {
        existingBucket.style_count += 1;
        styleCount += 1;
      }

      bucketMap.set(bucketKey, existingBucket);

      const dayKey = createdAt.toISOString().slice(0, 10);
      dailyTotals.set(dayKey, (dailyTotals.get(dayKey) ?? 0) + 1);

      const hour = createdAt.getUTCHours();
      hourlyTotals.set(hour, (hourlyTotals.get(hour) ?? 0) + 1);

      const heatmapKey = `${createdAt.getUTCDay()}:${hour}`;
      heatmapTotals.set(heatmapKey, (heatmapTotals.get(heatmapKey) ?? 0) + 1);
    }

    const generation_series = generationBuckets.map((bucket) => {
      const row = bucketMap.get(bucket);
      return {
        bucket,
        total_generations: row?.total_generations ?? 0,
        tts_count: row?.tts_count ?? 0,
        clone_count: row?.clone_count ?? 0,
        style_count: row?.style_count ?? 0,
      };
    });

    const summary = {
      total_generations: filteredUsageLogs.length,
      standard_tts_count: ttsCount,
      clone_tts_count: cloneCount,
      styled_tts_count: styleCount,
      active_tts_jobs_count: filteredTtsJobs.filter((job) => job.status === 'processing').length,
    };

    const status_distribution = {
      completed: filteredTtsJobs.filter((job) => job.status === 'completed').length,
      failed: filteredTtsJobs.filter((job) => job.status === 'failed').length,
      timeout: filteredTtsJobs.filter((job) => job.status === 'timeout').length,
      pending: filteredTtsJobs.filter((job) => job.status === 'pending').length,
      processing: filteredTtsJobs.filter((job) => job.status === 'processing').length,
    };

    const planCountMap = new Map<
      string,
      { plan_slug: string; plan_name: string; generations: number }
    >();

    for (const row of filteredUsageLogs) {
      const subscription = subscriptionsByUser.get(row.user_id);
      const planSlug = subscription?.plan_slug ?? 'unassigned';
      const planName = subscription?.plan_name ?? 'Unassigned';

      const existing = planCountMap.get(planSlug) ?? {
        plan_slug: planSlug,
        plan_name: planName,
        generations: 0,
      };

      existing.generations += 1;
      planCountMap.set(planSlug, existing);
    }

    const plan_comparison = [...planCountMap.values()].sort(
      (a, b) => b.generations - a.generations,
    );

    const providerCountMap = new Map<
      string,
      {
        provider_slug: string;
        provider_name: string;
        jobs: number;
      }
    >();

    for (const job of filteredTtsJobs) {
      if (job.status !== 'completed') continue;
      if (!job.provider_id) continue;

      const provider = providersById.get(job.provider_id);
      const providerSlug = provider?.slug ?? 'unknown';
      const providerName = provider?.name ?? 'Unknown Provider';

      const existing = providerCountMap.get(providerSlug) ?? {
        provider_slug: providerSlug,
        provider_name: providerName,
        jobs: 0,
      };

      existing.jobs += 1;
      providerCountMap.set(providerSlug, existing);
    }

    const totalProviderJobs = [...providerCountMap.values()].reduce(
      (sum, row) => sum + row.jobs,
      0,
    );

    const provider_distribution = [...providerCountMap.values()]
      .map((row) => ({
        provider_slug: row.provider_slug,
        provider_name: row.provider_name,
        jobs: row.jobs,
        share_pct: totalProviderJobs > 0 ? roundTo((row.jobs / totalProviderJobs) * 100, 2) : 0,
      }))
      .sort((a, b) => b.jobs - a.jobs);

    const synthesisDurationsSec: number[] = [];
    const queueWaitSec: number[] = [];

    for (const job of filteredTtsJobs) {
      const createdAt = new Date(job.created_at);
      const startedAt = job.started_at ? new Date(job.started_at) : null;
      const completedAt = job.completed_at ? new Date(job.completed_at) : null;

      if (startedAt && !Number.isNaN(startedAt.getTime()) && !Number.isNaN(createdAt.getTime())) {
        const wait = (startedAt.getTime() - createdAt.getTime()) / 1000;
        if (wait >= 0) queueWaitSec.push(wait);
      }

      if (
        job.status === 'completed' &&
        startedAt &&
        completedAt &&
        !Number.isNaN(startedAt.getTime()) &&
        !Number.isNaN(completedAt.getTime())
      ) {
        const duration = (completedAt.getTime() - startedAt.getTime()) / 1000;
        if (duration >= 0) synthesisDurationsSec.push(duration);
      }
    }

    const hoursInRange = Math.max(1, Math.ceil((to.getTime() - from.getTime() + 1) / HOUR_MS));

    const pipeline_metrics = {
      total_jobs: filteredTtsJobs.length,
      avg_synthesis_duration_sec: roundTo(averageOrZero(synthesisDurationsSec), 2),
      avg_queue_wait_sec: roundTo(averageOrZero(queueWaitSec), 2),
      failure_rate_pct:
        filteredTtsJobs.length > 0
          ? roundTo(
              ((status_distribution.failed + status_distribution.timeout) /
                filteredTtsJobs.length) *
                100,
              2,
            )
          : 0,
      queue_depth: filteredQueueRows.length,
      jobs_completed_per_hour: roundTo(status_distribution.completed / hoursInRange, 3),
    };

    const heatmap = DAY_LABELS.flatMap((dayLabel, dayOfWeek) =>
      Array.from({ length: 24 }, (_, hour) => {
        const key = `${dayOfWeek}:${hour}`;
        return {
          day_of_week: dayOfWeek,
          day_label: dayLabel,
          hour,
          generation_count: heatmapTotals.get(key) ?? 0,
        };
      }),
    );

    const peakDay = [...dailyTotals.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    const totalDaysInRange = Math.max(1, buildBucketKeys(from, to, 'day').length);

    if (peakDay) {
      for (const row of filteredUsageLogs) {
        const createdAt = new Date(row.created_at);
        if (Number.isNaN(createdAt.getTime())) continue;

        const dayKey = createdAt.toISOString().slice(0, 10);
        if (dayKey !== peakDay) continue;

        const hour = createdAt.getUTCHours();
        hourlySelectedDayTotals.set(hour, (hourlySelectedDayTotals.get(hour) ?? 0) + 1);
      }
    }

    const daily_pattern = {
      selected_day: peakDay,
      points: Array.from({ length: 24 }, (_, hour) => ({
        hour,
        generation_count: hourlySelectedDayTotals.get(hour) ?? 0,
        average_generation_count: roundTo((hourlyTotals.get(hour) ?? 0) / totalDaysInRange, 2),
      })),
    };

    const styleSystemSlugSet = new Set(
      stylePresets.filter((preset) => preset.is_system).map((preset) => preset.slug),
    );

    const cloneProfileUsers = new Set(
      voiceProfiles
        .filter(
          (profile) =>
            eligibleUserIds.has(profile.user_id) &&
            profile.model_type === 'cloned' &&
            profile.status !== 'failed',
        )
        .map((profile) => profile.user_id),
    );

    const styleUsageUsers = new Set<string>();
    const customStyleUsers = new Set<string>();

    for (const row of filteredUsageLogs) {
      const hasStylePreset = Boolean(row.style_preset && row.style_preset.trim().length > 0);
      const hasStyleParams = row.style_params !== null;

      if (hasStylePreset || hasStyleParams) {
        styleUsageUsers.add(row.user_id);
      }

      const isCustomPreset =
        hasStylePreset && row.style_preset ? !styleSystemSlugSet.has(row.style_preset) : false;

      if (isCustomPreset || hasStyleParams) {
        customStyleUsers.add(row.user_id);
      }
    }

    const premiumUsers = new Set(
      [...subscriptionsByUser.values()]
        .filter((subscription) => subscription.plan_slug === 'premium')
        .map((subscription) => subscription.user_id),
    );

    const premiumCustomStyleUsersCount = [...customStyleUsers].filter((userId) =>
      premiumUsers.has(userId),
    ).length;

    const totalEligibleUsers = eligibleUserIds.size;

    const feature_adoption = [
      {
        feature_key: 'clone_profiles' as const,
        label: 'Archived Stream A Profiles',
        user_count: cloneProfileUsers.size,
        total_users: totalEligibleUsers,
        adoption_rate_pct:
          totalEligibleUsers > 0
            ? roundTo((cloneProfileUsers.size / totalEligibleUsers) * 100, 2)
            : 0,
      },
      {
        feature_key: 'style_presets' as const,
        label: 'Style Preset Usage',
        user_count: styleUsageUsers.size,
        total_users: totalEligibleUsers,
        adoption_rate_pct:
          totalEligibleUsers > 0
            ? roundTo((styleUsageUsers.size / totalEligibleUsers) * 100, 2)
            : 0,
      },
      {
        feature_key: 'premium_custom_styles' as const,
        label: 'Premium Custom Styles',
        user_count: premiumCustomStyleUsersCount,
        total_users: premiumUsers.size,
        adoption_rate_pct:
          premiumUsers.size > 0
            ? roundTo((premiumCustomStyleUsersCount / premiumUsers.size) * 100, 2)
            : 0,
      },
    ];

    const cloneFirstDates = (() => {
      const firstDateByUser = new Map<string, string>();

      for (const row of voiceProfiles) {
        if (!eligibleUserIds.has(row.user_id)) continue;
        if (row.model_type !== 'cloned') continue;

        const createdAt = new Date(row.created_at);
        if (Number.isNaN(createdAt.getTime())) continue;

        const dayKey = createdAt.toISOString().slice(0, 10);
        const existing = firstDateByUser.get(row.user_id);

        if (!existing || dayKey < existing) {
          firstDateByUser.set(row.user_id, dayKey);
        }
      }

      return [...firstDateByUser.values()].sort();
    })();

    const styleFirstDates = (() => {
      const firstDateByUser = new Map<string, string>();

      for (const row of filteredUsageLogs) {
        const hasStylePreset = Boolean(row.style_preset && row.style_preset.trim().length > 0);
        const hasStyleParams = row.style_params !== null;
        if (!hasStylePreset && !hasStyleParams) continue;

        const createdAt = new Date(row.created_at);
        if (Number.isNaN(createdAt.getTime())) continue;

        const dayKey = createdAt.toISOString().slice(0, 10);
        const existing = firstDateByUser.get(row.user_id);

        if (!existing || dayKey < existing) {
          firstDateByUser.set(row.user_id, dayKey);
        }
      }

      return [...firstDateByUser.values()].sort();
    })();

    const dailyBuckets = buildBucketKeys(from, to, 'day');
    let cloneCursor = 0;
    let styleCursor = 0;

    const adoption_over_time = dailyBuckets.map((bucket) => {
      while (cloneCursor < cloneFirstDates.length) {
        const cloneDate = cloneFirstDates[cloneCursor];
        if (!cloneDate || cloneDate > bucket) break;
        cloneCursor += 1;
      }

      while (styleCursor < styleFirstDates.length) {
        const styleDate = styleFirstDates[styleCursor];
        if (!styleDate || styleDate > bucket) break;
        styleCursor += 1;
      }

      return {
        bucket,
        clone_users_cumulative: cloneCursor,
        style_users_cumulative: styleCursor,
        clone_adoption_pct:
          totalEligibleUsers > 0 ? roundTo((cloneCursor / totalEligibleUsers) * 100, 2) : 0,
        style_adoption_pct:
          totalEligibleUsers > 0 ? roundTo((styleCursor / totalEligibleUsers) * 100, 2) : 0,
      };
    });

    const now = new Date();
    const currentWeekStart = startOfUtcDay(new Date(to.getTime() - 6 * DAY_MS));
    const previousWeekStart = startOfUtcDay(new Date(currentWeekStart.getTime() - 7 * DAY_MS));
    const previousWeekEnd = endOfUtcDay(new Date(currentWeekStart.getTime() - DAY_MS));

    const currentWeekGenerations = filteredUsageLogs.filter((row) => {
      const createdAt = new Date(row.created_at);
      return createdAt >= currentWeekStart && createdAt <= to;
    }).length;

    const previousWeekGenerations = filteredUsageLogs.filter((row) => {
      const createdAt = new Date(row.created_at);
      return createdAt >= previousWeekStart && createdAt <= previousWeekEnd;
    }).length;

    // Expose trend for overview consumers without creating synthetic metrics.
    const weekTrendPct = roundTo(trendPct(currentWeekGenerations, previousWeekGenerations), 2);

    return jsonSuccess({
      period: {
        from: from.toISOString(),
        to: to.toISOString(),
        granularity,
        tab,
      },
      summary,
      generation_series,
      status_distribution,
      plan_comparison,
      pipeline_metrics,
      provider_distribution,
      heatmap,
      daily_pattern,
      feature_adoption,
      adoption_over_time,
      weekly_generation_trend_pct: weekTrendPct,
      generated_at: now.toISOString(),
    });
  } catch (error) {
    console.error('[GET /api/admin/analytics/usage] Failed to build usage analytics:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load usage analytics.', 500);
  }
}
