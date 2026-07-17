import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { mockRegistryGet, mockRecordHealthCheck } = vi.hoisted(() => ({
  mockRegistryGet: vi.fn(),
  mockRecordHealthCheck: vi.fn(),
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
      get: mockRegistryGet,
    })),
  },
}));

vi.mock('@/lib/services/provider-health-service', () => ({
  ProviderHealthService: class {
    recordHealthCheck = mockRecordHealthCheck;
  },
}));

import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { normalizeProviderWeights } from '@/lib/validations/provider-config';
import { GET as providersGet } from '@/app/api/admin/providers/route';
import { POST as providerHealthPost } from '@/app/api/admin/providers/[id]/health/route';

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

describe('Admin provider integration tests', () => {
  it('returns provider list with health and latency metrics', async () => {
    mockAdminAuthSuccess();

    const providerRows = [
      {
        id: '00000000-0000-4000-8000-000000000101',
        name: 'Primary Provider',
        slug: 'primary-provider',
        enabled: true,
        weight: 70,
        priority: 1,
        quality_tier: 'standard',
        api_endpoint: null,
        timeout_ms: 8000,
        capabilities: {},
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8000-000000000102',
        name: 'Backup Provider',
        slug: 'backup-provider',
        enabled: false,
        weight: 30,
        priority: 20,
        quality_tier: 'standard',
        api_endpoint: null,
        timeout_ms: 9000,
        capabilities: {},
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ];

    const healthRows = [
      {
        provider_id: '00000000-0000-4000-8000-000000000101',
        status: 'healthy',
        circuit_state: 'closed',
        last_checked_at: '2026-04-06T12:00:00.000Z',
      },
    ];

    const logRows = [
      {
        provider_id: '00000000-0000-4000-8000-000000000101',
        is_healthy: true,
        latency_ms: 120,
        checked_at: '2026-04-06T11:59:00.000Z',
      },
      {
        provider_id: '00000000-0000-4000-8000-000000000101',
        is_healthy: false,
        latency_ms: 300,
        checked_at: '2026-04-06T11:58:00.000Z',
      },
    ];

    const adminClient = {
      from: vi.fn((table: string) => {
        if (table === 'provider_config') {
          return {
            select: vi.fn(() => ({
              order: vi.fn(() => ({
                order: vi.fn().mockResolvedValue({ data: providerRows, error: null }),
              })),
            })),
          };
        }

        if (table === 'provider_health') {
          return {
            select: vi.fn().mockResolvedValue({ data: healthRows, error: null }),
          };
        }

        if (table === 'provider_health_logs') {
          return {
            select: vi.fn(() => ({
              gte: vi.fn().mockResolvedValue({ data: logRows, error: null }),
            })),
          };
        }

        throw new Error(`Unexpected table ${table}`);
      }),
    };

    vi.mocked(createAdminClient).mockResolvedValue(adminClient as never);

    const response = await providersGet();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.providers).toHaveLength(2);
    expect(body.data.providers[0].status).toBe('healthy');
    expect(body.data.providers[0].metrics_1h.checks_count).toBe(2);
    expect(body.data.providers[1].status).toBe('disabled');
  });

  it('runs manual health check and persists updated health state', async () => {
    mockAdminAuthSuccess();

    const providerId = '00000000-0000-4000-8000-000000000201';

    const adminClient = {
      from: vi.fn((table: string) => {
        if (table === 'provider_config') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                single: vi.fn().mockResolvedValue({
                  data: {
                    id: providerId,
                    name: 'Primary Provider',
                    slug: 'primary-provider',
                    enabled: true,
                  },
                  error: null,
                }),
              })),
            })),
          };
        }

        if (table === 'provider_health_logs') {
          return {
            insert: vi.fn().mockResolvedValue({ error: null }),
          };
        }

        throw new Error(`Unexpected table ${table}`);
      }),
    };

    vi.mocked(createAdminClient).mockResolvedValue(adminClient as never);

    mockRegistryGet.mockReturnValue({
      healthCheck: vi.fn().mockResolvedValue({
        healthy: true,
        latencyMs: 145,
        message: 'ok',
      }),
    });

    mockRecordHealthCheck.mockResolvedValue({
      status: 'healthy',
      circuit_state: 'closed',
      success_rate: 100,
      failure_count: 0,
      last_checked_at: '2026-04-06T12:05:00.000Z',
    });

    const response = await providerHealthPost(
      new NextRequest(`http://localhost/api/admin/providers/${providerId}/health`, {
        method: 'POST',
      }),
      {
        params: Promise.resolve({ id: providerId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.provider.id).toBe(providerId);
    expect(body.data.check.healthy).toBe(true);
    expect(body.data.health.status).toBe('healthy');
    expect(mockRecordHealthCheck).toHaveBeenCalledWith(providerId, true, 145);
  });

  it('normalizes provider weights for routing distribution', () => {
    const weights = normalizeProviderWeights([
      { id: 'a', enabled: true, weight: 80 },
      { id: 'b', enabled: true, weight: 20 },
      { id: 'c', enabled: false, weight: 50 },
    ]);

    expect(weights.get('a')).toBe(80);
    expect(weights.get('b')).toBe(20);
    expect(weights.get('c')).toBe(0);
    expect((weights.get('a') ?? 0) + (weights.get('b') ?? 0)).toBe(100);
  });
});
