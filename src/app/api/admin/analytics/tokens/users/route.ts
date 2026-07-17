import { NextRequest, NextResponse } from 'next/server';

import type { Database } from '@/types/database';
import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';

type PlanFilter = 'all' | 'basic' | 'premium';
type UsageFilter = 'all' | 'high' | 'low';
type SortField = 'user' | 'plan' | 'allocated' | 'consumed' | 'remaining' | 'utilization';
type SortOrder = 'asc' | 'desc';

type SubscriptionRow = Pick<
  Database['public']['Tables']['subscriptions']['Row'],
  'user_id' | 'token_balance' | 'tokens_used' | 'started_at'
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

type ProfileRow = Pick<Database['public']['Tables']['profiles']['Row'], 'id' | 'display_name'>;
type UsageRow = Pick<
  Database['public']['Tables']['usage_logs']['Row'],
  'user_id' | 'tokens_consumed' | 'created_at' | 'status'
>;

interface UserUsageItem {
  user_id: string;
  display_name: string;
  plan_name: string;
  plan_slug: string;
  tokens_allocated: number;
  tokens_consumed: number;
  tokens_remaining: number;
  utilization_pct: number;
  is_top_consumer: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 93;
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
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
        `Maximum range is ${MAX_RANGE_DAYS} days for token analytics queries.`,
        422,
      ),
    };
  }

  return { from, to, error: null };
}

function normalizePlan(raw: SubscriptionRow['plans']): {
  id: string;
  name: string;
  slug: string;
  monthly_tokens: number;
} | null {
  const candidate = Array.isArray(raw) ? (raw[0] ?? null) : raw;
  if (!candidate) return null;

  return {
    id: candidate.id,
    name: candidate.name,
    slug: candidate.slug,
    monthly_tokens: candidate.monthly_tokens,
  };
}

function parseIntParam(raw: string | null, fallback: number) {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function compareUsers(a: UserUsageItem, b: UserUsageItem, sort: SortField, order: SortOrder) {
  let compare = 0;

  if (sort === 'user') {
    compare = a.display_name.localeCompare(b.display_name, 'en', { sensitivity: 'base' });
  } else if (sort === 'plan') {
    compare = a.plan_name.localeCompare(b.plan_name, 'en', { sensitivity: 'base' });
  } else if (sort === 'allocated') {
    compare = a.tokens_allocated - b.tokens_allocated;
  } else if (sort === 'consumed') {
    compare = a.tokens_consumed - b.tokens_consumed;
  } else if (sort === 'remaining') {
    compare = a.tokens_remaining - b.tokens_remaining;
  } else {
    compare = a.utilization_pct - b.utilization_pct;
  }

  return order === 'asc' ? compare : -compare;
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { searchParams } = request.nextUrl;

  const rangeResult = parseRange(searchParams);
  if (rangeResult.error) return rangeResult.error;

  const rawPlan = (searchParams.get('plan') ?? 'all').toLowerCase();
  const rawUsage = (searchParams.get('usage') ?? 'all').toLowerCase();
  const rawSort = (searchParams.get('sort') ?? 'consumed').toLowerCase();
  const rawOrder = (searchParams.get('order') ?? 'desc').toLowerCase();
  const search = (searchParams.get('search') ?? '').trim().toLowerCase();

  const planFilter: PlanFilter =
    rawPlan === 'basic' || rawPlan === 'premium' || rawPlan === 'all' ? rawPlan : 'all';
  const usageFilter: UsageFilter =
    rawUsage === 'high' || rawUsage === 'low' || rawUsage === 'all' ? rawUsage : 'all';
  const sort: SortField =
    rawSort === 'user' ||
    rawSort === 'plan' ||
    rawSort === 'allocated' ||
    rawSort === 'consumed' ||
    rawSort === 'remaining' ||
    rawSort === 'utilization'
      ? rawSort
      : 'consumed';
  const order: SortOrder = rawOrder === 'asc' ? 'asc' : 'desc';

  const page = parseIntParam(searchParams.get('page'), 1);
  const limit = Math.min(MAX_LIMIT, parseIntParam(searchParams.get('limit'), DEFAULT_LIMIT));

  try {
    const admin = await createAdminClient();
    const { from, to } = rangeResult;

    const [subscriptionsResult, profilesResult, usageResult] = await Promise.all([
      admin
        .from('subscriptions')
        .select(
          'user_id, token_balance, tokens_used, started_at, plans(id, name, slug, monthly_tokens)',
        )
        .eq('status', 'active'),
      admin.from('profiles').select('id, display_name'),
      admin
        .from('usage_logs')
        .select('user_id, tokens_consumed, created_at, status')
        .eq('status', 'completed')
        .gte('created_at', from.toISOString())
        .lte('created_at', to.toISOString()),
    ]);

    const firstError = subscriptionsResult.error ?? profilesResult.error ?? usageResult.error;
    if (firstError) {
      throw new Error(firstError.message);
    }

    const subscriptions = (subscriptionsResult.data ?? []) as SubscriptionRow[];
    const profiles = (profilesResult.data ?? []) as ProfileRow[];
    const usageRows = (usageResult.data ?? []) as UsageRow[];

    const profileById = new Map(profiles.map((profile) => [profile.id, profile]));

    const consumedByUser = new Map<string, number>();
    for (const row of usageRows) {
      const current = consumedByUser.get(row.user_id) ?? 0;
      consumedByUser.set(row.user_id, current + Math.max(0, row.tokens_consumed ?? 0));
    }

    const combined: UserUsageItem[] = [];

    for (const subscription of subscriptions) {
      const plan = normalizePlan(subscription.plans);
      if (!plan) continue;

      const allocated = Math.max(0, plan.monthly_tokens);
      const consumed = consumedByUser.get(subscription.user_id) ?? 0;
      const remaining = Math.max(0, allocated - consumed);
      const utilizationPct = allocated > 0 ? (consumed / allocated) * 100 : 0;

      const profile = profileById.get(subscription.user_id);

      combined.push({
        user_id: subscription.user_id,
        display_name: profile?.display_name?.trim() || 'Unnamed User',
        plan_name: plan.name,
        plan_slug: plan.slug,
        tokens_allocated: allocated,
        tokens_consumed: consumed,
        tokens_remaining: remaining,
        utilization_pct: Number(utilizationPct.toFixed(2)),
        is_top_consumer: false,
      });
    }

    const filtered = combined.filter((item) => {
      if (planFilter !== 'all' && item.plan_slug !== planFilter) {
        return false;
      }

      if (usageFilter === 'high' && item.utilization_pct <= 80) {
        return false;
      }

      if (usageFilter === 'low' && item.utilization_pct >= 20) {
        return false;
      }

      if (search) {
        const matchesUser = item.display_name.toLowerCase().includes(search);
        const matchesPlan = item.plan_name.toLowerCase().includes(search);
        if (!matchesUser && !matchesPlan) return false;
      }

      return true;
    });

    const sorted = [...filtered].sort((a, b) => compareUsers(a, b, sort, order));

    const topConsumerIds = new Set(
      [...sorted]
        .sort((a, b) => b.tokens_consumed - a.tokens_consumed)
        .slice(0, 3)
        .map((item) => item.user_id),
    );

    const withHighlights = sorted.map((item) => ({
      ...item,
      is_top_consumer: topConsumerIds.has(item.user_id),
    }));

    const totalItems = withHighlights.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / limit));
    const normalizedPage = Math.min(page, totalPages);
    const start = (normalizedPage - 1) * limit;

    const pagedItems = withHighlights.slice(start, start + limit);

    return jsonSuccess({
      items: pagedItems,
      pagination: {
        page: normalizedPage,
        limit,
        total_items: totalItems,
        total_pages: totalPages,
        has_next: normalizedPage < totalPages,
        has_prev: normalizedPage > 1,
      },
      filters: {
        from: from.toISOString(),
        to: to.toISOString(),
        plan: planFilter,
        usage: usageFilter,
        sort,
        order,
        search,
      },
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error(
      '[GET /api/admin/analytics/tokens/users] Failed to load user token usage:',
      error,
    );
    return jsonError('INTERNAL_ERROR', 'Failed to load token usage users.', 500);
  }
}
