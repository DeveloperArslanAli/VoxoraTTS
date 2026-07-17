import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth/api-guard', () => ({
  requireAuth: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
}));

import { requireAuth } from '@/lib/auth/api-guard';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { GET as currentSubscriptionGet } from '@/app/api/subscriptions/current/route';
import { POST as activateSubscriptionPost } from '@/app/api/subscriptions/route';
import { deductTokens, InsufficientBalanceError } from '@/lib/services/token-deduction';
import { createJsonRequest } from '@/test/integration/helpers';
import { setupIntegrationContext } from '@/test/integration/setup';

function createSubscriptionCurrentClient(subscription: Record<string, unknown> | null) {
  return {
    from: vi.fn((table: string) => {
      if (table !== 'subscriptions') {
        throw new Error(`Unexpected table lookup: ${table}`);
      }

      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: subscription,
              error: null,
            }),
          })),
        })),
      };
    }),
  };
}

function createPlansClient(plan: Record<string, unknown>) {
  const chain = {
    select: vi.fn(),
    eq: vi.fn(),
    single: vi.fn(),
  };

  chain.select.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.single.mockResolvedValue({ data: plan, error: null });

  return {
    from: vi.fn((table: string) => {
      if (table !== 'plans') {
        throw new Error(`Unexpected table lookup: ${table}`);
      }

      return chain;
    }),
  };
}

function createSubscriptionUpsertAdminClient(options: {
  existing: { id: string; plan_id: string } | null;
  upserted: Record<string, unknown>;
}) {
  const creditInsert = vi.fn().mockResolvedValue({ error: null });

  return {
    creditInsert,
    client: {
      from: vi.fn((table: string) => {
        if (table === 'subscriptions') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: options.existing,
                  error: null,
                }),
              })),
            })),
            upsert: vi.fn(() => ({
              select: vi.fn(() => ({
                single: vi.fn().mockResolvedValue({ data: options.upserted, error: null }),
              })),
            })),
          };
        }

        if (table === 'credit_transactions') {
          return {
            insert: creditInsert,
          };
        }

        throw new Error(`Unexpected table lookup: ${table}`);
      }),
    },
  };
}

describe('S6.02 subscription integration suite', () => {
  let restoreEnv: () => void;
  let memberAuth: ReturnType<typeof setupIntegrationContext>['auth']['member'];

  beforeEach(() => {
    vi.clearAllMocks();
    const context = setupIntegrationContext();
    restoreEnv = context.restoreEnv;
    memberAuth = context.auth.member;

    vi.mocked(requireAuth).mockResolvedValue(memberAuth as never);
  });

  afterEach(() => {
    restoreEnv();
  });

  it('returns null current subscription for users without active plan', async () => {
    vi.mocked(createClient).mockResolvedValue(createSubscriptionCurrentClient(null) as never);

    const response = await currentSubscriptionGet();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toBeNull();
  });

  it('returns Basic and Premium limits from active subscription snapshots', async () => {
    const basicSubscription = {
      id: 'sub-basic',
      user_id: memberAuth.user.id,
      plan_id: 'plan-basic',
      token_balance: 9000,
      tokens_used: 1000,
      billing_cycle_day: 10,
      status: 'active',
      started_at: '2026-04-01T00:00:00.000Z',
      expires_at: '2026-04-30T00:00:00.000Z',
      plans: {
        id: 'plan-basic',
        name: 'Basic',
        slug: 'basic',
        price_pkr: 0,
        monthly_tokens: 10000,
        max_voice_profiles: 3,
        provider_quality: 'standard',
        queue_priority: 'normal',
        features: { tts: true },
      },
    };

    vi.mocked(createClient).mockResolvedValue(
      createSubscriptionCurrentClient(basicSubscription) as never,
    );

    const basicResponse = await currentSubscriptionGet();
    const basicBody = await basicResponse.json();

    expect(basicResponse.status).toBe(200);
    expect(basicBody.data.plan_slug).toBe('basic');
    expect(basicBody.data.max_voice_profiles).toBe(3);

    const premiumSubscription = {
      ...basicSubscription,
      plan_id: 'plan-premium',
      plans: {
        ...basicSubscription.plans,
        id: 'plan-premium',
        name: 'Premium',
        slug: 'premium',
        monthly_tokens: 50000,
        max_voice_profiles: 10,
        provider_quality: 'high',
      },
    };

    vi.mocked(createClient).mockResolvedValue(
      createSubscriptionCurrentClient(premiumSubscription) as never,
    );

    const premiumResponse = await currentSubscriptionGet();
    const premiumBody = await premiumResponse.json();

    expect(premiumResponse.status).toBe(200);
    expect(premiumBody.data.plan_slug).toBe('premium');
    expect(premiumBody.data.max_voice_profiles).toBe(10);
    expect(premiumBody.data.monthly_tokens).toBe(50000);
  });

  it('marks expired subscriptions when expiry is in the past', async () => {
    const expiredSubscription = {
      id: 'sub-expired',
      user_id: memberAuth.user.id,
      plan_id: 'plan-basic',
      token_balance: 100,
      tokens_used: 9900,
      billing_cycle_day: 1,
      status: 'active',
      started_at: '2026-03-01T00:00:00.000Z',
      expires_at: '2026-03-31T00:00:00.000Z',
      plans: {
        id: 'plan-basic',
        name: 'Basic',
        slug: 'basic',
        price_pkr: 0,
        monthly_tokens: 10000,
        max_voice_profiles: 3,
        provider_quality: 'standard',
        queue_priority: 'normal',
        features: { tts: true },
      },
    };

    const updateEq = vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) }));

    vi.mocked(createClient).mockResolvedValue(
      createSubscriptionCurrentClient(expiredSubscription) as never,
    );
    vi.mocked(createAdminClient).mockResolvedValue({
      from: vi.fn(() => ({
        update: vi.fn(() => ({ eq: updateEq })),
      })),
    } as never);

    const response = await currentSubscriptionGet();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.status).toBe('expired');
  });

  it('upgrades from Basic to Premium and resets token allotment immediately', async () => {
    const premiumPlan = {
      id: '00000000-0000-4000-8000-000000000102',
      name: 'Premium',
      slug: 'premium',
      monthly_tokens: 50000,
      price_pkr: 0,
      max_voice_profiles: 10,
      provider_quality: 'high',
      queue_priority: 'priority',
      features: { tts: true },
      is_active: true,
    };

    vi.mocked(createClient).mockResolvedValue(createPlansClient(premiumPlan) as never);

    const upsertedSubscription = {
      id: 'sub-premium',
      plan_id: premiumPlan.id,
      token_balance: premiumPlan.monthly_tokens,
      tokens_used: 0,
      billing_cycle_day: 10,
      status: 'active',
      started_at: '2026-04-18T00:00:00.000Z',
      expires_at: '2026-05-18T00:00:00.000Z',
      plans: premiumPlan,
    };

    const { client } = createSubscriptionUpsertAdminClient({
      existing: { id: 'sub-basic', plan_id: 'plan-basic' },
      upserted: upsertedSubscription,
    });

    vi.mocked(createAdminClient).mockResolvedValue(client as never);

    const response = await activateSubscriptionPost(
      createJsonRequest('/api/subscriptions', {
        method: 'POST',
        body: { planSlug: 'premium' },
      }) as never,
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.plan_slug).toBe('premium');
    expect(body.data.token_balance).toBe(50000);
    expect(body.data.monthly_tokens).toBe(50000);
  });

  it('prevents double spend under concurrent token deductions', async () => {
    let balance = 100;

    vi.mocked(createAdminClient).mockResolvedValue({
      rpc: vi.fn(async (fnName: string, args: { p_amount: number }) => {
        if (fnName !== 'deduct_tokens') {
          return { data: null, error: { message: 'Unexpected RPC' } };
        }

        if (balance >= args.p_amount) {
          balance -= args.p_amount;
          return {
            data: [
              { success: true, new_balance: balance, message: 'Tokens deducted successfully' },
            ],
            error: null,
          };
        }

        return {
          data: [
            {
              success: false,
              new_balance: balance,
              message: `Insufficient token balance: ${balance} available, ${args.p_amount} required`,
            },
          ],
          error: null,
        };
      }),
      from: vi.fn(),
    } as never);

    const [first, second] = await Promise.allSettled([
      deductTokens({ userId: memberAuth.user.id, amount: 60 }),
      deductTokens({ userId: memberAuth.user.id, amount: 60 }),
    ]);

    const fulfilled = [first, second].filter((item) => item.status === 'fulfilled');
    const rejected = [first, second].filter((item) => item.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(balance).toBe(40);

    const rejectionReason = (rejected[0] as PromiseRejectedResult).reason;
    expect(rejectionReason).toBeInstanceOf(InsufficientBalanceError);
  });
});
