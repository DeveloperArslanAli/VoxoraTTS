/**
 * TTS Provider Plugins
 *
 * Each TTS provider implements the standard TTSProvider interface.
 * Provider interface contract defined in S2.04.
 * First provider integration in S2.05.
 */

// ---- Types & Interfaces ----
export type {
  ITTSProvider,
  ProviderCapabilities,
  TTSRequest,
  TTSResponse,
  CloneRequest,
  CloneResponse,
  StyleRequest,
  StyleParams,
  HealthCheckResult,
  CostEstimateRequest,
  CostEstimate,
  AudioFormat,
  QualityTier,
  ProviderErrorCode,
} from './types';
export { ProviderError } from './types';

// ---- Base class ----
export { BaseTTSProvider, BASE_PROVIDER_DEFAULTS } from './base-provider';

// ---- Mock provider ----
export { MockTTSProvider } from './mock-provider';
export type { MockProviderOptions } from './mock-provider';

// ---- Primary provider (OpenAI TTS — S2.05) ----
export { PrimaryTTSProvider } from './primary-provider';

// ---- Primary provider config ----
export { loadPrimaryConfig, modelForQuality, OPENAI_VOICES } from './config/primary-config';
export type { PrimaryProviderConfig, OpenAIVoice } from './config/primary-config';

// ---- Circuit Breaker ----
export {
  CircuitBreaker,
  CircuitOpenError,
  TimeoutError,
  CIRCUIT_BREAKER_DEFAULTS,
} from './circuit-breaker';
export type {
  CircuitBreakerState,
  CircuitBreakerConfig,
  CircuitBreakerSnapshot,
} from './circuit-breaker';

// ---- Backup provider (ElevenLabs — S2.10) ----
export { BackupTTSProvider } from './backup-provider';

// ---- Backup provider config ----
export { loadBackupConfig, backupModelForQuality } from './config/backup-config';
export type { BackupProviderConfig } from './config/backup-config';

// ---- GCP provider (Google Cloud TTS) ----
export { GcpTTSProvider } from './gcp-provider';

// ---- GCP provider config ----
export { loadGcpConfig } from './config/gcp-config';
export type { GcpProviderConfig } from './config/gcp-config';

// ---- Circuit Breaker Manager (S2.10) ----
export { CircuitBreakerManager } from './circuit-breaker-manager';
export type { CircuitBreakerManagerConfig } from './circuit-breaker-manager';

// ---- Health Checker (S2.10) ----
export { ProviderHealthChecker } from './health-checker';
export type { HealthCheckerDeps, HealthCheckEntry, HealthCheckReport } from './health-checker';

// ---- Registry ----
export { ProviderRegistry } from './registry';
export type { CapabilityFilter } from './registry';
export { resolveExtractionProvider } from './resolve-extraction-provider';

// ---- Bootstrap ----
export { bootstrapProviders } from './bootstrap';
