/**
 * Constants Configuration Tests
 *
 * Validates application constants are correctly defined
 * and consistent with the documented requirements.
 *
 * Sprint: S1.11 — Phase 1 Integration & QA
 * @see docs/01-MASTER-VISION.md — Token economy
 */

import { describe, expect, it } from 'vitest';

import {
  TOKEN_CHARS_PER_TOKEN,
  TOKEN_MIN_TEXT_LENGTH,
  TOKEN_MAX_TEXT_LENGTH,
  PLANS,
  SIGNED_URL_EXPIRY_SECONDS,
  AUDIO_RETENTION_DAYS,
  CIRCUIT_FAILURE_THRESHOLD,
  CIRCUIT_TIMEOUT_MS,
} from '@/config/constants';

// ---------------------------------------------------------------------------
// Token Economy
// ---------------------------------------------------------------------------

describe('Token Economy constants', () => {
  it('should define 4 characters per token', () => {
    expect(TOKEN_CHARS_PER_TOKEN).toBe(4);
  });

  it('should have valid text length bounds', () => {
    expect(TOKEN_MIN_TEXT_LENGTH).toBe(1);
    expect(TOKEN_MAX_TEXT_LENGTH).toBe(10_000);
    expect(TOKEN_MIN_TEXT_LENGTH).toBeLessThan(TOKEN_MAX_TEXT_LENGTH);
  });
});

// ---------------------------------------------------------------------------
// Subscription Plans
// ---------------------------------------------------------------------------

describe('Subscription Plans', () => {
  it('should define basic and premium plans', () => {
    expect(PLANS.basic).toBeDefined();
    expect(PLANS.premium).toBeDefined();
  });

  it('should have basic plan with correct structure', () => {
    expect(PLANS.basic.name).toBe('Basic');
    expect(PLANS.basic.slug).toBe('basic');
    expect(PLANS.basic.price_pkr).toBeGreaterThan(0);
    expect(PLANS.basic.monthly_tokens).toBeGreaterThan(0);
    expect(PLANS.basic.max_voice_profiles).toBeGreaterThan(0);
  });

  it('should have premium plan with higher limits than basic', () => {
    expect(PLANS.premium.price_pkr).toBeGreaterThan(PLANS.basic.price_pkr);
    expect(PLANS.premium.monthly_tokens).toBeGreaterThan(PLANS.basic.monthly_tokens);
    expect(PLANS.premium.max_voice_profiles).toBeGreaterThan(PLANS.basic.max_voice_profiles);
  });

  it('should use valid quality tiers', () => {
    expect(PLANS.basic.provider_quality).toBe('standard');
    expect(PLANS.premium.provider_quality).toBe('high');
  });

  it('should use valid queue priorities', () => {
    expect(PLANS.basic.queue_priority).toBe('normal');
    expect(PLANS.premium.queue_priority).toBe('priority');
  });
});

// ---------------------------------------------------------------------------
// Security & Retention
// ---------------------------------------------------------------------------

describe('Security constants', () => {
  it('should set signed URL expiry', () => {
    expect(SIGNED_URL_EXPIRY_SECONDS).toBe(3600); // 1 hour
  });

  it('should set retention periods', () => {
    expect(AUDIO_RETENTION_DAYS).toBe(30);
  });

  it('should set circuit breaker within Vercel timeout', () => {
    expect(CIRCUIT_TIMEOUT_MS).toBeLessThan(10_000); // Within 10s Vercel limit
    expect(CIRCUIT_FAILURE_THRESHOLD).toBeGreaterThan(0);
    expect(CIRCUIT_FAILURE_THRESHOLD).toBeLessThanOrEqual(1);
  });
});
