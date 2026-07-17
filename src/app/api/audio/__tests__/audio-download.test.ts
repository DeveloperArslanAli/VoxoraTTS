/**
 * Audio Download API Tests
 *
 * Tests for GET /api/audio/:id endpoint.
 *
 * Sprint: S2.08 — Audio Storage & Delivery
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextResponse } from 'next/server';

// ---------------------------------------------------------------------------
// Mock dependencies
// ---------------------------------------------------------------------------

vi.mock('@/lib/auth/api-guard', () => ({
  requireAuth: vi.fn(),
}));

vi.mock('@/lib/services/audio-storage', () => ({
  getAudioFileForUser: vi.fn(),
}));

vi.mock('@/lib/services/url-signer', () => ({
  getSignedAudioUrl: vi.fn(),
}));

import { requireAuth } from '@/lib/auth/api-guard';
import { getAudioFileForUser } from '@/lib/services/audio-storage';
import { getSignedAudioUrl } from '@/lib/services/url-signer';

import { GET } from '@/app/api/audio/[id]/route';

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function mockAuthSuccess(userId = 'user-123') {
  vi.mocked(requireAuth).mockResolvedValue({
    user: { id: userId, email: 'user@test.com', role: 'user', displayName: 'Test User' },
    profile: {
      id: userId,
      display_name: 'Test User',
      avatar_url: null,
      role: 'user',
      status: 'active',
      created_at: '',
      updated_at: '',
    },
    error: null,
  } as never);
}

function mockAuthError() {
  vi.mocked(requireAuth).mockResolvedValue({
    user: null,
    profile: null,
    error: NextResponse.json(
      { success: false, error: { code: 'UNAUTHORIZED', message: 'Not authenticated' } },
      { status: 401 },
    ),
  } as never);
}

function makeMockAudioFile(overrides: Record<string, unknown> = {}) {
  return {
    id: 'file-001',
    user_id: 'user-123',
    usage_log_id: 'log-001',
    storage_path: 'user-123/file-001.mp3',
    format: 'mp3',
    duration_sec: 3.5,
    file_size_bytes: 12000,
    expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    created_at: '2025-01-01T00:00:00Z',
    ...overrides,
  };
}

function buildRequest() {
  return new Request('http://localhost:3000/api/audio/file-001');
}

function buildParams(id = 'file-001') {
  return { params: Promise.resolve({ id }) };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('GET /api/audio/:id', () => {
  it('returns 401 when not authenticated', async () => {
    mockAuthError();

    const response = await GET(buildRequest(), buildParams());
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
  });

  it('returns 404 when file not found', async () => {
    mockAuthSuccess();
    vi.mocked(getAudioFileForUser).mockResolvedValue(null);

    const response = await GET(buildRequest(), buildParams());
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('NOT_FOUND');
  });

  it('returns 404 for cross-user access attempts and does not sign URL', async () => {
    mockAuthSuccess('owner-a');
    vi.mocked(getAudioFileForUser).mockResolvedValue(null);

    const response = await GET(buildRequest(), buildParams('other-user-file'));
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('NOT_FOUND');
    expect(getAudioFileForUser).toHaveBeenCalledWith('other-user-file', 'owner-a');
    expect(getSignedAudioUrl).not.toHaveBeenCalled();
  });

  it('returns 410 when file is expired', async () => {
    mockAuthSuccess();

    const expiredFile = makeMockAudioFile({
      expires_at: new Date(Date.now() - 1000).toISOString(), // 1 second ago
    });
    vi.mocked(getAudioFileForUser).mockResolvedValue(expiredFile as never);

    const response = await GET(buildRequest(), buildParams());
    const body = await response.json();

    expect(response.status).toBe(410);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('EXPIRED');
  });

  it('returns 200 with signed URL for valid file', async () => {
    mockAuthSuccess();

    const mockFile = makeMockAudioFile();
    vi.mocked(getAudioFileForUser).mockResolvedValue(mockFile as never);
    vi.mocked(getSignedAudioUrl).mockResolvedValue({
      signedUrl: 'https://storage.example.com/signed/file.mp3?token=abc',
      expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
    });

    const response = await GET(buildRequest(), buildParams());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe('file-001');
    expect(body.data.format).toBe('mp3');
    expect(body.data.duration_sec).toBe(3.5);
    expect(body.data.file_size_bytes).toBe(12000);
    expect(body.data.signed_url).toBe('https://storage.example.com/signed/file.mp3?token=abc');
    expect(body.data.url_expires_at).toBeDefined();
    expect(body.data.file_expires_at).toBeDefined();
    expect(body.data.created_at).toBe('2025-01-01T00:00:00Z');
  });

  it('scopes file lookup to authenticated user', async () => {
    mockAuthSuccess('user-456');

    vi.mocked(getAudioFileForUser).mockResolvedValue(null);

    await GET(buildRequest(), buildParams());

    expect(getAudioFileForUser).toHaveBeenCalledWith('file-001', 'user-456');
  });

  it('returns 500 on unexpected error', async () => {
    mockAuthSuccess();
    vi.mocked(getAudioFileForUser).mockRejectedValue(new Error('DB connection lost'));

    const response = await GET(buildRequest(), buildParams());
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('INTERNAL_ERROR');
    expect(body.error.message).toBe('Failed to retrieve audio file.');
  });
});
