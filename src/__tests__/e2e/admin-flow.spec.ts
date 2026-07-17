import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const sessionState = vi.hoisted(() => ({
  user: null as null | { id: string; email?: string },
  profile: { role: 'user' as 'user' | 'admin', status: 'active' as 'active' | 'disabled' },
}));

vi.mock('@/lib/supabase/middleware', () => ({
  updateSession: vi.fn(async () => ({
    supabase: sessionState.user
      ? {
          from: vi.fn(() => ({
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                single: vi.fn().mockResolvedValue({
                  data: sessionState.profile,
                  error: null,
                }),
              })),
            })),
          })),
        }
      : null,
    response: NextResponse.next(),
    user: sessionState.user,
  })),
}));

vi.mock('@/lib/auth/rate-limiter', () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true })),
  getClientIp: vi.fn(() => '127.0.0.1'),
  getRateLimitConfig: vi.fn(() => ({ limit: 100, windowMs: 60_000 })),
  getRateLimitIdentifier: vi.fn(() => 'test-key'),
}));

import { proxy } from '@/proxy';

describe('Admin flow e2e-style guards', () => {
  beforeEach(() => {
    sessionState.user = null;
    sessionState.profile = { role: 'user', status: 'active' };
  });

  it('enforces access transitions across unauthenticated, non-admin, and admin states', async () => {
    const adminPageRequest = new NextRequest('http://localhost/admin');

    const unauthenticated = await proxy(adminPageRequest);
    expect(unauthenticated.status).toBe(307);
    expect(unauthenticated.headers.get('location')).toContain('/login?returnTo=%2Fadmin');

    sessionState.user = { id: '00000000-0000-4000-8000-000000000001', email: 'user@test.com' };
    sessionState.profile = { role: 'user', status: 'active' };

    const nonAdmin = await proxy(adminPageRequest);
    expect(nonAdmin.status).toBe(307);
    expect(nonAdmin.headers.get('location')).toContain('/dashboard');

    sessionState.profile = { role: 'admin', status: 'active' };

    const admin = await proxy(adminPageRequest);
    expect(admin.status).toBe(200);
  });

  it('enforces API admin flow with correct status codes', async () => {
    const adminApiRequest = new NextRequest('http://localhost/api/admin/users');

    const unauthenticated = await proxy(adminApiRequest);
    const unauthenticatedBody = await unauthenticated.json();

    expect(unauthenticated.status).toBe(401);
    expect(unauthenticatedBody.error.code).toBe('UNAUTHORIZED');

    sessionState.user = { id: '00000000-0000-4000-8000-000000000002', email: 'user@test.com' };
    sessionState.profile = { role: 'user', status: 'active' };

    const nonAdmin = await proxy(adminApiRequest);
    const nonAdminBody = await nonAdmin.json();

    expect(nonAdmin.status).toBe(403);
    expect(nonAdminBody.error.code).toBe('FORBIDDEN');

    sessionState.profile = { role: 'admin', status: 'active' };

    const admin = await proxy(adminApiRequest);
    expect(admin.status).toBe(200);
  });

  it('redirects unauthenticated deep admin paths to login with returnTo', async () => {
    const deepAdminRequest = new NextRequest(
      'http://localhost/admin/providers/11111111-1111-1111-1111-111111111111',
    );

    const response = await proxy(deepAdminRequest);

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toContain(
      '/login?returnTo=%2Fadmin%2Fproviders%2F11111111-1111-1111-1111-111111111111',
    );
  });

  it('redirects authenticated users away from /login to dashboard', async () => {
    sessionState.user = { id: '00000000-0000-4000-8000-000000000010', email: 'admin@test.com' };
    sessionState.profile = { role: 'admin', status: 'active' };

    const loginRequest = new NextRequest('http://localhost/login');
    const response = await proxy(loginRequest);

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toContain('/dashboard');
  });

  it('blocks disabled accounts for admin pages and admin APIs', async () => {
    sessionState.user = { id: '00000000-0000-4000-8000-000000000099', email: 'admin@test.com' };
    sessionState.profile = { role: 'admin', status: 'disabled' };

    const adminPageRequest = new NextRequest('http://localhost/admin/users');
    const pageResponse = await proxy(adminPageRequest);

    expect(pageResponse.status).toBe(307);
    expect(pageResponse.headers.get('location')).toContain('/suspended');

    const adminApiRequest = new NextRequest('http://localhost/api/admin/users');
    const apiResponse = await proxy(adminApiRequest);
    const apiBody = await apiResponse.json();

    expect(apiResponse.status).toBe(403);
    expect(apiBody.error.code).toBe('ACCOUNT_DISABLED');
  });
});
