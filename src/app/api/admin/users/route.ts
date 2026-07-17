import { NextRequest, NextResponse } from 'next/server';

import type { Database } from '@/types/database';
import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';

type RoleEnum = Database['public']['Enums']['role_enum'];
type StatusEnum = Database['public']['Enums']['status_enum'];

type PlanFilter = 'all' | 'basic' | 'premium' | 'none';
type SortField = 'name' | 'joined' | 'last_active' | 'token_balance';
type SortOrder = 'asc' | 'desc';

type UserAuthSnapshot = {
  email: string;
  lastSignInAt: string | null;
};

type PlanSummary = {
  name: string;
  slug: string;
};

type UserListItem = {
  id: string;
  display_name: string;
  avatar_url: string | null;
  email: string;
  role: RoleEnum;
  status: StatusEnum;
  joined_at: string;
  plan: PlanSummary | null;
  token_balance: number;
  last_active_at: string | null;
};

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

function parseIntParam(value: string | null, fallback: number) {
  const parsed = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function normalizePlan(rawPlan: unknown): PlanSummary | null {
  if (!rawPlan) return null;

  const plan = Array.isArray(rawPlan) ? rawPlan[0] : rawPlan;
  if (!plan || typeof plan !== 'object') return null;

  const candidate = plan as { name?: unknown; slug?: unknown };
  if (typeof candidate.name !== 'string' || typeof candidate.slug !== 'string') return null;

  return {
    name: candidate.name,
    slug: candidate.slug,
  };
}

async function listAllAuthUsers(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
): Promise<Map<string, UserAuthSnapshot>> {
  const result = new Map<string, UserAuthSnapshot>();
  const perPage = 1000;

  let page = 1;
  while (page <= 100) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) {
      throw new Error(`Failed to list auth users: ${error.message}`);
    }

    const users = data.users ?? [];

    for (const user of users) {
      result.set(user.id, {
        email: user.email ?? '',
        lastSignInAt: user.last_sign_in_at ?? null,
      });
    }

    if (users.length < perPage) break;
    page += 1;
  }

  return result;
}

function compareBySort(a: UserListItem, b: UserListItem, sort: SortField, order: SortOrder) {
  let compare = 0;

  if (sort === 'name') {
    compare = a.display_name.localeCompare(b.display_name, 'en', { sensitivity: 'base' });
  } else if (sort === 'joined') {
    compare = new Date(a.joined_at).getTime() - new Date(b.joined_at).getTime();
  } else if (sort === 'last_active') {
    const aValue = a.last_active_at ? new Date(a.last_active_at).getTime() : 0;
    const bValue = b.last_active_at ? new Date(b.last_active_at).getTime() : 0;
    compare = aValue - bValue;
  } else if (sort === 'token_balance') {
    compare = a.token_balance - b.token_balance;
  }

  return order === 'asc' ? compare : -compare;
}

export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const { searchParams } = request.nextUrl;

    const page = parseIntParam(searchParams.get('page'), 1);
    const limit = Math.min(MAX_LIMIT, parseIntParam(searchParams.get('limit'), DEFAULT_LIMIT));

    const roleFilterRaw = (searchParams.get('role') ?? 'all').toLowerCase();
    const statusFilterRaw = (searchParams.get('status') ?? 'all').toLowerCase();
    const planFilterRaw = (searchParams.get('plan') ?? 'all').toLowerCase();
    const search = (searchParams.get('search') ?? '').trim().toLowerCase();
    const sortRaw = (searchParams.get('sort') ?? 'joined').toLowerCase();
    const orderRaw = (searchParams.get('order') ?? 'desc').toLowerCase();

    const roleFilter: RoleEnum | 'all' =
      roleFilterRaw === 'user' || roleFilterRaw === 'admin' ? roleFilterRaw : 'all';
    const statusFilter: StatusEnum | 'all' =
      statusFilterRaw === 'active' || statusFilterRaw === 'disabled' ? statusFilterRaw : 'all';
    const planFilter: PlanFilter =
      planFilterRaw === 'basic' ||
      planFilterRaw === 'premium' ||
      planFilterRaw === 'none' ||
      planFilterRaw === 'all'
        ? planFilterRaw
        : 'all';
    const sort: SortField =
      sortRaw === 'name' ||
      sortRaw === 'joined' ||
      sortRaw === 'last_active' ||
      sortRaw === 'token_balance'
        ? sortRaw
        : 'joined';
    const order: SortOrder = orderRaw === 'asc' ? 'asc' : 'desc';

    const admin = await createAdminClient();

    const [profilesResult, subscriptionsResult, usageResult, authUsersMap] = await Promise.all([
      admin.from('profiles').select('id, display_name, avatar_url, role, status, created_at'),
      admin
        .from('subscriptions')
        .select('user_id, token_balance, status, started_at, plans(name, slug)'),
      admin
        .from('usage_logs')
        .select('user_id, created_at')
        .order('created_at', { ascending: false })
        .limit(5000),
      listAllAuthUsers(admin),
    ]);

    if (profilesResult.error) {
      throw new Error(profilesResult.error.message);
    }
    if (subscriptionsResult.error) {
      throw new Error(subscriptionsResult.error.message);
    }
    if (usageResult.error) {
      throw new Error(usageResult.error.message);
    }

    const profiles = profilesResult.data ?? [];
    const subscriptions = subscriptionsResult.data ?? [];
    const usageRows = usageResult.data ?? [];

    const subscriptionByUserId = new Map<string, (typeof subscriptions)[number]>();
    for (const subscription of subscriptions) {
      if (subscription.status !== 'active') continue;

      const current = subscriptionByUserId.get(subscription.user_id);
      if (!current) {
        subscriptionByUserId.set(subscription.user_id, subscription);
        continue;
      }

      const currentStarted = current.started_at ? new Date(current.started_at).getTime() : 0;
      const candidateStarted = subscription.started_at
        ? new Date(subscription.started_at).getTime()
        : 0;

      if (candidateStarted > currentStarted) {
        subscriptionByUserId.set(subscription.user_id, subscription);
      }
    }

    const latestActivityByUserId = new Map<string, string>();
    for (const row of usageRows) {
      if (!latestActivityByUserId.has(row.user_id)) {
        latestActivityByUserId.set(row.user_id, row.created_at);
      }
    }

    const combined: UserListItem[] = profiles.map((profile) => {
      const authSnapshot = authUsersMap.get(profile.id);
      const activeSubscription = subscriptionByUserId.get(profile.id);
      const plan = normalizePlan(activeSubscription?.plans ?? null);

      return {
        id: profile.id,
        display_name: profile.display_name ?? 'Unnamed User',
        avatar_url: profile.avatar_url,
        email: authSnapshot?.email ?? '',
        role: profile.role,
        status: profile.status,
        joined_at: profile.created_at,
        plan,
        token_balance: activeSubscription?.token_balance ?? 0,
        last_active_at:
          latestActivityByUserId.get(profile.id) ?? authSnapshot?.lastSignInAt ?? null,
      };
    });

    const filtered = combined.filter((user) => {
      if (roleFilter !== 'all' && user.role !== roleFilter) return false;
      if (statusFilter !== 'all' && user.status !== statusFilter) return false;

      if (planFilter !== 'all') {
        const slug = user.plan?.slug ?? 'none';
        if (slug !== planFilter) return false;
      }

      if (search) {
        const nameMatch = user.display_name.toLowerCase().includes(search);
        const emailMatch = user.email.toLowerCase().includes(search);
        if (!nameMatch && !emailMatch) return false;
      }

      return true;
    });

    const sorted = filtered.sort((a, b) => compareBySort(a, b, sort, order));

    const totalItems = sorted.length;
    const totalPages = Math.ceil(totalItems / limit);
    const start = (page - 1) * limit;
    const items = sorted.slice(start, start + limit);

    return jsonSuccess({
      items,
      pagination: {
        page,
        limit,
        total_items: totalItems,
        total_pages: totalPages,
        has_next: page < totalPages,
        has_prev: page > 1,
      },
      filters: {
        search,
        role: roleFilter,
        status: statusFilter,
        plan: planFilter,
        sort,
        order,
      },
    });
  } catch (error) {
    console.error('[GET /api/admin/users] Failed to load users:', error);
    return jsonError('INTERNAL_ERROR', 'Failed to load admin users list.', 500);
  }
}
