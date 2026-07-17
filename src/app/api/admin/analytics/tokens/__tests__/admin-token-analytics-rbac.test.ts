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
import { GET as tokenAnalyticsGet } from '@/app/api/admin/analytics/tokens/route';
import { GET as tokenUsersGet } from '@/app/api/admin/analytics/tokens/users/route';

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

function mockAdminAuthSuccess(userId = 'f1a2b3c4-1111-4abc-8def-1234567890ab') {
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

describe('GET /api/admin/analytics/tokens RBAC', () => {
  it('returns 401 when caller is unauthenticated', async () => {
    mockAdminAuthError(401, 'UNAUTHORIZED', 'Authentication required.');

    const response = await tokenAnalyticsGet(
      new NextRequest('http://localhost/api/admin/analytics/tokens', {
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

    const response = await tokenAnalyticsGet(
      new NextRequest('http://localhost/api/admin/analytics/tokens', {
        method: 'GET',
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
  });
});

describe('GET /api/admin/analytics/tokens validation guards', () => {
  it('returns 400 for invalid granularity', async () => {
    mockAdminAuthSuccess();

    const response = await tokenAnalyticsGet(
      new NextRequest('http://localhost/api/admin/analytics/tokens?granularity=minute', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('BAD_REQUEST');
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('returns 422 when date range exceeds max window', async () => {
    mockAdminAuthSuccess();

    const response = await tokenAnalyticsGet(
      new NextRequest('http://localhost/api/admin/analytics/tokens?from=2026-01-01&to=2026-05-01', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('RANGE_TOO_LARGE');
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});

describe('GET /api/admin/analytics/tokens/users validation guards', () => {
  it('returns 400 for invalid date input', async () => {
    mockAdminAuthSuccess();

    const response = await tokenUsersGet(
      new NextRequest('http://localhost/api/admin/analytics/tokens/users?from=not-a-date', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('BAD_REQUEST');
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
