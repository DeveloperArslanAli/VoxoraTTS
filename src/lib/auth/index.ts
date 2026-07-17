/**
 * Auth Module — Barrel Export
 *
 * Re-exports all auth guard and rate-limiting utilities.
 *
 * Sprint: S1.07 — Auth Middleware & Guards
 */

export { requireAuth, requireAdmin, type AuthUser, type AuthResult } from './api-guard';
export {
  checkRateLimit,
  getClientIp,
  getRateLimitConfig,
  getRateLimitIdentifier,
  RATE_LIMIT_GENERAL,
  RATE_LIMIT_TTS,
  RATE_LIMIT_AUTH,
  RATE_LIMIT_ADMIN,
  type RateLimitResult,
} from './rate-limiter';
