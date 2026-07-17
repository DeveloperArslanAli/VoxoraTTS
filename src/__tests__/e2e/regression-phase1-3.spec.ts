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

import {
  isAdminRoute,
  isDisabledInTtsOnlyMode,
  isPublicRoute,
  PUBLIC_API_PREFIXES,
} from '@/config/routes';
import { proxy } from '@/proxy';

describe('Regression suite for phase 1-3 core guards', () => {
  beforeEach(() => {
    sessionState.user = null;
    sessionState.profile = { role: 'user', status: 'active' };
  });

  it('retains route-classification invariants', () => {
    expect(isPublicRoute('/')).toBe(true);
    expect(isPublicRoute('/api/auth/login')).toBe(true);
    expect(isPublicRoute('/api/health')).toBe(true);
    expect(isAdminRoute('/admin/settings')).toBe(true);
    expect(isAdminRoute('/api/admin/users')).toBe(true);
    expect(isDisabledInTtsOnlyMode('/voices')).toBe(true);
    expect(isDisabledInTtsOnlyMode('/api/styles/presets')).toBe(true);
    expect(isDisabledInTtsOnlyMode('/dashboard')).toBe(false);
    expect(PUBLIC_API_PREFIXES).toContain('/api/health');
  });

  it('keeps login redirect behavior for authenticated users', async () => {
    sessionState.user = { id: '00000000-0000-4000-8000-000000000010', email: 'user@test.com' };

    const response = await proxy(new NextRequest('http://localhost/login'));

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toContain('/dashboard');
  });

  it('keeps TTS-only feature-disable behavior for voice/style surfaces', async () => {
    const apiResponse = await proxy(new NextRequest('http://localhost/api/voices/library'));
    const apiBody = await apiResponse.json();

    expect(apiResponse.status).toBe(410);
    expect(apiBody.error.code).toBe('FEATURE_DISABLED');

    const pageResponse = await proxy(new NextRequest('http://localhost/voices/library'));

    expect(pageResponse.status).toBe(307);
    expect(pageResponse.headers.get('location')).toContain('/generate');
  });
});
