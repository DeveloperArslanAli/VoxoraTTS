export const PLAN_PUBLIC_SELECT_FIELDS =
  'id, name, slug, price_pkr, monthly_tokens, max_voice_profiles, provider_quality, queue_priority, features, is_active';

export const PLAN_ADMIN_SELECT_FIELDS = `${PLAN_PUBLIC_SELECT_FIELDS}, created_at, updated_at`;

export const TTS_HISTORY_SELECT_FIELDS =
  'id, input_text, status, tokens_charged, input_chars, output_format, audio_url, audio_duration_seconds, error_message, created_at, completed_at';

export const CREDIT_TRANSACTION_HISTORY_SELECT_FIELDS =
  'id, type, amount, balance_after, reference_id, description, created_at';

export const CACHE_KEYS = {
  plans: {
    active: 'plans:active:v1',
  },
  monitoring: {
    metrics: (period: string) => `admin:monitoring:metrics:${period}`,
  },
} as const;
