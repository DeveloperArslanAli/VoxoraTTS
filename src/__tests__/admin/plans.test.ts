import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/auth/api-guard', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: vi.fn(),
}));

import { requireAdmin } from '@/lib/auth/api-guard';
import { createAdminClient } from '@/lib/supabase/server';
import { PUT as updatePlan } from '@/app/api/admin/plans/[id]/route';

const planId = '00000000-0000-4000-8000-000000000601';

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

function basePlanRow() {
  return {
    id: planId,
    name: 'Basic',
    slug: 'basic',
    price_pkr: 2000,
    monthly_tokens: 1000,
    max_voice_profiles: 1,
    provider_quality: 'standard',
    queue_priority: 10,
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
      tts: true,
      clone: false,
      style: false,
      video: false,
    },
    is_active: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-04-01T00:00:00.000Z',
  };
}

function createPlanClient(options: { changed: boolean }) {
  const currentPlan = basePlanRow();
  const updatedPlan = {
    ...currentPlan,
    price_pkr: 2500,
    monthly_tokens: 2000,
    max_voice_profiles: 2,
    features: {
      ...currentPlan.features,
      maxCharactersPerRequest: 2000,
      concurrentTtsJobs: 2,
      audioRetentionDays: 45,
    },
    updated_at: '2026-04-06T12:00:00.000Z',
  };

  const invariantRows = [
    {
      id: planId,
      name: 'Basic',
      slug: 'basic',
      monthly_tokens: currentPlan.monthly_tokens,
      max_voice_profiles: currentPlan.max_voice_profiles,
      features: currentPlan.features,
    },
    {
      id: '00000000-0000-4000-8000-000000000602',
      name: 'Premium',
      slug: 'premium',
      monthly_tokens: 5000,
      max_voice_profiles: 5,
      features: {
        ...currentPlan.features,
        voiceCloning: true,
        stylePresets: true,
        ttsPriorityQueue: true,
        priorityQueue: true,
        exportFormats: ['mp3', 'wav'],
        shareLinks: true,
        maxCharactersPerRequest: 8000,
        concurrentTtsJobs: 4,
        audioRetentionDays: 90,
        clone: true,
        style: true,
        video: true,
      },
    },
  ];

  const plansUpdate = vi.fn(() => ({
    eq: vi.fn(() => ({
      select: vi.fn(() => ({
        single: vi.fn().mockResolvedValue({
          data: updatedPlan,
          error: null,
        }),
      })),
    })),
  }));

  const auditInsert = vi.fn().mockResolvedValue({ error: null });

  const client = {
    from: vi.fn((table: string) => {
      if (table === 'plans') {
        return {
          select: vi.fn((columns: string) => {
            if (columns.includes('price_pkr')) {
              return {
                eq: vi.fn(() => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: currentPlan,
                    error: null,
                  }),
                })),
              };
            }

            if (columns === 'id, name, slug, monthly_tokens, max_voice_profiles, features') {
              return {
                in: vi.fn().mockResolvedValue({
                  data: invariantRows,
                  error: null,
                }),
              };
            }

            throw new Error(`Unexpected plans select columns: ${columns}`);
          }),
          update: plansUpdate,
        };
      }

      if (table === 'admin_audit_logs') {
        return {
          insert: auditInsert,
        };
      }

      if (table === 'subscriptions') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn().mockResolvedValue({
                count: 4,
                error: null,
              }),
            })),
          })),
        };
      }

      throw new Error(`Unexpected table ${table}`);
    }),
  };

  if (!options.changed) {
    const noChangePlan = basePlanRow();
    client.from = vi.fn((table: string) => {
      if (table === 'plans') {
        return {
          select: vi.fn((columns: string) => {
            if (columns.includes('price_pkr')) {
              return {
                eq: vi.fn(() => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: noChangePlan,
                    error: null,
                  }),
                })),
              };
            }

            if (columns === 'id, name, slug, monthly_tokens, max_voice_profiles, features') {
              return {
                in: vi.fn().mockResolvedValue({
                  data: invariantRows,
                  error: null,
                }),
              };
            }

            throw new Error(`Unexpected plans select columns: ${columns}`);
          }),
          update: plansUpdate,
        };
      }

      if (table === 'admin_audit_logs') {
        return { insert: auditInsert };
      }

      if (table === 'subscriptions') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn().mockResolvedValue({
                count: 4,
                error: null,
              }),
            })),
          })),
        };
      }

      throw new Error(`Unexpected table ${table}`);
    });
  }

  return {
    client,
    plansUpdate,
    auditInsert,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Admin plan configuration integration tests', () => {
  it('updates plan configuration and records audit metadata', async () => {
    mockAdminAuthSuccess();

    const { client, auditInsert } = createPlanClient({ changed: true });
    vi.mocked(createAdminClient).mockResolvedValue(client as never);

    const response = await updatePlan(
      new NextRequest(`http://localhost/api/admin/plans/${planId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          price_pkr: 2500,
          monthly_tokens: 2000,
          max_voice_profiles: 2,
          features: {
            voiceCloning: false,
            stylePresets: false,
            customStyles: false,
            ttsPriorityQueue: false,
            priorityQueue: false,
            exportFormats: ['mp3'],
            shareLinks: false,
            maxCharactersPerRequest: 2000,
            concurrentTtsJobs: 2,
            audioRetentionDays: 45,
          },
        }),
      }),
      {
        params: Promise.resolve({ id: planId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.changed).toBe(true);
    expect(body.data.plan.monthly_tokens).toBe(2000);
    expect(body.data.plan.active_subscribers).toBe(4);
    expect(auditInsert).toHaveBeenCalledTimes(1);
  });

  it('returns changed=false when payload does not modify tracked fields', async () => {
    mockAdminAuthSuccess();

    const { client, plansUpdate } = createPlanClient({ changed: false });
    vi.mocked(createAdminClient).mockResolvedValue(client as never);

    const response = await updatePlan(
      new NextRequest(`http://localhost/api/admin/plans/${planId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          price_pkr: 2000,
          monthly_tokens: 1000,
          max_voice_profiles: 1,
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

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.changed).toBe(false);
    expect(plansUpdate).not.toHaveBeenCalled();
  });

  it('rejects monthly token values outside 1,000 increments', async () => {
    mockAdminAuthSuccess();

    const response = await updatePlan(
      new NextRequest(`http://localhost/api/admin/plans/${planId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          price_pkr: 2500,
          monthly_tokens: 2500,
          max_voice_profiles: 2,
          features: {
            voiceCloning: false,
            stylePresets: false,
            customStyles: false,
            ttsPriorityQueue: false,
            priorityQueue: false,
            exportFormats: ['mp3'],
            shareLinks: false,
            maxCharactersPerRequest: 2000,
            concurrentTtsJobs: 2,
            audioRetentionDays: 45,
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
});
