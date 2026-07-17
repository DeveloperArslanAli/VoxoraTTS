import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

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
      get: vi.fn(),
    })),
  },
}));

import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { bootstrapProviders } from '@/lib/providers/bootstrap';
import { GET as providersGet } from '@/app/api/admin/providers/route';
import { PATCH as providerPatch } from '@/app/api/admin/providers/[id]/route';
import { POST as healthPost } from '@/app/api/admin/providers/[id]/health/route';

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

describe('GET /api/admin/providers RBAC', () => {
  it('returns 401 when caller is unauthenticated', async () => {
    mockAdminAuthError(401, 'UNAUTHORIZED', 'Authentication required.');

    const response = await providersGet();
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 403 when caller is not admin', async () => {
    mockAdminAuthError(403, 'FORBIDDEN', 'Admin access required.');

    const response = await providersGet();
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
  });
});

describe('POST /api/admin/providers/[id]/health safety rails', () => {
  it('returns 400 for invalid provider id', async () => {
    mockAdminAuthSuccess();

    const response = await healthPost(
      new NextRequest('http://localhost/api/admin/providers/bad-id/health', {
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

  it('returns 409 when provider is disabled', async () => {
    mockAdminAuthSuccess();

    const single = vi.fn().mockResolvedValue({
      data: {
        id: 'f1a2b3c4-1111-4abc-8def-1234567890ab',
        name: 'Primary Provider',
        slug: 'primary-provider',
        enabled: false,
      },
      error: null,
    });

    const eq = vi.fn(() => ({ single }));
    const select = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ select }));

    vi.mocked(createAdminClient).mockResolvedValue({
      from,
    } as never);

    const providerId = 'f1a2b3c4-1111-4abc-8def-1234567890ab';
    const response = await healthPost(
      new NextRequest(`http://localhost/api/admin/providers/${providerId}/health`, {
        method: 'POST',
      }),
      {
        params: Promise.resolve({ id: providerId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('PROVIDER_DISABLED');
    expect(bootstrapProviders).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/admin/providers/[id] safety rails', () => {
  it('returns 400 for invalid provider id', async () => {
    mockAdminAuthSuccess();

    const response = await providerPatch(
      new NextRequest('http://localhost/api/admin/providers/bad-id', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true }),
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

  it('returns 422 when no patch fields are provided', async () => {
    mockAdminAuthSuccess();
    const providerId = 'f1a2b3c4-1111-4abc-8def-1234567890ab';

    const response = await providerPatch(
      new NextRequest(`http://localhost/api/admin/providers/${providerId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
      {
        params: Promise.resolve({ id: providerId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('returns 404 when provider id is not found in provider config', async () => {
    mockAdminAuthSuccess();

    const providerId = 'f1a2b3c4-1111-4abc-8def-1234567890ab';

    const from = vi.fn((table: string) => {
      if (table === 'provider_config') {
        return {
          select: vi.fn().mockResolvedValue({
            data: [
              {
                id: 'f1a2b3c4-2222-4abc-8def-1234567890ab',
                name: 'Other Provider',
                slug: 'other-provider',
                enabled: true,
                weight: 100,
                priority: 1,
                quality_tier: 'standard',
                config: {
                  cost: { maxPerRequest: 0.05, dailyCap: 10, alertThreshold: 0.8 },
                  failover: { maxConsecutiveFailures: 5, cooldownSeconds: 30, autoRecovery: true },
                  circuitBreaker: {
                    failureThreshold: 5,
                    cooldownPeriodMs: 30000,
                    halfOpenMaxAttempts: 2,
                    monitorWindow: 60000,
                  },
                },
                updated_at: '2026-04-12T00:00:00.000Z',
              },
            ],
            error: null,
          }),
        };
      }

      return {
        insert: vi.fn().mockResolvedValue({ error: null }),
      };
    });

    vi.mocked(createAdminClient).mockResolvedValue({ from } as never);

    const response = await providerPatch(
      new NextRequest(`http://localhost/api/admin/providers/${providerId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ priority: 9 }),
      }),
      {
        params: Promise.resolve({ id: providerId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('NOT_FOUND');
  });

  it('returns normalized success payload when provider patch is valid', async () => {
    mockAdminAuthSuccess();

    const providerId = 'f1a2b3c4-1111-4abc-8def-1234567890ab';
    const nowIso = '2026-04-12T08:00:00.000Z';

    const providers = [
      {
        id: providerId,
        name: 'Primary Provider',
        slug: 'primary-provider',
        enabled: true,
        weight: 70,
        priority: 1,
        quality_tier: 'standard',
        config: {
          cost: { maxPerRequest: 0.05, dailyCap: 10, alertThreshold: 0.8 },
          failover: { maxConsecutiveFailures: 5, cooldownSeconds: 30, autoRecovery: true },
          circuitBreaker: {
            failureThreshold: 5,
            cooldownPeriodMs: 30000,
            halfOpenMaxAttempts: 2,
            monitorWindow: 60000,
          },
        },
        updated_at: nowIso,
      },
      {
        id: 'f1a2b3c4-2222-4abc-8def-1234567890ab',
        name: 'Backup Provider',
        slug: 'backup-provider',
        enabled: true,
        weight: 30,
        priority: 2,
        quality_tier: 'premium',
        config: {
          cost: { maxPerRequest: 0.05, dailyCap: 10, alertThreshold: 0.8 },
          failover: { maxConsecutiveFailures: 5, cooldownSeconds: 30, autoRecovery: true },
          circuitBreaker: {
            failureThreshold: 5,
            cooldownPeriodMs: 30000,
            halfOpenMaxAttempts: 2,
            monitorWindow: 60000,
          },
        },
        updated_at: nowIso,
      },
    ];

    const auditInsert = vi.fn().mockResolvedValue({ error: null });

    const from = vi.fn((table: string) => {
      if (table === 'provider_config') {
        return {
          select: vi.fn().mockResolvedValue({ data: providers, error: null }),
          update: vi.fn((payload: Record<string, unknown>) => ({
            eq: vi.fn((_field: string, id: string) => ({
              select: vi.fn(() => ({
                single: vi.fn().mockResolvedValue({
                  data: {
                    ...providers.find((provider) => provider.id === id),
                    ...payload,
                  },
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

      return {
        insert: vi.fn().mockResolvedValue({ error: null }),
      };
    });

    vi.mocked(createAdminClient).mockResolvedValue({ from } as never);

    const response = await providerPatch(
      new NextRequest(`http://localhost/api/admin/providers/${providerId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ priority: 9 }),
      }),
      {
        params: Promise.resolve({ id: providerId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.provider.id).toBe(providerId);
    expect(body.data.provider.priority).toBe(9);
    expect(body.data.changed_count).toBe(1);
    expect(body.data.normalized).toBe(true);
    expect(body.data.impacted_provider_ids).toEqual([providerId]);
    expect(auditInsert).toHaveBeenCalledTimes(1);
  });
});
