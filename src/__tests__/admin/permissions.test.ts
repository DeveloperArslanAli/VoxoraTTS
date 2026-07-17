import fs from 'node:fs/promises';
import path from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

vi.mock('@/lib/supabase/middleware', () => ({
  updateSession: vi.fn(),
}));

vi.mock('@/lib/auth/rate-limiter', () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, response: null })),
  getClientIp: vi.fn(() => '127.0.0.1'),
  getRateLimitConfig: vi.fn(() => ({ limit: 60, windowMs: 60_000 })),
  getRateLimitIdentifier: vi.fn(() => 'test-rate-limit-id'),
}));

import { updateSession } from '@/lib/supabase/middleware';
import { proxy } from '@/proxy';

function mockUpdateSession(role: 'admin' | 'user', pathname: string) {
  const supabase = {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn().mockResolvedValue({
            data: {
              role,
              status: 'active',
            },
            error: null,
          }),
        })),
      })),
    })),
  };

  vi.mocked(updateSession).mockResolvedValue({
    supabase,
    response: NextResponse.next(),
    user: {
      id: 'f1a2b3c4-1111-4abc-8def-1234567890ab',
      email: 'user@example.com',
    },
  } as never);

  return new NextRequest(`http://localhost${pathname}`);
}

function mockUnauthenticated(pathname: string) {
  vi.mocked(updateSession).mockResolvedValue({
    supabase: null,
    response: NextResponse.next(),
    user: null,
  } as never);

  return new NextRequest(`http://localhost${pathname}`);
}

async function walkFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(fullPath)));
      continue;
    }

    if (entry.isFile()) files.push(fullPath);
  }

  return files;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Admin permission integration checks', () => {
  it('redirects non-admin users from /admin to /dashboard', async () => {
    const request = mockUpdateSession('user', '/admin');

    const response = await proxy(request);
    const location = response.headers.get('location');

    expect(response.status).toBe(307);
    expect(location).toContain('/dashboard');
  });

  it('returns 403 for non-admin users hitting /api/admin routes', async () => {
    const request = mockUpdateSession('user', '/api/admin/providers');

    const response = await proxy(request);
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('allows admin access to /admin route', async () => {
    const request = mockUpdateSession('admin', '/admin');

    const response = await proxy(request);

    expect(response.status).toBe(200);
    expect(response.headers.get('location')).toBeNull();
  });

  it('immediately revokes /admin access after role drops from admin to user', async () => {
    let currentRole: 'admin' | 'user' = 'admin';

    const supabase = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn().mockImplementation(async () => ({
              data: {
                role: currentRole,
                status: 'active',
              },
              error: null,
            })),
          })),
        })),
      })),
    };

    vi.mocked(updateSession).mockResolvedValue({
      supabase,
      response: NextResponse.next(),
      user: {
        id: 'f1a2b3c4-1111-4abc-8def-1234567890ab',
        email: 'admin@example.com',
      },
    } as never);

    const firstResponse = await proxy(new NextRequest('http://localhost/admin'));
    expect(firstResponse.status).toBe(200);

    currentRole = 'user';

    const secondResponse = await proxy(new NextRequest('http://localhost/admin'));
    const location = secondResponse.headers.get('location');

    expect(secondResponse.status).toBe(307);
    expect(location).toContain('/dashboard');
  });

  it('requires auth guard on every admin API route handler file', async () => {
    const adminApiRoot = path.join(process.cwd(), 'src', 'app', 'api', 'admin');
    const allFiles = await walkFiles(adminApiRoot);

    const routeFiles = allFiles.filter(
      (filePath) =>
        filePath.endsWith('.ts') &&
        !filePath.includes(`${path.sep}__tests__${path.sep}`) &&
        !filePath.endsWith('.d.ts'),
    );

    expect(routeFiles.length).toBeGreaterThan(0);

    for (const routeFile of routeFiles) {
      const source = await fs.readFile(routeFile, 'utf8');
      expect(source).toContain('requireAdmin(');
    }
  });

  it('redirects unauthenticated /admin requests to login', async () => {
    const request = mockUnauthenticated('/admin');

    const response = await proxy(request);
    const location = response.headers.get('location');

    expect(response.status).toBe(307);
    expect(location).toContain('/login');
    expect(location).toContain('returnTo=%2Fadmin');
  });
});
