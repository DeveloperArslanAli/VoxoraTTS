/**
 * Rate Limiter Tests
 *
 * Tests the in-memory rate limiter: sliding window logic,
 * IP/user identification, and route-based config selection.
 *
 * Sprint: S1.11 — Phase 1 Integration & QA
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  checkRateLimit,
  getClientIp,
  getRateLimitConfig,
  getRateLimitIdentifier,
  RATE_LIMIT_AUTH,
  RATE_LIMIT_GENERAL,
  RATE_LIMIT_TTS,
  RATE_LIMIT_ADMIN,
} from '@/lib/auth/rate-limiter';

// ---------------------------------------------------------------------------
// checkRateLimit
// ---------------------------------------------------------------------------

describe('checkRateLimit', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should allow first request', () => {
    const result = checkRateLimit('test-user-1', { maxRequests: 5, windowMs: 60_000 });
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(4);
  });

  it('should track remaining requests correctly', () => {
    const config = { maxRequests: 3, windowMs: 60_000 };
    const id = 'test-user-2';

    const r1 = checkRateLimit(id, config);
    expect(r1.allowed).toBe(true);
    expect(r1.remaining).toBe(2);

    const r2 = checkRateLimit(id, config);
    expect(r2.allowed).toBe(true);
    expect(r2.remaining).toBe(1);

    const r3 = checkRateLimit(id, config);
    expect(r3.allowed).toBe(true);
    expect(r3.remaining).toBe(0);
  });

  it('should block requests after limit is exceeded', () => {
    const config = { maxRequests: 2, windowMs: 60_000 };
    const id = 'test-user-3';

    checkRateLimit(id, config);
    checkRateLimit(id, config);

    const result = checkRateLimit(id, config);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
    expect(result.response).toBeDefined();
  });

  it('should return a 429 response when rate limited', () => {
    const config = { maxRequests: 1, windowMs: 60_000 };
    const id = 'test-user-4';

    checkRateLimit(id, config);
    const result = checkRateLimit(id, config);

    expect(result.allowed).toBe(false);
    expect(result.response).toBeDefined();
    expect(result.response?.status).toBe(429);
  });

  it('should reset after window expires', () => {
    const config = { maxRequests: 1, windowMs: 60_000 };
    const id = 'test-user-5';

    checkRateLimit(id, config);
    const blocked = checkRateLimit(id, config);
    expect(blocked.allowed).toBe(false);

    // Advance time past the window
    vi.advanceTimersByTime(61_000);

    const allowed = checkRateLimit(id, config);
    expect(allowed.allowed).toBe(true);
    expect(allowed.remaining).toBe(0); // maxRequests - 1 = 0
  });

  it('should track different identifiers independently', () => {
    const config = { maxRequests: 1, windowMs: 60_000 };

    checkRateLimit('user-a', config);
    const resultA = checkRateLimit('user-a', config);
    expect(resultA.allowed).toBe(false);

    const resultB = checkRateLimit('user-b', config);
    expect(resultB.allowed).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// getClientIp
// ---------------------------------------------------------------------------

describe('getClientIp', () => {
  it('should extract IP from x-forwarded-for header', () => {
    const request = new Request('http://localhost', {
      headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' },
    });
    expect(getClientIp(request)).toBe('1.2.3.4');
  });

  it('should extract single IP from x-forwarded-for', () => {
    const request = new Request('http://localhost', {
      headers: { 'x-forwarded-for': '10.0.0.1' },
    });
    expect(getClientIp(request)).toBe('10.0.0.1');
  });

  it('should fall back to x-real-ip', () => {
    const request = new Request('http://localhost', {
      headers: { 'x-real-ip': '192.168.1.1' },
    });
    expect(getClientIp(request)).toBe('192.168.1.1');
  });

  it('should return "unknown" when no IP headers are present', () => {
    const request = new Request('http://localhost');
    expect(getClientIp(request)).toBe('unknown');
  });
});

// ---------------------------------------------------------------------------
// getRateLimitConfig
// ---------------------------------------------------------------------------

describe('getRateLimitConfig', () => {
  it('should return auth config for /api/auth routes', () => {
    expect(getRateLimitConfig('/api/auth')).toBe(RATE_LIMIT_AUTH);
    expect(getRateLimitConfig('/api/auth/login')).toBe(RATE_LIMIT_AUTH);
    expect(getRateLimitConfig('/api/auth/firebase-exchange')).toBe(RATE_LIMIT_AUTH);
  });

  it('should return TTS config for /api/tts routes', () => {
    expect(getRateLimitConfig('/api/tts')).toBe(RATE_LIMIT_TTS);
    expect(getRateLimitConfig('/api/tts/generate')).toBe(RATE_LIMIT_TTS);
  });

  it('should return admin config for /api/admin routes', () => {
    expect(getRateLimitConfig('/api/admin')).toBe(RATE_LIMIT_ADMIN);
    expect(getRateLimitConfig('/api/admin/users')).toBe(RATE_LIMIT_ADMIN);
  });

  it('should return general config for other API routes', () => {
    expect(getRateLimitConfig('/api/profile')).toBe(RATE_LIMIT_GENERAL);
    expect(getRateLimitConfig('/api/voices')).toBe(RATE_LIMIT_GENERAL);
    expect(getRateLimitConfig('/api/subscriptions')).toBe(RATE_LIMIT_GENERAL);
  });
});

// ---------------------------------------------------------------------------
// getRateLimitIdentifier
// ---------------------------------------------------------------------------

describe('getRateLimitIdentifier', () => {
  it('should use IP for auth routes regardless of user', () => {
    expect(getRateLimitIdentifier('/api/auth', 'user-123', '1.2.3.4')).toBe('ip:1.2.3.4');
    expect(getRateLimitIdentifier('/api/auth/login', null, '1.2.3.4')).toBe('ip:1.2.3.4');
  });

  it('should use user ID for authenticated non-auth routes', () => {
    expect(getRateLimitIdentifier('/api/profile', 'user-123', '1.2.3.4')).toBe('user:user-123');
    expect(getRateLimitIdentifier('/api/tts', 'user-456', '5.6.7.8')).toBe('user:user-456');
  });

  it('should fall back to IP for unauthenticated non-auth routes', () => {
    expect(getRateLimitIdentifier('/api/profile', null, '1.2.3.4')).toBe('ip:1.2.3.4');
  });
});
