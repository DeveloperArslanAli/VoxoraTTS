/**
 * Token Service Tests
 *
 * Tests for token calculation functions:
 * - calculateTokenCost (text → tokens with validation)
 * - tokensForText (shorthand)
 *
 * Sprint: S2.02 — Token Engine
 */

import { describe, expect, it } from 'vitest';

import { calculateTokenCost, tokensForText } from '@/lib/services/token-service';

// ---------------------------------------------------------------------------
// calculateTokenCost
// ---------------------------------------------------------------------------

describe('calculateTokenCost', () => {
  it('returns 2 tokens for "Hello" (5 chars / 4 = 1.25 → ceil 2)', () => {
    const result = calculateTokenCost('Hello');
    expect(result.tokens).toBe(2);
    expect(result.characterCount).toBe(5);
    expect(result.isValid).toBe(true);
    expect(result.validationError).toBeNull();
  });

  it('returns 625 tokens for 2500 characters', () => {
    const text = 'a'.repeat(2500);
    const result = calculateTokenCost(text);
    expect(result.tokens).toBe(625);
    expect(result.isValid).toBe(true);
  });

  it('returns 1 token for exactly 4 characters', () => {
    const result = calculateTokenCost('abcd');
    expect(result.tokens).toBe(1);
    expect(result.isValid).toBe(true);
  });

  it('returns 1 token for 1 character', () => {
    const result = calculateTokenCost('a');
    expect(result.tokens).toBe(1);
    expect(result.isValid).toBe(true);
  });

  it('returns 3 tokens for 9 characters', () => {
    const result = calculateTokenCost('123456789');
    expect(result.tokens).toBe(3);
    expect(result.isValid).toBe(true);
  });

  it('returns 2500 tokens for 10000 characters (max allowed)', () => {
    const text = 'x'.repeat(10_000);
    const result = calculateTokenCost(text);
    expect(result.tokens).toBe(2500);
    expect(result.isValid).toBe(true);
    expect(result.validationError).toBeNull();
  });

  // --- Edge cases ---

  it('returns 0 tokens and invalid for empty string', () => {
    const result = calculateTokenCost('');
    expect(result.tokens).toBe(0);
    expect(result.characterCount).toBe(0);
    expect(result.isValid).toBe(false);
    expect(result.validationError).toBe('Text must not be empty');
  });

  it('returns 0 tokens and invalid for whitespace-only', () => {
    const result = calculateTokenCost('   \t\n  ');
    expect(result.tokens).toBe(0);
    expect(result.isValid).toBe(false);
    expect(result.validationError).toBe('Text must not be empty');
  });

  it('marks text exceeding max length as invalid but still calculates tokens', () => {
    const text = 'a'.repeat(10_001);
    const result = calculateTokenCost(text);
    expect(result.tokens).toBe(2501);
    expect(result.characterCount).toBe(10_001);
    expect(result.isValid).toBe(false);
    expect(result.validationError).toContain('10,000 characters or fewer');
  });

  it('handles unicode characters by character count', () => {
    // '日本語' = 3 characters (each is one BMP code point)
    const result = calculateTokenCost('日本語');
    expect(result.tokens).toBe(1); // ceil(3 / 4) = 1
    expect(result.characterCount).toBe(3);
    expect(result.isValid).toBe(true);
  });

  it('handles emoji text', () => {
    // '👋🌍' — surrogate pairs: each emoji is 2 UTF-16 code units
    const text = '👋🌍';
    const result = calculateTokenCost(text);
    expect(result.characterCount).toBe(text.length); // 4 (2 surrogates × 2)
    expect(result.tokens).toBe(Math.ceil(text.length / 4));
    expect(result.isValid).toBe(true);
  });

  it('handles mixed content (text + spaces + unicode)', () => {
    const text = 'Hello 世界!';
    const result = calculateTokenCost(text);
    expect(result.characterCount).toBe(9);
    expect(result.tokens).toBe(3); // ceil(9 / 4)
    expect(result.isValid).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// tokensForText (shorthand)
// ---------------------------------------------------------------------------

describe('tokensForText', () => {
  it('returns correct token count for non-empty text', () => {
    expect(tokensForText('Hello')).toBe(2);
    expect(tokensForText('abcd')).toBe(1);
    expect(tokensForText('a'.repeat(100))).toBe(25);
  });

  it('returns 0 for empty string', () => {
    expect(tokensForText('')).toBe(0);
  });

  it('returns 0 for whitespace-only string', () => {
    expect(tokensForText('   ')).toBe(0);
    expect(tokensForText('\n\t')).toBe(0);
  });
});
