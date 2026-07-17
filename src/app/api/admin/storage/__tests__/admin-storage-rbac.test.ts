import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

vi.mock('@/lib/auth/api-guard', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/lib/services/storage-cleanup', () => ({
  getStorageDashboardData: vi.fn(),
  getRetentionPolicies: vi.fn(),
  updateRetentionPolicies: vi.fn(),
  getBucketFilePage: vi.fn(),
  deleteStorageFile: vi.fn(),
  previewBucketCleanup: vi.fn(),
  executeBucketCleanup: vi.fn(),
  isValidStorageBucket: vi.fn((bucket: string) => ['audio', 'voices', 'tmp'].includes(bucket)),
}));

import { requireAdmin } from '@/lib/auth/api-guard';
import {
  deleteStorageFile,
  executeBucketCleanup,
  getBucketFilePage,
  getRetentionPolicies,
  getStorageDashboardData,
  previewBucketCleanup,
  updateRetentionPolicies,
} from '@/lib/services/storage-cleanup';

import { GET as storageGet } from '@/app/api/admin/storage/route';
import { GET as retentionGet, PUT as retentionPut } from '@/app/api/admin/storage/retention/route';
import { DELETE as bucketDelete, GET as bucketGet } from '@/app/api/admin/storage/[bucket]/route';
import {
  GET as cleanupGet,
  POST as cleanupPost,
} from '@/app/api/admin/storage/[bucket]/cleanup/route';

function mockAdminAuthError(
  status: 401 | 403,
  code: 'UNAUTHORIZED' | 'FORBIDDEN',
  message: string,
) {
  vi.mocked(requireAdmin).mockResolvedValue({
    user: null,
    profile: null,
    error: NextResponse.json(
      {
        success: false,
        error: { code, message },
      },
      { status },
    ),
  } as never);
}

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

const VALID_POLICIES = [
  {
    bucket: 'audio' as const,
    max_age_days: 30,
    max_size_mb: 400,
    auto_cleanup: true,
    cleanup_schedule: 'daily' as const,
    protect_premium: true,
  },
  {
    bucket: 'voices' as const,
    max_age_days: 0,
    max_size_mb: 150,
    auto_cleanup: false,
    cleanup_schedule: 'manual' as const,
    protect_premium: false,
  },
  {
    bucket: 'tmp' as const,
    max_age_days: 1,
    max_size_mb: 100,
    auto_cleanup: true,
    cleanup_schedule: 'hourly' as const,
    protect_premium: false,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
});

describe('GET /api/admin/storage RBAC', () => {
  it('returns 401 for unauthenticated caller', async () => {
    mockAdminAuthError(401, 'UNAUTHORIZED', 'Authentication required.');

    const response = await storageGet();
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
    expect(getStorageDashboardData).not.toHaveBeenCalled();
  });

  it('returns storage dashboard data for admin', async () => {
    mockAdminAuthSuccess();

    vi.mocked(getStorageDashboardData).mockResolvedValue({
      buckets: [],
      total_size_bytes: 0,
      total_limit_mb: 650,
      total_usage_pct: 0,
      trend: [],
      warnings: [],
    });

    vi.mocked(getRetentionPolicies).mockResolvedValue([
      {
        bucket: 'audio',
        max_age_days: 30,
        max_size_mb: 400,
        auto_cleanup: true,
        cleanup_schedule: 'daily',
        protect_premium: true,
        updated_by: null,
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      {
        bucket: 'voices',
        max_age_days: 0,
        max_size_mb: 150,
        auto_cleanup: false,
        cleanup_schedule: 'manual',
        protect_premium: false,
        updated_by: null,
        updated_at: '2026-01-01T00:00:00.000Z',
      },
      {
        bucket: 'tmp',
        max_age_days: 1,
        max_size_mb: 100,
        auto_cleanup: true,
        cleanup_schedule: 'hourly',
        protect_premium: false,
        updated_by: null,
        updated_at: '2026-01-01T00:00:00.000Z',
      },
    ]);

    const response = await storageGet();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.total_limit_mb).toBe(650);
    expect(getStorageDashboardData).toHaveBeenCalledTimes(1);
    expect(getRetentionPolicies).toHaveBeenCalledTimes(1);
  });

  it('returns 503 when storage schema dependency is missing', async () => {
    mockAdminAuthSuccess();

    vi.mocked(getStorageDashboardData).mockRejectedValue(
      Object.assign(new Error('Required database object public.audio_files is missing.'), {
        code: 'SCHEMA_DEPENDENCY_MISSING',
      }),
    );

    const response = await storageGet();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('SCHEMA_MIGRATION_REQUIRED');
  });
});

describe('Retention policy API validation', () => {
  it('returns 422 when payload is invalid', async () => {
    mockAdminAuthSuccess();

    const response = await retentionPut(
      new NextRequest('http://localhost/api/admin/storage/retention', {
        method: 'PUT',
        body: JSON.stringify({ policies: [{ bucket: 'audio' }] }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(updateRetentionPolicies).not.toHaveBeenCalled();
  });

  it('updates policies when payload is valid', async () => {
    mockAdminAuthSuccess('11111111-1111-4111-8111-111111111111');

    vi.mocked(updateRetentionPolicies).mockResolvedValue(
      VALID_POLICIES.map((policy) => ({
        ...policy,
        updated_by: '11111111-1111-4111-8111-111111111111',
        updated_at: '2026-01-01T00:00:00.000Z',
      })),
    );

    const response = await retentionPut(
      new NextRequest('http://localhost/api/admin/storage/retention', {
        method: 'PUT',
        body: JSON.stringify({ policies: VALID_POLICIES }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(updateRetentionPolicies).toHaveBeenCalledWith(
      VALID_POLICIES,
      '11111111-1111-4111-8111-111111111111',
    );
  });

  it('returns 503 when retention policy table is missing on update', async () => {
    mockAdminAuthSuccess();

    vi.mocked(updateRetentionPolicies).mockRejectedValue(
      Object.assign(
        new Error('Required database object public.storage_retention_policies is missing.'),
        {
          code: 'SCHEMA_DEPENDENCY_MISSING',
        },
      ),
    );

    const response = await retentionPut(
      new NextRequest('http://localhost/api/admin/storage/retention', {
        method: 'PUT',
        body: JSON.stringify({ policies: VALID_POLICIES }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('SCHEMA_MIGRATION_REQUIRED');
  });

  it('returns policies on retention GET', async () => {
    mockAdminAuthSuccess();

    vi.mocked(getRetentionPolicies).mockResolvedValue(
      VALID_POLICIES.map((policy) => ({
        ...policy,
        updated_by: null,
        updated_at: '2026-01-01T00:00:00.000Z',
      })),
    );

    const response = await retentionGet();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.policies).toHaveLength(3);
  });
});

describe('Bucket file API guards', () => {
  it('returns 400 for invalid bucket path', async () => {
    mockAdminAuthSuccess();

    const response = await bucketGet(
      new NextRequest('http://localhost/api/admin/storage/invalid'),
      {
        params: Promise.resolve({ bucket: 'invalid' }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('BAD_REQUEST');
    expect(getBucketFilePage).not.toHaveBeenCalled();
  });

  it('returns 422 when file path is missing for delete', async () => {
    mockAdminAuthSuccess();

    const response = await bucketDelete(
      new NextRequest('http://localhost/api/admin/storage/audio', {
        method: 'DELETE',
        body: JSON.stringify({}),
      }),
      {
        params: Promise.resolve({ bucket: 'audio' }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(deleteStorageFile).not.toHaveBeenCalled();
  });

  it('returns 503 when audio metadata schema is missing for delete', async () => {
    mockAdminAuthSuccess();

    vi.mocked(deleteStorageFile).mockRejectedValue(
      Object.assign(new Error('Required database object public.audio_files is missing.'), {
        code: 'SCHEMA_DEPENDENCY_MISSING',
      }),
    );

    const response = await bucketDelete(
      new NextRequest('http://localhost/api/admin/storage/audio', {
        method: 'DELETE',
        body: JSON.stringify({ path: 'user/file.mp3' }),
      }),
      {
        params: Promise.resolve({ bucket: 'audio' }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('SCHEMA_MIGRATION_REQUIRED');
  });
});

describe('Cleanup API guards and execution', () => {
  it('returns 422 for emergency preview on non-tmp bucket', async () => {
    mockAdminAuthSuccess();

    const response = await cleanupGet(
      new NextRequest('http://localhost/api/admin/storage/audio/cleanup?emergency=true'),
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

  it('executes emergency cleanup for tmp bucket', async () => {
    mockAdminAuthSuccess();

    vi.mocked(executeBucketCleanup).mockResolvedValue({
      bucket: 'tmp',
      deleted_count: 8,
      deleted_size_bytes: 12 * 1024 * 1024,
      failed_paths: [],
      executed_at: '2026-01-01T00:00:00.000Z',
    });

    const response = await cleanupPost(
      new NextRequest('http://localhost/api/admin/storage/tmp/cleanup', {
        method: 'POST',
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
    expect(executeBucketCleanup).toHaveBeenCalledWith('tmp', { emergency: true });
  });

  it('returns 503 when cleanup dependencies are missing', async () => {
    mockAdminAuthSuccess();

    vi.mocked(executeBucketCleanup).mockRejectedValue(
      Object.assign(new Error('Required database object public.audio_files is missing.'), {
        code: 'SCHEMA_DEPENDENCY_MISSING',
      }),
    );

    const response = await cleanupPost(
      new NextRequest('http://localhost/api/admin/storage/audio/cleanup', {
        method: 'POST',
        body: JSON.stringify({ emergency: false }),
      }),
      {
        params: Promise.resolve({ bucket: 'audio' }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('SCHEMA_MIGRATION_REQUIRED');
  });
});
