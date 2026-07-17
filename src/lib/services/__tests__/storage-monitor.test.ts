/**
 * Storage Monitor Service Tests
 *
 * Tests for getStorageUsage and assertStorageAvailable.
 * Uses vitest mocks for the Supabase admin client — no real DB calls.
 *
 * Sprint: S2.08 — Audio Storage & Delivery
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mock the Supabase admin client
// ---------------------------------------------------------------------------

const mockFrom = vi.fn();
const mockRpc = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn().mockResolvedValue({
    from: (...args: unknown[]) => mockFrom(...args),
    rpc: (...args: unknown[]) => mockRpc(...args),
  }),
}));

// Import AFTER mock setup
import {
  getStorageUsage,
  assertStorageAvailable,
  StorageBudgetExceededError,
} from '@/lib/services/storage-monitor';

import {
  STORAGE_BUDGET_BYTES,
  STORAGE_WARN_THRESHOLD,
  STORAGE_BLOCK_THRESHOLD,
} from '@/config/constants';

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// getStorageUsage
// ---------------------------------------------------------------------------

describe('getStorageUsage', () => {
  it('uses RPC if available', async () => {
    const totalBytes = 100_000_000; // 100 MB
    mockRpc.mockResolvedValue({ data: totalBytes, error: null });

    const usage = await getStorageUsage();

    expect(usage.totalBytes).toBe(totalBytes);
    expect(usage.budgetBytes).toBe(STORAGE_BUDGET_BYTES);
    expect(usage.usagePct).toBeCloseTo(totalBytes / STORAGE_BUDGET_BYTES);
    expect(usage.isWarning).toBe(false); // 100/400 = 25%
    expect(usage.isBlocked).toBe(false);
  });

  it('falls back to manual sum when RPC fails', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'RPC not found' } });

    // Fallback: query audio_files.file_size_bytes
    const selectChain: Record<string, ReturnType<typeof vi.fn>> = {};
    selectChain.select = vi.fn().mockResolvedValue({
      data: [
        { file_size_bytes: 50_000_000 },
        { file_size_bytes: 30_000_000 },
        { file_size_bytes: null }, // Handle null values
      ],
      error: null,
    });

    mockFrom.mockReturnValue(selectChain);

    const usage = await getStorageUsage();

    expect(usage.totalBytes).toBe(80_000_000); // 50 + 30 + 0
    expect(mockFrom).toHaveBeenCalledWith('audio_files');
  });

  it('returns warning flag at 80% usage', async () => {
    const warnBytes = Math.ceil(STORAGE_BUDGET_BYTES * STORAGE_WARN_THRESHOLD);
    mockRpc.mockResolvedValue({ data: warnBytes, error: null });

    const usage = await getStorageUsage();

    expect(usage.isWarning).toBe(true);
    expect(usage.isBlocked).toBe(false);
  });

  it('returns blocked flag at 95% usage', async () => {
    const blockBytes = Math.ceil(STORAGE_BUDGET_BYTES * STORAGE_BLOCK_THRESHOLD);
    mockRpc.mockResolvedValue({ data: blockBytes, error: null });

    const usage = await getStorageUsage();

    expect(usage.isWarning).toBe(true); // 95% > 80%
    expect(usage.isBlocked).toBe(true);
  });

  it('handles zero storage', async () => {
    mockRpc.mockResolvedValue({ data: 0, error: null });

    const usage = await getStorageUsage();

    expect(usage.totalBytes).toBe(0);
    expect(usage.usagePct).toBe(0);
    expect(usage.isWarning).toBe(false);
    expect(usage.isBlocked).toBe(false);
  });

  it('throws when fallback query also fails', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'RPC error' } });

    const selectChain: Record<string, ReturnType<typeof vi.fn>> = {};
    selectChain.select = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'Query error' },
    });
    mockFrom.mockReturnValue(selectChain);

    await expect(getStorageUsage()).rejects.toThrow('Failed to query storage usage');
  });

  it('returns zero usage when fallback table is missing from schema cache', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'RPC error' } });

    const selectChain: Record<string, ReturnType<typeof vi.fn>> = {};
    selectChain.select = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: 'PGRST205',
        message: "Could not find the table 'public.audio_files' in the schema cache",
      },
    });
    mockFrom.mockReturnValue(selectChain);

    const usage = await getStorageUsage();

    expect(usage.totalBytes).toBe(0);
    expect(usage.usagePct).toBe(0);
    expect(usage.isWarning).toBe(false);
    expect(usage.isBlocked).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// assertStorageAvailable
// ---------------------------------------------------------------------------

describe('assertStorageAvailable', () => {
  it('does not throw when storage is within budget', async () => {
    mockRpc.mockResolvedValue({ data: 100_000_000, error: null }); // 100 MB = 25%

    await expect(assertStorageAvailable()).resolves.toBeUndefined();
  });

  it('does not throw at warning threshold', async () => {
    const warnBytes = Math.ceil(STORAGE_BUDGET_BYTES * 0.85); // 85% — above warn, below block
    mockRpc.mockResolvedValue({ data: warnBytes, error: null });

    await expect(assertStorageAvailable()).resolves.toBeUndefined();
  });

  it('throws StorageBudgetExceededError at block threshold', async () => {
    const blockBytes = Math.ceil(STORAGE_BUDGET_BYTES * STORAGE_BLOCK_THRESHOLD);
    mockRpc.mockResolvedValue({ data: blockBytes, error: null });

    await expect(assertStorageAvailable()).rejects.toThrow(StorageBudgetExceededError);
  });

  it('throws StorageBudgetExceededError at 100% usage', async () => {
    mockRpc.mockResolvedValue({ data: STORAGE_BUDGET_BYTES, error: null });

    await expect(assertStorageAvailable()).rejects.toThrow(StorageBudgetExceededError);
    await expect(assertStorageAvailable()).rejects.toThrow('budget exceeded');
  });

  it('StorageBudgetExceededError has correct name', async () => {
    const err = new StorageBudgetExceededError('test');
    expect(err.name).toBe('StorageBudgetExceededError');
    expect(err.message).toBe('test');
    expect(err).toBeInstanceOf(Error);
  });
});
