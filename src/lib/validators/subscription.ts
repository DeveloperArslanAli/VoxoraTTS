import { z } from 'zod';

/**
 * Accepts either a concrete plan UUID (preferred) or plan slug.
 * Sprint: S2.01 — Subscription Schema
 */
export const activateSubscriptionSchema = z
  .object({
    planId: z.string().uuid('planId must be a valid UUID').optional(),
    planSlug: z
      .string()
      .trim()
      .min(1, 'planSlug is required')
      .max(30, 'planSlug must be 30 characters or fewer')
      .optional(),
  })
  .refine((data) => !!data.planId || !!data.planSlug, {
    message: 'Either planId or planSlug is required',
    path: ['planId'],
  });

export type ActivateSubscriptionInput = z.infer<typeof activateSubscriptionSchema>;
