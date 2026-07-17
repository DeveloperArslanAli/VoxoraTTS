/**
 * Backup TTS Provider Configuration
 *
 * Environment-based configuration for the backup (ElevenLabs-compatible)
 * TTS provider. Mirrors the primary provider config pattern (primary-config.ts).
 *
 * Env vars (set in `.env.local` or Vercel dashboard):
 *   TTS_BACKUP_API_KEY          — Bearer API key for the backup provider
 *   TTS_BACKUP_API_URL          — Base URL (default: https://api.elevenlabs.io/v1)
 *   TTS_BACKUP_MODEL_STANDARD   — Model ID for standard quality tier
 *   TTS_BACKUP_MODEL_HIGH       — Model ID for high quality tier
 *   TTS_BACKUP_DEFAULT_VOICE    — Default voice ID
 *   TTS_BACKUP_TIMEOUT_MS       — Request timeout in ms (default: 10000)
 *   TTS_BACKUP_MAX_RETRIES      — Max retry attempts (default: 2)
 *
 * @see docs/10-PROVIDER-INTEGRATION-GUIDE.md — Section 3 (Provider Config)
 * @see docs/sprints/phase-2-core-tts/S2.10-second-provider-fallback.md
 *
 * Sprint: S2.10 — Second Provider + Fallback
 */

import type { QualityTier } from '../types';
import { validateProviderApiUrl } from './endpoint-allowlist';

// ---------------------------------------------------------------------------
// Config type
// ---------------------------------------------------------------------------

export interface BackupProviderConfig {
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
 * Load and validate backup provider configuration from env vars.
 *
 * @throws {Error} When required env vars are missing in production
 */
export function loadBackupConfig(): BackupProviderConfig {
  const apiKey = process.env.TTS_BACKUP_API_KEY ?? '';
  const apiUrl = validateProviderApiUrl(
    process.env.TTS_BACKUP_API_URL ?? 'https://api.elevenlabs.io/v1',
    {
      providerSlug: 'elevenlabs-tts',
      defaultHosts: ['api.elevenlabs.io'],
    },
  );
  const modelStandard = process.env.TTS_BACKUP_MODEL_STANDARD ?? 'eleven_multilingual_v2';
  const modelHigh = process.env.TTS_BACKUP_MODEL_HIGH ?? 'eleven_turbo_v2_5';
  const defaultVoice = process.env.TTS_BACKUP_DEFAULT_VOICE ?? 'pNInz6obpgDQGcFmaJgB'; // "Adam"
  const timeoutMs = Number(process.env.TTS_BACKUP_TIMEOUT_MS) || 10_000;
  const maxRetries = Number(process.env.TTS_BACKUP_MAX_RETRIES) || 2;

  if (!apiKey && process.env.NODE_ENV === 'production') {
    throw new Error(
      'TTS_BACKUP_API_KEY is required in production. ' +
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
 */
export function backupModelForQuality(
  config: BackupProviderConfig,
  qualityTier: QualityTier,
): string {
  return qualityTier === 'high' ? config.modelHigh : config.modelStandard;
}
