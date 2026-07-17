/**
 * Convenience type helpers for Supabase database tables.
 *
 * Import these instead of reaching into Database['public']['Tables'][...] directly.
 * These types exactly mirror the SQL migrations from S1.04 and forward stubs.
 *
 * @example
 *   import type { Profile, Plan, Subscription } from '@/types/tables';
 */

import type { Database, Json } from './database';

// ---------------------------------------------------------------------------
// Generic helpers
// ---------------------------------------------------------------------------

/** Row type for any public table */
export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row'];

/** Insert type for any public table */
export type InsertTables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Insert'];

/** Update type for any public table */
export type UpdateTables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Update'];

/** Enum literal type */
export type Enums<T extends keyof Database['public']['Enums']> = Database['public']['Enums'][T];

// ---------------------------------------------------------------------------
// S1.04 — Core table row types
// ---------------------------------------------------------------------------

/** profiles table row */
export type Profile = Tables<'profiles'>;
export type ProfileInsert = InsertTables<'profiles'>;
export type ProfileUpdate = UpdateTables<'profiles'>;

/** plans table row */
export type Plan = Tables<'plans'>;
export type PlanInsert = InsertTables<'plans'>;
export type PlanUpdate = UpdateTables<'plans'>;

/** subscriptions table row */
export type Subscription = Tables<'subscriptions'>;
export type SubscriptionInsert = InsertTables<'subscriptions'>;
export type SubscriptionUpdate = UpdateTables<'subscriptions'>;

/** credit_transactions table row */
export type CreditTransaction = Tables<'credit_transactions'>;
export type CreditTransactionInsert = InsertTables<'credit_transactions'>;

/** usage_logs table row */
export type UsageLog = Tables<'usage_logs'>;
export type UsageLogInsert = InsertTables<'usage_logs'>;

// ---------------------------------------------------------------------------
// Forward stubs — created in later sprints
// ---------------------------------------------------------------------------

/** voice_profiles table row (S3.01) */
export type VoiceProfile = Tables<'voice_profiles'>;
export type VoiceProfileInsert = InsertTables<'voice_profiles'>;
export type VoiceProfileUpdate = UpdateTables<'voice_profiles'>;

/** style_presets table row (S3.06) */
export type StylePreset = Tables<'style_presets'>;
export type StylePresetInsert = InsertTables<'style_presets'>;
export type StylePresetUpdate = UpdateTables<'style_presets'>;

/** system_voices table row (S3.10) */
export type SystemVoice = Tables<'system_voices'>;
export type SystemVoiceInsert = InsertTables<'system_voices'>;

/** voice_favorites table row (S3.10) */
export type VoiceFavorite = Tables<'voice_favorites'>;
export type VoiceFavoriteInsert = InsertTables<'voice_favorites'>;

/** audio_files table row (S2.08) */
export type AudioFile = Tables<'audio_files'>;

/** storage_retention_policies table row (S5.09) */
export type StorageRetentionPolicy = Tables<'storage_retention_policies'>;
export type StorageRetentionPolicyInsert = InsertTables<'storage_retention_policies'>;
export type StorageRetentionPolicyUpdate = UpdateTables<'storage_retention_policies'>;

/** monitoring_health_checks table row (S5.10) */
export type MonitoringHealthCheck = Tables<'monitoring_health_checks'>;
export type MonitoringHealthCheckInsert = InsertTables<'monitoring_health_checks'>;

/** monitoring_alert_rules table row (S5.10) */
export type MonitoringAlertRule = Tables<'monitoring_alert_rules'>;
export type MonitoringAlertRuleInsert = InsertTables<'monitoring_alert_rules'>;
export type MonitoringAlertRuleUpdate = UpdateTables<'monitoring_alert_rules'>;

/** monitoring_alerts table row (S5.10) */
export type MonitoringAlert = Tables<'monitoring_alerts'>;
export type MonitoringAlertInsert = InsertTables<'monitoring_alerts'>;
export type MonitoringAlertUpdate = UpdateTables<'monitoring_alerts'>;

/** provider_config table row (S2.04) */
export type ProviderConfig = Tables<'provider_config'>;

/** provider_health table row (S2.04) */
export type ProviderHealth = Tables<'provider_health'>;

// ---------------------------------------------------------------------------
// Enum convenience types
// ---------------------------------------------------------------------------

export type UserRole = Enums<'role_enum'>;
export type AccountStatus = Enums<'status_enum'>;
export type SubStatus = Enums<'sub_status_enum'>;
export type TxnType = Enums<'txn_type_enum'>;
export type VoiceStatus = Enums<'voice_status_enum'>;
export type VoiceModelType = Enums<'voice_model_type'>;
export type GenType = Enums<'gen_type_enum'>;
export type GenStatus = Enums<'gen_status_enum'>;
export type JobStatus = Enums<'job_status_enum'>;
export type HealthStatus = Enums<'health_status_enum'>;
export type CircuitState = Enums<'circuit_enum'>;

// ---------------------------------------------------------------------------
// Function return types
// ---------------------------------------------------------------------------

export type DeductTokensResult =
  Database['public']['Functions']['deduct_tokens']['Returns'][number];

export type RefundTokensResult =
  Database['public']['Functions']['refund_tokens']['Returns'][number];

// ---------------------------------------------------------------------------
// Plan features shape (typed version of the JSONB column)
// ---------------------------------------------------------------------------

export interface PlanFeatures {
  tts: boolean;
  clone: boolean;
  style: boolean;
}

/** Type-safe plan with parsed features */
export type PlanWithFeatures = Omit<Plan, 'features'> & {
  features: PlanFeatures;
};

// Re-export Json for convenience
export type { Json };
