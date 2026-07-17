/**
 * Profile Validation Schemas
 *
 * Zod schemas for validating profile-related API requests.
 * Used on both client (form validation) and server (API route).
 *
 * Sprint: S1.09 — Profile Management
 * @see docs/11-SECURITY-DESIGN.md Section 6 — Input Validation
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Update Profile
// ---------------------------------------------------------------------------

/**
 * Schema for PATCH /api/profile request body.
 *
 * Rules:
 * - display_name: 1–50 chars, trimmed, no HTML tags or control chars
 */
export const updateProfileSchema = z.object({
  display_name: z
    .string()
    .trim()
    .min(1, 'Display name is required.')
    .max(50, 'Display name must be 50 characters or fewer.')
    .regex(/^[^\u0000-\u001F<>]*$/, 'Display name contains invalid characters.'),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

// ---------------------------------------------------------------------------
// Validation helper
// ---------------------------------------------------------------------------

/**
 * Validates data against a Zod schema and returns a result object
 * suitable for both client and server usage.
 */
export function validateProfile(data: unknown) {
  return updateProfileSchema.safeParse(data);
}
