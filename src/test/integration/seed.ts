/**
 * Sprint S6.02 integration seed fixtures.
 *
 * These fixtures provide deterministic baseline entities for integration
 * suites without relying on external state.
 */

export type IntegrationRole = 'admin' | 'user';

export type IntegrationSeedUser = {
  id: string;
  email: string;
  role: IntegrationRole;
  displayName: string;
  status: 'active' | 'disabled';
};

export type IntegrationSeedPlan = {
  id: string;
  name: string;
  slug: 'basic' | 'premium';
  monthlyTokens: number;
  maxVoiceProfiles: number;
  providerQuality: 'standard' | 'high';
};

export type IntegrationSeedProvider = {
  id: string;
  name: string;
  slug: string;
  enabled: boolean;
  priority: number;
  weight: number;
};

export type IntegrationSeedState = {
  users: {
    admin: IntegrationSeedUser;
    member: IntegrationSeedUser;
  };
  plans: {
    basic: IntegrationSeedPlan;
    premium: IntegrationSeedPlan;
  };
  providers: IntegrationSeedProvider[];
};

export type IntegrationSeedOverrides = {
  users?: Partial<{
    admin: Partial<IntegrationSeedUser>;
    member: Partial<IntegrationSeedUser>;
  }>;
  plans?: Partial<{
    basic: Partial<IntegrationSeedPlan>;
    premium: Partial<IntegrationSeedPlan>;
  }>;
  providers?: IntegrationSeedProvider[];
};

const DEFAULT_SEED: IntegrationSeedState = {
  users: {
    admin: {
      id: '00000000-0000-4000-8000-000000000901',
      email: 'admin.integration@voxora.dev',
      role: 'admin',
      displayName: 'Integration Admin',
      status: 'active',
    },
    member: {
      id: '00000000-0000-4000-8000-000000000902',
      email: 'user.integration@voxora.dev',
      role: 'user',
      displayName: 'Integration User',
      status: 'active',
    },
  },
  plans: {
    basic: {
      id: '00000000-0000-4000-8000-000000000101',
      name: 'Basic',
      slug: 'basic',
      monthlyTokens: 10000,
      maxVoiceProfiles: 3,
      providerQuality: 'standard',
    },
    premium: {
      id: '00000000-0000-4000-8000-000000000102',
      name: 'Premium',
      slug: 'premium',
      monthlyTokens: 50000,
      maxVoiceProfiles: 10,
      providerQuality: 'high',
    },
  },
  providers: [
    {
      id: '00000000-0000-4000-8000-000000000201',
      name: 'Primary Provider',
      slug: 'primary-provider',
      enabled: true,
      priority: 1,
      weight: 70,
    },
    {
      id: '00000000-0000-4000-8000-000000000202',
      name: 'Backup Provider',
      slug: 'backup-provider',
      enabled: true,
      priority: 10,
      weight: 30,
    },
  ],
};

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createIntegrationSeed(
  overrides: IntegrationSeedOverrides = {},
): IntegrationSeedState {
  const seed = deepClone(DEFAULT_SEED);

  if (overrides.users?.admin) {
    seed.users.admin = {
      ...seed.users.admin,
      ...overrides.users.admin,
    };
  }

  if (overrides.users?.member) {
    seed.users.member = {
      ...seed.users.member,
      ...overrides.users.member,
    };
  }

  if (overrides.plans?.basic) {
    seed.plans.basic = {
      ...seed.plans.basic,
      ...overrides.plans.basic,
    };
  }

  if (overrides.plans?.premium) {
    seed.plans.premium = {
      ...seed.plans.premium,
      ...overrides.plans.premium,
    };
  }

  if (overrides.providers) {
    seed.providers = deepClone(overrides.providers);
  }

  return seed;
}
