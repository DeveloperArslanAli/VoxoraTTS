/**
 * API Route Auth Guards
 *
 * Server-side helpers for protecting API routes. These are used inside
 * Route Handlers (app/api/.../route.ts) to verify the caller is
 * authenticated and/or has the required role.
 *
 * Unlike the Edge middleware (which protects page/API routes at the
 * routing layer), these guards give Route Handlers fine-grained
 * control and return structured JSON errors.
 *
 * @example
 *   import { requireAuth, requireAdmin } from '@/lib/auth/api-guard';
 *
 *   export async function GET() {
 *     const authResult = await requireAuth();
 *     if (authResult.error) return authResult.error;
 *     const { user, profile } = authResult;
 *     // ...use user/profile
 *   }
 *
 * @see docs/08-API-SPECIFICATION.md — Standard error format
 * @see docs/06-ROLE-AUTHORITY-MATRIX.md — Role permissions
 *
 * Sprint: S1.07 — Auth Middleware & Guards
 */

import { NextResponse } from 'next/server';

import { createAdminClient, createClient } from '@/lib/supabase/server';
import type { Database } from '@/types/database';

// ───────────────────────────── Types ───────────────────────────────────

type RoleEnum = Database['public']['Enums']['role_enum'];

export type AuthUser = {
  id: string;
  email: string;
  role: RoleEnum;
  displayName: string | null;
};

type AuthSuccess = {
  user: AuthUser;
  profile: Database['public']['Tables']['profiles']['Row'];
  error: null;
};

type AuthError = {
  user: null;
  profile: null;
  error: NextResponse;
};

export type AuthResult = AuthSuccess | AuthError;

// ───────────────────────────── Helpers ──────────────────────────────────

function jsonError(
  code: string,
  message: string,
  status: number,
  headers?: Record<string, string>,
): NextResponse {
  return NextResponse.json(
    {
      success: false,
      error: { code, message },
    },
    { status, headers },
  );
}

// ───────────────────────────── Guards ──────────────────────────────────

/**
 * Verify the current request has a valid authenticated session.
 * Returns the user and profile on success, or a 401 JSON error.
 *
 * Uses `supabase.auth.getUser()` (server-side validation) rather
 * than `getSession()` which only reads local cookies.
 */
export async function requireAuth(): Promise<AuthResult> {
  const supabase = await createClient();

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return {
      user: null,
      profile: null,
      error: jsonError('UNAUTHORIZED', 'Authentication required. Please sign in.', 401),
    };
  }

  // Fetch profile for role and display info.
  // Try user-scoped client first (respects RLS), then fall back to
  // admin client if RLS prevents access (cookie-based JWT edge case).
  let profile: Database['public']['Tables']['profiles']['Row'] | null = null;

  const { data: rlsProfile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (rlsProfile) {
    profile = rlsProfile;
  } else {
    // Fallback: use admin client (bypasses RLS) — getUser() already
    // validated the caller, so this is safe.
    const admin = await createAdminClient();
    const { data: adminProfile } = await admin
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single();

    if (adminProfile) {
      profile = adminProfile;
    } else {
      // Auto-create missing profile (e.g. user signed up before trigger existed)
      const { data: newProfile, error: insertError } = await admin
        .from('profiles')
        .insert({
          id: user.id,
          display_name:
            (user.user_metadata?.full_name as string) ??
            (user.user_metadata?.name as string) ??
            null,
          avatar_url:
            (user.user_metadata?.avatar_url as string) ??
            (user.user_metadata?.picture as string) ??
            null,
        })
        .select('*')
        .single();

      if (insertError || !newProfile) {
        console.error('[requireAuth] Failed to auto-create profile:', insertError?.message);
        return {
          user: null,
          profile: null,
          error: jsonError(
            'UNAUTHORIZED',
            'User profile not found. Account may be incomplete.',
            401,
          ),
        };
      }
      profile = newProfile;
    }
  }

  if (!profile) {
    return {
      user: null,
      profile: null,
      error: jsonError('UNAUTHORIZED', 'User profile not found. Account may be incomplete.', 401),
    };
  }

  // Check if user is active
  if (profile.status !== 'active') {
    return {
      user: null,
      profile: null,
      error: jsonError('FORBIDDEN', 'Account is suspended or inactive.', 403),
    };
  }

  return {
    user: {
      id: user.id,
      email: user.email ?? '',
      role: profile.role,
      displayName: profile.display_name,
    },
    profile,
    error: null,
  };
}

/**
 * Verify the current request has a valid session AND the user
 * has the "admin" role. Returns 401 if not authenticated, or
 * 403 if authenticated but not admin.
 */
export async function requireAdmin(): Promise<AuthResult> {
  const authResult = await requireAuth();

  if (authResult.error) {
    return authResult;
  }

  if (authResult.user.role !== 'admin') {
    return {
      user: null,
      profile: null,
      error: jsonError('FORBIDDEN', 'Admin access required.', 403),
    };
  }

  return authResult;
}
