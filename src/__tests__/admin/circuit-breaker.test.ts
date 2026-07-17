import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { mockEnsureRow } = vi.hoisted(() => ({
  mockEnsureRow: vi.fn(),
}));

vi.mock('@/lib/auth/api-guard', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(),
}));

vi.mock('@/lib/services/provider-health-service', () => ({
  ProviderHealthService: class {
    ensureRow = mockEnsureRow;
  },
}));

import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { CircuitBreakerManager } from '@/lib/providers/circuit-breaker-manager';
import { POST as overridePost } from '@/app/api/admin/circuit-breaker/[providerId]/override/route';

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

function createOverrideClient(providerId: string) {
  const providerHealthLogInsert = vi.fn().mockResolvedValue({ error: null });
  const auditInsert = vi.fn().mockResolvedValue({ error: null });

  const client = {
    from: vi.fn((table: string) => {
      if (table === 'provider_config') {
        return {
          select: vi.fn((columns: string) => {
            if (columns === '*') {
              return {
                eq: vi.fn(() => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: {
                      id: providerId,
                      name: 'Primary Provider',
                      slug: 'primary-provider',
                      enabled: true,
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
                        circuitBreaker: {
                          failureThreshold: 5,
                          cooldownPeriodMs: 30000,
                          halfOpenMaxAttempts: 2,
                          monitorWindow: 60000,
                        },
                      },
                    },
                    error: null,
                  }),
                })),
              };
            }

            if (columns === 'id, slug') {
              return {
                eq: vi.fn(() =>
                  Promise.resolve({
                    data: [
                      { id: providerId, slug: 'primary-provider' },
                      { id: '00000000-0000-4000-8000-000000000500', slug: 'backup-provider' },
                    ],
                    error: null,
                  }),
                ),
              };
            }

            throw new Error(`Unexpected provider_config select columns: ${columns}`);
          }),
        };
      }

      if (table === 'provider_health') {
        return {
          select: vi.fn(() =>
            Promise.resolve({
              data: [{ provider_id: providerId, circuit_state: 'closed' }],
              error: null,
            }),
          ),
          update: vi.fn(() => ({
            eq: vi.fn(() => ({
              select: vi.fn(() => ({
                single: vi.fn().mockResolvedValue({
                  data: {
                    status: 'offline',
                    circuit_state: 'open',
                    failure_count: 1,
                    last_checked_at: '2026-04-06T12:00:00.000Z',
                  },
                  error: null,
                }),
              })),
            })),
          })),
        };
      }

      if (table === 'provider_health_logs') {
        return {
          insert: providerHealthLogInsert,
        };
      }

      if (table === 'admin_audit_logs') {
        return {
          insert: auditInsert,
        };
      }

      throw new Error(`Unexpected table ${table}`);
    }),
  };

  return {
    client,
    providerHealthLogInsert,
    auditInsert,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  CircuitBreakerManager.resetInstance();

  mockEnsureRow.mockResolvedValue({
    provider_id: '00000000-0000-4000-8000-000000000401',
    status: 'healthy',
    circuit_state: 'closed',
    latency_ms: null,
    success_rate: 100,
    failure_count: 0,
    last_checked_at: '2026-04-06T11:59:00.000Z',
    last_failure_at: null,
    metadata: {},
    created_at: '2026-01-01T00:00:00.000Z',
    id: '00000000-0000-4000-8000-000000000402',
  });
});

describe('Circuit breaker integration tests', () => {
  it('force-open blocks execution and force-close resumes execution', () => {
    const manager = CircuitBreakerManager.getInstance();

    expect(manager.canExecute('primary-provider')).toBe(true);

    manager.forceState('primary-provider', 'open');
    expect(manager.canExecute('primary-provider')).toBe(false);

    manager.forceState('primary-provider', 'closed');
    expect(manager.canExecute('primary-provider')).toBe(true);
  });

  it('writes circuit transition history for manual override actions', async () => {
    mockAdminAuthSuccess();

    const providerId = '00000000-0000-4000-8000-000000000401';
    const { client, providerHealthLogInsert, auditInsert } = createOverrideClient(providerId);

    vi.mocked(createAdminClient).mockResolvedValue(client as never);

    const openResponse = await overridePost(
      new NextRequest(`http://localhost/api/admin/circuit-breaker/${providerId}/override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'open' }),
      }),
      {
        params: Promise.resolve({ providerId }),
      },
    );

    const openBody = await openResponse.json();

    expect(openResponse.status).toBe(200);
    expect(openBody.success).toBe(true);
    expect(openBody.data.override.current_state).toBe('open');
    expect(providerHealthLogInsert).toHaveBeenCalledTimes(1);
    expect(auditInsert).toHaveBeenCalledTimes(1);
  });
});
