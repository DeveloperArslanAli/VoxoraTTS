import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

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
import { GET as usageAnalyticsGet } from '@/app/api/admin/analytics/usage/route';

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

function createTokenAnalyticsClient() {
  const usageRows = [
    {
      user_id: '00000000-0000-4000-8000-000000000011',
      type: 'tts',
      tokens_consumed: 100,
      provider_used: 'provider-a',
      created_at: '2026-04-01T10:00:00.000Z',
      status: 'completed',
    },
    {
      user_id: '00000000-0000-4000-8000-000000000011',
      type: 'style',
      tokens_consumed: 50,
      provider_used: 'provider-a',
      created_at: '2026-04-01T11:00:00.000Z',
      status: 'completed',
    },
    {
      user_id: '00000000-0000-4000-8000-000000000012',
      type: 'clone',
      tokens_consumed: 200,
      provider_used: 'provider-b',
      created_at: '2026-04-02T09:00:00.000Z',
      status: 'completed',
    },
  ];

  const subscriptions = [
    {
      user_id: '00000000-0000-4000-8000-000000000011',
      token_balance: 300,
      tokens_used: 700,
      started_at: '2026-04-01T00:00:00.000Z',
      plans: {
        id: '00000000-0000-4000-8000-000000000101',
        name: 'Basic',
        slug: 'basic',
        price_pkr: 2000,
        monthly_tokens: 1000,
      },
    },
    {
      user_id: '00000000-0000-4000-8000-000000000012',
      token_balance: 1500,
      tokens_used: 500,
      started_at: '2026-04-01T00:00:00.000Z',
      plans: {
        id: '00000000-0000-4000-8000-000000000102',
        name: 'Premium',
        slug: 'premium',
        price_pkr: 4000,
        monthly_tokens: 2000,
      },
    },
  ];

  const providers = [
    { slug: 'provider-a', name: 'Provider A', cost_per_token: 0.01 },
    { slug: 'provider-b', name: 'Provider B', cost_per_token: 0.02 },
  ];

  return {
    from: vi.fn((table: string) => {
      if (table === 'usage_logs') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              gte: vi.fn(() => ({
                lte: vi.fn().mockResolvedValue({
                  data: usageRows,
                  error: null,
                }),
              })),
            })),
          })),
        };
      }

      if (table === 'subscriptions') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({
              data: subscriptions,
              error: null,
            }),
          })),
        };
      }

      if (table === 'provider_config') {
        return {
          select: vi.fn().mockResolvedValue({
            data: providers,
            error: null,
          }),
        };
      }

      throw new Error(`Unexpected table ${table}`);
    }),
  };
}

function createTokenUsersClient() {
  const subscriptions = [
    {
      user_id: '00000000-0000-4000-8000-000000000201',
      token_balance: 100,
      tokens_used: 900,
      started_at: '2026-04-01T00:00:00.000Z',
      plans: {
        id: '00000000-0000-4000-8000-000000000301',
        name: 'Basic',
        slug: 'basic',
        monthly_tokens: 1000,
      },
    },
    {
      user_id: '00000000-0000-4000-8000-000000000202',
      token_balance: 900,
      tokens_used: 100,
      started_at: '2026-04-01T00:00:00.000Z',
      plans: {
        id: '00000000-0000-4000-8000-000000000301',
        name: 'Basic',
        slug: 'basic',
        monthly_tokens: 1000,
      },
    },
    {
      user_id: '00000000-0000-4000-8000-000000000203',
      token_balance: 200,
      tokens_used: 1800,
      started_at: '2026-04-01T00:00:00.000Z',
      plans: {
        id: '00000000-0000-4000-8000-000000000302',
        name: 'Premium',
        slug: 'premium',
        monthly_tokens: 2000,
      },
    },
  ];

  const profiles = [
    { id: '00000000-0000-4000-8000-000000000201', display_name: 'Alpha User' },
    { id: '00000000-0000-4000-8000-000000000202', display_name: 'Beta User' },
    { id: '00000000-0000-4000-8000-000000000203', display_name: 'Gamma User' },
  ];

  const usageRows = [
    {
      user_id: '00000000-0000-4000-8000-000000000201',
      tokens_consumed: 900,
      created_at: '2026-04-04T10:00:00.000Z',
      status: 'completed',
    },
    {
      user_id: '00000000-0000-4000-8000-000000000202',
      tokens_consumed: 100,
      created_at: '2026-04-04T11:00:00.000Z',
      status: 'completed',
    },
    {
      user_id: '00000000-0000-4000-8000-000000000203',
      tokens_consumed: 1800,
      created_at: '2026-04-04T12:00:00.000Z',
      status: 'completed',
    },
  ];

  return {
    from: vi.fn((table: string) => {
      if (table === 'subscriptions') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ data: subscriptions, error: null }),
          })),
        };
      }

      if (table === 'profiles') {
        return {
          select: vi.fn().mockResolvedValue({ data: profiles, error: null }),
        };
      }

      if (table === 'usage_logs') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              gte: vi.fn(() => ({
                lte: vi.fn().mockResolvedValue({
                  data: usageRows,
                  error: null,
                }),
              })),
            })),
          })),
        };
      }

      throw new Error(`Unexpected table ${table}`);
    }),
  };
}

function createUsageAnalyticsClient() {
  const usageRows = [
    {
      user_id: '00000000-0000-4000-8000-000000000401',
      type: 'tts',
      status: 'completed',
      created_at: '2026-04-02T10:00:00.000Z',
      provider_used: 'provider-a',
      voice_profile_id: null,
      style_preset: null,
      style_params: null,
    },
    {
      user_id: '00000000-0000-4000-8000-000000000401',
      type: 'clone',
      status: 'completed',
      created_at: '2026-04-02T11:00:00.000Z',
      provider_used: 'provider-a',
      voice_profile_id: '00000000-0000-4000-8000-000000000499',
      style_preset: null,
      style_params: null,
    },
    {
      user_id: '00000000-0000-4000-8000-000000000402',
      type: 'tts',
      status: 'completed',
      created_at: '2026-04-02T12:00:00.000Z',
      provider_used: 'provider-a',
      voice_profile_id: null,
      style_preset: null,
      style_params: null,
    },
  ];

  const ttsJobRows = [
    {
      user_id: '00000000-0000-4000-8000-000000000401',
      status: 'completed',
      provider_id: '00000000-0000-4000-8000-000000000411',
      voice_id: null,
      style_id: null,
      created_at: '2026-04-02T10:00:00.000Z',
      started_at: '2026-04-02T10:00:10.000Z',
      completed_at: '2026-04-02T10:00:25.000Z',
    },
    {
      user_id: '00000000-0000-4000-8000-000000000401',
      status: 'processing',
      provider_id: '00000000-0000-4000-8000-000000000411',
      voice_id: null,
      style_id: null,
      created_at: '2026-04-02T11:00:00.000Z',
      started_at: '2026-04-02T11:00:05.000Z',
      completed_at: null,
    },
    {
      user_id: '00000000-0000-4000-8000-000000000402',
      status: 'pending',
      provider_id: '00000000-0000-4000-8000-000000000411',
      voice_id: null,
      style_id: null,
      created_at: '2026-04-02T12:00:00.000Z',
      started_at: null,
      completed_at: null,
    },
  ];

  return {
    from: vi.fn((table: string) => {
      if (table === 'profiles') {
        return {
          select: vi.fn().mockResolvedValue({
            data: [
              {
                id: '00000000-0000-4000-8000-000000000401',
                role: 'user',
                status: 'active',
                display_name: 'Eligible User',
              },
              {
                id: '00000000-0000-4000-8000-000000000402',
                role: 'admin',
                status: 'active',
                display_name: 'Admin User',
              },
            ],
            error: null,
          }),
        };
      }

      if (table === 'usage_logs') {
        return {
          select: vi.fn(() => ({
            gte: vi.fn(() => ({
              lte: vi.fn().mockResolvedValue({
                data: usageRows,
                error: null,
              }),
            })),
          })),
        };
      }

      if (table === 'tts_jobs') {
        return {
          select: vi.fn(() => ({
            in: vi.fn().mockResolvedValue({
              data: ttsJobRows,
              error: null,
            }),
            gte: vi.fn(() => ({
              lte: vi.fn().mockResolvedValue({
                data: ttsJobRows,
                error: null,
              }),
            })),
          })),
        };
      }

      if (table === 'subscriptions') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({
              data: [
                {
                  user_id: '00000000-0000-4000-8000-000000000401',
                  started_at: '2026-04-01T00:00:00.000Z',
                  status: 'active',
                  plans: {
                    id: '00000000-0000-4000-8000-000000000451',
                    name: 'Basic',
                    slug: 'basic',
                    monthly_tokens: 1000,
                  },
                },
              ],
              error: null,
            }),
          })),
        };
      }

      if (table === 'provider_config') {
        return {
          select: vi.fn().mockResolvedValue({
            data: [
              {
                id: '00000000-0000-4000-8000-000000000411',
                slug: 'provider-a',
                name: 'Provider A',
              },
            ],
            error: null,
          }),
        };
      }

      if (table === 'voice_profiles') {
        return {
          select: vi.fn().mockResolvedValue({ data: [], error: null }),
        };
      }

      if (table === 'style_presets') {
        return {
          select: vi.fn().mockResolvedValue({ data: [], error: null }),
        };
      }

      throw new Error(`Unexpected table ${table}`);
    }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Admin analytics integration tests', () => {
  it('calculates token analytics summary with provider costs', async () => {
    mockAdminAuthSuccess();
    vi.mocked(createAdminClient).mockResolvedValue(createTokenAnalyticsClient() as never);

    const response = await tokenAnalyticsGet(
      new NextRequest('http://localhost/api/admin/analytics/tokens?from=2026-04-01&to=2026-04-02', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.summary.total_tokens_consumed).toBe(350);
    expect(body.data.summary.estimated_provider_cost_pkr).toBe(5.5);

    const providerA = body.data.provider_costs.find(
      (row: { provider_slug: string }) => row.provider_slug === 'provider-a',
    );

    expect(providerA.tokens).toBe(150);
    expect(providerA.estimated_cost_pkr).toBe(1.5);
  });

  it('applies plan and usage filters with pagination for user token analytics', async () => {
    mockAdminAuthSuccess();
    vi.mocked(createAdminClient).mockResolvedValue(createTokenUsersClient() as never);

    const filteredResponse = await tokenUsersGet(
      new NextRequest(
        'http://localhost/api/admin/analytics/tokens/users?plan=basic&usage=high&sort=consumed&order=desc&page=1&limit=10',
        {
          method: 'GET',
        },
      ),
    );

    const filteredBody = await filteredResponse.json();

    expect(filteredResponse.status).toBe(200);
    expect(filteredBody.success).toBe(true);
    expect(filteredBody.data.items).toHaveLength(1);
    expect(filteredBody.data.items[0].display_name).toBe('Alpha User');
    expect(filteredBody.data.items[0].utilization_pct).toBe(90);

    const pagedResponse = await tokenUsersGet(
      new NextRequest(
        'http://localhost/api/admin/analytics/tokens/users?sort=consumed&order=desc&page=1&limit=2',
        {
          method: 'GET',
        },
      ),
    );

    const pagedBody = await pagedResponse.json();

    expect(pagedResponse.status).toBe(200);
    expect(pagedBody.success).toBe(true);
    expect(pagedBody.data.items).toHaveLength(2);
    expect(pagedBody.data.pagination.total_items).toBe(3);
    expect(pagedBody.data.pagination.has_next).toBe(true);
  });

  it('builds usage analytics summary from known generation data', async () => {
    mockAdminAuthSuccess();
    vi.mocked(createAdminClient).mockResolvedValue(createUsageAnalyticsClient() as never);

    const response = await usageAnalyticsGet(
      new NextRequest('http://localhost/api/admin/analytics/usage?from=2026-04-01&to=2026-04-03', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.summary.total_generations).toBe(2);
    expect(body.data.summary.standard_tts_count).toBe(1);
    expect(body.data.summary.clone_tts_count).toBe(1);
    expect(body.data.summary.active_tts_jobs_count).toBe(1);
    expect(body.data.plan_comparison[0]).toMatchObject({
      plan_slug: 'basic',
      generations: 2,
    });
  });
});
