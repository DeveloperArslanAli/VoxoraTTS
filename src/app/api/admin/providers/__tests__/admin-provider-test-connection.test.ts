import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const { registryGetMock } = vi.hoisted(() => ({
  registryGetMock: vi.fn(),
}));

vi.mock('@/lib/auth/api-guard', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(),
}));

vi.mock('@/lib/providers/bootstrap', () => ({
  bootstrapProviders: vi.fn(),
}));

vi.mock('@/lib/providers/registry', () => ({
  ProviderRegistry: {
    getInstance: vi.fn(() => ({
      get: registryGetMock,
    })),
  },
}));

import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { POST as testConnectionPost } from '@/app/api/admin/providers/[id]/test-connection/route';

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

beforeEach(() => {
  vi.clearAllMocks();
});

describe('POST /api/admin/providers/[id]/test-connection', () => {
  it('returns auth error for non-admin callers', async () => {
    mockAdminAuthError(401, 'UNAUTHORIZED', 'Authentication required.');

    const response = await testConnectionPost(
      new NextRequest('http://localhost/api/admin/providers/bad-id/test-connection', {
        method: 'POST',
      }),
      {
        params: Promise.resolve({ id: 'bad-id' }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('returns 400 for invalid provider id', async () => {
    mockAdminAuthSuccess();

    const response = await testConnectionPost(
      new NextRequest('http://localhost/api/admin/providers/bad-id/test-connection', {
        method: 'POST',
      }),
      {
        params: Promise.resolve({ id: 'bad-id' }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('BAD_REQUEST');
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('returns 422 for probe mode when API endpoint is missing', async () => {
    mockAdminAuthSuccess();

    const single = vi.fn().mockResolvedValue({
      data: {
        id: 'f1a2b3c4-2222-4abc-8def-1234567890ab',
        name: 'Primary Provider',
        slug: 'primary-provider',
        enabled: true,
        api_endpoint: null,
      },
      error: null,
    });

    const from = vi.fn((table: string) => {
      if (table === 'provider_config') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({ single })),
          })),
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    });

    vi.mocked(createAdminClient).mockResolvedValue({ from } as never);

    const providerId = 'f1a2b3c4-2222-4abc-8def-1234567890ab';
    const response = await testConnectionPost(
      new NextRequest(`http://localhost/api/admin/providers/${providerId}/test-connection`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'probe',
        }),
      }),
      {
        params: Promise.resolve({ id: providerId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('runs adapter mode without persistence when requested', async () => {
    mockAdminAuthSuccess();

    const single = vi.fn().mockResolvedValue({
      data: {
        id: 'f1a2b3c4-2222-4abc-8def-1234567890ab',
        name: 'Primary Provider',
        slug: 'primary-provider',
        enabled: true,
        api_endpoint: 'https://api.openai.com/v1',
      },
      error: null,
    });

    const from = vi.fn((table: string) => {
      if (table === 'provider_config') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({ single })),
          })),
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    });

    vi.mocked(createAdminClient).mockResolvedValue({ from } as never);

    const healthCheck = vi.fn().mockResolvedValue({
      healthy: true,
      latencyMs: 123,
      message: 'Provider reachable.',
    });

    registryGetMock.mockReturnValue({ healthCheck });

    const providerId = 'f1a2b3c4-2222-4abc-8def-1234567890ab';
    const response = await testConnectionPost(
      new NextRequest(`http://localhost/api/admin/providers/${providerId}/test-connection`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'adapter',
          persist_result: false,
          timeout_ms: 5000,
        }),
      }),
      {
        params: Promise.resolve({ id: providerId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.persisted).toBe(false);
    expect(body.data.check.healthy).toBe(true);
    expect(healthCheck).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledTimes(1);
  });
});
