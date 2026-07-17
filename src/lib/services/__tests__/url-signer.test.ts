/**
 * URL Signer Service Tests
 *
 * Tests for getSignedAudioUrl and getSignedAudioUrls.
 * Uses vitest mocks for the Supabase admin client — no real storage calls.
 *
 * Sprint: S2.08 — Audio Storage & Delivery
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mock the Supabase admin client
// ---------------------------------------------------------------------------

const mockStorageFrom = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn().mockResolvedValue({
    storage: {
      from: (...args: unknown[]) => mockStorageFrom(...args),
    },
  }),
}));

// Import AFTER mock setup
import { getSignedAudioUrl, getSignedAudioUrls } from '@/lib/services/url-signer';

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// getSignedAudioUrl
// ---------------------------------------------------------------------------

describe('getSignedAudioUrl', () => {
  it('returns a signed URL with expiry', async () => {
    mockStorageFrom.mockReturnValue({
      createSignedUrl: vi.fn().mockResolvedValue({
        data: { signedUrl: 'https://storage.example.com/signed/file.mp3?token=abc' },
        error: null,
      }),
    });

    const result = await getSignedAudioUrl('user-123/file-001.mp3');

    expect(result.signedUrl).toBe('https://storage.example.com/signed/file.mp3?token=abc');
    expect(result.expiresAt).toBeDefined();
    // Expiry should be ~1 hour from now
    const diff = new Date(result.expiresAt).getTime() - Date.now();
    expect(diff).toBeGreaterThan(3500 * 1000);
    expect(diff).toBeLessThan(3700 * 1000);

    expect(mockStorageFrom).toHaveBeenCalledWith('audio');
  });

  it('supports custom expiry duration', async () => {
    mockStorageFrom.mockReturnValue({
      createSignedUrl: vi.fn().mockResolvedValue({
        data: { signedUrl: 'https://storage.example.com/signed/file.mp3' },
        error: null,
      }),
    });

    const result = await getSignedAudioUrl('user-123/file.mp3', 600);

    // Expiry should be ~10 minutes from now
    const diff = new Date(result.expiresAt).getTime() - Date.now();
    expect(diff).toBeGreaterThan(500 * 1000);
    expect(diff).toBeLessThan(700 * 1000);
  });

  it('throws when signed URL creation fails', async () => {
    mockStorageFrom.mockReturnValue({
      createSignedUrl: vi.fn().mockResolvedValue({
        data: null,
        error: { message: 'Not found' },
      }),
    });

    await expect(getSignedAudioUrl('nonexistent/path.mp3')).rejects.toThrow(
      'Failed to create signed URL',
    );
  });

  it('throws when no URL is returned', async () => {
    mockStorageFrom.mockReturnValue({
      createSignedUrl: vi.fn().mockResolvedValue({
        data: { signedUrl: null },
        error: null,
      }),
    });

    await expect(getSignedAudioUrl('path.mp3')).rejects.toThrow('Failed to create signed URL');
  });
});

// ---------------------------------------------------------------------------
// getSignedAudioUrls (batch)
// ---------------------------------------------------------------------------

describe('getSignedAudioUrls', () => {
  it('returns a map of path → signed URL', async () => {
    mockStorageFrom.mockReturnValue({
      createSignedUrls: vi.fn().mockResolvedValue({
        data: [
          { path: 'user-1/file-a.mp3', signedUrl: 'https://example.com/a' },
          { path: 'user-2/file-b.wav', signedUrl: 'https://example.com/b' },
        ],
        error: null,
      }),
    });

    const result = await getSignedAudioUrls(['user-1/file-a.mp3', 'user-2/file-b.wav']);

    expect(result.size).toBe(2);
    expect(result.get('user-1/file-a.mp3')?.signedUrl).toBe('https://example.com/a');
    expect(result.get('user-2/file-b.wav')?.signedUrl).toBe('https://example.com/b');
  });

  it('returns empty map for empty input', async () => {
    const result = await getSignedAudioUrls([]);

    expect(result.size).toBe(0);
    // Should not call storage at all
    expect(mockStorageFrom).not.toHaveBeenCalled();
  });

  it('throws on batch error', async () => {
    mockStorageFrom.mockReturnValue({
      createSignedUrls: vi.fn().mockResolvedValue({
        data: null,
        error: { message: 'Batch failed' },
      }),
    });

    await expect(getSignedAudioUrls(['path1.mp3', 'path2.mp3'])).rejects.toThrow(
      'Failed to create signed URLs',
    );
  });

  it('skips items without signedUrl or path', async () => {
    mockStorageFrom.mockReturnValue({
      createSignedUrls: vi.fn().mockResolvedValue({
        data: [
          { path: 'valid.mp3', signedUrl: 'https://example.com/valid' },
          { path: null, signedUrl: 'https://example.com/no-path' },
          { path: 'no-url.mp3', signedUrl: null },
        ],
        error: null,
      }),
    });

    const result = await getSignedAudioUrls(['valid.mp3', 'no-path.mp3', 'no-url.mp3']);

    // Only the first item has both path and signedUrl
    expect(result.size).toBe(1);
    expect(result.has('valid.mp3')).toBe(true);
  });
});
