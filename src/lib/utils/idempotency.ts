/**
 * Idempotency Key Utilities
 *
 * Generates deterministic keys to prevent double-charging on retries.
 * Format: `{userId}-{operation}-{contentHash}`
 *
 * The key is stored in `credit_transactions.idempotency_key` (UNIQUE).
 * When the DB function receives a duplicate key it returns the original
 * transaction result instead of performing a new deduction.
 *
 * @see docs/sprints/phase-2-core-tts/S2.02-token-engine.md — Section 3.3
 *
 * Sprint: S2.02 — Token Engine
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type IdempotencyOperation = 'tts' | 'clone' | 'refund' | 'reset';

// ---------------------------------------------------------------------------
// Key generation
// ---------------------------------------------------------------------------

/**
 * Build a deterministic idempotency key from structured inputs.
 *
 * @param userId      — Supabase auth user UUID
 * @param operation   — The type of billable operation
 * @param contentHash — A hash (or unique identifier) for the content being processed.
 *                      For TTS this could be a hash of the text; for refunds the
 *                      original reference_id.
 *
 * @returns A string suitable for the `idempotency_key` column (max ~120 chars).
 */
export function generateIdempotencyKey(
  userId: string,
  operation: IdempotencyOperation,
  contentHash: string,
): string {
  return `${userId}-${operation}-${contentHash}`;
}

/**
 * Generate a simple hash string from arbitrary text content.
 * Uses a fast DJB2-style hash. NOT cryptographic — only used to
 * produce a short deterministic fingerprint for idempotency keys.
 */
export function hashContent(content: string): string {
  let hash = 5381;
  for (let i = 0; i < content.length; i++) {
    // hash * 33 + charCode
    hash = ((hash << 5) + hash + content.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

/**
 * Convenience: build a TTS idempotency key from user ID + raw text.
 *
 * Two identical requests (same user, same text) will produce the same
 * key, preventing double-charging even if the client retries.
 */
export function ttsIdempotencyKey(userId: string, text: string): string {
  return generateIdempotencyKey(userId, 'tts', hashContent(text));
}

/**
 * Build a refund idempotency key from user ID + original reference ID.
 * Ensures a refund can only be issued once per reference.
 */
export function refundIdempotencyKey(userId: string, referenceId: string): string {
  return generateIdempotencyKey(userId, 'refund', referenceId);
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/**
 * Validate that a string is a well-formed idempotency key.
 * Shape: `{uuid}-{operation}-{hash}`
 */
export function isValidIdempotencyKey(key: string): boolean {
  if (!key || key.length > 200) return false;
  const parts = key.split('-');
  // UUID (5 segments) + operation (1) + hash (1+) = at least 7 segments
  return parts.length >= 7;
}
