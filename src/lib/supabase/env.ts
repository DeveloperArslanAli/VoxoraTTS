/**
 * Supabase environment validation helpers.
 *
 * Enforces non-empty, non-placeholder credentials so the app does not
 * accidentally run with dummy values copied from .env.example.
 */

type SupabaseClientEnv = {
  supabaseUrl: string;
  supabaseAnonKey: string;
};

type SupabaseAdminEnv = {
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
};

const PLACEHOLDER_SNIPPETS = [
  'your-project',
  'your-supabase',
  'your-firebase',
  'your-openai',
  'your-elevenlabs',
  'your-cron-secret',
  'replace-me',
  'change-me',
  'example',
  '<',
  '>',
];

function isLikelyPlaceholder(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return true;

  return PLACEHOLDER_SNIPPETS.some((snippet) => normalized.includes(snippet));
}

function requireRealEnv(name: string, rawValue: string | undefined): string {
  const value = rawValue?.trim();

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}.`);
  }

  if (isLikelyPlaceholder(value)) {
    throw new Error(
      `Environment variable ${name} appears to use a placeholder value. ` +
        'Set real Supabase credentials in .env.local.',
    );
  }

  return value;
}

export function getSupabaseClientEnv(): SupabaseClientEnv {
  const supabaseUrl = requireRealEnv(
    'NEXT_PUBLIC_SUPABASE_URL',
    process.env.NEXT_PUBLIC_SUPABASE_URL,
  );
  const supabaseAnonKey = requireRealEnv(
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );

  return {
    supabaseUrl,
    supabaseAnonKey,
  };
}

export function getSupabaseAdminEnv(): SupabaseAdminEnv {
  const supabaseUrl = requireRealEnv(
    'NEXT_PUBLIC_SUPABASE_URL',
    process.env.NEXT_PUBLIC_SUPABASE_URL,
  );
  const supabaseServiceRoleKey = requireRealEnv(
    'SUPABASE_SERVICE_ROLE_KEY',
    process.env.SUPABASE_SERVICE_ROLE_KEY,
  );

  return {
    supabaseUrl,
    supabaseServiceRoleKey,
  };
}
