/**
 * Token Deduction Service Tests
 *
 * Tests for deductTokens, refundTokens, withTokenDeduction.
 * Uses vitest mocks for the Supabase admin client — no real DB calls.
 *
 * Sprint: S2.02 — Token Engine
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
import {
  deductTokens,
  refundTokens,
  getTokenBalance,
  withTokenDeduction,
  InsufficientBalanceError,
} from '@/lib/services/token-deduction';

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// deductTokens
// ---------------------------------------------------------------------------

describe('deductTokens', () => {
  it('returns success result when deduction succeeds', async () => {
    mockRpc.mockResolvedValueOnce({
      data: [{ success: true, new_balance: 9_800, message: 'Tokens deducted successfully' }],
      error: null,
    });

    const result = await deductTokens({
      userId: 'user-123',
      amount: 200,
      description: 'TTS generation',
    });

    expect(result.success).toBe(true);
    expect(result.newBalance).toBe(9_800);
    expect(result.message).toBe('Tokens deducted successfully');

    expect(mockRpc).toHaveBeenCalledWith('deduct_tokens', {
      p_user_id: 'user-123',
      p_amount: 200,
      p_reference_id: undefined,
      p_description: 'TTS generation',
      p_idempotency_key: undefined,
    });
  });

  it('passes idempotency key to DB function', async () => {
    mockRpc.mockResolvedValueOnce({
      data: [{ success: true, new_balance: 9_000, message: 'Tokens deducted successfully' }],
      error: null,
    });

    await deductTokens({
      userId: 'user-123',
      amount: 100,
      idempotencyKey: 'user-123-tts-abc123',
    });

    expect(mockRpc).toHaveBeenCalledWith(
      'deduct_tokens',
      expect.objectContaining({ p_idempotency_key: 'user-123-tts-abc123' }),
    );
  });

  it('throws InsufficientBalanceError when balance is too low', async () => {
    mockRpc.mockResolvedValueOnce({
      data: [
        {
          success: false,
          new_balance: 50,
          message: 'Insufficient token balance: 50 available, 200 required',
        },
      ],
      error: null,
    });

    await expect(deductTokens({ userId: 'user-123', amount: 200 })).rejects.toThrow(
      InsufficientBalanceError,
    );

    try {
      mockRpc.mockResolvedValueOnce({
        data: [
          {
            success: false,
            new_balance: 50,
            message: 'Insufficient token balance: 50 available, 200 required',
          },
        ],
        error: null,
      });
      await deductTokens({ userId: 'user-123', amount: 200 });
    } catch (e) {
      expect(e).toBeInstanceOf(InsufficientBalanceError);
      expect((e as InsufficientBalanceError).available).toBe(50);
      expect((e as InsufficientBalanceError).required).toBe(200);
    }
  });

  it('throws Error when no active subscription found', async () => {
    mockRpc.mockResolvedValueOnce({
      data: [{ success: false, new_balance: 0, message: 'No active subscription found' }],
      error: null,
    });

    await expect(deductTokens({ userId: 'user-123', amount: 100 })).rejects.toThrow(
      'No active subscription found',
    );
  });

  it('throws Error on RPC failure', async () => {
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'Connection refused' },
    });

    await expect(deductTokens({ userId: 'user-123', amount: 100 })).rejects.toThrow(
      'Token deduction failed: Connection refused',
    );
  });
});

// ---------------------------------------------------------------------------
// refundTokens
// ---------------------------------------------------------------------------

describe('refundTokens', () => {
  it('returns success result when refund succeeds', async () => {
    mockRpc.mockResolvedValueOnce({
      data: [{ success: true, new_balance: 10_200 }],
      error: null,
    });

    const result = await refundTokens({
      userId: 'user-123',
      amount: 200,
      description: 'TTS failed — refund',
    });

    expect(result.success).toBe(true);
    expect(result.newBalance).toBe(10_200);

    expect(mockRpc).toHaveBeenCalledWith('refund_tokens', {
      p_user_id: 'user-123',
      p_amount: 200,
      p_reference_id: undefined,
      p_description: 'TTS failed — refund',
      p_idempotency_key: undefined,
    });
  });

  it('returns failure when no active subscription', async () => {
    mockRpc.mockResolvedValueOnce({
      data: [{ success: false, new_balance: 0 }],
      error: null,
    });

    const result = await refundTokens({ userId: 'user-123', amount: 100 });
    expect(result.success).toBe(false);
    expect(result.newBalance).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// getTokenBalance
// ---------------------------------------------------------------------------

describe('getTokenBalance', () => {
  it('returns balance info for user with active subscription', async () => {
    const mockSelect = vi.fn().mockReturnThis();
    const mockEq = vi.fn().mockReturnThis();
    const mockMaybeSingle = vi.fn().mockResolvedValue({
      data: {
        token_balance: 8_000,
        tokens_used: 2_000,
        plans: { monthly_tokens: 10_000, name: 'Basic' },
      },
      error: null,
    });

    mockFrom.mockReturnValue({
      select: (...args: unknown[]) => {
        mockSelect(...args);
        return {
          eq: (...eqArgs: unknown[]) => {
            mockEq(...eqArgs);
            return {
              eq: (...eqArgs2: unknown[]) => {
                mockEq(...eqArgs2);
                return { maybeSingle: mockMaybeSingle };
              },
            };
          },
        };
      },
    });

    const result = await getTokenBalance('user-123');

    expect(result).not.toBeNull();
    expect(result!.tokenBalance).toBe(8_000);
    expect(result!.tokensUsed).toBe(2_000);
    expect(result!.monthlyTokens).toBe(10_000);
    expect(result!.planName).toBe('Basic');
  });

  it('returns null when no active subscription', async () => {
    mockFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        }),
      }),
    });

    const result = await getTokenBalance('user-999');
    expect(result).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// withTokenDeduction
// ---------------------------------------------------------------------------

describe('withTokenDeduction', () => {
  it('deducts tokens, runs processFn, and returns result', async () => {
    // Mock successful deduction
    mockRpc.mockResolvedValueOnce({
      data: [{ success: true, new_balance: 9_800, message: 'Tokens deducted successfully' }],
      error: null,
    });

    const result = await withTokenDeduction(
      { userId: 'user-123', amount: 200, description: 'TTS gen' },
      async (deduction) => {
        expect(deduction.newBalance).toBe(9_800);
        return { audioUrl: 'https://example.com/audio.mp3' };
      },
    );

    expect(result).toEqual({ audioUrl: 'https://example.com/audio.mp3' });
    expect(mockRpc).toHaveBeenCalledTimes(1);
  });

  it('refunds tokens when processFn throws', async () => {
    // Mock successful deduction
    mockRpc.mockResolvedValueOnce({
      data: [{ success: true, new_balance: 9_800, message: 'Tokens deducted successfully' }],
      error: null,
    });

    // Mock successful refund
    mockRpc.mockResolvedValueOnce({
      data: [{ success: true, new_balance: 10_000 }],
      error: null,
    });

    await expect(
      withTokenDeduction({ userId: 'user-123', amount: 200, description: 'TTS gen' }, async () => {
        throw new Error('Provider API timeout');
      }),
    ).rejects.toThrow('Provider API timeout');

    // Verify refund was called
    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(mockRpc).toHaveBeenNthCalledWith(
      2,
      'refund_tokens',
      expect.objectContaining({
        p_user_id: 'user-123',
        p_amount: 200,
      }),
    );
  });

  it('re-throws processing error even if refund fails', async () => {
    // Mock successful deduction
    mockRpc.mockResolvedValueOnce({
      data: [{ success: true, new_balance: 9_800, message: 'Tokens deducted successfully' }],
      error: null,
    });

    // Mock failed refund
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'DB connection lost' },
    });

    await expect(
      withTokenDeduction({ userId: 'user-123', amount: 200, description: 'TTS gen' }, async () => {
        throw new Error('Provider down');
      }),
    ).rejects.toThrow('Provider down');
  });

  it('does not refund when deduction itself fails', async () => {
    // Mock failed deduction (insufficient balance)
    mockRpc.mockResolvedValueOnce({
      data: [
        {
          success: false,
          new_balance: 50,
          message: 'Insufficient token balance: 50 available, 200 required',
        },
      ],
      error: null,
    });

    await expect(
      withTokenDeduction({ userId: 'user-123', amount: 200 }, async () => 'should not reach here'),
    ).rejects.toThrow(InsufficientBalanceError);

    // Only deduction was called — no refund
    expect(mockRpc).toHaveBeenCalledTimes(1);
  });
});
