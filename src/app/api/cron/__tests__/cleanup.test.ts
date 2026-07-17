/**
 * Cleanup Cron Tests
 *
 * Tests for GET /api/cron/cleanup — retention cleanup of expired audio files.
 *
 * Sprint: S2.08 — Audio Storage & Delivery
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

// ---------------------------------------------------------------------------
// Mock dependencies
// ---------------------------------------------------------------------------

vi.mock('@/lib/services/audio-storage', () => ({
  deleteExpiredAudioFiles: vi.fn(),
}));

vi.mock('@/lib/services/storage-monitor', () => ({
  getStorageUsage: vi.fn(),
}));

import { deleteExpiredAudioFiles } from '@/lib/services/audio-storage';
import { getStorageUsage } from '@/lib/services/storage-monitor';

import { GET } from '@/app/api/cron/cleanup/route';

beforeEach(() => {
  vi.clearAllMocks();
  // Set CRON_SECRET for tests
  vi.stubEnv('CRON_SECRET', 'test-cron-secret');
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildRequest(authHeader?: string) {
  const headers: Record<string, string> = {};
  if (authHeader) headers.authorization = authHeader;
  return new NextRequest('http://localhost:3000/api/cron/cleanup', { headers });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('GET /api/cron/cleanup', () => {
  it('returns 401 when no auth header', async () => {
    const response = await GET(buildRequest());
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
  });

  it('returns 401 when auth header is wrong', async () => {
    const response = await GET(buildRequest('Bearer wrong-secret'));
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
  });

  it('deletes expired files and returns usage stats', async () => {
    vi.mocked(deleteExpiredAudioFiles).mockResolvedValue(5);
    vi.mocked(getStorageUsage).mockResolvedValue({
      totalBytes: 50_000_000,
      budgetBytes: 419_430_400,
      usagePct: 0.119,
      isWarning: false,
      isBlocked: false,
    });

    const response = await GET(buildRequest('Bearer test-cron-secret'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.actions.expired_audio_deleted).toBe(5);
    expect(body.storage.used_mb).toBeDefined();
    expect(body.storage.budget_mb).toBeDefined();
    expect(body.storage.usage_pct).toBeDefined();
    expect(body.storage.is_warning).toBe(false);
    expect(body.storage.is_blocked).toBe(false);
    expect(body.timestamp).toBeDefined();
  });

  it('returns success when no expired files', async () => {
    vi.mocked(deleteExpiredAudioFiles).mockResolvedValue(0);
    vi.mocked(getStorageUsage).mockResolvedValue({
      totalBytes: 0,
      budgetBytes: 419_430_400,
      usagePct: 0,
      isWarning: false,
      isBlocked: false,
    });

    const response = await GET(buildRequest('Bearer test-cron-secret'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.actions.expired_audio_deleted).toBe(0);
  });

  it('returns 500 on error', async () => {
    vi.mocked(deleteExpiredAudioFiles).mockRejectedValue(new Error('Storage error'));

    const response = await GET(buildRequest('Bearer test-cron-secret'));
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.success).toBe(false);
    expect(body.error).toBe('Cleanup failed');
  });

  it('reports warning threshold in storage stats', async () => {
    vi.mocked(deleteExpiredAudioFiles).mockResolvedValue(0);
    vi.mocked(getStorageUsage).mockResolvedValue({
      totalBytes: 340_000_000,
      budgetBytes: 419_430_400,
      usagePct: 0.81,
      isWarning: true,
      isBlocked: false,
    });

    const response = await GET(buildRequest('Bearer test-cron-secret'));
    const body = await response.json();

    expect(body.storage.is_warning).toBe(true);
    expect(body.storage.is_blocked).toBe(false);
  });
});
