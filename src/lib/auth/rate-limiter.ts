/**
 * In-Memory Rate Limiter
 *
 * Basic IP-based and user-based rate limiting using an in-memory Map.
 * Suitable for single-instance deployments (Vercel serverless functions
 * have ephemeral memory, so limits are per-instance — acceptable for
 * Phase 1). Will be upgraded to a database-backed or Redis-backed
 * solution in Phase 2.
 *
 * @see docs/11-SECURITY-DESIGN.md — Section 5: Rate Limiting
 *
 * Sprint: S1.07 — Auth Middleware & Guards
 */

import { NextResponse } from 'next/server';

// ───────────────────────────── Types ───────────────────────────────────

type RateLimitEntry = {
  count: number;
  resetAt: number; // Unix timestamp in ms
};

type RateLimitConfig = {
  /** Maximum requests allowed within the window */
  maxRequests: number;
  /** Time window in milliseconds */
  windowMs: number;
};

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  response?: NextResponse;
};

// ───────────────────────── Default Configs ──────────────────────────────

/** General API: 60 requests per minute per user */
export const RATE_LIMIT_GENERAL: RateLimitConfig = {
  maxRequests: 60,
  windowMs: 60_000,
};

/** TTS generation endpoints: 10 requests per minute per user */
export const RATE_LIMIT_TTS: RateLimitConfig = {
  maxRequests: 10,
  windowMs: 60_000,
};

/** Auth exchange endpoints: 10 requests per minute per IP */
export const RATE_LIMIT_AUTH: RateLimitConfig = {
  maxRequests: 10,
  windowMs: 60_000,
};

/** Admin endpoints: 120 requests per minute per user */
export const RATE_LIMIT_ADMIN: RateLimitConfig = {
  maxRequests: 120,
  windowMs: 60_000,
};

// ───────────────────────── Store ────────────────────────────────────────

/** In-memory rate limit store. Key = identifier (IP or user ID). */
const store = new Map<string, RateLimitEntry>();

/** Clean up expired entries every 5 minutes to prevent memory leaks */
const CLEANUP_INTERVAL_MS = 5 * 60_000;
let lastCleanup = Date.now();

function cleanup() {
  const now = Date.now();
  if (now - lastCleanup < CLEANUP_INTERVAL_MS) return;

  lastCleanup = now;
  for (const [key, entry] of store) {
    if (entry.resetAt <= now) {
      store.delete(key);
    }
  }
}

// ───────────────────────── Core Function ────────────────────────────────

/**
 * Check rate limit for a given identifier (IP address or user ID).
 *
 * @param identifier - Unique key (e.g., IP address, user ID)
 * @param config - Rate limit configuration
 * @returns RateLimitResult with allowed status and remaining count
 */
export function checkRateLimit(identifier: string, config: RateLimitConfig): RateLimitResult {
  cleanup();

  const now = Date.now();
  const key = identifier;
  const entry = store.get(key);

  // No existing entry or window has expired — start fresh
  if (!entry || entry.resetAt <= now) {
    const resetAt = now + config.windowMs;
    store.set(key, { count: 1, resetAt });
    return {
      allowed: true,
      remaining: config.maxRequests - 1,
      resetAt,
    };
  }

  // Increment count within the current window
  entry.count += 1;

  if (entry.count > config.maxRequests) {
    const retryAfterSec = Math.ceil((entry.resetAt - now) / 1000);
    return {
      allowed: false,
      remaining: 0,
      resetAt: entry.resetAt,
      response: NextResponse.json(
        {
          success: false,
          error: {
            code: 'RATE_LIMITED',
            message: `Too many requests. Please try again in ${retryAfterSec} seconds.`,
          },
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(retryAfterSec),
            'X-RateLimit-Limit': String(config.maxRequests),
            'X-RateLimit-Remaining': '0',
            'X-RateLimit-Reset': String(Math.ceil(entry.resetAt / 1000)),
          },
        },
      ),
    };
  }

  return {
    allowed: true,
    remaining: config.maxRequests - entry.count,
    resetAt: entry.resetAt,
  };
}

// ───────────────────────── Helpers ──────────────────────────────────────

/**
 * Extract client IP from the request.
 * Checks x-forwarded-for (set by Vercel/reverse proxies) first,
 * falls back to x-real-ip, then to a default.
 */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    // x-forwarded-for can contain multiple IPs — take the first (client)
    const firstIp = forwarded.split(',')[0];
    return firstIp ? firstIp.trim() : 'unknown';
  }

  return request.headers.get('x-real-ip') ?? 'unknown';
}

/**
 * Get the appropriate rate limit config for a given pathname.
 */
export function getRateLimitConfig(pathname: string): RateLimitConfig {
  if (pathname.startsWith('/api/auth')) return RATE_LIMIT_AUTH;
  if (pathname.startsWith('/api/tts')) return RATE_LIMIT_TTS;
  if (pathname.startsWith('/api/admin')) return RATE_LIMIT_ADMIN;
  return RATE_LIMIT_GENERAL;
}

/**
 * Convenience: check rate limit for an API request, returning the
 * rate limit identifier (IP for auth routes, user ID for authenticated routes).
 */
export function getRateLimitIdentifier(
  pathname: string,
  userId: string | null,
  clientIp: string,
): string {
  // Auth endpoints use IP-based limiting (user may not be authenticated yet)
  if (pathname.startsWith('/api/auth')) return `ip:${clientIp}`;

  // Authenticated endpoints use user-based limiting
  if (userId) return `user:${userId}`;

  // Fallback to IP for unauthenticated requests hitting non-auth API routes
  return `ip:${clientIp}`;
}
