import { z } from 'zod';

import { validateProviderApiUrl } from '@/lib/providers/config/endpoint-allowlist';
import {
  DEFAULT_PROVIDER_RUNTIME_CONFIG,
  providerRuntimeConfigSchema,
} from '@/lib/validations/provider-config';

const PROVIDER_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const DEFAULT_PROVIDER_CAPABILITIES = {
  tts: true,
  voiceCloning: false,
  styleSynthesis: false,
  supportedFormats: ['mp3'] as Array<'mp3' | 'wav'>,
  maxCharacters: 5000,
  estimatedLatencyMs: 1000,
};

function cloneDefaultCapabilities() {
  return {
    tts: DEFAULT_PROVIDER_CAPABILITIES.tts,
    voiceCloning: DEFAULT_PROVIDER_CAPABILITIES.voiceCloning,
    styleSynthesis: DEFAULT_PROVIDER_CAPABILITIES.styleSynthesis,
    supportedFormats: [...DEFAULT_PROVIDER_CAPABILITIES.supportedFormats],
    maxCharacters: DEFAULT_PROVIDER_CAPABILITIES.maxCharacters,
    estimatedLatencyMs: DEFAULT_PROVIDER_CAPABILITIES.estimatedLatencyMs,
  };
}

function cloneDefaultRuntimeConfig() {
  return {
    cost: { ...DEFAULT_PROVIDER_RUNTIME_CONFIG.cost },
    failover: { ...DEFAULT_PROVIDER_RUNTIME_CONFIG.failover },
    circuitBreaker: { ...DEFAULT_PROVIDER_RUNTIME_CONFIG.circuitBreaker },
  };
}

export const providerCapabilitiesSchema = z.object({
  tts: z.boolean(),
  voiceCloning: z.boolean(),
  styleSynthesis: z.boolean(),
  supportedFormats: z.array(z.enum(['mp3', 'wav'])).min(1, 'At least one format is required.'),
  maxCharacters: z
    .number()
    .int('Max characters must be an integer.')
    .min(1, 'Max characters must be at least 1.')
    .max(100_000, 'Max characters is out of range.'),
  estimatedLatencyMs: z
    .number()
    .int('Estimated latency must be an integer.')
    .min(1, 'Estimated latency must be at least 1 ms.')
    .max(120_000, 'Estimated latency is out of range.'),
});

const providerCreateSchemaBase = z
  .object({
    name: z.string().trim().min(1, 'Provider name is required.').max(100, 'Name is too long.'),
    slug: z
      .string()
      .trim()
      .min(1, 'Provider slug is required.')
      .max(50, 'Provider slug is too long.')
      .regex(
        PROVIDER_SLUG_REGEX,
        'Provider slug must use lowercase letters, numbers, and hyphens.',
      ),
    enabled: z.boolean().default(true),
    weight: z
      .number()
      .int('Weight must be an integer.')
      .min(0, 'Weight must be between 0 and 1000.')
      .max(1000, 'Weight must be between 0 and 1000.')
      .default(100),
    priority: z
      .number()
      .int('Priority must be an integer.')
      .min(0, 'Priority must be non-negative.')
      .max(1000, 'Priority is out of range.')
      .default(10),
    quality_tier: z.enum(['standard', 'high']).default('standard'),
    cost_per_token: z
      .number()
      .min(0, 'Cost per token must be non-negative.')
      .max(1000, 'Cost per token is out of range.')
      .default(1),
    api_endpoint: z.string().trim().nullable().optional().default(null),
    timeout_ms: z
      .number()
      .int('Timeout must be an integer.')
      .min(1000, 'Timeout must be between 1000 and 60000 ms.')
      .max(60_000, 'Timeout must be between 1000 and 60000 ms.')
      .default(8000),
    capabilities: providerCapabilitiesSchema.default(cloneDefaultCapabilities()),
    config: providerRuntimeConfigSchema.default(cloneDefaultRuntimeConfig()),
  })
  .superRefine((value, context) => {
    if (value.enabled && value.weight <= 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['weight'],
        message: 'Enabled providers must have a weight greater than 0.',
      });
    }

    if (value.enabled && !value.capabilities.tts) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['capabilities', 'tts'],
        message: 'Enabled providers must support TTS.',
      });
    }
  });

export const providerCreateSchema = providerCreateSchemaBase.transform((value, context) => {
  if (typeof value.api_endpoint !== 'string' || value.api_endpoint.trim().length === 0) {
    return {
      ...value,
      api_endpoint: null,
    };
  }

  try {
    const normalizedEndpoint = validateProviderApiUrl(value.api_endpoint, {
      providerSlug: value.slug,
    });

    return {
      ...value,
      api_endpoint: normalizedEndpoint,
    };
  } catch (error) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['api_endpoint'],
      message: error instanceof Error ? error.message : 'Invalid provider API endpoint.',
    });
    return z.NEVER;
  }
});

export type ProviderCreateInput = z.infer<typeof providerCreateSchema>;
