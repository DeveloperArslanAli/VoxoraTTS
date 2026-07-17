/**
 * Supabase Browser Client
 *
 * Creates a singleton Supabase client for use in Client Components.
 * Uses anon key and respects RLS policies. The client persists
 * across re-renders because it is module-scoped.
 *
 * @example
 *   'use client';
 *   import { createClient } from '@/lib/supabase/client';
 *   const supabase = createClient();
 *
 * @see https://supabase.com/docs/guides/auth/server-side/nextjs
 */

import { createBrowserClient } from '@supabase/ssr';

import type { Database } from '@/types/database';
import { getSupabaseClientEnv } from '@/lib/supabase/env';

let client: ReturnType<typeof createBrowserClient<Database>> | null = null;

export function createClient() {
  if (client) return client;

  const { supabaseUrl, supabaseAnonKey } = getSupabaseClientEnv();

  client = createBrowserClient<Database>(supabaseUrl, supabaseAnonKey);
  return client;
}
