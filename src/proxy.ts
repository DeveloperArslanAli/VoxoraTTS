/**
 * Next.js Proxy - Auth Guards and Route Protection
 *
 * Runs on every matched request at the Edge. Responsibilities:
 *  1. Refresh the Supabase auth session (keep JWT alive via cookies).
 *  2. Rate-limit API routes (IP-based for auth, user-based for others).
 *  3. Allow public routes through (redirect auth users away from /login).
 *  4. Require authentication for protected routes (redirect or 401).
 *  5. Guard admin routes - non-admin users get 403 or redirect.
 *  6. Pass through authorized requests with refreshed cookies.
 *
 * @see src/lib/supabase/middleware.ts - session refresh logic
 * @see src/config/routes.ts - route definitions
 * @see docs/06-ROLE-AUTHORITY-MATRIX.md - route permissions
 */

import { NextResponse, type NextRequest } from 'next/server';

import {
  isPublicRoute,
  isAdminRoute,
  isApiRoute,
  isDisabledInTtsOnlyMode,
  AUTH_REDIRECT,
  POST_LOGIN_REDIRECT,
  ADMIN_FALLBACK_REDIRECT,
  SUSPENDED_ROUTE,
  TTS_ONLY_FALLBACK_ROUTE,
} from '@/config/routes';
import {
  checkRateLimit,
  getClientIp,
  getRateLimitConfig,
  getRateLimitIdentifier,
} from '@/lib/auth/rate-limiter';
import { updateSession } from '@/lib/supabase/middleware';

export async function proxy(request: NextRequest) {
  // Step 1: Refresh session and get auth state.
  const { supabase, response, user } = await updateSession(request);

  const { pathname } = request.nextUrl;

  // Step 2: Rate limiting for API routes.
  if (isApiRoute(pathname)) {
    const clientIp = getClientIp(request);
    const rateLimitId = getRateLimitIdentifier(pathname, user?.id ?? null, clientIp);
    const rateLimitConfig = getRateLimitConfig(pathname);
    const rateLimitResult = checkRateLimit(rateLimitId, rateLimitConfig);

    if (!rateLimitResult.allowed && rateLimitResult.response) {
      return rateLimitResult.response;
    }
  }

  // Step 2.5: TTS-only mode route gate.
  if (isDisabledInTtsOnlyMode(pathname)) {
    if (isApiRoute(pathname)) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'FEATURE_DISABLED',
            message: 'This endpoint is disabled in TTS-only mode.',
          },
        },
        { status: 410 },
      );
    }

    return NextResponse.redirect(new URL(TTS_ONLY_FALLBACK_ROUTE, request.url));
  }

  // Step 3: Public routes - no auth required.
  if (isPublicRoute(pathname)) {
    // Authenticated user visiting /login -> redirect to dashboard.
    if (user && pathname === '/login') {
      return NextResponse.redirect(new URL(POST_LOGIN_REDIRECT, request.url));
    }
    return response;
  }

  // Step 4: Protected routes - require authentication.
  if (!user) {
    if (isApiRoute(pathname)) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'UNAUTHORIZED',
            message: 'Authentication required. Please sign in.',
          },
        },
        { status: 401 },
      );
    }

    // Page route -> redirect to login with return path.
    const loginUrl = new URL(AUTH_REDIRECT, request.url);
    loginUrl.searchParams.set('returnTo', pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Step 5: Protected user state checks.
  if (supabase) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role, status')
      .eq('id', user.id)
      .single();

    // Disabled users cannot access protected routes.
    if (profile?.status !== 'active') {
      if (isApiRoute(pathname)) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: 'ACCOUNT_DISABLED',
              message: 'Your account is suspended. Please contact support.',
            },
          },
          { status: 403 },
        );
      }

      return NextResponse.redirect(new URL(SUSPENDED_ROUTE, request.url));
    }

    // Admin routes still require admin role.
    if (isAdminRoute(pathname) && profile?.role !== 'admin') {
      if (isApiRoute(pathname)) {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: 'Admin access required.',
            },
          },
          { status: 403 },
        );
      }
      return NextResponse.redirect(new URL(ADMIN_FALLBACK_REDIRECT, request.url));
    }
  }

  // Step 6: Authorized - pass through with refreshed cookies.
  return response;
}

/**
 * Match all routes except:
 *  - _next/static  (static files)
 *  - _next/image   (image optimization)
 *  - favicon.ico   (browser icon)
 *  - public assets (svg, png, jpg, etc.)
 */
export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
