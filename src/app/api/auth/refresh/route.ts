/**
 * Token Refresh
 *
 * POST /api/auth/refresh
 *
 * Refreshes the current Supabase session using the refresh token
 * stored in cookies. Writes updated tokens back to cookies.
 *
 * Sprint: S1.06 — Auth Flow Integration
 * @see docs/08-API-SPECIFICATION.md Section 5.1
 */

import { NextResponse } from 'next/server';

import { createClient } from '@/lib/supabase/server';

export async function POST() {
  try {
    const supabase = await createClient();

    const { data, error } = await supabase.auth.refreshSession();

    if (error) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'TOKEN_REFRESH_FAILED',
            message: error.message,
          },
        },
        { status: 401 },
      );
    }

    if (!data.session) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: 'TOKEN_REFRESH_FAILED',
            message: 'No active session to refresh.',
          },
        },
        { status: 401 },
      );
    }

    // Updated session cookies are set automatically by the Supabase
    // server client's cookie handler.

    return NextResponse.json({
      success: true,
      data: {
        session: {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
          expires_in: data.session.expires_in,
          token_type: data.session.token_type,
        },
      },
    });
  } catch (err) {
    console.error('[auth/refresh] Unexpected error:', err);
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected error occurred during token refresh.',
        },
      },
      { status: 500 },
    );
  }
}
