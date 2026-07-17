import { z } from 'zod';

import type { RetentionPolicy, StorageBucket } from '@/types/storage-management';

const storageBucketSchema = z.enum(['audio', 'voices', 'tmp']);
const cleanupScheduleSchema = z.enum(['hourly', 'daily', 'weekly', 'manual']);

export const retentionPolicySchema = z.object({
  bucket: storageBucketSchema,
  max_age_days: z
    .number()
    .int('max_age_days must be an integer.')
    .min(0, 'max_age_days must be at least 0.')
    .max(3650, 'max_age_days must be 3650 days or less.'),
  max_size_mb: z
    .number()
    .int('max_size_mb must be an integer.')
    .min(1, 'max_size_mb must be at least 1 MB.')
    .max(5000, 'max_size_mb must be 5000 MB or less.'),
  auto_cleanup: z.boolean(),
  cleanup_schedule: cleanupScheduleSchema,
  protect_premium: z.boolean(),
});

export const retentionPolicyUpdateSchema = z
  .object({
    policies: z.array(retentionPolicySchema).length(3, 'Exactly 3 bucket policies are required.'),
  })
  .superRefine((value, ctx) => {
    const buckets = value.policies.map((policy) => policy.bucket);
    const uniqueBuckets = new Set(buckets);

    if (uniqueBuckets.size !== buckets.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Each bucket policy must be unique.',
      });
      return;
    }

    const requiredBuckets: StorageBucket[] = ['audio', 'voices', 'tmp'];
    for (const required of requiredBuckets) {
      if (!uniqueBuckets.has(required)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Missing bucket policy for ${required}.`,
        });
      }
    }
  });

export const cleanupPreviewQuerySchema = z.object({
  emergency: z
    .string()
    .optional()
    .transform((value) => value === 'true'),
});

function createDefaultPolicy(
  bucket: StorageBucket,
): Omit<RetentionPolicy, 'updated_by' | 'updated_at'> {
  if (bucket === 'audio') {
    return {
      bucket,
      max_age_days: 30,
      max_size_mb: 400,
      auto_cleanup: true,
      cleanup_schedule: 'daily',
      protect_premium: true,
    };
  }

  if (bucket === 'voices') {
    return {
      bucket,
      max_age_days: 0,
      max_size_mb: 150,
      auto_cleanup: false,
      cleanup_schedule: 'manual',
      protect_premium: false,
    };
  }

  return {
    bucket,
    max_age_days: 1,
    max_size_mb: 100,
    auto_cleanup: true,
    cleanup_schedule: 'hourly',
    protect_premium: false,
  };
}

export function defaultRetentionPolicies() {
  const nowIso = new Date().toISOString();

  return (['audio', 'voices', 'tmp'] as StorageBucket[]).map((bucket) => ({
    ...createDefaultPolicy(bucket),
    updated_by: null,
    updated_at: nowIso,
  }));
}

export function normalizeRetentionPolicy(policy: RetentionPolicy): RetentionPolicy {
  const defaults = createDefaultPolicy(policy.bucket);

  return {
    bucket: policy.bucket,
    max_age_days: Number.isFinite(policy.max_age_days)
      ? Math.min(3650, Math.max(0, Math.trunc(policy.max_age_days)))
      : defaults.max_age_days,
    max_size_mb: Number.isFinite(policy.max_size_mb)
      ? Math.min(5000, Math.max(1, Math.trunc(policy.max_size_mb)))
      : defaults.max_size_mb,
    auto_cleanup: Boolean(policy.auto_cleanup),
    cleanup_schedule: policy.cleanup_schedule,
    protect_premium: Boolean(policy.protect_premium),
    updated_by: policy.updated_by,
    updated_at: policy.updated_at,
  };
}
