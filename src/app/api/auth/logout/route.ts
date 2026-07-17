/**
 * Logout / Sign-Out
 *
 * POST /api/auth/logout
 *
 * Invalidates the current Supabase session and clears session cookies.
 * The client should also call Firebase sign-out and clear local state.
 *
 * Sprint: S1.06 — Auth Flow Integration
 * @see docs/08-API-SPECIFICATION.md Section 5.1
 */

import { NextResponse } from 'next/server';

import { createClient } from '@/lib/supabase/server';

export async function POST() {
  try {
    const supabase = await createClient();

    const { error } = await supabase.auth.signOut();

    if (error) {
      // Log but don't fail — the session cookies will be cleared
      // by the middleware on the next request anyway.
      console.error('[auth/logout] signOut error:', error.message);
    }

    return NextResponse.json({
      success: true,
      data: { message: 'Signed out successfully.' },
    });
  } catch (err) {
    console.error('[auth/logout] Unexpected error:', err);
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred during sign-out.',
        },
      },
      { status: 500 },
    );
  }
}
