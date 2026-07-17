/**
 * Profile Validator Tests
 *
 * Tests Zod schema validation for profile update requests.
 *
 * Sprint: S1.11 — Phase 1 Integration & QA
 */

import { describe, expect, it } from 'vitest';

import { updateProfileSchema, validateProfile } from '@/lib/validators/profile';

// ---------------------------------------------------------------------------
// updateProfileSchema
// ---------------------------------------------------------------------------

describe('updateProfileSchema', () => {
  it('should accept valid display names', () => {
    const validNames = ['John Doe', 'A', 'Jane', 'User 123', "O'Brien", 'María García'];

    for (const name of validNames) {
      const result = updateProfileSchema.safeParse({ display_name: name });
      expect(result.success).toBe(true);
    }
  });

  it('should accept exactly 50 character names', () => {
    const name = 'A'.repeat(50);
    const result = updateProfileSchema.safeParse({ display_name: name });
    expect(result.success).toBe(true);
  });

  it('should reject empty display names', () => {
    const result = updateProfileSchema.safeParse({ display_name: '' });
    expect(result.success).toBe(false);
  });

  it('should reject whitespace-only display names', () => {
    const result = updateProfileSchema.safeParse({ display_name: '   ' });
    expect(result.success).toBe(false);
  });

  it('should reject display names over 50 characters', () => {
    const name = 'A'.repeat(51);
    const result = updateProfileSchema.safeParse({ display_name: name });
    expect(result.success).toBe(false);
  });

  it('should reject display names with HTML tags', () => {
    const result = updateProfileSchema.safeParse({
      display_name: '<script>alert("xss")</script>',
    });
    expect(result.success).toBe(false);
  });

  it('should reject display names with control characters', () => {
    const result = updateProfileSchema.safeParse({ display_name: 'test\x00name' });
    expect(result.success).toBe(false);
  });

  it('should trim whitespace from display names', () => {
    const result = updateProfileSchema.safeParse({ display_name: '  John Doe  ' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.display_name).toBe('John Doe');
    }
  });

  it('should reject missing display_name field', () => {
    const result = updateProfileSchema.safeParse({});
    expect(result.success).toBe(false);
  });

  it('should reject non-string display_name', () => {
    const result = updateProfileSchema.safeParse({ display_name: 123 });
    expect(result.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// validateProfile helper
// ---------------------------------------------------------------------------

describe('validateProfile', () => {
  it('should return success for valid data', () => {
    const result = validateProfile({ display_name: 'Test User' });
    expect(result.success).toBe(true);
  });

  it('should return error for invalid data', () => {
    const result = validateProfile({ display_name: '' });
    expect(result.success).toBe(false);
  });

  it('should return error for null input', () => {
    const result = validateProfile(null);
    expect(result.success).toBe(false);
  });

  it('should return error for undefined input', () => {
    const result = validateProfile(undefined);
    expect(result.success).toBe(false);
  });
});
