import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextResponse } from 'next/server';

vi.mock('@/lib/auth/api-guard', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/app/api/admin/overview/route', () => ({
  GET: vi.fn(),
}));

import { requireAdmin } from '@/lib/auth/api-guard';
import { GET as canonicalOverviewGet } from '@/app/api/admin/overview/route';
import { GET as aliasOverviewGet } from '@/app/api/admin/analytics/overview/route';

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

function mockAdminAuthSuccess() {
  vi.mocked(requireAdmin).mockResolvedValue({
    user: {
      id: 'f1a2b3c4-1111-4abc-8def-1234567890ab',
      email: 'admin@test.com',
      role: 'admin',
      displayName: 'Admin User',
    },
    profile: {
      id: 'f1a2b3c4-1111-4abc-8def-1234567890ab',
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

describe('GET /api/admin/analytics/overview compatibility alias', () => {
  it('returns 401 when caller is unauthenticated', async () => {
    mockAdminAuthError(401, 'UNAUTHORIZED', 'Authentication required.');

    const response = await aliasOverviewGet();
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
    expect(canonicalOverviewGet).not.toHaveBeenCalled();
  });

  it('delegates to canonical admin overview route for admin callers', async () => {
    mockAdminAuthSuccess();

    vi.mocked(canonicalOverviewGet).mockResolvedValue(
      NextResponse.json(
        {
          success: true,
          data: { summary: { users_total: 42 } },
        },
        { status: 200 },
      ) as never,
    );

    const response = await aliasOverviewGet();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.summary.users_total).toBe(42);
    expect(canonicalOverviewGet).toHaveBeenCalledTimes(1);
  });
});
