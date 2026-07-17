/**
 * Application Configuration Constants
 *
 * Central configuration values referenced across the application.
 * Derived from: 01-MASTER-VISION.md, 02-SYSTEM-ARCHITECTURE.md
 */

// ===== Token Economy =====
export const TOKEN_CHARS_PER_TOKEN = 4;
export const TOKEN_MIN_TEXT_LENGTH = 1;
export const TOKEN_MAX_TEXT_LENGTH = 10_000;

// ===== Subscription Plans =====
export const PLANS = {
  basic: {
    name: 'Basic',
    slug: 'basic',
    price_pkr: 2_000,
    monthly_tokens: 10_000,
    max_voice_profiles: 3,
    provider_quality: 'standard' as const,
    queue_priority: 'normal' as const,
  },
  premium: {
    name: 'Premium',
    slug: 'premium',
    price_pkr: 5_600,
    monthly_tokens: 30_000,
    max_voice_profiles: 10,
    provider_quality: 'high' as const,
    queue_priority: 'priority' as const,
  },
} as const;

// ===== Signed URL =====
export const SIGNED_URL_EXPIRY_SECONDS = 3600; // 1 hour

// ===== Retention =====
export const AUDIO_RETENTION_DAYS = 30;
export const TEMP_RETENTION_HOURS = 24;

// ===== Storage Budget =====
/** Supabase Storage bucket name for generated audio */
export const AUDIO_BUCKET = 'audio';
/** Total audio storage budget in bytes (400 MB) */
export const STORAGE_BUDGET_BYTES = 400 * 1024 * 1024;
/** Warn threshold — 80% of budget */
export const STORAGE_WARN_THRESHOLD = 0.8;
/** Block threshold — 95% of budget */
export const STORAGE_BLOCK_THRESHOLD = 0.95;
/** Content-type mapping for audio formats */
export const AUDIO_CONTENT_TYPES: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/x-m4a',
};

// ===== Rate Limits =====
export const RATE_LIMIT_AUTH_PER_MIN = 60;
export const RATE_LIMIT_UNAUTH_PER_MIN = 20;
export const RATE_LIMIT_TTS_PER_MIN = 10;

// ===== Async Job System =====
/** Text length threshold: >= this value triggers async processing */
export const SYNC_CHAR_LIMIT = 500;
/** Maximum jobs to process per cron invocation */
export const JOB_BATCH_SIZE = 5;
/** Maximum retry attempts before marking a job as failed */
export const JOB_MAX_ATTEMPTS = 3;
/** Timeout in ms — jobs processing longer than this are considered stale */
export const JOB_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
/** Priority value for premium users */
export const JOB_PRIORITY_PREMIUM = 10;
/** Priority value for basic users */
export const JOB_PRIORITY_BASIC = 0;
/** Client-side polling interval in ms */
export const JOB_POLL_INTERVAL_MS = 3_000; // 3 seconds

// ===== Circuit Breaker =====
export const CIRCUIT_FAILURE_THRESHOLD = 0.5; // 50% failure rate
export const CIRCUIT_REQUEST_WINDOW = 10;
export const CIRCUIT_TIMEOUT_MS = 8_000; // 8 seconds (within Vercel 10s)
export const CIRCUIT_COOLDOWN_MS = 30_000; // 30 seconds
export const CIRCUIT_HALF_OPEN_REQUESTS = 3;
export const CIRCUIT_RECOVERY_THRESHOLD = 2; // 2/3 success
