import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const { invalidateProviderRoutingSnapshotCacheMock } = vi.hoisted(() => ({
  invalidateProviderRoutingSnapshotCacheMock: vi.fn(),
}));

vi.mock('@/lib/auth/api-guard', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(),
}));

vi.mock('@/lib/services/provider-routing-snapshot-cache', () => ({
  invalidateProviderRoutingSnapshotCache: invalidateProviderRoutingSnapshotCacheMock,
}));

import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { POST as createProviderPost } from '@/app/api/admin/providers/route';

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

beforeEach(() => {
  vi.clearAllMocks();
});

describe('POST /api/admin/providers onboarding', () => {
  it('returns auth error for non-admin callers', async () => {
    mockAdminAuthError(403, 'FORBIDDEN', 'Admin access required.');

    const response = await createProviderPost(
      new NextRequest('http://localhost/api/admin/providers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Provider', slug: 'provider' }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('returns 422 when payload is invalid', async () => {
    mockAdminAuthSuccess();

    const response = await createProviderPost(
      new NextRequest('http://localhost/api/admin/providers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: 'provider-no-name' }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('returns 409 when provider slug already exists', async () => {
    mockAdminAuthSuccess();

    const maybeSingle = vi.fn().mockResolvedValue({
      data: { id: 'existing-provider-id' },
      error: null,
    });

    const from = vi.fn((table: string) => {
      if (table === 'provider_config') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle,
            })),
          })),
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    });

    vi.mocked(createAdminClient).mockResolvedValue({ from } as never);

    const response = await createProviderPost(
      new NextRequest('http://localhost/api/admin/providers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Primary Provider',
          slug: 'primary-provider',
        }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('CONFLICT');
    expect(invalidateProviderRoutingSnapshotCacheMock).not.toHaveBeenCalled();
  });

  it('creates provider, writes health+audit rows, and invalidates cache', async () => {
    mockAdminAuthSuccess();

    const createdProvider = {
      id: 'f1a2b3c4-2222-4abc-8def-1234567890ab',
      name: 'Primary Provider',
      slug: 'primary-provider',
      enabled: true,
      weight: 100,
      priority: 1,
      quality_tier: 'standard',
      cost_per_token: 0.01,
      api_endpoint: 'https://api.openai.com/v1',
      timeout_ms: 8000,
      capabilities: {
        tts: true,
        voiceCloning: false,
        styleSynthesis: false,
        supportedFormats: ['mp3'],
        maxCharacters: 5000,
        estimatedLatencyMs: 1000,
      },
      config: {
        cost: { maxPerRequest: 0.05, dailyCap: 10, alertThreshold: 0.8 },
        failover: { maxConsecutiveFailures: 5, cooldownSeconds: 30, autoRecovery: true },
        circuitBreaker: {
          failureThreshold: 5,
          cooldownPeriodMs: 30000,
          halfOpenMaxAttempts: 2,
          monitorWindow: 60000,
        },
      },
      created_at: '2026-04-17T10:00:00.000Z',
      updated_at: '2026-04-17T10:00:00.000Z',
    };

    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    const providerInsertSingle = vi.fn().mockResolvedValue({ data: createdProvider, error: null });
    const providerInsertSelect = vi.fn(() => ({ single: providerInsertSingle }));
    const providerInsert = vi.fn(() => ({ select: providerInsertSelect }));

    const healthInsert = vi.fn().mockResolvedValue({ error: null });
    const auditInsert = vi.fn().mockResolvedValue({ error: null });

    const from = vi.fn((table: string) => {
      if (table === 'provider_config') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({ maybeSingle })),
          })),
          insert: providerInsert,
          delete: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ error: null }),
          })),
        };
      }

      if (table === 'provider_health') {
        return {
          insert: healthInsert,
          delete: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ error: null }),
          })),
        };
      }

      if (table === 'admin_audit_logs') {
        return {
          insert: auditInsert,
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    });

    vi.mocked(createAdminClient).mockResolvedValue({ from } as never);

    const response = await createProviderPost(
      new NextRequest('http://localhost/api/admin/providers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Primary Provider',
          slug: 'primary-provider',
          quality_tier: 'standard',
          api_endpoint: 'https://api.openai.com/v1/',
        }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.success).toBe(true);
    expect(body.data.provider.id).toBe(createdProvider.id);
    expect(providerInsert).toHaveBeenCalledTimes(1);
    expect(healthInsert).toHaveBeenCalledTimes(1);
    expect(auditInsert).toHaveBeenCalledTimes(1);
    expect(invalidateProviderRoutingSnapshotCacheMock).toHaveBeenCalledTimes(1);
  });
});
