import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

vi.mock('@/lib/auth/api-guard', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(),
}));

import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { GET as listUsersGET } from '@/app/api/admin/users/route';
import { PATCH as userPatch } from '@/app/api/admin/users/[id]/route';

function mockAdminAuthError(
  status: 401 | 403,
  code: 'UNAUTHORIZED' | 'FORBIDDEN',
  message: string,
) {
  vi.mocked(requireAdmin).mockResolvedValue({
    user: null,
    profile: null,
    error: NextResponse.json(
      {
        success: false,
        error: { code, message },
      },
      { status },
    ),
  } as never);
}

function mockAdminAuthSuccess(userId: string) {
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

beforeEach(() => {
  vi.clearAllMocks();
});

describe('GET /api/admin/users RBAC', () => {
  it('returns 401 when caller is unauthenticated', async () => {
    mockAdminAuthError(401, 'UNAUTHORIZED', 'Authentication required.');

    const response = await listUsersGET(
      new NextRequest('http://localhost/api/admin/users', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 403 when caller is not admin', async () => {
    mockAdminAuthError(403, 'FORBIDDEN', 'Admin access required.');

    const response = await listUsersGET(
      new NextRequest('http://localhost/api/admin/users', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
  });
});

describe('PATCH /api/admin/users/[id] safety rails', () => {
  const adminId = 'f1a2b3c4-1111-4abc-8def-1234567890ab';
  const targetAdminId = 'f1a2b3c4-2222-4abc-8def-1234567890ab';

  it('blocks self role downgrade to user', async () => {
    mockAdminAuthSuccess(adminId);

    const response = await userPatch(
      new NextRequest(`http://localhost/api/admin/users/${adminId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'user' }),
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

  it('blocks self disable attempt', async () => {
    mockAdminAuthSuccess(adminId);

    const response = await userPatch(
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

  it('blocks demoting the last active admin account', async () => {
    mockAdminAuthSuccess(adminId);

    const single = vi.fn().mockResolvedValue({
      data: {
        id: targetAdminId,
        role: 'admin',
        status: 'active',
      },
      error: null,
    });

    const selectTargetProfile = vi.fn(() => ({
      eq: vi.fn(() => ({
        single,
      })),
    }));

    const selectActiveAdminCount = vi.fn(() => ({
      eq: vi.fn(() => ({
        eq: vi.fn().mockResolvedValue({
          count: 1,
          error: null,
        }),
      })),
    }));

    const from = vi
      .fn()
      .mockReturnValueOnce({ select: selectTargetProfile })
      .mockReturnValueOnce({ select: selectActiveAdminCount });

    vi.mocked(createAdminClient).mockResolvedValue({
      from,
    } as never);

    const response = await userPatch(
      new NextRequest(`http://localhost/api/admin/users/${targetAdminId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'user' }),
      }),
      {
        params: Promise.resolve({ id: targetAdminId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('LOCKOUT_PREVENTED');
    expect(body.error.message).toContain('last active admin');
    expect(from).toHaveBeenCalledTimes(2);
  });
});
