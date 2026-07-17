import type { IntegrationRole } from '@/test/integration/seed';

type JwtLikePayload = {
  sub: string;
  role: IntegrationRole;
  email: string;
  exp: number;
};

type RouteInvocationOptions = {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
};

type IntegrationAuthOptions = {
  userId: string;
  email: string;
  role: IntegrationRole;
  displayName?: string;
  status?: 'active' | 'disabled';
};

function encodeBase64Url(value: string) {
  return Buffer.from(value, 'utf8').toString('base64url');
}

export function generateTestJwt(options: {
  sub: string;
  role: IntegrationRole;
  email: string;
  ttlSec?: number;
}) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload: JwtLikePayload = {
    sub: options.sub,
    role: options.role,
    email: options.email,
    exp: Math.floor(Date.now() / 1000) + (options.ttlSec ?? 3600),
  };

  const encodedHeader = encodeBase64Url(JSON.stringify(header));
  const encodedPayload = encodeBase64Url(JSON.stringify(payload));
  return `${encodedHeader}.${encodedPayload}.integration-signature`;
}

export function decodeTestJwt(token: string): JwtLikePayload | null {
  const segments = token.split('.');
  if (segments.length !== 3) return null;

  try {
    const payload = Buffer.from(segments[1] ?? '', 'base64url').toString('utf8');
    return JSON.parse(payload) as JwtLikePayload;
  } catch {
    return null;
  }
}

export function createAuthSuccess(options: IntegrationAuthOptions) {
  return {
    user: {
      id: options.userId,
      email: options.email,
      role: options.role,
      displayName: options.displayName ?? null,
    },
    profile: {
      id: options.userId,
      display_name: options.displayName ?? null,
      avatar_url: null,
      role: options.role,
      status: options.status ?? 'active',
      created_at: new Date(0).toISOString(),
      updated_at: new Date(0).toISOString(),
    },
    error: null,
  };
}

export function createAuthError(
  status = 401,
  code = 'UNAUTHORIZED',
  message = 'Authentication required.',
) {
  return {
    user: null,
    profile: null,
    error: Response.json(
      {
        success: false,
        error: {
          code,
          message,
        },
      },
      { status },
    ),
  };
}

export function createJsonRequest(path: string, options: RouteInvocationOptions = {}) {
  const method = options.method ?? 'GET';
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers ?? {}),
  };

  const body = options.body === undefined ? undefined : JSON.stringify(options.body);

  return new Request(`http://localhost${path}`, {
    method,
    headers,
    body,
  });
}

export async function invokeRoute<T>(
  handler: (request: Request) => Promise<Response>,
  path: string,
  options: RouteInvocationOptions = {},
) {
  const response = await handler(createJsonRequest(path, options));
  const body = (await response.json()) as T;

  return {
    response,
    body,
  };
}
