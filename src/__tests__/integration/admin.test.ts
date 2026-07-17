import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/auth/api-guard', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(),
}));

vi.mock('@/lib/services/provider-routing-snapshot-cache', () => ({
  invalidateProviderRoutingSnapshotCache: vi.fn(),
}));

import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { GET as adminUsersGet } from '@/app/api/admin/users/route';
import { PATCH as adminUserPatch } from '@/app/api/admin/users/[id]/route';
import { GET as adminProvidersGet } from '@/app/api/admin/providers/route';
import { PUT as adminProvidersConfigPut } from '@/app/api/admin/providers/config/route';
import { GET as adminTokenAnalyticsGet } from '@/app/api/admin/analytics/tokens/route';
import { setupIntegrationContext } from '@/test/integration/setup';

describe('S6.02 admin API integration suite', () => {
  let restoreEnv: () => void;
  let adminAuth: ReturnType<typeof setupIntegrationContext>['auth']['admin'];
  let memberUserId: string;
  let providerId: string;

  beforeEach(() => {
    vi.clearAllMocks();

    const context = setupIntegrationContext();
    restoreEnv = context.restoreEnv;
    adminAuth = context.auth.admin;
    memberUserId = context.seed.users.member.id;
    providerId = context.seed.providers[0]?.id ?? '00000000-0000-4000-8000-000000000201';

    vi.mocked(requireAdmin).mockResolvedValue(adminAuth as never);
  });

  afterEach(() => {
    restoreEnv();
  });

  it('lists users with subscription and activity metadata', async () => {
    const adminClient = {
      from: vi.fn((table: string) => {
        if (table === 'profiles') {
          return {
            select: vi.fn().mockResolvedValue({
              data: [
                {
                  id: memberUserId,
                  display_name: 'Integration User',
                  avatar_url: null,
                  role: 'user',
                  status: 'active',
                  created_at: '2026-04-01T00:00:00.000Z',
                },
              ],
              error: null,
            }),
          };
        }

        if (table === 'subscriptions') {
          return {
            select: vi.fn().mockResolvedValue({
              data: [
                {
                  user_id: memberUserId,
                  token_balance: 9000,
                  status: 'active',
                  started_at: '2026-04-01T00:00:00.000Z',
                  plans: { name: 'Basic', slug: 'basic' },
                },
              ],
              error: null,
            }),
          };
        }

        if (table === 'usage_logs') {
          return {
            select: vi.fn(() => ({
              order: vi.fn(() => ({
                limit: vi.fn().mockResolvedValue({
                  data: [
                    {
                      user_id: memberUserId,
                      created_at: '2026-04-18T10:00:00.000Z',
                    },
                  ],
                  error: null,
                }),
              })),
            })),
          };
        }

        throw new Error(`Unexpected table lookup: ${table}`);
      }),
      auth: {
        admin: {
          listUsers: vi.fn().mockResolvedValue({
            data: {
              users: [
                {
                  id: memberUserId,
                  email: 'user.integration@voxora.dev',
                  last_sign_in_at: '2026-04-18T10:00:00.000Z',
                },
              ],
            },
            error: null,
          }),
        },
      },
    };

    vi.mocked(createAdminClient).mockResolvedValue(adminClient as never);

    const response = await adminUsersGet(
      new NextRequest('http://localhost/api/admin/users?page=1&limit=20', { method: 'GET' }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.items).toHaveLength(1);
    expect(body.data.items[0].id).toBe(memberUserId);
  });

  it('persists role changes and emits admin audit logs', async () => {
    const auditInsert = vi.fn().mockResolvedValue({ error: null });

    const adminClient = {
      from: vi.fn((table: string) => {
        if (table === 'profiles') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                single: vi.fn().mockResolvedValue({
                  data: {
                    id: memberUserId,
                    role: 'user',
                    status: 'active',
                  },
                  error: null,
                }),
              })),
            })),
            update: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({
                    data: {
                      id: memberUserId,
                      role: 'admin',
                      status: 'active',
                      updated_at: '2026-04-18T11:00:00.000Z',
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

        throw new Error(`Unexpected table lookup: ${table}`);
      }),
    };

    vi.mocked(createAdminClient).mockResolvedValue(adminClient as never);

    const response = await adminUserPatch(
      new NextRequest(`http://localhost/api/admin/users/${memberUserId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: 'admin' }),
        headers: { 'Content-Type': 'application/json' },
      }),
      { params: Promise.resolve({ id: memberUserId }) },
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.role).toBe('admin');
    expect(body.data.changed).toBe(true);
    expect(auditInsert).toHaveBeenCalledTimes(1);
  });

  it('returns provider inventory with health metrics', async () => {
    const adminClient = {
      from: vi.fn((table: string) => {
        if (table === 'provider_config') {
          return {
            select: vi.fn(() => ({
              order: vi.fn(() => ({
                order: vi.fn().mockResolvedValue({
                  data: [
                    {
                      id: providerId,
                      name: 'Primary Provider',
                      slug: 'primary-provider',
                      enabled: true,
                      weight: 70,
                      priority: 1,
                      quality_tier: 'standard',
                      api_endpoint: null,
                      timeout_ms: 8000,
                      capabilities: {},
                      created_at: '2026-04-01T00:00:00.000Z',
                      updated_at: '2026-04-01T00:00:00.000Z',
                    },
                  ],
                  error: null,
                }),
              })),
            })),
          };
        }

        if (table === 'provider_health') {
          return {
            select: vi.fn().mockResolvedValue({
              data: [
                {
                  provider_id: providerId,
                  status: 'healthy',
                  circuit_state: 'closed',
                  last_checked_at: '2026-04-18T09:00:00.000Z',
                },
              ],
              error: null,
            }),
          };
        }

        if (table === 'provider_health_logs') {
          return {
            select: vi.fn(() => ({
              gte: vi.fn().mockResolvedValue({
                data: [
                  {
                    provider_id: providerId,
                    is_healthy: true,
                    latency_ms: 120,
                    checked_at: '2026-04-18T09:00:00.000Z',
                  },
                ],
                error: null,
              }),
            })),
          };
        }

        throw new Error(`Unexpected table lookup: ${table}`);
      }),
    };

    vi.mocked(createAdminClient).mockResolvedValue(adminClient as never);

    const response = await adminProvidersGet();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.providers).toHaveLength(1);
    expect(body.data.providers[0].status).toBe('healthy');
  });

  it('updates provider config and reports normalized result', async () => {
    const runtimeConfig = {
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
    };

    const existingProvider = {
      id: providerId,
      name: 'Primary Provider',
      slug: 'primary-provider',
      enabled: true,
      weight: 70,
      priority: 1,
      quality_tier: 'standard',
      cost_per_token: 0.01,
      timeout_ms: 8000,
      api_endpoint: null,
      config: runtimeConfig,
      created_at: '2026-04-01T00:00:00.000Z',
      updated_at: '2026-04-01T00:00:00.000Z',
    };

    const updatedProvider = {
      ...existingProvider,
      weight: 100,
      updated_at: '2026-04-18T12:00:00.000Z',
    };

    const adminClient = {
      from: vi.fn((table: string) => {
        if (table === 'provider_config') {
          return {
            select: vi.fn(() => ({
              in: vi.fn().mockResolvedValue({ data: [existingProvider], error: null }),
            })),
            update: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  single: vi.fn().mockResolvedValue({ data: updatedProvider, error: null }),
                })),
              })),
            })),
          };
        }

        if (table === 'admin_audit_logs') {
          return {
            insert: vi.fn().mockResolvedValue({ error: null }),
          };
        }

        throw new Error(`Unexpected table lookup: ${table}`);
      }),
    };

    vi.mocked(createAdminClient).mockResolvedValue(adminClient as never);

    const response = await adminProvidersConfigPut(
      new NextRequest('http://localhost/api/admin/providers/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providers: [
            {
              id: providerId,
              enabled: true,
              weight: 100,
              priority: 1,
              config: runtimeConfig,
            },
          ],
        }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.providers[0].weight).toBe(100);
    expect(body.data.normalized).toBe(true);
  });

  it('returns explicit validation error for unsupported analytics granularity', async () => {
    const response = await adminTokenAnalyticsGet(
      new NextRequest('http://localhost/api/admin/analytics/tokens?granularity=minute', {
        method: 'GET',
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('BAD_REQUEST');
  });
});
