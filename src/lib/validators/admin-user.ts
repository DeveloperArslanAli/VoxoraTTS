/**
 * Admin User Management Validation Schemas
 *
 * Schemas for PATCH /api/admin/users/[id].
 *
 * Sprint: S5.02 — User Management
 */

import { z } from 'zod';

export const adminUserRoleSchema = z.enum(['user', 'admin']);
export const adminUserStatusSchema = z.enum(['active', 'disabled']);

/**
 * PATCH body schema for admin user updates.
 * Accepts either `status` directly or legacy `is_active` boolean.
 */
export const adminUserUpdateSchema = z
  .object({
    role: adminUserRoleSchema.optional(),
    status: adminUserStatusSchema.optional(),
    is_active: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.role !== undefined || value.status !== undefined || value.is_active !== undefined,
    {
      message: 'At least one field (role, status, or is_active) must be provided.',
    },
  );

/**
 * PATCH body schema for /api/admin/users/[id]/tokens.
 */
export const adminUserTokenAdjustmentSchema = z.object({
  amount: z
    .number()
    .int('Amount must be an integer.')
    .min(-100_000, 'Amount must be between -100000 and 100000.')
    .max(100_000, 'Amount must be between -100000 and 100000.')
    .refine((value) => value !== 0, 'Amount must be non-zero.'),
  reason: z
    .string()
    .trim()
    .min(3, 'Reason must be at least 3 characters.')
    .max(200, 'Reason must be at most 200 characters.')
    .optional(),
  idempotency_key: z
    .string()
    .trim()
    .min(8, 'Idempotency key must be at least 8 characters.')
    .max(128, 'Idempotency key must be at most 128 characters.')
    .optional(),
});

export type AdminUserUpdateInput = z.infer<typeof adminUserUpdateSchema>;
export type AdminUserTokenAdjustmentInput = z.infer<typeof adminUserTokenAdjustmentSchema>;
