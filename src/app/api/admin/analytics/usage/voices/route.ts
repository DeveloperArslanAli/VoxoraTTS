import { NextRequest, NextResponse } from 'next/server';

import type { Database } from '@/types/database';
import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';

type UsageLogRow = Pick<
  Database['public']['Tables']['usage_logs']['Row'],
  'user_id' | 'voice_profile_id' | 'style_preset' | 'created_at' | 'status'
>;

type TtsJobRow = Pick<
  Database['public']['Tables']['tts_jobs']['Row'],
  'user_id' | 'voice_id' | 'style_id' | 'created_at' | 'status'
>;

type ProfileRow = Pick<Database['public']['Tables']['profiles']['Row'], 'id' | 'role' | 'status'>;

type SystemVoiceRow = Pick<Database['public']['Tables']['system_voices']['Row'], 'id' | 'name'>;
type VoiceProfileRow = Pick<
  Database['public']['Tables']['voice_profiles']['Row'],
  'id' | 'name' | 'user_id'
>;
type StylePresetRow = Pick<
  Database['public']['Tables']['style_presets']['Row'],
  'id' | 'slug' | 'name'
>;

type SupabaseErrorLike = {
  code?: string | null;
  message?: string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 93;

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

function isEligibleProfile(profile: ProfileRow) {
  return profile.role !== 'admin' && profile.status === 'active';
}

function trendPct(currentCount: number, previousCount: number) {
  if (previousCount <= 0) return currentCount > 0 ? 100 : 0;
  return ((currentCount - previousCount) / previousCount) * 100;
}

function isMissingTableError(error: SupabaseErrorLike | null | undefined, tableName: string) {
  if (!error) return false;

  const code = (error.code ?? '').toUpperCase();
  const message = (error.message ?? '').toLowerCase();
  const qualified = `public.${tableName}`.toLowerCase();

  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    message.includes(`could not find the table '${qualified}'`) ||
    message.includes(`relation \"${tableName}\" does not exist`) ||
    message.includes(`relation \"${qualified}\" does not exist`)
  );
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { searchParams } = request.nextUrl;

  const rangeResult = parseRange(searchParams);
  if (rangeResult.error) return rangeResult.error;

  const { from, to } = rangeResult;

  const currentWeekStart = startOfUtcDay(new Date(to.getTime() - 6 * DAY_MS));
  const previousWeekStart = startOfUtcDay(new Date(currentWeekStart.getTime() - 7 * DAY_MS));
  const previousWeekEnd = endOfUtcDay(new Date(currentWeekStart.getTime() - DAY_MS));

  try {
    const admin = await createAdminClient();

    const [
      profilesResult,
      systemVoicesResult,
      cloneVoicesResult,
      stylePresetsResult,
      jobsPeriodResult,
      jobsWeeklyResult,
      usagePeriodResult,
      usageWeeklyResult,
    ] = await Promise.all([
      admin.from('profiles').select('id, role, status'),
      admin.from('system_voices').select('id, name').eq('is_active', true),
      admin.from('voice_profiles').select('id, name, user_id').eq('status', 'ready'),
      admin.from('style_presets').select('id, slug, name'),
      admin
        .from('tts_jobs')
        .select('user_id, voice_id, style_id, created_at, status')
        .eq('status', 'completed')
        .gte('created_at', from.toISOString())
        .lte('created_at', to.toISOString()),
      admin
        .from('tts_jobs')
        .select('user_id, voice_id, style_id, created_at, status')
        .eq('status', 'completed')
        .gte('created_at', previousWeekStart.toISOString())
        .lte('created_at', to.toISOString()),
      admin
        .from('usage_logs')
        .select('user_id, voice_profile_id, style_preset, created_at, status')
        .eq('status', 'completed')
        .gte('created_at', from.toISOString())
        .lte('created_at', to.toISOString()),
      admin
        .from('usage_logs')
        .select('user_id, voice_profile_id, style_preset, created_at, status')
        .eq('status', 'completed')
        .gte('created_at', previousWeekStart.toISOString())
        .lte('created_at', to.toISOString()),
    ]);

    const systemVoicesMissing = isMissingTableError(systemVoicesResult.error, 'system_voices');
    const cloneVoicesMissing = isMissingTableError(cloneVoicesResult.error, 'voice_profiles');
    const stylePresetsMissing = isMissingTableError(stylePresetsResult.error, 'style_presets');

    const firstError =
      profilesResult.error ??
      jobsPeriodResult.error ??
      jobsWeeklyResult.error ??
      usagePeriodResult.error ??
      usageWeeklyResult.error ??
      (!systemVoicesMissing ? systemVoicesResult.error : null) ??
      (!cloneVoicesMissing ? cloneVoicesResult.error : null) ??
      (!stylePresetsMissing ? stylePresetsResult.error : null);

    if (firstError) {
      throw new Error(firstError.message);
    }

    const warnings: string[] = [];
    if (systemVoicesMissing) {
      warnings.push(
        'System voice analytics are unavailable because public.system_voices is missing. Apply pending migrations.',
      );
    }

    if (cloneVoicesMissing) {
      warnings.push(
        'Clone voice analytics are unavailable because public.voice_profiles is missing. Apply pending migrations.',
      );
    }

    if (stylePresetsMissing) {
      warnings.push(
        'Style analytics are unavailable because public.style_presets is missing. Apply pending migrations.',
      );
    }

    const profiles = (profilesResult.data ?? []) as ProfileRow[];
    const systemVoices = systemVoicesMissing
      ? ([] as SystemVoiceRow[])
      : ((systemVoicesResult.data ?? []) as SystemVoiceRow[]);
    const cloneVoices = cloneVoicesMissing
      ? ([] as VoiceProfileRow[])
      : ((cloneVoicesResult.data ?? []) as VoiceProfileRow[]);
    const stylePresets = stylePresetsMissing
      ? ([] as StylePresetRow[])
      : ((stylePresetsResult.data ?? []) as StylePresetRow[]);
    const jobsPeriod = (jobsPeriodResult.data ?? []) as TtsJobRow[];
    const jobsWeekly = (jobsWeeklyResult.data ?? []) as TtsJobRow[];
    const usagePeriod = (usagePeriodResult.data ?? []) as UsageLogRow[];
    const usageWeekly = (usageWeeklyResult.data ?? []) as UsageLogRow[];

    const eligibleUserIds = new Set(
      profiles.filter(isEligibleProfile).map((profile) => profile.id),
    );

    const systemVoiceById = new Map(systemVoices.map((voice) => [voice.id, voice]));
    const cloneVoiceById = new Map(
      cloneVoices
        .filter((voice) => eligibleUserIds.has(voice.user_id))
        .map((voice) => [voice.id, voice]),
    );
    const stylePresetById = new Map(stylePresets.map((preset) => [preset.id, preset]));
    const stylePresetBySlug = new Map(stylePresets.map((preset) => [preset.slug, preset]));

    const systemPeriodCounts = new Map<string, number>();
    const systemCurrentWeekCounts = new Map<string, number>();
    const systemPreviousWeekCounts = new Map<string, number>();

    for (const row of jobsPeriod) {
      if (!eligibleUserIds.has(row.user_id)) continue;
      if (!row.voice_id) continue;
      if (!systemVoiceById.has(row.voice_id)) continue;

      systemPeriodCounts.set(row.voice_id, (systemPeriodCounts.get(row.voice_id) ?? 0) + 1);
    }

    for (const row of jobsWeekly) {
      if (!eligibleUserIds.has(row.user_id)) continue;
      if (!row.voice_id) continue;
      if (!systemVoiceById.has(row.voice_id)) continue;

      const createdAt = new Date(row.created_at);
      if (Number.isNaN(createdAt.getTime())) continue;

      if (createdAt >= currentWeekStart && createdAt <= to) {
        systemCurrentWeekCounts.set(
          row.voice_id,
          (systemCurrentWeekCounts.get(row.voice_id) ?? 0) + 1,
        );
      } else if (createdAt >= previousWeekStart && createdAt <= previousWeekEnd) {
        systemPreviousWeekCounts.set(
          row.voice_id,
          (systemPreviousWeekCounts.get(row.voice_id) ?? 0) + 1,
        );
      }
    }

    const system_voices = [...systemPeriodCounts.entries()]
      .map(([voiceId, usageCount]) => {
        const voice = systemVoiceById.get(voiceId);
        const currentWeek = systemCurrentWeekCounts.get(voiceId) ?? 0;
        const previousWeek = systemPreviousWeekCounts.get(voiceId) ?? 0;

        return {
          voice_id: voiceId,
          voice_name: voice?.name ?? 'Unknown System Voice',
          voice_type: 'system' as const,
          usage_count: usageCount,
          current_week_count: currentWeek,
          previous_week_count: previousWeek,
          trend_pct: roundTo(trendPct(currentWeek, previousWeek), 2),
        };
      })
      .sort((a, b) => b.usage_count - a.usage_count)
      .slice(0, 10);

    const clonePeriodCounts = new Map<string, number>();
    const cloneCurrentWeekCounts = new Map<string, number>();
    const clonePreviousWeekCounts = new Map<string, number>();

    for (const row of usagePeriod) {
      if (!eligibleUserIds.has(row.user_id)) continue;
      if (!row.voice_profile_id) continue;
      if (!cloneVoiceById.has(row.voice_profile_id)) continue;

      clonePeriodCounts.set(
        row.voice_profile_id,
        (clonePeriodCounts.get(row.voice_profile_id) ?? 0) + 1,
      );
    }

    for (const row of usageWeekly) {
      if (!eligibleUserIds.has(row.user_id)) continue;
      if (!row.voice_profile_id) continue;
      if (!cloneVoiceById.has(row.voice_profile_id)) continue;

      const createdAt = new Date(row.created_at);
      if (Number.isNaN(createdAt.getTime())) continue;

      if (createdAt >= currentWeekStart && createdAt <= to) {
        cloneCurrentWeekCounts.set(
          row.voice_profile_id,
          (cloneCurrentWeekCounts.get(row.voice_profile_id) ?? 0) + 1,
        );
      } else if (createdAt >= previousWeekStart && createdAt <= previousWeekEnd) {
        clonePreviousWeekCounts.set(
          row.voice_profile_id,
          (clonePreviousWeekCounts.get(row.voice_profile_id) ?? 0) + 1,
        );
      }
    }

    const clone_voices = [...clonePeriodCounts.entries()]
      .map(([voiceId, usageCount]) => {
        const voice = cloneVoiceById.get(voiceId);
        const currentWeek = cloneCurrentWeekCounts.get(voiceId) ?? 0;
        const previousWeek = clonePreviousWeekCounts.get(voiceId) ?? 0;

        return {
          voice_id: voiceId,
          voice_name: voice?.name ?? 'Unknown Clone Voice',
          voice_type: 'clone' as const,
          usage_count: usageCount,
          current_week_count: currentWeek,
          previous_week_count: previousWeek,
          trend_pct: roundTo(trendPct(currentWeek, previousWeek), 2),
        };
      })
      .sort((a, b) => b.usage_count - a.usage_count)
      .slice(0, 10);

    const stylePeriodCounts = new Map<string, number>();
    const styleCurrentWeekCounts = new Map<string, number>();
    const stylePreviousWeekCounts = new Map<string, number>();

    for (const row of usagePeriod) {
      if (!eligibleUserIds.has(row.user_id)) continue;
      if (!row.style_preset) continue;

      stylePeriodCounts.set(row.style_preset, (stylePeriodCounts.get(row.style_preset) ?? 0) + 1);
    }

    for (const row of jobsPeriod) {
      if (!eligibleUserIds.has(row.user_id)) continue;
      if (!row.style_id) continue;

      const stylePreset = stylePresetById.get(row.style_id);
      if (!stylePreset) continue;
      stylePeriodCounts.set(stylePreset.slug, (stylePeriodCounts.get(stylePreset.slug) ?? 0) + 1);
    }

    for (const row of usageWeekly) {
      if (!eligibleUserIds.has(row.user_id)) continue;
      if (!row.style_preset) continue;

      const createdAt = new Date(row.created_at);
      if (Number.isNaN(createdAt.getTime())) continue;

      if (createdAt >= currentWeekStart && createdAt <= to) {
        styleCurrentWeekCounts.set(
          row.style_preset,
          (styleCurrentWeekCounts.get(row.style_preset) ?? 0) + 1,
        );
      } else if (createdAt >= previousWeekStart && createdAt <= previousWeekEnd) {
        stylePreviousWeekCounts.set(
          row.style_preset,
          (stylePreviousWeekCounts.get(row.style_preset) ?? 0) + 1,
        );
      }
    }

    for (const row of jobsWeekly) {
      if (!eligibleUserIds.has(row.user_id)) continue;
      if (!row.style_id) continue;

      const stylePreset = stylePresetById.get(row.style_id);
      if (!stylePreset) continue;

      const createdAt = new Date(row.created_at);
      if (Number.isNaN(createdAt.getTime())) continue;

      if (createdAt >= currentWeekStart && createdAt <= to) {
        styleCurrentWeekCounts.set(
          stylePreset.slug,
          (styleCurrentWeekCounts.get(stylePreset.slug) ?? 0) + 1,
        );
      } else if (createdAt >= previousWeekStart && createdAt <= previousWeekEnd) {
        stylePreviousWeekCounts.set(
          stylePreset.slug,
          (stylePreviousWeekCounts.get(stylePreset.slug) ?? 0) + 1,
        );
      }
    }

    const style_popularity = [...stylePeriodCounts.entries()]
      .map(([styleKey, usageCount]) => {
        const stylePreset = stylePresetBySlug.get(styleKey);
        const currentWeek = styleCurrentWeekCounts.get(styleKey) ?? 0;
        const previousWeek = stylePreviousWeekCounts.get(styleKey) ?? 0;

        return {
          style_key: styleKey,
          style_name: stylePreset?.name ?? styleKey,
          usage_count: usageCount,
          current_week_count: currentWeek,
          previous_week_count: previousWeek,
          trend_pct: roundTo(trendPct(currentWeek, previousWeek), 2),
        };
      })
      .sort((a, b) => b.usage_count - a.usage_count)
      .slice(0, 10);

    return jsonSuccess({
      period: {
        from: from.toISOString(),
        to: to.toISOString(),
      },
      system_voices,
      clone_voices,
      style_popularity,
      warnings: warnings.length > 0 ? warnings : undefined,
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error(
      '[GET /api/admin/analytics/usage/voices] Failed to load usage voice analytics:',
      error,
    );
    return jsonError('INTERNAL_ERROR', 'Failed to load usage voice analytics.', 500);
  }
}
