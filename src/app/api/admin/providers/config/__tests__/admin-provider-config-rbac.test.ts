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
import { GET as configGet, PUT as configPut } from '@/app/api/admin/providers/config/route';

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

describe('GET /api/admin/providers/config RBAC', () => {
  it('returns 401 when caller is unauthenticated', async () => {
    mockAdminAuthError(401, 'UNAUTHORIZED', 'Authentication required.');

    const response = await configGet();
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 403 when caller is not admin', async () => {
    mockAdminAuthError(403, 'FORBIDDEN', 'Admin access required.');

    const response = await configGet();
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
  });
});

describe('PUT /api/admin/providers/config validation guards', () => {
  it('returns 422 when all providers are disabled', async () => {
    mockAdminAuthSuccess();

    const response = await configPut(
      new NextRequest('http://localhost/api/admin/providers/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providers: [
            {
              id: 'f1a2b3c4-1111-4abc-8def-1234567890ab',
              enabled: false,
              weight: 0,
              priority: 0,
              config: {
                cost: {
                  maxPerRequest: 0.05,
                  dailyCap: 10,
                  alertThreshold: 0.8,
                },
                failover: {
                  maxConsecutiveFailures: 5,
                  cooldownSeconds: 30,
                  autoRecovery: true,
                },
              },
            },
          ],
        }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('returns 422 for cooldown outside allowed range', async () => {
    mockAdminAuthSuccess();

    const response = await configPut(
      new NextRequest('http://localhost/api/admin/providers/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providers: [
            {
              id: 'f1a2b3c4-1111-4abc-8def-1234567890ab',
              enabled: true,
              weight: 100,
              priority: 0,
              config: {
                cost: {
                  maxPerRequest: 0.05,
                  dailyCap: 10,
                  alertThreshold: 0.8,
                },
                failover: {
                  maxConsecutiveFailures: 5,
                  cooldownSeconds: 5,
                  autoRecovery: true,
                },
              },
            },
          ],
        }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
