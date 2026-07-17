import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/auth/api-guard', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/lib/services/storage-cleanup', () => ({
  getRetentionPolicies: vi.fn(),
  updateRetentionPolicies: vi.fn(),
  previewBucketCleanup: vi.fn(),
  executeBucketCleanup: vi.fn(),
  isValidStorageBucket: vi.fn(),
}));

import { requireAdmin } from '@/lib/auth/api-guard';
import {
  executeBucketCleanup,
  getRetentionPolicies,
  isValidStorageBucket,
  previewBucketCleanup,
  updateRetentionPolicies,
} from '@/lib/services/storage-cleanup';
import { GET as retentionGet, PUT as retentionPut } from '@/app/api/admin/storage/retention/route';
import {
  GET as cleanupGet,
  POST as cleanupPost,
} from '@/app/api/admin/storage/[bucket]/cleanup/route';

function mockAdminAuthSuccess(userId = 'f1a2b3c4-1111-4abc-8def-1234567890ab') {
  vi.mocked(requireAdmin).mockResolvedValue({
    user: {
      id: userId,
      email: 'admin@test.com',
      role: 'admin',
      displayName: 'Admin User',
    },
    profile: {
      id: userId,
      display_name: 'Admin User',
      avatar_url: null,
      role: 'admin',
      status: 'active',
      created_at: '',
      updated_at: '',
    },
    error: null,
  } as never);
}

const validPolicies = [
  {
    bucket: 'audio',
    max_age_days: 30,
    max_size_mb: 400,
    auto_cleanup: true,
    cleanup_schedule: 'daily',
    protect_premium: true,
    updated_by: null,
    updated_at: '2026-04-06T10:00:00.000Z',
  },
  {
    bucket: 'voices',
    max_age_days: 0,
    max_size_mb: 150,
    auto_cleanup: false,
    cleanup_schedule: 'manual',
    protect_premium: false,
    updated_by: null,
    updated_at: '2026-04-06T10:00:00.000Z',
  },
  {
    bucket: 'tmp',
    max_age_days: 1,
    max_size_mb: 100,
    auto_cleanup: true,
    cleanup_schedule: 'hourly',
    protect_premium: false,
    updated_by: null,
    updated_at: '2026-04-06T10:00:00.000Z',
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(isValidStorageBucket).mockReturnValue(true);
});

describe('Admin storage integration tests', () => {
  it('loads retention policies', async () => {
    mockAdminAuthSuccess();
    vi.mocked(getRetentionPolicies).mockResolvedValue(validPolicies as never);

    const response = await retentionGet();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.policies).toHaveLength(3);
    expect(body.data.policies[0].bucket).toBe('audio');
  });

  it('updates retention policies using the acting admin id', async () => {
    const adminId = 'f1a2b3c4-1111-4abc-8def-1234567890ac';
    mockAdminAuthSuccess(adminId);
    vi.mocked(updateRetentionPolicies).mockResolvedValue(validPolicies as never);

    const response = await retentionPut(
      new NextRequest('http://localhost/api/admin/storage/retention', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ policies: validPolicies }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);

    const firstCall = vi.mocked(updateRetentionPolicies).mock.calls[0];
    expect(firstCall).toBeDefined();
    if (!firstCall) {
      throw new Error('Expected updateRetentionPolicies to be called once.');
    }

    const submittedPolicies = firstCall[0];
    const submittedAdminId = firstCall[1];

    expect(submittedAdminId).toBe(adminId);
    expect(submittedPolicies).toHaveLength(3);
    expect(submittedPolicies[0]).toMatchObject({
      bucket: 'audio',
      max_age_days: 30,
      max_size_mb: 400,
      auto_cleanup: true,
      cleanup_schedule: 'daily',
      protect_premium: true,
    });
  });

  it('blocks emergency cleanup preview for non-tmp buckets', async () => {
    mockAdminAuthSuccess();

    const response = await cleanupGet(
      new NextRequest('http://localhost/api/admin/storage/audio/cleanup?emergency=true', {
        method: 'GET',
      }),
      {
        params: Promise.resolve({ bucket: 'audio' }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(previewBucketCleanup).not.toHaveBeenCalled();
  });

  it('executes tmp emergency cleanup and returns counts', async () => {
    mockAdminAuthSuccess();

    vi.mocked(executeBucketCleanup).mockResolvedValue({
      bucket: 'tmp',
      deleted_count: 7,
      reclaimed_bytes: 4096,
      deleted_objects: ['tmp/a.wav', 'tmp/b.wav'],
      duration_ms: 120,
      status: 'completed',
      retention: validPolicies[2],
      started_at: '2026-04-06T12:00:00.000Z',
      completed_at: '2026-04-06T12:00:00.120Z',
    } as never);

    const response = await cleanupPost(
      new NextRequest('http://localhost/api/admin/storage/tmp/cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emergency: true }),
      }),
      {
        params: Promise.resolve({ bucket: 'tmp' }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.emergency).toBe(true);
    expect(body.data.deleted_count).toBe(7);
    expect(executeBucketCleanup).toHaveBeenCalledWith('tmp', { emergency: true });
  });
});
