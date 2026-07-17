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
import { GET as providersAnalyticsGet } from '@/app/api/admin/analytics/providers/route';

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

describe('GET /api/admin/analytics/providers RBAC', () => {
  it('returns 401 when caller is unauthenticated', async () => {
    mockAdminAuthError(401, 'UNAUTHORIZED', 'Authentication required.');

    const response = await providersAnalyticsGet(
      new NextRequest('http://localhost/api/admin/analytics/providers', {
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

    const response = await providersAnalyticsGet(
      new NextRequest('http://localhost/api/admin/analytics/providers', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
  });
});

describe('GET /api/admin/analytics/providers validation guards', () => {
  it('returns 400 when date input is invalid', async () => {
    mockAdminAuthSuccess();

    const response = await providersAnalyticsGet(
      new NextRequest('http://localhost/api/admin/analytics/providers?from=bad-date', {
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

    const response = await providersAnalyticsGet(
      new NextRequest(
        'http://localhost/api/admin/analytics/providers?from=2026-01-01&to=2026-05-10',
        {
          method: 'GET',
        },
      ),
    );

    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('RANGE_TOO_LARGE');
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('returns provider analytics summary for valid range', async () => {
    mockAdminAuthSuccess();

    const providers = [
      {
        id: 'f1a2b3c4-1000-4abc-8def-1234567890ab',
        name: 'Primary Provider',
        slug: 'primary-provider',
        enabled: true,
        weight: 70,
        priority: 1,
        quality_tier: 'standard',
        cost_per_token: 0.01,
      },
      {
        id: 'f1a2b3c4-2000-4abc-8def-1234567890ab',
        name: 'Backup Provider',
        slug: 'backup-provider',
        enabled: true,
        weight: 30,
        priority: 2,
        quality_tier: 'premium',
        cost_per_token: 0.015,
      },
    ];

    const usageRows = [
      {
        provider_used: 'primary-provider',
        status: 'completed',
        latency_ms: 120,
        tokens_consumed: 100,
        created_at: '2026-04-01T10:00:00.000Z',
      },
      {
        provider_used: 'primary-provider',
        status: 'failed',
        latency_ms: null,
        tokens_consumed: 0,
        created_at: '2026-04-01T10:10:00.000Z',
      },
      {
        provider_used: 'backup-provider',
        status: 'completed',
        latency_ms: 180,
        tokens_consumed: 50,
        created_at: '2026-04-01T11:00:00.000Z',
      },
    ];

    const healthLogs = [
      {
        provider_id: 'f1a2b3c4-1000-4abc-8def-1234567890ab',
        is_healthy: true,
        latency_ms: 90,
        checked_at: '2026-04-01T10:00:00.000Z',
      },
      {
        provider_id: 'f1a2b3c4-1000-4abc-8def-1234567890ab',
        is_healthy: false,
        latency_ms: 250,
        checked_at: '2026-04-01T10:05:00.000Z',
      },
      {
        provider_id: 'f1a2b3c4-2000-4abc-8def-1234567890ab',
        is_healthy: true,
        latency_ms: 140,
        checked_at: '2026-04-01T11:05:00.000Z',
      },
    ];

    const adminClient = {
      from: vi.fn((table: string) => {
        if (table === 'provider_config') {
          return {
            select: vi.fn().mockResolvedValue({ data: providers, error: null }),
          };
        }

        if (table === 'usage_logs') {
          return {
            select: vi.fn(() => ({
              gte: vi.fn(() => ({
                lte: vi.fn().mockResolvedValue({ data: usageRows, error: null }),
              })),
            })),
          };
        }

        if (table === 'provider_health_logs') {
          return {
            select: vi.fn(() => ({
              gte: vi.fn(() => ({
                lte: vi.fn().mockResolvedValue({ data: healthLogs, error: null }),
              })),
            })),
          };
        }

        throw new Error(`Unexpected table ${table}`);
      }),
    };

    vi.mocked(createAdminClient).mockResolvedValue(adminClient as never);

    const response = await providersAnalyticsGet(
      new NextRequest(
        'http://localhost/api/admin/analytics/providers?from=2026-04-01&to=2026-04-07',
        { method: 'GET' },
      ),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.summary.providers_total).toBe(2);
    expect(body.data.summary.active_providers).toBe(2);
    expect(body.data.summary.requests_total).toBe(3);
    expect(body.data.summary.tokens_consumed).toBe(150);
    expect(body.data.providers).toHaveLength(2);
    expect(body.data.providers[0].provider.slug).toBe('primary-provider');
    expect(body.data.providers[0].metrics.requests_total).toBe(2);
    expect(body.data.providers[0].metrics.request_success_rate).toBe(50);
    expect(body.data.providers[0].metrics.health_checks_total).toBe(2);
  });
});
