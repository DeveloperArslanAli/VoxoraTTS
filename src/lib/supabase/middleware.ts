/**
 * Supabase Middleware Client
 *
 * Creates a Supabase client for use in Next.js Edge Middleware.
 * Handles cookie reading/writing on the request/response pair
 * to keep the auth session refreshed on every navigation.
 *
 * Returns both the Supabase client (for auth checks in middleware)
 * and the response (with refreshed cookies).
 *
 * @see https://supabase.com/docs/guides/auth/server-side/nextjs
 *
 * Sprint: S1.07 — refactored to expose client for route guards
 */

import { type SupabaseClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { type NextRequest, NextResponse } from 'next/server';

import type { Database } from '@/types/database';
import { getSupabaseClientEnv } from '@/lib/supabase/env';

export type MiddlewareSessionResult = {
  supabase: SupabaseClient<Database> | null;
  response: NextResponse;
  user: { id: string; email?: string } | null;
};

/**
 * Create a Supabase middleware client, refresh the auth session,
 * and return the client + response + user for downstream guard logic.
 *
 * IMPORTANT: The returned `response` must be used as the final
 * NextResponse from the middleware — it carries the refreshed cookies.
 */
export async function updateSession(request: NextRequest): Promise<MiddlewareSessionResult> {
  // Start with a plain "next" response that forwards the request
  let supabaseResponse = NextResponse.next({ request });

  let supabaseUrl: string;
  let supabaseAnonKey: string;

  try {
    ({ supabaseUrl, supabaseAnonKey } = getSupabaseClientEnv());
  } catch (error) {
    console.error(
      '[updateSession] Supabase client env validation failed:',
      error instanceof Error ? error.message : error,
    );

    // Keep public routing operational, but auth/session refresh is disabled
    // until real Supabase credentials are configured.
    return { supabase: null, response: supabaseResponse, user: null };
  }

  const supabase = createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        // Set cookies on the request (for downstream Server Components)
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        // Re-create the response so it carries the updated request cookies
        supabaseResponse = NextResponse.next({ request });

        // Set cookies on the response (for the browser)
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  // Refresh the auth session. This call is critical — it reads the
  // auth tokens from cookies, refreshes them if expired, and writes
  // the new tokens back via setAll above.
  //
  // IMPORTANT: Do NOT add logic between createServerClient and
  // supabase.auth.getUser(). Any premature response would skip
  // the session refresh and log the user out.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return {
    supabase,
    response: supabaseResponse,
    user: user ? { id: user.id, email: user.email ?? undefined } : null,
  };
}
