/**
 * Shared utility functions
 */

export {
  generateIdempotencyKey,
  hashContent,
  ttsIdempotencyKey,
  refundIdempotencyKey,
  isValidIdempotencyKey,
  type IdempotencyOperation,
} from './idempotency';

export { jsonSuccess, jsonError } from './json-response';

/**
 * Conditionally join class name strings.
 * Filters out falsy values and joins with a space separator.
 */
export function cn(...inputs: (string | undefined | null | false)[]): string {
  return inputs.filter(Boolean).join(' ');
}

/**
 * Format a date for display.
 */
export function formatDate(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

/**
 * Clamp a number between min and max.
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Calculate token cost from character count.
 * Formula: tokens = ceil(characterCount / 4)
 * Reference: 01-MASTER-VISION.md Section 3.2
 */
export function calculateTokens(characterCount: number): number {
  return Math.ceil(characterCount / 4);
}

/**
 * Generate a standardized API error response.
 */
export function createApiError(message: string, code: string, status: number) {
  return {
    error: message,
    code,
    status,
  };
}
