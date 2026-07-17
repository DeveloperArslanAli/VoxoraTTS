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
import { GET as plansGet } from '@/app/api/admin/plans/route';
import { GET as planGet, PUT as planPut } from '@/app/api/admin/plans/[id]/route';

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
});

describe('GET /api/admin/plans RBAC', () => {
  it('returns 401 when caller is unauthenticated', async () => {
    mockAdminAuthError(401, 'UNAUTHORIZED', 'Authentication required.');

    const response = await plansGet();
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 403 when caller is not admin', async () => {
    mockAdminAuthError(403, 'FORBIDDEN', 'Admin access required.');

    const response = await plansGet();
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
  });
});

describe('GET /api/admin/plans/[id] validation guards', () => {
  it('returns 400 for invalid plan id', async () => {
    mockAdminAuthSuccess();

    const response = await planGet(
      new NextRequest('http://localhost/api/admin/plans/not-a-uuid', { method: 'GET' }),
      {
        params: Promise.resolve({ id: 'not-a-uuid' }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('BAD_REQUEST');
    expect(createAdminClient).not.toHaveBeenCalled();
  });
});

describe('PUT /api/admin/plans/[id] validation guards', () => {
  it('returns 422 for invalid payload', async () => {
    mockAdminAuthSuccess();

    const planId = '11111111-1111-4111-8111-111111111111';

    const response = await planPut(
      new NextRequest(`http://localhost/api/admin/plans/${planId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          price_pkr: 2000,
          monthly_tokens: 500,
          max_voice_profiles: 2,
          features: {
            voiceCloning: false,
            stylePresets: false,
            customStyles: false,
            ttsPriorityQueue: false,
            priorityQueue: false,
            exportFormats: ['mp3'],
            shareLinks: false,
            maxCharactersPerRequest: 1000,
            concurrentTtsJobs: 1,
            audioRetentionDays: 30,
          },
        }),
      }),
      {
        params: Promise.resolve({ id: planId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('returns 409 when update violates Basic <= Premium invariants', async () => {
    mockAdminAuthSuccess();

    const basicPlanId = '11111111-1111-4111-8111-111111111111';
    const premiumPlanId = '22222222-2222-4222-8222-222222222222';

    const currentBasicPlan = {
      id: basicPlanId,
      name: 'Basic',
      slug: 'basic',
      price_pkr: 2000,
      monthly_tokens: 10000,
      max_voice_profiles: 3,
      provider_quality: 'standard',
      queue_priority: 'normal',
      features: {
        tts: true,
        clone: false,
        style: false,
        voiceCloning: false,
        stylePresets: false,
        customStyles: false,
        ttsPriorityQueue: false,
        priorityQueue: false,
        exportFormats: ['mp3'],
        shareLinks: false,
        maxCharactersPerRequest: 1000,
        concurrentTtsJobs: 1,
        audioRetentionDays: 30,
      },
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const from = vi.fn((table: string) => {
      if (table === 'plans') {
        return {
          select: vi.fn((columns: string) => {
            if (columns.includes('price_pkr')) {
              return {
                eq: vi.fn((field: string, value: unknown) => {
                  if (field === 'id' && value === basicPlanId) {
                    return {
                      maybeSingle: vi
                        .fn()
                        .mockResolvedValue({ data: currentBasicPlan, error: null }),
                    };
                  }

                  return {
                    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                  };
                }),
              };
            }

            if (columns.includes('monthly_tokens') && !columns.includes('price_pkr')) {
              return {
                in: vi.fn().mockResolvedValue({
                  data: [
                    {
                      id: basicPlanId,
                      name: 'Basic',
                      slug: 'basic',
                      monthly_tokens: 10000,
                      max_voice_profiles: 3,
                      features: {
                        maxCharactersPerRequest: 1000,
                        concurrentTtsJobs: 1,
                        audioRetentionDays: 30,
                      },
                    },
                    {
                      id: premiumPlanId,
                      name: 'Premium',
                      slug: 'premium',
                      monthly_tokens: 30000,
                      max_voice_profiles: 10,
                      features: {
                        maxCharactersPerRequest: 5000,
                        concurrentTtsJobs: 3,
                        audioRetentionDays: 60,
                      },
                    },
                  ],
                  error: null,
                }),
              };
            }

            return {
              eq: vi.fn().mockResolvedValue({ data: null, error: null }),
            };
          }),
        };
      }

      return {
        select: vi.fn().mockResolvedValue({ data: null, error: null }),
      };
    });

    vi.mocked(createAdminClient).mockResolvedValue({ from } as never);

    const response = await planPut(
      new NextRequest(`http://localhost/api/admin/plans/${basicPlanId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          price_pkr: 2000,
          monthly_tokens: 50000,
          max_voice_profiles: 3,
          features: {
            voiceCloning: false,
            stylePresets: false,
            customStyles: false,
            ttsPriorityQueue: false,
            priorityQueue: false,
            exportFormats: ['mp3'],
            shareLinks: false,
            maxCharactersPerRequest: 1000,
            concurrentTtsJobs: 1,
            audioRetentionDays: 30,
          },
        }),
      }),
      {
        params: Promise.resolve({ id: basicPlanId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('INVARIANT_VIOLATION');
  });
});
