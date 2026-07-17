/**
 * Supabase Server Client
 *
 * Creates a Supabase client for use in Server Components, Server Actions,
 * and Route Handlers. Each invocation returns a fresh client bound to
 * the current request's cookies (required for auth session handling).
 *
 * IMPORTANT: Do NOT cache or share the returned client — the `cookies()`
 * call ties it to the specific request lifecycle.
 *
 * @example
 *   import { createClient } from '@/lib/supabase/server';
 *   const supabase = await createClient();
 *   const { data } = await supabase.from('profiles').select('*');
 *
 * @see https://supabase.com/docs/guides/auth/server-side/nextjs
 */

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

import type { Database } from '@/types/database';
import { getSupabaseAdminEnv, getSupabaseClientEnv } from '@/lib/supabase/env';

export async function createClient() {
  const cookieStore = await cookies();

  const { supabaseUrl, supabaseAnonKey } = getSupabaseClientEnv();

  return createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // setAll can fail in Server Components where the response
          // is already streaming. This is safe to ignore — the
          // middleware will refresh the session before the next request.
        }
      },
    },
  });
}

/**
 * Creates a Supabase admin client using the service role key.
 * Bypasses RLS — use ONLY in trusted server-side contexts
 * (cron jobs, webhooks, server actions that need elevated access).
 */
export async function createAdminClient() {
  const { supabaseUrl, supabaseServiceRoleKey } = getSupabaseAdminEnv();

  // Admin client does not need cookie handling — it uses the service role key
  const { createClient: createSupabaseClient } = await import('@supabase/supabase-js');

  return createSupabaseClient<Database>(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
