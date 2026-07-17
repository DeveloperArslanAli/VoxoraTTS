/**
 * Audio Storage Service Tests
 *
 * Tests for storeAudio, getAudioFile, getAudioFileForUser, deleteExpiredAudioFiles.
 * Uses vitest mocks for the Supabase admin client — no real DB or storage calls.
 *
 * Sprint: S2.08 — Audio Storage & Delivery
 */

import { describe, expect, it, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mock the Supabase admin client
// ---------------------------------------------------------------------------

const mockFrom = vi.fn();
const mockStorageFrom = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn().mockResolvedValue({
    from: (...args: unknown[]) => mockFrom(...args),
    storage: {
      from: (...args: unknown[]) => mockStorageFrom(...args),
    },
  }),
}));

// Import AFTER mock setup
import {
  storeAudio,
  getAudioFile,
  getAudioFileForUser,
  deleteExpiredAudioFiles,
} from '@/lib/services/audio-storage';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function chainableResolve(finalResult: { data: unknown; error: unknown }) {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {};
  chain.select = vi.fn().mockReturnValue(chain);
  chain.insert = vi.fn().mockReturnValue(chain);
  chain.update = vi.fn().mockReturnValue(chain);
  chain.delete = vi.fn().mockReturnValue(chain);
  chain.eq = vi.fn().mockReturnValue(chain);
  chain.in = vi.fn().mockReturnValue(chain);
  chain.lt = vi.fn().mockReturnValue(chain);
  chain.order = vi.fn().mockReturnValue(chain);
  chain.limit = vi.fn().mockResolvedValue(finalResult);
  chain.single = vi.fn().mockResolvedValue(finalResult);
  chain.maybeSingle = vi.fn().mockResolvedValue(finalResult);
  return chain;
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

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// storeAudio
// ---------------------------------------------------------------------------

describe('storeAudio', () => {
  it('uploads audio, inserts metadata, and returns signed URL', async () => {
    // Mock storage upload
    mockStorageFrom.mockReturnValue({
      upload: vi.fn().mockResolvedValue({ error: null }),
      createSignedUrl: vi.fn().mockResolvedValue({
        data: { signedUrl: 'https://storage.example.com/signed-url' },
        error: null,
      }),
    });

    // Mock metadata insert
    const insertChain = chainableResolve({
      data: {
        id: 'file-001',
        storage_path: 'user-123/file-001.mp3',
        expires_at: '2025-02-01T00:00:00Z',
      },
      error: null,
    });
    mockFrom.mockReturnValue(insertChain);

    const result = await storeAudio({
      userId: 'user-123',
      usageLogId: 'log-001',
      audioBuffer: Buffer.from('fake-audio-data'),
      format: 'mp3',
      durationSeconds: 3.5,
    });

    expect(result.fileId).toBe('file-001');
    expect(result.signedUrl).toBe('https://storage.example.com/signed-url');
    expect(result.sizeBytes).toBe(15); // 'fake-audio-data'.length
    expect(result.expiresAt).toBe('2025-02-01T00:00:00Z');

    // Verify storage upload was called
    expect(mockStorageFrom).toHaveBeenCalledWith('audio');

    // Verify metadata insert was called
    expect(mockFrom).toHaveBeenCalledWith('audio_files');
    expect(insertChain.insert).toHaveBeenCalled();
  });

  it('throws on upload failure', async () => {
    mockStorageFrom.mockReturnValue({
      upload: vi.fn().mockResolvedValue({ error: { message: 'Upload failed' } }),
    });

    await expect(
      storeAudio({
        userId: 'user-123',
        usageLogId: 'log-001',
        audioBuffer: Buffer.from('data'),
        format: 'mp3',
        durationSeconds: 1,
      }),
    ).rejects.toThrow('Audio upload failed');
  });

  it('cleans up stored file if metadata insert fails', async () => {
    const mockRemove = vi.fn().mockResolvedValue({ error: null });
    mockStorageFrom.mockReturnValue({
      upload: vi.fn().mockResolvedValue({ error: null }),
      remove: mockRemove,
    });

    const insertChain = chainableResolve({
      data: null,
      error: { message: 'Insert failed' },
    });
    mockFrom.mockReturnValue(insertChain);

    await expect(
      storeAudio({
        userId: 'user-123',
        usageLogId: 'log-001',
        audioBuffer: Buffer.from('data'),
        format: 'wav',
        durationSeconds: 2,
      }),
    ).rejects.toThrow('Audio metadata insert failed');

    // Verify cleanup was attempted
    expect(mockRemove).toHaveBeenCalled();
  });

  it('throws if signed URL generation fails', async () => {
    mockStorageFrom.mockReturnValue({
      upload: vi.fn().mockResolvedValue({ error: null }),
      createSignedUrl: vi.fn().mockResolvedValue({
        data: null,
        error: { message: 'Signed URL failed' },
      }),
    });

    const insertChain = chainableResolve({
      data: {
        id: 'file-001',
        storage_path: 'user-123/file-001.mp3',
        expires_at: '2025-02-01T00:00:00Z',
      },
      error: null,
    });
    mockFrom.mockReturnValue(insertChain);

    await expect(
      storeAudio({
        userId: 'user-123',
        usageLogId: 'log-001',
        audioBuffer: Buffer.from('data'),
        format: 'mp3',
        durationSeconds: 1,
      }),
    ).rejects.toThrow('Signed URL generation failed');
  });
});

// ---------------------------------------------------------------------------
// getAudioFile
// ---------------------------------------------------------------------------

describe('getAudioFile', () => {
  it('returns audio file by ID', async () => {
    const mockFile = makeMockAudioFile();
    const chain = chainableResolve({ data: mockFile, error: null });
    mockFrom.mockReturnValue(chain);

    const result = await getAudioFile('file-001');

    expect(result).toEqual(mockFile);
    expect(mockFrom).toHaveBeenCalledWith('audio_files');
    expect(chain.eq).toHaveBeenCalledWith('id', 'file-001');
  });

  it('returns null when not found', async () => {
    const chain = chainableResolve({ data: null, error: null });
    mockFrom.mockReturnValue(chain);

    const result = await getAudioFile('nonexistent');
    expect(result).toBeNull();
  });

  it('throws on database error', async () => {
    const chain = chainableResolve({ data: null, error: { message: 'DB error' } });
    mockFrom.mockReturnValue(chain);

    await expect(getAudioFile('file-001')).rejects.toThrow('Failed to fetch audio file');
  });
});

// ---------------------------------------------------------------------------
// getAudioFileForUser
// ---------------------------------------------------------------------------

describe('getAudioFileForUser', () => {
  it('returns audio file scoped to user', async () => {
    const mockFile = makeMockAudioFile();
    const chain = chainableResolve({ data: mockFile, error: null });
    mockFrom.mockReturnValue(chain);

    const result = await getAudioFileForUser('file-001', 'user-123');

    expect(result).toEqual(mockFile);
    expect(chain.eq).toHaveBeenCalledWith('id', 'file-001');
    expect(chain.eq).toHaveBeenCalledWith('user_id', 'user-123');
  });

  it('returns null when file belongs to different user', async () => {
    const chain = chainableResolve({ data: null, error: null });
    mockFrom.mockReturnValue(chain);

    const result = await getAudioFileForUser('file-001', 'other-user');
    expect(result).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// deleteExpiredAudioFiles
// ---------------------------------------------------------------------------

describe('deleteExpiredAudioFiles', () => {
  it('deletes expired files from storage and database', async () => {
    const expiredFiles = [
      { id: 'file-001', storage_path: 'user-123/file-001.mp3' },
      { id: 'file-002', storage_path: 'user-456/file-002.wav' },
    ];

    // Mock query for expired files
    const queryChain = chainableResolve({ data: expiredFiles, error: null });
    // Override: lt resolves instead of single (no single/maybeSingle call)
    queryChain.lt = vi.fn().mockResolvedValue({ data: expiredFiles, error: null });

    // Mock delete chain
    const deleteChain: Record<string, ReturnType<typeof vi.fn>> = {};
    deleteChain.delete = vi.fn().mockReturnValue(deleteChain);
    deleteChain.in = vi.fn().mockResolvedValue({ error: null });

    // First call = query expired, second call = delete records
    mockFrom.mockReturnValueOnce(queryChain).mockReturnValueOnce(deleteChain);

    // Mock storage removal
    mockStorageFrom.mockReturnValue({
      remove: vi.fn().mockResolvedValue({ error: null }),
    });

    const count = await deleteExpiredAudioFiles();

    expect(count).toBe(2);
    expect(mockStorageFrom).toHaveBeenCalledWith('audio');
  });

  it('returns 0 when no expired files', async () => {
    const queryChain = chainableResolve({ data: [], error: null });
    queryChain.lt = vi.fn().mockResolvedValue({ data: [], error: null });
    mockFrom.mockReturnValue(queryChain);

    const count = await deleteExpiredAudioFiles();
    expect(count).toBe(0);
  });

  it('throws on query error', async () => {
    const queryChain = chainableResolve({ data: null, error: { message: 'Query failed' } });
    queryChain.lt = vi.fn().mockResolvedValue({ data: null, error: { message: 'Query failed' } });
    mockFrom.mockReturnValue(queryChain);

    await expect(deleteExpiredAudioFiles()).rejects.toThrow('Failed to query expired files');
  });

  it('continues metadata deletion even if storage removal fails', async () => {
    const expiredFiles = [{ id: 'file-001', storage_path: 'user-123/file-001.mp3' }];

    const queryChain = chainableResolve({ data: expiredFiles, error: null });
    queryChain.lt = vi.fn().mockResolvedValue({ data: expiredFiles, error: null });

    const deleteChain: Record<string, ReturnType<typeof vi.fn>> = {};
    deleteChain.delete = vi.fn().mockReturnValue(deleteChain);
    deleteChain.in = vi.fn().mockResolvedValue({ error: null });

    mockFrom.mockReturnValueOnce(queryChain).mockReturnValueOnce(deleteChain);

    // Storage removal fails
    mockStorageFrom.mockReturnValue({
      remove: vi.fn().mockResolvedValue({ error: { message: 'Storage error' } }),
    });

    // Should not throw — continues with metadata deletion
    const count = await deleteExpiredAudioFiles();
    expect(count).toBe(1);
  });
});
