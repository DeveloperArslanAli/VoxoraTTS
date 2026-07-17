import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

vi.mock('@/lib/auth/api-guard', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(),
}));

import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { CircuitBreakerManager } from '@/lib/providers/circuit-breaker-manager';
import { GET as circuitBreakerGet } from '@/app/api/admin/circuit-breaker/route';
import { PATCH as circuitBreakerPatch } from '@/app/api/admin/circuit-breaker/[providerId]/route';
import { POST as overridePost } from '@/app/api/admin/circuit-breaker/[providerId]/override/route';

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

beforeEach(() => {
  vi.clearAllMocks();
  CircuitBreakerManager.resetInstance();
});

describe('GET /api/admin/circuit-breaker RBAC', () => {
  it('returns 401 when caller is unauthenticated', async () => {
    mockAdminAuthError(401, 'UNAUTHORIZED', 'Authentication required.');

    const response = await circuitBreakerGet(
      new NextRequest('http://localhost/api/admin/circuit-breaker', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 403 when caller is not admin', async () => {
    mockAdminAuthError(403, 'FORBIDDEN', 'Admin access required.');

    const response = await circuitBreakerGet(
      new NextRequest('http://localhost/api/admin/circuit-breaker', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('returns status data when provider_config.config column is missing', async () => {
    mockAdminAuthSuccess();

    const providerId = 'f1a2b3c4-1111-4abc-8def-1234567890ab';

    const from = vi.fn((table: string) => {
      if (table === 'provider_health') {
        return {
          select: vi.fn().mockResolvedValue({ data: [], error: null }),
        };
      }

      if (table === 'provider_config') {
        return {
          select: vi.fn((columns: string) => {
            const isPrimarySelect = columns.includes(', config,');

            const primaryOrder = vi.fn(() => ({
              order: vi.fn().mockResolvedValue({
                data: null,
                error: {
                  code: '42703',
                  message:
                    "Could not find the 'config' column of 'provider_config' in the schema cache",
                },
              }),
            }));

            const fallbackOrder = vi.fn(() => ({
              order: vi.fn().mockResolvedValue({
                data: [
                  {
                    id: providerId,
                    name: 'Provider One',
                    slug: 'provider-one',
                    enabled: true,
                    weight: 100,
                    priority: 0,
                    timeout_ms: 8000,
                    updated_at: new Date().toISOString(),
                  },
                ],
                error: null,
              }),
            }));

            return {
              order: isPrimarySelect ? primaryOrder : fallbackOrder,
            };
          }),
        };
      }

      return {
        select: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
    });

    vi.mocked(createAdminClient).mockResolvedValue({ from } as never);

    const response = await circuitBreakerGet(
      new NextRequest('http://localhost/api/admin/circuit-breaker', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.providers).toHaveLength(1);
    expect(body.data.providers[0].failure_threshold).toBe(5);
    expect(body.data.providers[0].cooldown_remaining_seconds).toBe(0);
  });
});

describe('POST /api/admin/circuit-breaker/[providerId]/override safety rails', () => {
  it('returns 400 for invalid provider id', async () => {
    mockAdminAuthSuccess();

    const response = await overridePost(
      new NextRequest('http://localhost/api/admin/circuit-breaker/not-a-uuid/override', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'open' }),
      }),
      {
        params: Promise.resolve({ providerId: 'not-a-uuid' }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('BAD_REQUEST');
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('returns 409 when attempting to open the last available provider', async () => {
    mockAdminAuthSuccess();

    const providerId = 'f1a2b3c4-1111-4abc-8def-1234567890ab';
    const provider = {
      id: providerId,
      name: 'Primary Provider',
      slug: 'primary-provider',
      enabled: true,
      weight: 100,
      priority: 0,
      quality_tier: 'standard',
      cost_per_token: 1,
      api_endpoint: null,
      capabilities: {
        tts: true,
        voiceCloning: false,
        styleSynthesis: false,
        supportedFormats: ['mp3'],
        maxCharacters: 5000,
        estimatedLatencyMs: 1000,
      },
      config: {
        cost: {
          maxPerRequest: 0.05,
          dailyCap: 10,
          alertThreshold: 0.8,
        },
        failover: {
          maxConsecutiveFailures: 5,
          cooldownSeconds: 30,
          autoRecovery: true,
        },
        circuitBreaker: {
          failureThreshold: 5,
          cooldownPeriodMs: 30000,
          halfOpenMaxAttempts: 2,
          monitorWindow: 60000,
        },
      },
      timeout_ms: 8000,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const health = {
      id: 'health-row-1',
      provider_id: providerId,
      status: 'healthy',
      latency_ms: null,
      success_rate: null,
      failure_count: 0,
      circuit_state: 'open',
      last_checked_at: new Date().toISOString(),
      last_failure_at: new Date().toISOString(),
      metadata: {},
      created_at: new Date().toISOString(),
    };

    const from = vi.fn((table: string) => {
      if (table === 'provider_config') {
        return {
          select: vi.fn((columns: string) => {
            if (columns === '*') {
              return {
                eq: vi.fn((field: string, value: unknown) => {
                  if (field === 'id' && value === providerId) {
                    return {
                      maybeSingle: vi.fn().mockResolvedValue({ data: provider, error: null }),
                    };
                  }

                  return {
                    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                  };
                }),
              };
            }

            if (columns === 'id, slug') {
              return {
                eq: vi.fn((field: string, value: unknown) => {
                  if (field === 'enabled' && value === true) {
                    return Promise.resolve({
                      data: [{ id: provider.id, slug: provider.slug }],
                      error: null,
                    });
                  }
                  return Promise.resolve({ data: [], error: null });
                }),
              };
            }

            return {
              eq: vi.fn().mockResolvedValue({ data: [], error: null }),
            };
          }),
        };
      }

      if (table === 'provider_health') {
        return {
          select: vi.fn((columns: string) => {
            if (columns === '*') {
              return {
                eq: vi.fn((field: string, value: unknown) => {
                  if (field === 'provider_id' && value === providerId) {
                    return {
                      maybeSingle: vi.fn().mockResolvedValue({ data: health, error: null }),
                    };
                  }

                  return {
                    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                  };
                }),
              };
            }

            if (columns === 'provider_id, circuit_state') {
              return Promise.resolve({
                data: [{ provider_id: provider.id, circuit_state: 'open' }],
                error: null,
              });
            }

            return Promise.resolve({ data: [], error: null });
          }),
          update: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ data: null, error: null }) })),
          insert: vi.fn().mockResolvedValue({ data: null, error: null }),
        };
      }

      if (table === 'provider_health_logs') {
        return {
          insert: vi.fn().mockResolvedValue({ data: null, error: null }),
        };
      }

      if (table === 'admin_audit_logs') {
        return {
          insert: vi.fn().mockResolvedValue({ data: null, error: null }),
        };
      }

      return {
        select: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
    });

    vi.mocked(createAdminClient).mockResolvedValue({ from } as never);

    const response = await overridePost(
      new NextRequest(`http://localhost/api/admin/circuit-breaker/${providerId}/override`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'open' }),
      }),
      {
        params: Promise.resolve({ providerId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('LAST_PROVIDER_BLOCK');
  });
});

describe('PATCH /api/admin/circuit-breaker/[providerId] validation guards', () => {
  it('returns 422 for invalid threshold payload', async () => {
    mockAdminAuthSuccess();

    const providerId = 'f1a2b3c4-1111-4abc-8def-1234567890ab';
    const response = await circuitBreakerPatch(
      new NextRequest(`http://localhost/api/admin/circuit-breaker/${providerId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          failureThreshold: 0,
          cooldownPeriodMs: 5000,
          halfOpenMaxAttempts: 9,
          monitorWindow: 1000,
        }),
      }),
      {
        params: Promise.resolve({ providerId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});
