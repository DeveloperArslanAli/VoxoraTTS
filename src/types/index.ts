/**
 * Global TypeScript type definitions for Voxora.
 *
 * Mirrors the database schema from 07-DATABASE-SCHEMA.md.
 * Types will be expanded as features are implemented.
 */

// ===== Enums =====

export type UserRole = 'user' | 'admin';

export type AccountStatus = 'active' | 'disabled';

export type SubscriptionStatus = 'active' | 'expired' | 'cancelled';

export type JobStatus = 'pending' | 'processing' | 'completed' | 'failed';

export type AudioFormat = 'mp3' | 'wav';

export type TTSMode = 'normal' | 'clone' | 'style';

export type CircuitState = 'closed' | 'open' | 'half_open';

export type ProviderQuality = 'standard' | 'high';

export type QueuePriority = 'normal' | 'priority';

// ===== Core Entities =====

export interface Profile {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  role: UserRole;
  status: AccountStatus;
  created_at: string;
  updated_at: string;
}

export interface Plan {
  id: string;
  name: string;
  slug: string;
  price_pkr: number;
  monthly_tokens: number;
  max_voice_profiles: number;
  provider_quality: ProviderQuality;
  queue_priority: QueuePriority;
  features: Record<string, boolean>;
  created_at: string;
}

export interface Subscription {
  id: string;
  user_id: string;
  plan_id: string;
  token_balance: number;
  tokens_used: number;
  billing_cycle_day: number;
  status: SubscriptionStatus;
  started_at: string;
  expires_at: string;
}

export interface UsageLog {
  id: string;
  user_id: string;
  type: TTSMode;
  tokens_consumed: number;
  provider_used: string;
  latency_ms: number;
  status: JobStatus;
  input_chars: number;
  output_format: AudioFormat;
  metadata: Record<string, unknown>;
  created_at: string;
}

export type VoiceModelType = 'cloned' | 'system' | 'imported';

export type VoiceStatus = 'pending' | 'processing' | 'ready' | 'failed';

export interface VoiceProfile {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  model_type: VoiceModelType;
  status: VoiceStatus;
  sample_storage_path: string | null;
  sample_duration_seconds: number | null;
  embedding_data: Record<string, unknown> | null;
  provider_voice_id: string | null;
  provider_id: string | null;
  is_favorite: boolean;
  usage_count: number;
  last_used_at: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface AudioFile {
  id: string;
  user_id: string;
  usage_log_id: string;
  storage_path: string;
  signed_url: string;
  format: AudioFormat;
  duration_sec: number;
  file_size_bytes: number;
  expires_at: string;
  created_at: string;
}

export interface ProviderCapabilitiesJson {
  tts: boolean;
  voiceCloning: boolean;
  styleSynthesis: boolean;
  supportedFormats: AudioFormat[];
  maxCharacters: number;
  estimatedLatencyMs: number;
}

export interface ProviderConfig {
  id: string;
  name: string;
  slug: string;
  enabled: boolean;
  weight: number;
  priority: number;
  quality_tier: ProviderQuality;
  cost_per_token: number;
  api_endpoint: string | null;
  capabilities: ProviderCapabilitiesJson;
  timeout_ms: number;
  created_at: string;
  updated_at: string;
}

export type HealthStatus = 'healthy' | 'degraded' | 'unhealthy' | 'offline';

export interface ProviderHealth {
  id: string;
  provider_id: string;
  status: HealthStatus;
  latency_ms: number | null;
  success_rate: number | null;
  failure_count: number;
  circuit_state: CircuitState;
  last_checked_at: string | null;
  last_failure_at: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

// ===== API Response Types =====

export interface ApiError {
  error: string;
  code: string;
  status: number;
}

export interface ApiSuccess<T> {
  data: T;
  status: number;
}
