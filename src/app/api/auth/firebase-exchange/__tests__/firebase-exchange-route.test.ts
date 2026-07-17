import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
}));

import { createAdminClient, createClient } from '@/lib/supabase/server';
import { POST as firebaseExchangePost } from '@/app/api/auth/firebase-exchange/route';

type ProfileSnapshot = {
  role: 'user' | 'admin';
  status: 'active' | 'disabled';
} | null;

function mockExchangeSuccess(email = 'admin@test.com') {
  const signInWithIdToken = vi.fn().mockResolvedValue({
    data: {
      session: {
        access_token: 'access-token',
        refresh_token: 'refresh-token',
        expires_in: 3600,
        token_type: 'bearer',
      },
      user: {
        id: 'f1a2b3c4-1111-4abc-8def-1234567890ab',
        email,
        role: 'authenticated',
        user_metadata: {
          full_name: 'Admin User',
          avatar_url: 'https://example.com/avatar.png',
        },
      },
    },
    error: null,
  });

  vi.mocked(createClient).mockResolvedValue({
    auth: {
      signInWithIdToken,
    },
  } as never);

  return { signInWithIdToken };
}

function mockAdminClient(profile: ProfileSnapshot) {
  const maybeSingle = vi.fn().mockResolvedValue({ data: profile, error: null });
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const upsert = vi.fn().mockResolvedValue({ error: null });

  const from = vi.fn((table: string) => {
    if (table !== 'profiles') {
      throw new Error(`Unexpected table access: ${table}`);
    }

    return {
      select,
      upsert,
    };
  });

  vi.mocked(createAdminClient).mockResolvedValue({ from } as never);

  return { upsert, select, eq, maybeSingle, from };
}

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.ADMIN_EMAIL_ALLOWLIST;
});

describe('POST /api/auth/firebase-exchange', () => {
  it('returns 400 when idToken is missing', async () => {
    const response = await firebaseExchangePost(
      new Request('http://localhost/api/auth/firebase-exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
  });

  it('auto-promotes allowlisted admin email on successful exchange', async () => {
    process.env.ADMIN_EMAIL_ALLOWLIST = 'admin@test.com, other@test.com';

    mockExchangeSuccess('admin@test.com');
    const { upsert } = mockAdminClient({ role: 'user', status: 'active' });

    const response = await firebaseExchangePost(
      new Request('http://localhost/api/auth/firebase-exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: 'firebase-id-token' }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(createAdminClient).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        role: 'admin',
        status: 'active',
      }),
      { onConflict: 'id' },
    );
  });

  it('does not promote when email is not in allowlist', async () => {
    process.env.ADMIN_EMAIL_ALLOWLIST = 'other@test.com';

    mockExchangeSuccess('admin@test.com');

    const response = await firebaseExchangePost(
      new Request('http://localhost/api/auth/firebase-exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: 'firebase-id-token' }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('does not reactivate a disabled allowlisted account', async () => {
    process.env.ADMIN_EMAIL_ALLOWLIST = 'admin@test.com';

    mockExchangeSuccess('admin@test.com');
    const { upsert } = mockAdminClient({ role: 'user', status: 'disabled' });

    const response = await firebaseExchangePost(
      new Request('http://localhost/api/auth/firebase-exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: 'firebase-id-token' }),
      }),
    );

    expect(response.status).toBe(200);
    expect(createAdminClient).toHaveBeenCalledTimes(1);
    expect(upsert).not.toHaveBeenCalled();
  });
});
