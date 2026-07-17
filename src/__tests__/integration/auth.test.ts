import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
}));

import { createAdminClient, createClient } from '@/lib/supabase/server';
import { POST as firebaseExchangePost } from '@/app/api/auth/firebase-exchange/route';
import { GET as profileGet } from '@/app/api/profile/route';
import { requireAdmin, requireAuth } from '@/lib/auth/api-guard';
import { checkRateLimit, RATE_LIMIT_AUTH } from '@/lib/auth/rate-limiter';
import { createJsonRequest } from '@/test/integration/helpers';
import { setupIntegrationContext } from '@/test/integration/setup';

function createProfileQueryClient(args: {
  userId: string;
  email: string;
  role: 'admin' | 'user';
  includeSubscription?: boolean;
}) {
  const profileRecord = {
    id: args.userId,
    display_name: args.role === 'admin' ? 'Integration Admin' : 'Integration User',
    avatar_url: null,
    role: args.role,
    status: 'active',
    created_at: new Date(0).toISOString(),
    updated_at: new Date(0).toISOString(),
    subscriptions: args.includeSubscription
      ? {
          id: '00000000-0000-4000-8000-000000000777',
          plan_id: '00000000-0000-4000-8000-000000000101',
          token_balance: 9500,
          tokens_used: 500,
          billing_cycle_day: 10,
          status: 'active',
          started_at: '2026-04-01T00:00:00.000Z',
          expires_at: '2026-04-30T00:00:00.000Z',
          plans: {
            id: '00000000-0000-4000-8000-000000000101',
            name: 'Basic',
            slug: 'basic',
            monthly_tokens: 10000,
            price_pkr: 0,
            max_voice_profiles: 3,
            features: { tts: true },
          },
        }
      : null,
  };

  return {
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: {
          user: {
            id: args.userId,
            email: args.email,
            user_metadata: { full_name: profileRecord.display_name },
          },
        },
        error: null,
      }),
    },
    from: vi.fn((table: string) => {
      if (table !== 'profiles') {
        throw new Error(`Unexpected table lookup: ${table}`);
      }

      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({ data: profileRecord, error: null }),
          })),
        })),
      };
    }),
  };
}

describe('S6.02 auth integration suite', () => {
  let restoreEnv: () => void;

  beforeEach(() => {
    vi.clearAllMocks();
    const context = setupIntegrationContext();
    restoreEnv = context.restoreEnv;
  });

  afterEach(() => {
    restoreEnv();
    delete process.env.ADMIN_EMAIL_ALLOWLIST;
  });

  it('creates or upgrades allowlisted admin profile during firebase exchange', async () => {
    process.env.ADMIN_EMAIL_ALLOWLIST = 'admin.integration@voxora.dev';

    vi.mocked(createClient).mockResolvedValue({
      auth: {
        signInWithIdToken: vi.fn().mockResolvedValue({
          data: {
            session: {
              access_token: 'access-token',
              refresh_token: 'refresh-token',
              expires_in: 3600,
              token_type: 'bearer',
            },
            user: {
              id: '00000000-0000-4000-8000-000000000901',
              email: 'admin.integration@voxora.dev',
              role: 'authenticated',
              user_metadata: {
                full_name: 'Integration Admin',
                avatar_url: 'https://example.test/avatar.png',
              },
            },
          },
          error: null,
        }),
      },
    } as never);

    const maybeSingle = vi.fn().mockResolvedValue({
      data: { role: 'user', status: 'active' },
      error: null,
    });
    const upsert = vi.fn().mockResolvedValue({ error: null });

    vi.mocked(createAdminClient).mockResolvedValue({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({ maybeSingle })),
        })),
        upsert,
      })),
    } as never);

    const response = await firebaseExchangePost(
      createJsonRequest('/api/auth/firebase-exchange', {
        method: 'POST',
        body: { idToken: 'firebase-token' },
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'admin', status: 'active' }),
      { onConflict: 'id' },
    );
  });

  it('returns profile payload for a valid authenticated session', async () => {
    const client = createProfileQueryClient({
      userId: '00000000-0000-4000-8000-000000000902',
      email: 'user.integration@voxora.dev',
      role: 'user',
      includeSubscription: true,
    });

    vi.mocked(createClient).mockResolvedValue(client as never);

    const response = await profileGet();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe('00000000-0000-4000-8000-000000000902');
    expect(body.data.subscription.plan_slug).toBe('basic');
    expect(body.data.subscription.monthly_tokens).toBe(10000);
  });

  it('returns UNAUTHORIZED when token is expired or missing', async () => {
    vi.mocked(createClient).mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: null },
          error: { message: 'JWT expired' },
        }),
      },
      from: vi.fn(),
    } as never);

    const expired = await requireAuth();
    expect(expired.error?.status).toBe(401);

    vi.mocked(createClient).mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: null },
          error: null,
        }),
      },
      from: vi.fn(),
    } as never);

    const missing = await requireAuth();
    expect(missing.error?.status).toBe(401);
  });

  it('enforces admin middleware access: user gets 403 and admin is allowed', async () => {
    vi.mocked(createClient).mockResolvedValue(
      createProfileQueryClient({
        userId: '00000000-0000-4000-8000-000000000902',
        email: 'user.integration@voxora.dev',
        role: 'user',
      }) as never,
    );

    const forbidden = await requireAdmin();
    expect(forbidden.error?.status).toBe(403);

    vi.mocked(createClient).mockResolvedValue(
      createProfileQueryClient({
        userId: '00000000-0000-4000-8000-000000000901',
        email: 'admin.integration@voxora.dev',
        role: 'admin',
      }) as never,
    );

    const allowed = await requireAdmin();
    expect(allowed.error).toBeNull();
    expect(allowed.user?.role).toBe('admin');
  });

  it('applies auth endpoint rate limiting at 10 requests per minute', () => {
    const identifier = `ip:s6-02-auth-${Date.now()}-${Math.random().toString(16).slice(2)}`;

    for (let index = 0; index < RATE_LIMIT_AUTH.maxRequests; index += 1) {
      const allowed = checkRateLimit(identifier, RATE_LIMIT_AUTH);
      expect(allowed.allowed).toBe(true);
    }

    const blocked = checkRateLimit(identifier, RATE_LIMIT_AUTH);
    expect(blocked.allowed).toBe(false);
    expect(blocked.response?.status).toBe(429);
  });
});
