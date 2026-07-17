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
import { PATCH as tokenPatch } from '@/app/api/admin/users/[id]/tokens/route';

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

describe('PATCH /api/admin/users/[id]/tokens RBAC', () => {
  const targetUserId = 'f1a2b3c4-2222-4abc-8def-1234567890ab';

  it('returns 401 when caller is unauthenticated', async () => {
    mockAdminAuthError(401, 'UNAUTHORIZED', 'Authentication required.');

    const response = await tokenPatch(
      new NextRequest(`http://localhost/api/admin/users/${targetUserId}/tokens`, {
        method: 'PATCH',
      }),
      {
        params: Promise.resolve({ id: targetUserId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 400 for invalid user id', async () => {
    mockAdminAuthSuccess();

    const response = await tokenPatch(
      new NextRequest('http://localhost/api/admin/users/bad-id/tokens', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 100 }),
      }),
      {
        params: Promise.resolve({ id: 'bad-id' }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('BAD_REQUEST');
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('returns 422 for invalid payload', async () => {
    mockAdminAuthSuccess();

    const response = await tokenPatch(
      new NextRequest(`http://localhost/api/admin/users/${targetUserId}/tokens`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 0 }),
      }),
      {
        params: Promise.resolve({ id: targetUserId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('returns adjustment details when RPC succeeds', async () => {
    mockAdminAuthSuccess();

    const rpc = vi.fn().mockResolvedValue({
      data: {
        success: true,
        new_balance: 1250,
        applied_amount: 250,
        transaction_id: 'f1a2b3c4-3333-4abc-8def-1234567890ab',
        message: 'Tokens adjusted successfully',
      },
      error: null,
    });

    vi.mocked(createAdminClient).mockResolvedValue({
      rpc,
    } as never);

    const response = await tokenPatch(
      new NextRequest(`http://localhost/api/admin/users/${targetUserId}/tokens`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 250, reason: 'Manual credit correction' }),
      }),
      {
        params: Promise.resolve({ id: targetUserId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.adjustment).toBe(250);
    expect(body.data.new_balance).toBe(1250);
    expect(body.data.idempotent).toBe(false);
  });

  it('returns 404 when target user has no active subscription', async () => {
    mockAdminAuthSuccess();

    const rpc = vi.fn().mockResolvedValue({
      data: {
        success: false,
        new_balance: 0,
        applied_amount: 100,
        transaction_id: null,
        message: 'No active subscription found',
      },
      error: null,
    });

    vi.mocked(createAdminClient).mockResolvedValue({ rpc } as never);

    const response = await tokenPatch(
      new NextRequest(`http://localhost/api/admin/users/${targetUserId}/tokens`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 100, reason: 'Grant' }),
      }),
      {
        params: Promise.resolve({ id: targetUserId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('NOT_FOUND');
  });

  it('returns 409 for insufficient balance deduction', async () => {
    mockAdminAuthSuccess();

    const rpc = vi.fn().mockResolvedValue({
      data: {
        success: false,
        new_balance: 40,
        applied_amount: -100,
        transaction_id: null,
        message: 'Insufficient token balance: 40 available, 100 required',
      },
      error: null,
    });

    vi.mocked(createAdminClient).mockResolvedValue({ rpc } as never);

    const response = await tokenPatch(
      new NextRequest(`http://localhost/api/admin/users/${targetUserId}/tokens`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: -100, reason: 'Correction' }),
      }),
      {
        params: Promise.resolve({ id: targetUserId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('INSUFFICIENT_BALANCE');
  });

  it('returns 409 for idempotency key collision on another user', async () => {
    mockAdminAuthSuccess();

    const rpc = vi.fn().mockResolvedValue({
      data: {
        success: false,
        new_balance: 0,
        applied_amount: 0,
        transaction_id: null,
        message: 'Idempotency key already used for another user',
      },
      error: null,
    });

    vi.mocked(createAdminClient).mockResolvedValue({ rpc } as never);

    const response = await tokenPatch(
      new NextRequest(`http://localhost/api/admin/users/${targetUserId}/tokens`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: 50,
          reason: 'Grant',
          idempotency_key: 'grant-2026-04-12-001',
        }),
      }),
      {
        params: Promise.resolve({ id: targetUserId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('IDEMPOTENCY_CONFLICT');
  });

  it('returns 403 when RPC reports admin authorization failure', async () => {
    mockAdminAuthSuccess();

    const rpc = vi.fn().mockResolvedValue({
      data: {
        success: false,
        new_balance: 0,
        applied_amount: 0,
        transaction_id: null,
        message: 'Admin authorization failed',
      },
      error: null,
    });

    vi.mocked(createAdminClient).mockResolvedValue({ rpc } as never);

    const response = await tokenPatch(
      new NextRequest(`http://localhost/api/admin/users/${targetUserId}/tokens`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 25, reason: 'Grant' }),
      }),
      {
        params: Promise.resolve({ id: targetUserId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('returns idempotent=true when RPC returns duplicate-request success', async () => {
    mockAdminAuthSuccess();

    const rpc = vi.fn().mockResolvedValue({
      data: {
        success: true,
        new_balance: 1500,
        applied_amount: 100,
        transaction_id: 'f1a2b3c4-9999-4abc-8def-1234567890ab',
        message: 'Duplicate request - returning existing result',
      },
      error: null,
    });

    vi.mocked(createAdminClient).mockResolvedValue({ rpc } as never);

    const response = await tokenPatch(
      new NextRequest(`http://localhost/api/admin/users/${targetUserId}/tokens`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: 100,
          reason: 'Grant',
          idempotency_key: 'grant-2026-04-12-dup',
        }),
      }),
      {
        params: Promise.resolve({ id: targetUserId }),
      },
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.idempotent).toBe(true);
  });
});
