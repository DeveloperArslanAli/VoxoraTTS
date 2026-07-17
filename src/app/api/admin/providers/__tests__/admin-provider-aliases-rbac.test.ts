import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

vi.mock('@/lib/auth/api-guard', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/app/api/admin/providers/[id]/health/route', () => ({
  GET: vi.fn(),
  POST: vi.fn(),
}));

vi.mock('@/app/api/admin/circuit-breaker/[providerId]/override/route', () => ({
  POST: vi.fn(),
}));

import { requireAdmin } from '@/lib/auth/api-guard';
import {
  GET as canonicalHealthGet,
  POST as canonicalHealthPost,
} from '@/app/api/admin/providers/[id]/health/route';
import { POST as canonicalOverridePost } from '@/app/api/admin/circuit-breaker/[providerId]/override/route';
import {
  GET as aliasHealthGet,
  POST as aliasHealthPost,
} from '@/app/api/admin/providers/[id]/health-check/route';
import { POST as aliasCircuitResetPost } from '@/app/api/admin/providers/[id]/circuit-reset/route';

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

describe('Provider compatibility aliases', () => {
  const providerId = 'f1a2b3c4-2222-4abc-8def-1234567890ab';

  it('returns auth error for health-check alias when caller is unauthenticated', async () => {
    mockAdminAuthError(401, 'UNAUTHORIZED', 'Authentication required.');

    const response = await aliasHealthGet(
      new NextRequest(`http://localhost/api/admin/providers/${providerId}/health-check`, {
        method: 'GET',
      }),
      {
        params: Promise.resolve({ id: providerId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
    expect(canonicalHealthGet).not.toHaveBeenCalled();
  });

  it('delegates GET health-check alias to canonical provider health route', async () => {
    mockAdminAuthSuccess();

    vi.mocked(canonicalHealthGet).mockResolvedValue(
      NextResponse.json(
        {
          success: true,
          data: { provider: { id: providerId }, check: { healthy: true } },
        },
        { status: 200 },
      ) as never,
    );

    const request = new NextRequest(
      `http://localhost/api/admin/providers/${providerId}/health-check`,
      {
        method: 'GET',
      },
    );

    const response = await aliasHealthGet(request, {
      params: Promise.resolve({ id: providerId }),
    });

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(canonicalHealthGet).toHaveBeenCalledTimes(1);
  });

  it('delegates POST health-check alias to canonical provider health route', async () => {
    mockAdminAuthSuccess();

    vi.mocked(canonicalHealthPost).mockResolvedValue(
      NextResponse.json(
        {
          success: true,
          data: { provider: { id: providerId }, check: { healthy: true } },
        },
        { status: 200 },
      ) as never,
    );

    const request = new NextRequest(
      `http://localhost/api/admin/providers/${providerId}/health-check`,
      {
        method: 'POST',
      },
    );

    const response = await aliasHealthPost(request, {
      params: Promise.resolve({ id: providerId }),
    });

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(canonicalHealthPost).toHaveBeenCalledTimes(1);
  });

  it('delegates POST circuit-reset alias to circuit-breaker override with reset action', async () => {
    mockAdminAuthSuccess();

    vi.mocked(canonicalOverridePost).mockResolvedValue(
      NextResponse.json(
        {
          success: true,
          data: { action: 'reset', provider_id: providerId },
        },
        { status: 200 },
      ) as never,
    );

    const response = await aliasCircuitResetPost(
      new NextRequest(`http://localhost/api/admin/providers/${providerId}/circuit-reset`, {
        method: 'POST',
      }),
      {
        params: Promise.resolve({ id: providerId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(canonicalOverridePost).toHaveBeenCalledTimes(1);

    const [forwardedRequest, forwardedContext] = vi.mocked(canonicalOverridePost).mock.calls[0]!;
    const forwardedBody = await forwardedRequest.json();
    const resolvedParams = await forwardedContext.params;

    expect(forwardedBody).toEqual({ action: 'reset' });
    expect(resolvedParams).toEqual({ providerId });
  });

  it('returns auth error for circuit-reset alias when caller is not admin', async () => {
    mockAdminAuthError(403, 'FORBIDDEN', 'Admin access required.');

    const response = await aliasCircuitResetPost(
      new NextRequest(`http://localhost/api/admin/providers/${providerId}/circuit-reset`, {
        method: 'POST',
      }),
      {
        params: Promise.resolve({ id: providerId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
    expect(canonicalOverridePost).not.toHaveBeenCalled();
  });
});
