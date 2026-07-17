import {
  createIntegrationSeed,
  type IntegrationSeedOverrides,
  type IntegrationSeedState,
} from '@/test/integration/seed';
import { createAuthSuccess, generateTestJwt } from '@/test/integration/helpers';

const DEFAULT_ENV_KEYS = [
  'NODE_ENV',
  'NEXT_PUBLIC_APP_URL',
  'ADMIN_EMAIL_ALLOWLIST',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
] as const;

type EnvSnapshot = Partial<Record<(typeof DEFAULT_ENV_KEYS)[number], string | undefined>>;

export type IntegrationContext = {
  seed: IntegrationSeedState;
  tokens: {
    admin: string;
    member: string;
  };
  auth: {
    admin: ReturnType<typeof createAuthSuccess>;
    member: ReturnType<typeof createAuthSuccess>;
  };
  restoreEnv: () => void;
};

function snapshotEnv(): EnvSnapshot {
  const snapshot: EnvSnapshot = {};

  for (const key of DEFAULT_ENV_KEYS) {
    snapshot[key] = process.env[key];
  }

  return snapshot;
}

function applyIntegrationEnv(seed: IntegrationSeedState) {
  const mutableEnv = process.env as Record<string, string | undefined>;

  mutableEnv.NODE_ENV = 'test';
  mutableEnv.NEXT_PUBLIC_APP_URL = mutableEnv.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
  mutableEnv.ADMIN_EMAIL_ALLOWLIST = [seed.users.admin.email, seed.users.member.email].join(',');
  mutableEnv.SUPABASE_URL = mutableEnv.SUPABASE_URL ?? 'http://localhost:54321';
  mutableEnv.SUPABASE_ANON_KEY = mutableEnv.SUPABASE_ANON_KEY ?? 'test-anon-key';
}

function restoreEnv(snapshot: EnvSnapshot) {
  const mutableEnv = process.env as Record<string, string | undefined>;

  for (const key of DEFAULT_ENV_KEYS) {
    const value = snapshot[key];
    if (value === undefined) {
      delete mutableEnv[key];
      continue;
    }

    mutableEnv[key] = value;
  }
}

export function setupIntegrationContext(
  overrides: IntegrationSeedOverrides = {},
): IntegrationContext {
  const envBefore = snapshotEnv();
  const seed = createIntegrationSeed(overrides);

  applyIntegrationEnv(seed);

  const tokens = {
    admin: generateTestJwt({
      sub: seed.users.admin.id,
      role: seed.users.admin.role,
      email: seed.users.admin.email,
    }),
    member: generateTestJwt({
      sub: seed.users.member.id,
      role: seed.users.member.role,
      email: seed.users.member.email,
    }),
  };

  const auth = {
    admin: createAuthSuccess({
      userId: seed.users.admin.id,
      email: seed.users.admin.email,
      role: seed.users.admin.role,
      displayName: seed.users.admin.displayName,
      status: seed.users.admin.status,
    }),
    member: createAuthSuccess({
      userId: seed.users.member.id,
      email: seed.users.member.email,
      role: seed.users.member.role,
      displayName: seed.users.member.displayName,
      status: seed.users.member.status,
    }),
  };

  return {
    seed,
    tokens,
    auth,
    restoreEnv: () => restoreEnv(envBefore),
  };
}
