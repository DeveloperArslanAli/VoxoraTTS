import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/auth/api-guard', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(),
}));

import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { GET as listUsers } from '@/app/api/admin/users/route';
import { PATCH as patchUser } from '@/app/api/admin/users/[id]/route';

function uuid(seed: number) {
  return `00000000-0000-4000-8000-${String(seed).padStart(12, '0')}`;
}

function mockAdminAuthSuccess(userId = uuid(999)) {
  vi.mocked(requireAdmin).mockResolvedValue({
    user: {
      id: userId,
      email: 'admin@test.com',
      role: 'admin',
      displayName: 'Admin User',
    },
    profile: {
      id: userId,
      display_name: 'Admin User',
      avatar_url: null,
      role: 'admin',
      status: 'active',
      created_at: '',
      updated_at: '',
    },
    error: null,
  } as never);
}

function createListAdminClient(args: {
  profiles: Array<{
    id: string;
    display_name: string;
    avatar_url: string | null;
    role: 'user' | 'admin';
    status: 'active' | 'disabled';
    created_at: string;
  }>;
  subscriptions: Array<{
    user_id: string;
    token_balance: number;
    tokens_used: number;
    started_at: string;
    status: 'active' | 'canceled' | 'expired';
    plans: { name: string; slug: string };
  }>;
  usageRows: Array<{ user_id: string; created_at: string }>;
  authUsers: Array<{ id: string; email: string; last_sign_in_at: string | null }>;
}) {
  const usageLimit = vi.fn().mockResolvedValue({ data: args.usageRows, error: null });

  return {
    from: vi.fn((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockResolvedValue({
            data: args.profiles,
            error: null,
          }),
        };
      }

      if (table === 'subscriptions') {
        return {
          select: vi.fn().mockResolvedValue({
            data: args.subscriptions,
            error: null,
          }),
        };
      }

      if (table === 'usage_logs') {
        return {
          select: vi.fn(() => ({
            order: vi.fn(() => ({
              limit: usageLimit,
            })),
          })),
        };
      }

      throw new Error(`Unexpected table ${table}`);
    }),
    auth: {
      admin: {
        listUsers: vi.fn().mockResolvedValue({
          data: {
            users: args.authUsers,
          },
          error: null,
        }),
      },
    },
  };
}

function createPatchAdminClient(targetUserId: string) {
  const currentProfile = {
    id: targetUserId,
    role: 'user',
    status: 'active',
  };

  const updatedProfile = {
    id: targetUserId,
    role: 'admin',
    status: 'active',
    updated_at: '2026-04-06T12:00:00.000Z',
  };

  const auditInsert = vi.fn().mockResolvedValue({ error: null });

  const client = {
    from: vi.fn((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn().mockResolvedValue({
                data: currentProfile,
                error: null,
              }),
            })),
          })),
          update: vi.fn(() => ({
            eq: vi.fn(() => ({
              select: vi.fn(() => ({
                single: vi.fn().mockResolvedValue({
                  data: updatedProfile,
                  error: null,
                }),
              })),
            })),
          })),
        };
      }

      if (table === 'admin_audit_logs') {
        return {
          insert: auditInsert,
        };
      }

      throw new Error(`Unexpected table ${table}`);
    }),
  };

  return {
    client,
    auditInsert,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Admin users integration tests', () => {
  it('lists users with default pagination (page 1 = 20)', async () => {
    mockAdminAuthSuccess();

    const profiles = Array.from({ length: 25 }, (_, index) => ({
      id: uuid(index + 1),
      display_name: `User ${index + 1}`,
      avatar_url: null,
      role: index % 5 === 0 ? ('admin' as const) : ('user' as const),
      status: 'active' as const,
      created_at: `2026-03-${String((index % 28) + 1).padStart(2, '0')}T00:00:00.000Z`,
    }));

    const subscriptions = profiles.map((profile, index) => ({
      user_id: profile.id,
      token_balance: 1_000 + index,
      tokens_used: index * 10,
      started_at: '2026-03-01T00:00:00.000Z',
      status: 'active' as const,
      plans: {
        name: index % 2 === 0 ? 'Basic' : 'Premium',
        slug: index % 2 === 0 ? 'basic' : 'premium',
      },
    }));

    const usageRows = profiles.map((profile) => ({
      user_id: profile.id,
      created_at: '2026-04-06T10:00:00.000Z',
    }));

    const authUsers = profiles.map((profile, index) => ({
      id: profile.id,
      email: `user${index + 1}@example.com`,
      last_sign_in_at: '2026-04-06T11:00:00.000Z',
    }));

    vi.mocked(createAdminClient).mockResolvedValue(
      createListAdminClient({ profiles, subscriptions, usageRows, authUsers }) as never,
    );

    const response = await listUsers(
      new NextRequest('http://localhost/api/admin/users?page=1', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.pagination.page).toBe(1);
    expect(body.data.pagination.limit).toBe(20);
    expect(body.data.pagination.total_items).toBe(25);
    expect(body.data.items).toHaveLength(20);
  });

  it('applies search + role + plan filters correctly', async () => {
    mockAdminAuthSuccess();

    const premiumAdminId = uuid(111);

    const profiles = [
      {
        id: premiumAdminId,
        display_name: 'Premium Admin',
        avatar_url: null,
        role: 'admin' as const,
        status: 'active' as const,
        created_at: '2026-04-01T00:00:00.000Z',
      },
      {
        id: uuid(112),
        display_name: 'Basic User',
        avatar_url: null,
        role: 'user' as const,
        status: 'active' as const,
        created_at: '2026-04-01T00:00:00.000Z',
      },
    ];

    const subscriptions = [
      {
        user_id: premiumAdminId,
        token_balance: 2000,
        tokens_used: 100,
        started_at: '2026-04-01T00:00:00.000Z',
        status: 'active' as const,
        plans: { name: 'Premium', slug: 'premium' },
      },
      {
        user_id: uuid(112),
        token_balance: 1000,
        tokens_used: 50,
        started_at: '2026-04-01T00:00:00.000Z',
        status: 'active' as const,
        plans: { name: 'Basic', slug: 'basic' },
      },
    ];

    const usageRows = [
      { user_id: premiumAdminId, created_at: '2026-04-06T11:30:00.000Z' },
      { user_id: uuid(112), created_at: '2026-04-06T09:30:00.000Z' },
    ];

    const authUsers = [
      {
        id: premiumAdminId,
        email: 'premium.admin@example.com',
        last_sign_in_at: '2026-04-06T11:59:00.000Z',
      },
      {
        id: uuid(112),
        email: 'basic.user@example.com',
        last_sign_in_at: '2026-04-06T11:58:00.000Z',
      },
    ];

    vi.mocked(createAdminClient).mockResolvedValue(
      createListAdminClient({ profiles, subscriptions, usageRows, authUsers }) as never,
    );

    const response = await listUsers(
      new NextRequest(
        'http://localhost/api/admin/users?search=premium.admin&role=admin&plan=premium',
        {
          method: 'GET',
        },
      ),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.items).toHaveLength(1);
    expect(body.data.items[0].id).toBe(premiumAdminId);
    expect(body.data.items[0].role).toBe('admin');
    expect(body.data.items[0].plan.slug).toBe('premium');
  });

  it('updates role and writes admin audit entry', async () => {
    mockAdminAuthSuccess(uuid(998));

    const targetUserId = uuid(200);
    const { client, auditInsert } = createPatchAdminClient(targetUserId);

    vi.mocked(createAdminClient).mockResolvedValue(client as never);

    const response = await patchUser(
      new NextRequest(`http://localhost/api/admin/users/${targetUserId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'admin' }),
      }),
      {
        params: Promise.resolve({ id: targetUserId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.role).toBe('admin');
    expect(body.data.changed).toBe(true);
    expect(body.data.role_changed).toBe(true);
    expect(auditInsert).toHaveBeenCalledTimes(1);
  });

  it('blocks self-disable updates to prevent lockout', async () => {
    const adminId = uuid(777);
    mockAdminAuthSuccess(adminId);

    const response = await patchUser(
      new NextRequest(`http://localhost/api/admin/users/${adminId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'disabled' }),
      }),
      {
        params: Promise.resolve({ id: adminId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('LOCKOUT_PREVENTED');
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
