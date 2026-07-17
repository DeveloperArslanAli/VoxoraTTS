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
import { GET as usageAnalyticsGet } from '@/app/api/admin/analytics/usage/route';
import { GET as usageVoicesGet } from '@/app/api/admin/analytics/usage/voices/route';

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

describe('GET /api/admin/analytics/usage RBAC', () => {
  it('returns 401 when caller is unauthenticated', async () => {
    mockAdminAuthError(401, 'UNAUTHORIZED', 'Authentication required.');

    const response = await usageAnalyticsGet(
      new NextRequest('http://localhost/api/admin/analytics/usage', {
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

    const response = await usageAnalyticsGet(
      new NextRequest('http://localhost/api/admin/analytics/usage', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
  });
});

describe('GET /api/admin/analytics/usage validation guards', () => {
  it('returns 400 for invalid tab', async () => {
    mockAdminAuthSuccess();

    const response = await usageAnalyticsGet(
      new NextRequest('http://localhost/api/admin/analytics/usage?tab=invalid', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('BAD_REQUEST');
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('returns 400 for invalid granularity', async () => {
    mockAdminAuthSuccess();

    const response = await usageAnalyticsGet(
      new NextRequest('http://localhost/api/admin/analytics/usage?granularity=minute', {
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

    const response = await usageAnalyticsGet(
      new NextRequest('http://localhost/api/admin/analytics/usage?from=2026-01-01&to=2026-05-01', {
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

describe('GET /api/admin/analytics/usage/voices validation guards', () => {
  it('returns 400 for invalid date input', async () => {
    mockAdminAuthSuccess();

    const response = await usageVoicesGet(
      new NextRequest('http://localhost/api/admin/analytics/usage/voices?from=not-a-date', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('BAD_REQUEST');
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('returns degraded voice analytics when optional system_voices table is missing', async () => {
    mockAdminAuthSuccess();

    const makeRangeQuery = (result: { data: unknown; error: unknown }) => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          gte: vi.fn(() => ({
            lte: vi.fn().mockResolvedValue(result),
          })),
        })),
      })),
    });

    const from = vi.fn((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockResolvedValue({
            data: [
              {
                id: 'f1a2b3c4-1111-4abc-8def-1234567890ab',
                role: 'user',
                status: 'active',
              },
            ],
            error: null,
          }),
        };
      }

      if (table === 'system_voices') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({
              data: null,
              error: {
                code: '42P01',
                message: 'relation "system_voices" does not exist',
              },
            }),
          })),
        };
      }

      if (table === 'voice_profiles') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ data: [], error: null }),
          })),
        };
      }

      if (table === 'style_presets') {
        return {
          select: vi.fn().mockResolvedValue({ data: [], error: null }),
        };
      }

      if (table === 'tts_jobs') {
        return makeRangeQuery({ data: [], error: null });
      }

      if (table === 'usage_logs') {
        return makeRangeQuery({ data: [], error: null });
      }

      return {
        select: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
    });

    vi.mocked(createAdminClient).mockResolvedValue({ from } as never);

    const response = await usageVoicesGet(
      new NextRequest('http://localhost/api/admin/analytics/usage/voices', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.system_voices).toEqual([]);
    expect(body.data.clone_voices).toEqual([]);
    expect(body.data.style_popularity).toEqual([]);
    expect(body.data.warnings).toEqual(
      expect.arrayContaining([expect.stringContaining('public.system_voices')]),
    );
  });
});
