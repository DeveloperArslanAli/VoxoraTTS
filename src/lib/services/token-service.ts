/**
 * Token Calculation Service
 *
 * Pure functions for computing token costs from text input.
 * No side-effects — safe to call from any context.
 *
 * Formula: tokens = ceil(text.length / TOKEN_CHARS_PER_TOKEN)
 *
 * @see docs/07-DATABASE-SCHEMA.md — Section 5: Token Functions
 * @see docs/sprints/phase-2-core-tts/S2.02-token-engine.md
 *
 * Sprint: S2.02 — Token Engine
 */

import {
  TOKEN_CHARS_PER_TOKEN,
  TOKEN_MAX_TEXT_LENGTH,
  TOKEN_MIN_TEXT_LENGTH,
} from '@/config/constants';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TokenEstimate {
  /** Number of tokens this operation would cost */
  tokens: number;
  /** Character count of the input text */
  characterCount: number;
  /** Whether the text length is within allowed bounds */
  isValid: boolean;
  /** Human-readable validation message (null when valid) */
  validationError: string | null;
}

// ---------------------------------------------------------------------------
// Text-to-Speech token calculation
// ---------------------------------------------------------------------------

/**
 * Calculate the token cost for a TTS operation given raw text input.
 *
 * Edge-case handling:
 * - Empty / whitespace-only → 0 tokens (invalid)
 * - Text too short → 0 tokens (invalid, below minimum)
 * - Text too long → tokens are computed but flagged invalid
 * - Unicode text → `text.length` gives UTF-16 code-unit count which
 *   matches Supabase `char_length()` for BMP characters.
 */
export function calculateTokenCost(text: string): TokenEstimate {
  // Trim to normalise whitespace-only input
  const trimmed = text.trim();

  if (trimmed.length === 0) {
    return {
      tokens: 0,
      characterCount: 0,
      isValid: false,
      validationError: 'Text must not be empty',
    };
  }

  // Use the raw (untrimmed) length for costing — the user is charged
  // for what they submitted, but validation uses trimmed length.
  const charCount = text.length;

  if (charCount < TOKEN_MIN_TEXT_LENGTH) {
    return {
      tokens: 0,
      characterCount: charCount,
      isValid: false,
      validationError: `Text must be at least ${TOKEN_MIN_TEXT_LENGTH} character(s)`,
    };
  }

  const tokens = Math.ceil(charCount / TOKEN_CHARS_PER_TOKEN);

  if (charCount > TOKEN_MAX_TEXT_LENGTH) {
    return {
      tokens,
      characterCount: charCount,
      isValid: false,
      validationError: `Text must be ${TOKEN_MAX_TEXT_LENGTH.toLocaleString()} characters or fewer (got ${charCount.toLocaleString()})`,
    };
  }

  return {
    tokens,
    characterCount: charCount,
    isValid: true,
    validationError: null,
  };
}

// ---------------------------------------------------------------------------
// Quick helpers (re-exported for lightweight callers)
// ---------------------------------------------------------------------------

/**
 * Shorthand: returns just the token number for a given text string.
 * Returns 0 for empty / whitespace-only input.
 */
export function tokensForText(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) return 0;
  return Math.ceil(text.length / TOKEN_CHARS_PER_TOKEN);
}
