/**
 * Utility Function Tests
 *
 * Tests shared utility functions: cn, formatDate, clamp,
 * calculateTokens, createApiError.
 *
 * Sprint: S1.11 — Phase 1 Integration & QA
 */

import { describe, expect, it } from 'vitest';

import { cn, clamp, calculateTokens, createApiError } from '@/lib/utils';

// ---------------------------------------------------------------------------
// cn (class name merger)
// ---------------------------------------------------------------------------

describe('cn', () => {
  it('should join multiple class names', () => {
    expect(cn('foo', 'bar')).toBe('foo bar');
  });

  it('should filter out falsy values', () => {
    expect(cn('foo', false, 'bar', undefined, null, 'baz')).toBe('foo bar baz');
  });

  it('should return empty string for no args', () => {
    expect(cn()).toBe('');
  });

  it('should return empty string for all falsy args', () => {
    expect(cn(false, undefined, null)).toBe('');
  });

  it('should handle single class name', () => {
    expect(cn('solo')).toBe('solo');
  });
});

// ---------------------------------------------------------------------------
// clamp
// ---------------------------------------------------------------------------

describe('clamp', () => {
  it('should return value when within range', () => {
    expect(clamp(5, 0, 10)).toBe(5);
  });

  it('should clamp to min when value is below', () => {
    expect(clamp(-5, 0, 10)).toBe(0);
  });

  it('should clamp to max when value is above', () => {
    expect(clamp(15, 0, 10)).toBe(10);
  });

  it('should handle value equal to min', () => {
    expect(clamp(0, 0, 10)).toBe(0);
  });

  it('should handle value equal to max', () => {
    expect(clamp(10, 0, 10)).toBe(10);
  });

  it('should handle negative ranges', () => {
    expect(clamp(-5, -10, -1)).toBe(-5);
    expect(clamp(-15, -10, -1)).toBe(-10);
    expect(clamp(0, -10, -1)).toBe(-1);
  });
});

// ---------------------------------------------------------------------------
// calculateTokens
// ---------------------------------------------------------------------------

describe('calculateTokens', () => {
  it('should calculate tokens at 4 chars per token', () => {
    expect(calculateTokens(4)).toBe(1);
    expect(calculateTokens(8)).toBe(2);
    expect(calculateTokens(100)).toBe(25);
  });

  it('should round up partial tokens', () => {
    expect(calculateTokens(1)).toBe(1);
    expect(calculateTokens(5)).toBe(2);
    expect(calculateTokens(7)).toBe(2);
    expect(calculateTokens(9)).toBe(3);
  });

  it('should return 0 for 0 characters', () => {
    expect(calculateTokens(0)).toBe(0);
  });

  it('should handle large character counts', () => {
    expect(calculateTokens(10_000)).toBe(2_500);
    expect(calculateTokens(10_001)).toBe(2_501);
  });
});

// ---------------------------------------------------------------------------
// createApiError
// ---------------------------------------------------------------------------

describe('createApiError', () => {
  it('should create a structured error object', () => {
    const error = createApiError('Not found', 'NOT_FOUND', 404);
    expect(error).toEqual({
      error: 'Not found',
      code: 'NOT_FOUND',
      status: 404,
    });
  });

  it('should handle different error types', () => {
    const error = createApiError('Unauthorized', 'UNAUTHORIZED', 401);
    expect(error.error).toBe('Unauthorized');
    expect(error.code).toBe('UNAUTHORIZED');
    expect(error.status).toBe(401);
  });
});
