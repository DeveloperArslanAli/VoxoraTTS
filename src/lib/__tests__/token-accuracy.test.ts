/**
 * Token Accuracy Verification Tests
 *
 * Integration-level tests verifying token calculation accuracy across the
 * entire pipeline: calculateTokenCost → deductTokens → refundTokens.
 *
 * Covers:
 *   - Edge-case token calculations (boundary values, unicode, etc.)
 *   - Pre-deduction amount matches calculateTokenCost result
 *   - Refund amount equals original deduction on failure
 *   - Cross-service consistency between tokensForText and calculateTokenCost
 *   - Boundary validation at TOKEN_MIN / TOKEN_MAX thresholds
 *
 * Sprint: S2.11 — Phase 2 Integration & QA
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mock the Supabase admin client
// ---------------------------------------------------------------------------

const mockRpc = vi.fn();
const mockFrom = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn().mockResolvedValue({
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
  }),
}));

// Import AFTER mock setup
import { calculateTokenCost, tokensForText } from '@/lib/services/token-service';
import { deductTokens, refundTokens, withTokenDeduction } from '@/lib/services/token-deduction';
import {
  TOKEN_CHARS_PER_TOKEN,
  TOKEN_MAX_TEXT_LENGTH,
  TOKEN_MIN_TEXT_LENGTH,
} from '@/config/constants';

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Cross-service consistency
// ---------------------------------------------------------------------------

describe('Token cross-service consistency', () => {
  it('tokensForText matches calculateTokenCost.tokens for valid text', () => {
    const inputs = [
      'Hello',
      'abcd',
      'a',
      'a'.repeat(100),
      'a'.repeat(500),
      'a'.repeat(TOKEN_MAX_TEXT_LENGTH),
      'Hello 世界!',
      '日本語テスト',
    ];

    for (const text of inputs) {
      const estimate = calculateTokenCost(text);
      const shorthand = tokensForText(text);
      expect(shorthand).toBe(estimate.tokens);
    }
  });

  it('tokensForText returns 0 for empty/whitespace (matching calculateTokenCost)', () => {
    expect(tokensForText('')).toBe(0);
    expect(tokensForText('   ')).toBe(0);
    expect(tokensForText('\n\t')).toBe(0);

    expect(calculateTokenCost('').tokens).toBe(0);
    expect(calculateTokenCost('   ').tokens).toBe(0);
  });

  it('constants match expected values (guards against accidental changes)', () => {
    expect(TOKEN_CHARS_PER_TOKEN).toBe(4);
    expect(TOKEN_MIN_TEXT_LENGTH).toBe(1);
    expect(TOKEN_MAX_TEXT_LENGTH).toBe(10_000);
  });
});

// ---------------------------------------------------------------------------
// Boundary value analysis
// ---------------------------------------------------------------------------

describe('Token calculation — boundary values', () => {
  it('exactly TOKEN_MIN_TEXT_LENGTH (1 char) → 1 token, valid', () => {
    const result = calculateTokenCost('a');
    expect(result.tokens).toBe(1);
    expect(result.characterCount).toBe(TOKEN_MIN_TEXT_LENGTH);
    expect(result.isValid).toBe(true);
  });

  it('exactly TOKEN_MAX_TEXT_LENGTH → correct tokens, valid', () => {
    const text = 'x'.repeat(TOKEN_MAX_TEXT_LENGTH);
    const result = calculateTokenCost(text);
    expect(result.tokens).toBe(TOKEN_MAX_TEXT_LENGTH / TOKEN_CHARS_PER_TOKEN);
    expect(result.characterCount).toBe(TOKEN_MAX_TEXT_LENGTH);
    expect(result.isValid).toBe(true);
  });

  it('TOKEN_MAX_TEXT_LENGTH + 1 → invalid, but tokens still computed', () => {
    const text = 'x'.repeat(TOKEN_MAX_TEXT_LENGTH + 1);
    const result = calculateTokenCost(text);
    expect(result.tokens).toBe(Math.ceil((TOKEN_MAX_TEXT_LENGTH + 1) / TOKEN_CHARS_PER_TOKEN));
    expect(result.isValid).toBe(false);
    expect(result.validationError).toContain('characters or fewer');
  });

  it('4-character boundary — exactly TOKEN_CHARS_PER_TOKEN → 1 token', () => {
    const result = calculateTokenCost('x'.repeat(TOKEN_CHARS_PER_TOKEN));
    expect(result.tokens).toBe(1);
  });

  it('TOKEN_CHARS_PER_TOKEN + 1 → 2 tokens (ceiling)', () => {
    const result = calculateTokenCost('x'.repeat(TOKEN_CHARS_PER_TOKEN + 1));
    expect(result.tokens).toBe(2);
  });

  it('multiple of TOKEN_CHARS_PER_TOKEN → exact division', () => {
    // 8 / 4 = 2, 100 / 4 = 25, 1000 / 4 = 250
    expect(calculateTokenCost('x'.repeat(8)).tokens).toBe(2);
    expect(calculateTokenCost('x'.repeat(100)).tokens).toBe(25);
    expect(calculateTokenCost('x'.repeat(1000)).tokens).toBe(250);
  });

  it('non-multiple of TOKEN_CHARS_PER_TOKEN → ceiling applied', () => {
    // 5 / 4 = 1.25 → 2
    expect(calculateTokenCost('x'.repeat(5)).tokens).toBe(2);
    // 7 / 4 = 1.75 → 2
    expect(calculateTokenCost('x'.repeat(7)).tokens).toBe(2);
    // 9 / 4 = 2.25 → 3
    expect(calculateTokenCost('x'.repeat(9)).tokens).toBe(3);
    // 101 / 4 = 25.25 → 26
    expect(calculateTokenCost('x'.repeat(101)).tokens).toBe(26);
  });
});

// ---------------------------------------------------------------------------
// Unicode & special character accuracy
// ---------------------------------------------------------------------------

describe('Token calculation — unicode accuracy', () => {
  it('CJK characters: each character is 1 UTF-16 code unit', () => {
    // 5 CJK chars → ceil(5/4) = 2 tokens
    const result = calculateTokenCost('你好世界吗');
    expect(result.characterCount).toBe(5);
    expect(result.tokens).toBe(2);
  });

  it('emoji with surrogate pairs: each emoji is 2 UTF-16 code units', () => {
    // Single emoji: 👋 → text.length = 2 → ceil(2/4) = 1 token
    const single = calculateTokenCost('👋');
    expect(single.characterCount).toBe(2);
    expect(single.tokens).toBe(1);

    // Three emojis: 👋🌍🎉 → text.length = 6 → ceil(6/4) = 2 tokens
    const three = calculateTokenCost('👋🌍🎉');
    expect(three.characterCount).toBe(6);
    expect(three.tokens).toBe(2);
  });

  it('mixed ASCII + CJK + emoji → correct total', () => {
    // "Hi 日本 👋" → 'H','i',' ','日','本',' ','👋(2)' = 8 → ceil(8/4) = 2
    const text = 'Hi 日本 👋';
    const result = calculateTokenCost(text);
    expect(result.characterCount).toBe(text.length);
    expect(result.tokens).toBe(Math.ceil(text.length / TOKEN_CHARS_PER_TOKEN));
  });

  it('Arabic text counts correctly', () => {
    // 'مرحبا' = 5 characters → ceil(5/4) = 2
    const result = calculateTokenCost('مرحبا');
    expect(result.characterCount).toBe(5);
    expect(result.tokens).toBe(2);
  });

  it('newlines and tabs count as characters', () => {
    // 'a\nb\tc' → 5 chars → ceil(5/4) = 2
    const result = calculateTokenCost('a\nb\tc');
    expect(result.characterCount).toBe(5);
    expect(result.tokens).toBe(2);
    expect(result.isValid).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Deduction accuracy — amount matches calculation
// ---------------------------------------------------------------------------

describe('Token deduction accuracy', () => {
  it('deduction amount equals calculateTokenCost result', async () => {
    const text = 'Hello, this is a test of the deduction pipeline.';
    const estimate = calculateTokenCost(text);

    mockRpc.mockResolvedValueOnce({
      data: [{ success: true, new_balance: 10_000 - estimate.tokens, message: 'ok' }],
      error: null,
    });

    const result = await deductTokens({
      userId: 'user-123',
      amount: estimate.tokens,
      description: 'TTS generation',
    });

    // The amount passed to the RPC should match the calculated tokens
    expect(mockRpc).toHaveBeenCalledWith(
      'deduct_tokens',
      expect.objectContaining({ p_amount: estimate.tokens }),
    );
    expect(result.newBalance).toBe(10_000 - estimate.tokens);
  });

  it('deduction for max-length text computes correct token count', async () => {
    const text = 'a'.repeat(TOKEN_MAX_TEXT_LENGTH);
    const estimate = calculateTokenCost(text);
    const expectedTokens = TOKEN_MAX_TEXT_LENGTH / TOKEN_CHARS_PER_TOKEN;

    expect(estimate.tokens).toBe(expectedTokens);
    expect(estimate.isValid).toBe(true);

    mockRpc.mockResolvedValueOnce({
      data: [{ success: true, new_balance: 50_000 - expectedTokens, message: 'ok' }],
      error: null,
    });

    const result = await deductTokens({
      userId: 'user-123',
      amount: estimate.tokens,
    });

    expect(result.newBalance).toBe(50_000 - expectedTokens);
  });
});

// ---------------------------------------------------------------------------
// Refund accuracy — refund equals original deduction
// ---------------------------------------------------------------------------

describe('Token refund accuracy', () => {
  it('refund amount equals original deduction amount', async () => {
    const text = 'Generate speech for this text please.';
    const estimate = calculateTokenCost(text);
    const deductionAmount = estimate.tokens;

    // Deduct
    mockRpc.mockResolvedValueOnce({
      data: [{ success: true, new_balance: 10_000 - deductionAmount, message: 'ok' }],
      error: null,
    });

    await deductTokens({
      userId: 'user-123',
      amount: deductionAmount,
      description: 'TTS generation',
    });

    // Refund the exact same amount
    mockRpc.mockResolvedValueOnce({
      data: [{ success: true, new_balance: 10_000 }],
      error: null,
    });

    const refundResult = await refundTokens({
      userId: 'user-123',
      amount: deductionAmount,
      description: 'TTS failed — refund',
    });

    // The refund RPC must receive the same amount as the deduction
    expect(mockRpc).toHaveBeenNthCalledWith(
      2,
      'refund_tokens',
      expect.objectContaining({ p_amount: deductionAmount }),
    );
    expect(refundResult.newBalance).toBe(10_000);
  });

  it('withTokenDeduction auto-refunds exact amount on failure', async () => {
    const text = 'Some text to generate.';
    const estimate = calculateTokenCost(text);

    // Mock deduction success
    mockRpc.mockResolvedValueOnce({
      data: [{ success: true, new_balance: 5_000 - estimate.tokens, message: 'ok' }],
      error: null,
    });

    // Mock refund success
    mockRpc.mockResolvedValueOnce({
      data: [{ success: true, new_balance: 5_000 }],
      error: null,
    });

    await expect(
      withTokenDeduction(
        { userId: 'user-123', amount: estimate.tokens, description: 'TTS gen' },
        async () => {
          throw new Error('Provider API timeout');
        },
      ),
    ).rejects.toThrow('Provider API timeout');

    // Verify refund was called with the exact same amount
    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(mockRpc).toHaveBeenNthCalledWith(
      2,
      'refund_tokens',
      expect.objectContaining({ p_amount: estimate.tokens }),
    );
  });
});

// ---------------------------------------------------------------------------
// Token formula determinism
// ---------------------------------------------------------------------------

describe('Token formula determinism', () => {
  it('same input always produces the same token count', () => {
    const text = 'Deterministic test input — always the same result.';
    const results = Array.from({ length: 100 }, () => calculateTokenCost(text));

    const first = results[0]!;
    for (const r of results) {
      expect(r.tokens).toBe(first.tokens);
      expect(r.characterCount).toBe(first.characterCount);
      expect(r.isValid).toBe(first.isValid);
    }
  });

  it('ceil(charCount / 4) matches manual computation for known values', () => {
    const knownValues = [
      { length: 1, expected: 1 },
      { length: 2, expected: 1 },
      { length: 3, expected: 1 },
      { length: 4, expected: 1 },
      { length: 5, expected: 2 },
      { length: 8, expected: 2 },
      { length: 9, expected: 3 },
      { length: 12, expected: 3 },
      { length: 13, expected: 4 },
      { length: 100, expected: 25 },
      { length: 999, expected: 250 },
      { length: 1000, expected: 250 },
      { length: 1001, expected: 251 },
      { length: 10000, expected: 2500 },
    ];

    for (const { length, expected } of knownValues) {
      const text = 'a'.repeat(length);
      const result = calculateTokenCost(text);
      expect(result.tokens).toBe(expected);
    }
  });
});
