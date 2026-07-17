/**
 * Primary TTS Provider Configuration
 *
 * Validates and exposes environment variables for the primary (OpenAI TTS)
 * provider. Throws at import-time if required vars are missing so failures
 * surface early during deploy rather than at request-time.
 *
 * Env vars (set in `.env.local` or Vercel dashboard):
 *   TTS_PRIMARY_API_KEY        — Bearer token for the provider API
 *   TTS_PRIMARY_API_URL        — Base URL (default: https://api.openai.com/v1)
 *   TTS_PRIMARY_MODEL_STANDARD — Model slug for standard quality tier
 *   TTS_PRIMARY_MODEL_HIGH     — Model slug for high quality tier
 *   TTS_PRIMARY_DEFAULT_VOICE  — Default voice ID (default: alloy)
 *   TTS_PRIMARY_TIMEOUT_MS     — Request timeout in ms (default: 8000)
 *   TTS_PRIMARY_MAX_RETRIES    — Max retry attempts (default: 2)
 *
 * @see docs/10-PROVIDER-INTEGRATION-GUIDE.md — Section 3 (Provider Config)
 *
 * Sprint: S2.05 — First TTS Provider Integration
 */

import type { QualityTier } from '../types';
import { validateProviderApiUrl } from './endpoint-allowlist';

// ---------------------------------------------------------------------------
// Valid voices (OpenAI TTS)
// ---------------------------------------------------------------------------

/** OpenAI TTS v1 voices — per API docs */
export const OPENAI_VOICES = [
  'alloy',
  'ash',
  'coral',
  'echo',
  'fable',
  'nova',
  'onyx',
  'sage',
  'shimmer',
] as const;

export type OpenAIVoice = (typeof OPENAI_VOICES)[number];

// ---------------------------------------------------------------------------
// Config type
// ---------------------------------------------------------------------------

export interface PrimaryProviderConfig {
  /** Bearer API key */
  apiKey: string;
  /** Base URL for the provider API (no trailing slash) */
  apiUrl: string;
  /** Model identifier for standard quality tier */
  modelStandard: string;
  /** Model identifier for high quality tier */
  modelHigh: string;
  /** Default voice ID used when no voiceId is specified */
  defaultVoice: string;
  /** Request timeout in ms — passed to BaseTTSProvider */
  timeoutMs: number;
  /** Maximum retry attempts — passed to BaseTTSProvider */
  maxRetries: number;
}

// ---------------------------------------------------------------------------
// Loader
// ---------------------------------------------------------------------------

/**
 * Load and validate primary provider configuration from env vars.
 *
 * @throws {Error} When required env vars are missing
 */
export function loadPrimaryConfig(): PrimaryProviderConfig {
  const apiKey = process.env.TTS_PRIMARY_API_KEY ?? '';
  const apiUrl = validateProviderApiUrl(
    process.env.TTS_PRIMARY_API_URL ?? 'https://api.openai.com/v1',
    {
      providerSlug: 'openai-tts',
      defaultHosts: ['api.openai.com'],
    },
  );
  const modelStandard = process.env.TTS_PRIMARY_MODEL_STANDARD ?? 'tts-1';
  const modelHigh = process.env.TTS_PRIMARY_MODEL_HIGH ?? 'tts-1-hd';
  const defaultVoice = process.env.TTS_PRIMARY_DEFAULT_VOICE ?? 'alloy';
  const timeoutMs = Number(process.env.TTS_PRIMARY_TIMEOUT_MS) || 8000;
  const maxRetries = Number(process.env.TTS_PRIMARY_MAX_RETRIES) || 2;

  // apiKey is required in production — warn-only in dev/test
  if (!apiKey && process.env.NODE_ENV === 'production') {
    throw new Error(
      'TTS_PRIMARY_API_KEY is required in production. ' +
        'Set it in the Vercel dashboard or .env.local.',
    );
  }

  return {
    apiKey,
    apiUrl,
    modelStandard,
    modelHigh,
    defaultVoice,
    timeoutMs,
    maxRetries,
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Select the model identifier based on quality tier.
 *
 * Standard plan → `TTS_PRIMARY_MODEL_STANDARD` (e.g. `tts-1`)
 * Premium plan  → `TTS_PRIMARY_MODEL_HIGH`     (e.g. `tts-1-hd`)
 */
export function modelForQuality(config: PrimaryProviderConfig, qualityTier: QualityTier): string {
  return qualityTier === 'high' ? config.modelHigh : config.modelStandard;
}
