import { z } from 'zod';

import type { Database, Json } from '@/types/database';

export interface ProviderCostConfig {
  maxPerRequest: number;
  dailyCap: number;
  alertThreshold: number;
}

export interface ProviderFailoverConfig {
  maxConsecutiveFailures: number;
  cooldownSeconds: number;
  autoRecovery: boolean;
}

export interface ProviderCircuitBreakerConfig {
  failureThreshold: number;
  cooldownPeriodMs: number;
  halfOpenMaxAttempts: number;
  monitorWindow: number;
}

export interface ProviderRuntimeConfig {
  cost: ProviderCostConfig;
  failover: ProviderFailoverConfig;
  circuitBreaker: ProviderCircuitBreakerConfig;
}

export const DEFAULT_PROVIDER_RUNTIME_CONFIG: ProviderRuntimeConfig = {
  cost: {
    maxPerRequest: 0.05,
    dailyCap: 10,
    alertThreshold: 0.8,
  },
  failover: {
    maxConsecutiveFailures: 5,
    cooldownSeconds: 30,
    autoRecovery: true,
  },
  circuitBreaker: {
    failureThreshold: 5,
    cooldownPeriodMs: 30_000,
    halfOpenMaxAttempts: 2,
    monitorWindow: 60_000,
  },
};

export const providerCostConfigSchema = z.object({
  maxPerRequest: z.number().min(0, 'Max cost per request must be non-negative.'),
  dailyCap: z.number().min(0, 'Daily cap must be non-negative.'),
  alertThreshold: z
    .number()
    .min(0, 'Alert threshold must be at least 0.')
    .max(1, 'Alert threshold must be between 0 and 1.'),
});

export const providerFailoverConfigSchema = z.object({
  maxConsecutiveFailures: z
    .number()
    .int('Max consecutive failures must be an integer.')
    .min(1, 'Max consecutive failures must be at least 1.')
    .max(20, 'Max consecutive failures must not exceed 20.'),
  cooldownSeconds: z
    .number()
    .int('Cooldown must be an integer.')
    .min(10, 'Cooldown must be between 10 and 300 seconds.')
    .max(300, 'Cooldown must be between 10 and 300 seconds.'),
  autoRecovery: z.boolean(),
});

export const providerCircuitBreakerConfigSchema = z.object({
  failureThreshold: z
    .number()
    .int('Failure threshold must be an integer.')
    .min(1, 'Failure threshold must be between 1 and 20.')
    .max(20, 'Failure threshold must be between 1 and 20.'),
  cooldownPeriodMs: z
    .number()
    .int('Cooldown period must be an integer.')
    .min(10_000, 'Cooldown period must be between 10 and 300 seconds.')
    .max(300_000, 'Cooldown period must be between 10 and 300 seconds.'),
  halfOpenMaxAttempts: z
    .number()
    .int('Half-open attempts must be an integer.')
    .min(1, 'Half-open attempts must be between 1 and 5.')
    .max(5, 'Half-open attempts must be between 1 and 5.'),
  monitorWindow: z
    .number()
    .int('Monitor window must be an integer.')
    .min(30_000, 'Monitor window must be between 30 and 600 seconds.')
    .max(600_000, 'Monitor window must be between 30 and 600 seconds.'),
});

export const providerRuntimeConfigSchema = z.object({
  cost: providerCostConfigSchema,
  failover: providerFailoverConfigSchema,
  circuitBreaker: providerCircuitBreakerConfigSchema
    .optional()
    .default(DEFAULT_PROVIDER_RUNTIME_CONFIG.circuitBreaker),
});

export const providerConfigUpdateItemSchema = z.object({
  id: z.string().uuid('Provider id must be a valid UUID.'),
  enabled: z.boolean(),
  weight: z
    .number()
    .int('Weight must be an integer.')
    .min(0, 'Weight must be between 0 and 100.')
    .max(100, 'Weight must be between 0 and 100.'),
  priority: z
    .number()
    .int('Priority must be an integer.')
    .min(0, 'Priority must be non-negative.')
    .max(1000, 'Priority is out of range.'),
  config: providerRuntimeConfigSchema,
});

export const providerConfigBatchUpdateSchema = z
  .object({
    providers: z.array(providerConfigUpdateItemSchema).min(1, 'At least one provider is required.'),
  })
  .superRefine((value, context) => {
    const enabledProviders = value.providers.filter((provider) => provider.enabled);

    if (enabledProviders.length === 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'At least one provider must remain enabled.',
        path: ['providers'],
      });
      return;
    }

    const enabledWeightSum = enabledProviders.reduce((sum, provider) => sum + provider.weight, 0);

    if (enabledWeightSum <= 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Enabled providers must have a combined weight greater than 0.',
        path: ['providers'],
      });
    }
  });

export type ProviderConfigBatchUpdateInput = z.infer<typeof providerConfigBatchUpdateSchema>;
export type ProviderConfigUpdateItemInput = z.infer<typeof providerConfigUpdateItemSchema>;

export function parseProviderRuntimeConfig(raw: Json | null | undefined): ProviderRuntimeConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_PROVIDER_RUNTIME_CONFIG };
  }

  const candidate = providerRuntimeConfigSchema.safeParse(raw);
  if (candidate.success) {
    return candidate.data;
  }

  const record = raw as Record<string, unknown>;

  const costRecord =
    record.cost && typeof record.cost === 'object' && !Array.isArray(record.cost)
      ? (record.cost as Record<string, unknown>)
      : {};

  const failoverRecord =
    record.failover && typeof record.failover === 'object' && !Array.isArray(record.failover)
      ? (record.failover as Record<string, unknown>)
      : {};

  const circuitBreakerRecord =
    record.circuitBreaker &&
    typeof record.circuitBreaker === 'object' &&
    !Array.isArray(record.circuitBreaker)
      ? (record.circuitBreaker as Record<string, unknown>)
      : {};

  return {
    cost: {
      maxPerRequest:
        typeof costRecord.maxPerRequest === 'number'
          ? Math.max(0, costRecord.maxPerRequest)
          : DEFAULT_PROVIDER_RUNTIME_CONFIG.cost.maxPerRequest,
      dailyCap:
        typeof costRecord.dailyCap === 'number'
          ? Math.max(0, costRecord.dailyCap)
          : DEFAULT_PROVIDER_RUNTIME_CONFIG.cost.dailyCap,
      alertThreshold:
        typeof costRecord.alertThreshold === 'number'
          ? Math.min(1, Math.max(0, costRecord.alertThreshold))
          : DEFAULT_PROVIDER_RUNTIME_CONFIG.cost.alertThreshold,
    },
    failover: {
      maxConsecutiveFailures:
        typeof failoverRecord.maxConsecutiveFailures === 'number'
          ? Math.min(20, Math.max(1, Math.floor(failoverRecord.maxConsecutiveFailures)))
          : DEFAULT_PROVIDER_RUNTIME_CONFIG.failover.maxConsecutiveFailures,
      cooldownSeconds:
        typeof failoverRecord.cooldownSeconds === 'number'
          ? Math.min(300, Math.max(10, Math.floor(failoverRecord.cooldownSeconds)))
          : DEFAULT_PROVIDER_RUNTIME_CONFIG.failover.cooldownSeconds,
      autoRecovery:
        typeof failoverRecord.autoRecovery === 'boolean'
          ? failoverRecord.autoRecovery
          : DEFAULT_PROVIDER_RUNTIME_CONFIG.failover.autoRecovery,
    },
    circuitBreaker: {
      failureThreshold:
        typeof circuitBreakerRecord.failureThreshold === 'number'
          ? Math.min(20, Math.max(1, Math.floor(circuitBreakerRecord.failureThreshold)))
          : DEFAULT_PROVIDER_RUNTIME_CONFIG.circuitBreaker.failureThreshold,
      cooldownPeriodMs:
        typeof circuitBreakerRecord.cooldownPeriodMs === 'number'
          ? Math.min(300_000, Math.max(10_000, Math.floor(circuitBreakerRecord.cooldownPeriodMs)))
          : DEFAULT_PROVIDER_RUNTIME_CONFIG.circuitBreaker.cooldownPeriodMs,
      halfOpenMaxAttempts:
        typeof circuitBreakerRecord.halfOpenMaxAttempts === 'number'
          ? Math.min(5, Math.max(1, Math.floor(circuitBreakerRecord.halfOpenMaxAttempts)))
          : DEFAULT_PROVIDER_RUNTIME_CONFIG.circuitBreaker.halfOpenMaxAttempts,
      monitorWindow:
        typeof circuitBreakerRecord.monitorWindow === 'number'
          ? Math.min(600_000, Math.max(30_000, Math.floor(circuitBreakerRecord.monitorWindow)))
          : DEFAULT_PROVIDER_RUNTIME_CONFIG.circuitBreaker.monitorWindow,
    },
  };
}

export function normalizeProviderWeights<
  T extends { id: string; enabled: boolean; weight: number },
>(providers: T[]): Map<string, number> {
  const normalized = new Map<string, number>();

  const enabledProviders = providers.filter((provider) => provider.enabled);
  if (enabledProviders.length === 0) {
    for (const provider of providers) {
      normalized.set(provider.id, 0);
    }
    return normalized;
  }

  const totalWeight = enabledProviders.reduce((sum, provider) => sum + provider.weight, 0);

  if (totalWeight <= 0) {
    const firstEnabledId = enabledProviders[0]?.id;
    for (const provider of providers) {
      normalized.set(provider.id, provider.id === firstEnabledId ? 100 : 0);
    }
    return normalized;
  }

  const rows = enabledProviders.map((provider, index) => {
    const raw = (provider.weight / totalWeight) * 100;
    const floor = Math.floor(raw);
    return {
      id: provider.id,
      floor,
      remainder: raw - floor,
      index,
    };
  });

  const baseTotal = rows.reduce((sum, row) => sum + row.floor, 0);
  let remaining = 100 - baseTotal;

  rows.sort((a, b) => {
    if (b.remainder === a.remainder) return a.index - b.index;
    return b.remainder - a.remainder;
  });

  for (const row of rows) {
    const value = row.floor + (remaining > 0 ? 1 : 0);
    normalized.set(row.id, value);
    if (remaining > 0) remaining -= 1;
  }

  for (const provider of providers) {
    if (!provider.enabled) {
      normalized.set(provider.id, 0);
    }
  }

  return normalized;
}

export type ProviderConfigRow = Database['public']['Tables']['provider_config']['Row'];
