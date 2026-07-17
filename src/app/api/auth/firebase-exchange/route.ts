/**
 * Firebase → Supabase Token Exchange
 *
 * POST /api/auth/firebase-exchange
 *
 * Accepts a Google OIDC ID token (obtained via Firebase Google sign-in),
 * exchanges it for a Supabase session using signInWithIdToken, and
 * sets session cookies on the response.
 *
 * Prerequisites:
 *   - Google provider must be enabled in Supabase Dashboard → Auth → Providers
 *   - Google OAuth Client ID (from GCP Console / Firebase) must be configured
 *
 * Sprint: S1.06 — Auth Flow Integration
 * @see docs/08-API-SPECIFICATION.md Section 5.1
 * @see docs/11-SECURITY-DESIGN.md Section 2.1
 */

import { NextResponse } from 'next/server';

import { createAdminClient, createClient } from '@/lib/supabase/server';

function getAdminEmailAllowlist(): Set<string> {
  const raw = process.env.ADMIN_EMAIL_ALLOWLIST?.trim();
  if (!raw) return new Set();

  const values = raw
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  return new Set(values);
}

function isAllowlistedAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return getAdminEmailAllowlist().has(email.trim().toLowerCase());
}

async function promoteAllowlistedAdmin(params: {
  userId: string;
  email: string | null | undefined;
  displayName: string | null;
  avatarUrl: string | null;
}) {
  const { userId, email, displayName, avatarUrl } = params;

  if (!isAllowlistedAdminEmail(email)) return;

  try {
    const admin = await createAdminClient();

    const { data: existingProfile, error: existingProfileError } = await admin
      .from('profiles')
      .select('role, status')
      .eq('id', userId)
      .maybeSingle();

    if (existingProfileError) {
      console.error('[firebase-exchange] Failed to read profile for admin bootstrap:', {
        userId,
        email,
        error: existingProfileError.message,
      });
      return;
    }

    // Respect explicit suspensions. Admin bootstrap should not reactivate disabled accounts.
    if (existingProfile?.status === 'disabled') {
      return;
    }

    if (existingProfile?.role === 'admin') {
      return;
    }

    const { error: upsertError } = await admin.from('profiles').upsert(
      {
        id: userId,
        display_name: displayName,
        avatar_url: avatarUrl,
        role: 'admin',
        status: 'active',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );

    if (upsertError) {
      console.error('[firebase-exchange] Failed to auto-promote allowlisted admin:', {
        userId,
        email,
        error: upsertError.message,
      });
    }
  } catch (error) {
    console.error('[firebase-exchange] Unexpected admin bootstrap failure:', {
      userId,
      email,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function POST(request: Request) {
  try {
    // ---- Validate request body ----
    const body: unknown = await request.json().catch(() => null);

    if (
      !body ||
      typeof body !== 'object' ||
      !('idToken' in body) ||
      typeof (body as Record<string, unknown>).idToken !== 'string'
    ) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Request body must include a string "idToken" field.',
          },
        },
        { status: 400 },
      );
    }

    const { idToken } = body as { idToken: string };

    if (!idToken.trim()) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'idToken must not be empty.',
          },
        },
        { status: 400 },
      );
    }

    // ---- Exchange the Google OIDC token for a Supabase session ----
    const supabase = await createClient();

    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: idToken,
    });

    if (error) {
      console.error('[firebase-exchange] signInWithIdToken error:', error.message);
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'AUTHENTICATION_FAILED',
            message: error.message,
          },
        },
        { status: 401 },
      );
    }

    if (!data.session || !data.user) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'AUTHENTICATION_FAILED',
            message: 'Failed to create a Supabase session.',
          },
        },
        { status: 401 },
      );
    }

    await promoteAllowlistedAdmin({
      userId: data.user.id,
      email: data.user.email,
      displayName: data.user.user_metadata?.full_name ?? data.user.user_metadata?.name ?? null,
      avatarUrl: data.user.user_metadata?.avatar_url ?? data.user.user_metadata?.picture ?? null,
    });

    // Session cookies are automatically set by the Supabase server client
    // via the `setAll` callback in createClient() (src/lib/supabase/server.ts).

    return NextResponse.json({
      success: true,
      data: {
        session: {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
          expires_in: data.session.expires_in,
          token_type: data.session.token_type,
        },
        user: {
          id: data.user.id,
          email: data.user.email,
          display_name: data.user.user_metadata?.full_name ?? data.user.user_metadata?.name ?? null,
          role: data.user.role,
        },
      },
    });
  } catch (err) {
    console.error('[firebase-exchange] Unexpected error:', err);
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred during authentication.',
        },
      },
      { status: 500 },
    );
  }
}
