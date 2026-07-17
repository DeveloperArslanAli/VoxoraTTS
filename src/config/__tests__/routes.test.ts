/**
 * Route Configuration Tests
 *
 * Validates public/admin/API route detection logic.
 *
 * Sprint: S1.11 — Phase 1 Integration & QA
 */

import { describe, expect, it } from 'vitest';

import {
  isPublicRoute,
  isAdminRoute,
  isApiRoute,
  isDisabledInTtsOnlyMode,
  PUBLIC_ROUTES,
  ADMIN_ROUTES,
  PUBLIC_API_PREFIXES,
  ADMIN_API_PREFIXES,
  AUTH_REDIRECT,
  POST_LOGIN_REDIRECT,
  ADMIN_FALLBACK_REDIRECT,
} from '@/config/routes';

// ---------------------------------------------------------------------------
// isPublicRoute
// ---------------------------------------------------------------------------

describe('isPublicRoute', () => {
  it('should return true for exact public routes', () => {
    for (const route of PUBLIC_ROUTES) {
      expect(isPublicRoute(route)).toBe(true);
    }
  });

  it('should return true for public API prefixes', () => {
    for (const prefix of PUBLIC_API_PREFIXES) {
      expect(isPublicRoute(prefix)).toBe(true);
      expect(isPublicRoute(`${prefix}/something`)).toBe(true);
    }
  });

  it('should return true for /api/auth sub-routes', () => {
    expect(isPublicRoute('/api/auth')).toBe(true);
    expect(isPublicRoute('/api/auth/firebase-exchange')).toBe(true);
    expect(isPublicRoute('/api/auth/logout')).toBe(true);
    expect(isPublicRoute('/api/auth/refresh')).toBe(true);
  });

  it('should return true for /api/cron routes', () => {
    expect(isPublicRoute('/api/cron/keep-alive')).toBe(true);
    expect(isPublicRoute('/api/cron/cleanup')).toBe(true);
  });

  it('should return true for /api/health routes', () => {
    expect(isPublicRoute('/api/health')).toBe(true);
    expect(isPublicRoute('/api/health/schema')).toBe(true);
  });

  it('should return false for protected routes', () => {
    expect(isPublicRoute('/dashboard')).toBe(false);
    expect(isPublicRoute('/settings')).toBe(false);
    expect(isPublicRoute('/generate')).toBe(false);
    expect(isPublicRoute('/voices')).toBe(false);
    expect(isPublicRoute('/history')).toBe(false);
  });

  it('should return false for protected API routes', () => {
    expect(isPublicRoute('/api/profile')).toBe(false);
    expect(isPublicRoute('/api/tts')).toBe(false);
    expect(isPublicRoute('/api/voices')).toBe(false);
    expect(isPublicRoute('/api/subscriptions')).toBe(false);
  });

  it('should return false for admin routes', () => {
    expect(isPublicRoute('/admin')).toBe(false);
    expect(isPublicRoute('/admin/users')).toBe(false);
    expect(isPublicRoute('/api/admin')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// isAdminRoute
// ---------------------------------------------------------------------------

describe('isAdminRoute', () => {
  it('should return true for exact admin routes', () => {
    for (const route of ADMIN_ROUTES) {
      expect(isAdminRoute(route)).toBe(true);
    }
  });

  it('should return true for admin sub-routes', () => {
    expect(isAdminRoute('/admin/users')).toBe(true);
    expect(isAdminRoute('/admin/providers')).toBe(true);
    expect(isAdminRoute('/admin/anything')).toBe(true);
  });

  it('should return true for admin API prefixes', () => {
    for (const prefix of ADMIN_API_PREFIXES) {
      expect(isAdminRoute(prefix)).toBe(true);
      expect(isAdminRoute(`${prefix}/something`)).toBe(true);
    }
  });

  it('should return false for non-admin routes', () => {
    expect(isAdminRoute('/')).toBe(false);
    expect(isAdminRoute('/login')).toBe(false);
    expect(isAdminRoute('/dashboard')).toBe(false);
    expect(isAdminRoute('/api/profile')).toBe(false);
    expect(isAdminRoute('/api/tts')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// isApiRoute
// ---------------------------------------------------------------------------

describe('isApiRoute', () => {
  it('should return true for API routes', () => {
    expect(isApiRoute('/api/auth')).toBe(true);
    expect(isApiRoute('/api/tts')).toBe(true);
    expect(isApiRoute('/api/profile')).toBe(true);
    expect(isApiRoute('/api/admin')).toBe(true);
    expect(isApiRoute('/api/cron/keep-alive')).toBe(true);
  });

  it('should return false for non-API routes', () => {
    expect(isApiRoute('/')).toBe(false);
    expect(isApiRoute('/login')).toBe(false);
    expect(isApiRoute('/dashboard')).toBe(false);
    expect(isApiRoute('/admin')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// isDisabledInTtsOnlyMode
// ---------------------------------------------------------------------------

describe('isDisabledInTtsOnlyMode', () => {
  it('should return true for disabled page routes and sub-routes', () => {
    expect(isDisabledInTtsOnlyMode('/voices')).toBe(true);
    expect(isDisabledInTtsOnlyMode('/voices/upload')).toBe(true);
    expect(isDisabledInTtsOnlyMode('/voices/library')).toBe(true);
  });

  it('should return true for disabled API routes and sub-routes', () => {
    expect(isDisabledInTtsOnlyMode('/api/voices')).toBe(true);
    expect(isDisabledInTtsOnlyMode('/api/voices/123')).toBe(true);
    expect(isDisabledInTtsOnlyMode('/api/styles')).toBe(true);
    expect(isDisabledInTtsOnlyMode('/api/styles/custom')).toBe(true);
    expect(isDisabledInTtsOnlyMode('/api/video/jobs')).toBe(true);
    expect(isDisabledInTtsOnlyMode('/api/media/upload')).toBe(true);
    expect(isDisabledInTtsOnlyMode('/api/templates/abc')).toBe(true);
  });

  it('should return false for active TTS, auth, and admin routes', () => {
    expect(isDisabledInTtsOnlyMode('/dashboard')).toBe(false);
    expect(isDisabledInTtsOnlyMode('/generate')).toBe(false);
    expect(isDisabledInTtsOnlyMode('/history')).toBe(false);
    expect(isDisabledInTtsOnlyMode('/api/tts/generate')).toBe(false);
    expect(isDisabledInTtsOnlyMode('/api/auth/logout')).toBe(false);
    expect(isDisabledInTtsOnlyMode('/api/admin')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Redirect Constants
// ---------------------------------------------------------------------------

describe('redirect constants', () => {
  it('should have correct redirect targets', () => {
    expect(AUTH_REDIRECT).toBe('/login');
    expect(POST_LOGIN_REDIRECT).toBe('/dashboard');
    expect(ADMIN_FALLBACK_REDIRECT).toBe('/dashboard');
  });
});
