/**
 * Route Configuration
 *
 * Centralizes route definitions for the auth middleware and guards.
 * Determines which routes are public, which require authentication,
 * and which require admin role.
 *
 * @see docs/06-ROLE-AUTHORITY-MATRIX.md — Route permissions
 * @see docs/11-SECURITY-DESIGN.md — Three-layer auth architecture
 *
 * Sprint: S1.07 — Auth Middleware & Guards
 */

// ───────────────────────────── Page Routes ─────────────────────────────

/** Routes accessible without authentication */
export const PUBLIC_ROUTES = [
  '/',
  '/login',
  '/unauthorized',
  '/suspended',
  '/style-guide',
] as const;

/** Routes that require admin role (non-admin → /dashboard) */
export const ADMIN_ROUTES = ['/admin'] as const;

// ───────────────────────────── API Prefixes ────────────────────────────

/** API route prefixes accessible without authentication */
export const PUBLIC_API_PREFIXES = ['/api/auth', '/api/cron', '/api/health'] as const;

/** API route prefixes that require admin role */
export const ADMIN_API_PREFIXES = ['/api/admin'] as const;

// ───────────────────────────── Redirect Targets ────────────────────────

/** Where unauthenticated users are sent */
export const AUTH_REDIRECT = '/login' as const;

/** Where authenticated users go if they visit /login */
export const POST_LOGIN_REDIRECT = '/dashboard' as const;

/** Where non-admin users go if they try to access admin routes */
export const ADMIN_FALLBACK_REDIRECT = '/dashboard' as const;

/** Unauthorized error page */
export const UNAUTHORIZED_ROUTE = '/unauthorized' as const;

/** Suspended account page */
export const SUSPENDED_ROUTE = '/suspended' as const;

/** TTS-only fallback page for disabled feature routes */
export const TTS_ONLY_FALLBACK_ROUTE = '/generate' as const;

/** Page routes disabled when operating in TTS-only mode */
export const TTS_ONLY_DISABLED_PAGE_PREFIXES = ['/voices'] as const;

/** API route prefixes disabled when operating in TTS-only mode */
export const TTS_ONLY_DISABLED_API_PREFIXES = [
  '/api/voices',
  '/api/styles',
  '/api/video',
  '/api/media',
  '/api/templates',
] as const;

// ───────────────────────────── Route Matchers ──────────────────────────

/**
 * Check if a pathname is a public route (no auth needed).
 * Matches exact paths from PUBLIC_ROUTES or prefix matches
 * from PUBLIC_API_PREFIXES.
 */
export function isPublicRoute(pathname: string): boolean {
  // Exact match on public page routes
  if (PUBLIC_ROUTES.some((route) => pathname === route)) return true;

  // Prefix match on public API routes
  if (PUBLIC_API_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return true;

  return false;
}

/**
 * Check if a pathname requires admin role.
 * Matches exact paths or sub-routes under ADMIN_ROUTES,
 * and prefix matches from ADMIN_API_PREFIXES.
 */
export function isAdminRoute(pathname: string): boolean {
  // Page routes: /admin or /admin/*
  if (ADMIN_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`)))
    return true;

  // API routes: /api/admin or /api/admin/*
  if (ADMIN_API_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return true;

  return false;
}

/**
 * Check if a pathname is an API route (starts with /api/).
 */
export function isApiRoute(pathname: string): boolean {
  return pathname.startsWith('/api/');
}

/**
 * Check whether a route is disabled in TTS-only mode.
 */
export function isDisabledInTtsOnlyMode(pathname: string): boolean {
  const pageDisabled = TTS_ONLY_DISABLED_PAGE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  if (pageDisabled) return true;

  const apiDisabled = TTS_ONLY_DISABLED_API_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );

  return apiDisabled;
}
