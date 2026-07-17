import { z } from 'zod';

import type { Json } from '@/types/database';

const exportFormatSchema = z.enum(['mp3', 'wav', 'm4a']);

export const planFeatureUpdateSchema = z.object({
  voiceCloning: z.boolean(),
  stylePresets: z.boolean(),
  customStyles: z.boolean(),
  ttsPriorityQueue: z.boolean(),
  priorityQueue: z.boolean(),
  exportFormats: z.array(exportFormatSchema).min(1, 'At least one export format is required.'),
  shareLinks: z.boolean(),
  maxCharactersPerRequest: z
    .number()
    .int('Max characters must be an integer.')
    .min(500, 'Max characters per request must be at least 500.')
    .max(50_000, 'Max characters per request must not exceed 50,000.'),
  concurrentTtsJobs: z
    .number()
    .int('Concurrent jobs must be an integer.')
    .min(1, 'Concurrent jobs must be at least 1.')
    .max(20, 'Concurrent jobs must not exceed 20.'),
  audioRetentionDays: z
    .number()
    .int('Audio retention days must be an integer.')
    .min(1, 'Audio retention must be at least 1 day.')
    .max(365, 'Audio retention must not exceed 365 days.'),
});

export const planConfigUpdateSchema = z.object({
  price_pkr: z.number().int('Price must be an integer.').min(1, 'Price must be positive.'),
  monthly_tokens: z
    .number()
    .int('Monthly tokens must be an integer.')
    .min(1_000, 'Monthly token allotment must be at least 1,000.'),
  max_voice_profiles: z
    .number()
    .int('Voice profile limit must be an integer.')
    .min(1, 'Voice profile limit must be at least 1.')
    .max(1_000, 'Voice profile limit is out of allowed range.'),
  features: planFeatureUpdateSchema,
});

export type PlanConfigUpdateInput = z.infer<typeof planConfigUpdateSchema>;
export type PlanFeatureUpdateInput = z.infer<typeof planFeatureUpdateSchema>;
export type ExportFormat = z.infer<typeof exportFormatSchema>;

export interface NormalizedPlanFeatures {
  tts: boolean;
  clone: boolean;
  style: boolean;
  video: boolean;
  voiceCloning: boolean;
  stylePresets: boolean;
  customStyles: boolean;
  ttsPriorityQueue: boolean;
  priorityQueue: boolean;
  exportFormats: ExportFormat[];
  shareLinks: boolean;
  maxCharactersPerRequest: number;
  concurrentTtsJobs: number;
  audioRetentionDays: number;
}

export interface BasicPremiumComparablePlan {
  slug: string;
  name: string;
  monthly_tokens: number;
  max_voice_profiles: number;
  features: Pick<
    NormalizedPlanFeatures,
    'maxCharactersPerRequest' | 'concurrentTtsJobs' | 'audioRetentionDays'
  >;
}

const DEFAULT_BASIC_FEATURES: NormalizedPlanFeatures = {
  tts: true,
  clone: false,
  style: false,
  video: false,
  voiceCloning: false,
  stylePresets: false,
  customStyles: false,
  ttsPriorityQueue: false,
  priorityQueue: false,
  exportFormats: ['mp3'],
  shareLinks: false,
  maxCharactersPerRequest: 1000,
  concurrentTtsJobs: 1,
  audioRetentionDays: 30,
};

const DEFAULT_PREMIUM_FEATURES: NormalizedPlanFeatures = {
  tts: true,
  clone: true,
  style: true,
  video: true,
  voiceCloning: true,
  stylePresets: true,
  customStyles: false,
  ttsPriorityQueue: true,
  priorityQueue: true,
  exportFormats: ['mp3', 'wav'],
  shareLinks: true,
  maxCharactersPerRequest: 5000,
  concurrentTtsJobs: 3,
  audioRetentionDays: 60,
};

const DEFAULT_GENERIC_FEATURES: NormalizedPlanFeatures = {
  ...DEFAULT_BASIC_FEATURES,
};

function clampInteger(value: unknown, min: number, max: number, fallback: number) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const asInteger = Math.floor(value);
  return Math.max(min, Math.min(max, asInteger));
}

function parseBoolean(value: unknown, fallback: boolean) {
  return typeof value === 'boolean' ? value : fallback;
}

function parseExportFormats(value: unknown, fallback: ExportFormat[]) {
  if (!Array.isArray(value)) return fallback;

  const unique = [...new Set(value)]
    .map((entry) => (typeof entry === 'string' ? entry.toLowerCase() : ''))
    .filter((entry): entry is ExportFormat => exportFormatSchema.safeParse(entry).success);

  return unique.length > 0 ? unique : fallback;
}

function toRecord(value: Json | null | undefined): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function defaultsForSlug(slug: string): NormalizedPlanFeatures {
  if (slug === 'basic') return DEFAULT_BASIC_FEATURES;
  if (slug === 'premium') return DEFAULT_PREMIUM_FEATURES;
  return DEFAULT_GENERIC_FEATURES;
}

export function normalizePlanFeatures(
  raw: Json | null | undefined,
  slug: string,
): NormalizedPlanFeatures {
  const defaults = defaultsForSlug(slug);
  const record = toRecord(raw);

  const voiceCloning = parseBoolean(
    record.voiceCloning,
    parseBoolean(record.clone, defaults.voiceCloning),
  );
  const stylePresets = parseBoolean(
    record.stylePresets,
    parseBoolean(record.style, defaults.stylePresets),
  );

  const priorityQueue = parseBoolean(record.priorityQueue, defaults.priorityQueue);

  return {
    tts: parseBoolean(record.tts, defaults.tts),
    clone: parseBoolean(record.clone, voiceCloning),
    style: parseBoolean(record.style, stylePresets),
    video: parseBoolean(record.video, defaults.video),
    voiceCloning,
    stylePresets,
    customStyles: parseBoolean(record.customStyles, defaults.customStyles),
    ttsPriorityQueue: parseBoolean(record.ttsPriorityQueue, priorityQueue),
    priorityQueue,
    exportFormats: parseExportFormats(record.exportFormats, defaults.exportFormats),
    shareLinks: parseBoolean(record.shareLinks, defaults.shareLinks),
    maxCharactersPerRequest: clampInteger(
      record.maxCharactersPerRequest,
      500,
      50_000,
      defaults.maxCharactersPerRequest,
    ),
    concurrentTtsJobs: clampInteger(record.concurrentTtsJobs, 1, 20, defaults.concurrentTtsJobs),
    audioRetentionDays: clampInteger(
      record.audioRetentionDays,
      1,
      365,
      defaults.audioRetentionDays,
    ),
  };
}

export function buildPersistedPlanFeatures(
  existing: Json | null | undefined,
  update: PlanFeatureUpdateInput,
  slug: string,
): Record<string, Json | undefined> {
  const baseRecord = toRecord(existing);
  const normalized = normalizePlanFeatures(existing, slug);

  const merged: NormalizedPlanFeatures = {
    ...normalized,
    ...update,
    clone: update.voiceCloning,
    style: update.stylePresets,
  };

  return {
    ...baseRecord,
    ...merged,
  };
}

export function validateBasicPremiumInvariants(plans: {
  basic?: BasicPremiumComparablePlan;
  premium?: BasicPremiumComparablePlan;
}) {
  const errors: string[] = [];
  const { basic, premium } = plans;

  if (!basic || !premium) return errors;

  if (basic.monthly_tokens > premium.monthly_tokens) {
    errors.push('Basic monthly tokens must be less than or equal to Premium monthly tokens.');
  }

  if (basic.max_voice_profiles > premium.max_voice_profiles) {
    errors.push(
      'Basic voice profile limit must be less than or equal to Premium voice profile limit.',
    );
  }

  if (basic.features.maxCharactersPerRequest > premium.features.maxCharactersPerRequest) {
    errors.push(
      'Basic max characters per request must be less than or equal to Premium max characters per request.',
    );
  }

  if (basic.features.concurrentTtsJobs > premium.features.concurrentTtsJobs) {
    errors.push(
      'Basic concurrent TTS jobs must be less than or equal to Premium concurrent TTS jobs.',
    );
  }

  if (basic.features.audioRetentionDays > premium.features.audioRetentionDays) {
    errors.push(
      'Basic audio retention days must be less than or equal to Premium audio retention days.',
    );
  }

  return errors;
}

export function formatPlanForInvariantChecks(input: {
  slug: string;
  name: string;
  monthly_tokens: number;
  max_voice_profiles: number;
  features: Json | null | undefined;
}): BasicPremiumComparablePlan {
  const normalizedFeatures = normalizePlanFeatures(input.features, input.slug);

  return {
    slug: input.slug,
    name: input.name,
    monthly_tokens: input.monthly_tokens,
    max_voice_profiles: input.max_voice_profiles,
    features: {
      maxCharactersPerRequest: normalizedFeatures.maxCharactersPerRequest,
      concurrentTtsJobs: normalizedFeatures.concurrentTtsJobs,
      audioRetentionDays: normalizedFeatures.audioRetentionDays,
    },
  };
}
