/**
 * Business Logic Services
 *
 * Service layer for TTS orchestration, token management, subscriptions, etc.
 *
 * Sprint: S2.02 — Token Engine
 */

export { calculateTokenCost, tokensForText, type TokenEstimate } from './token-service';

export {
  deductTokens,
  refundTokens,
  getTokenBalance,
  withTokenDeduction,
  InsufficientBalanceError,
  type DeductParams,
  type DeductResult,
  type RefundParams,
  type RefundResult,
  type BalanceInfo,
} from './token-deduction';

export {
  ProviderConfigService,
  parseCapabilities,
  type ProviderConfigRow,
  type ProviderConfigInsert,
  type ProviderConfigUpdate,
  type ProviderConfigParsed,
  type RoutingFilter,
} from './provider-config-service';

export {
  ProviderHealthService,
  deriveHealthStatus,
  type ProviderHealthRow,
  type ProviderHealthInsert,
  type ProviderHealthUpdate,
  type HealthStatus,
} from './provider-health-service';

export {
  storeAudio,
  getAudioFile,
  getAudioFileForUser,
  deleteExpiredAudioFiles,
  type StoreAudioParams,
  type StoreAudioResult,
  type AudioFileRow,
} from './audio-storage';

export { getSignedAudioUrl, getSignedAudioUrls, type SignedUrlResult } from './url-signer';

export {
  getStorageUsage,
  assertStorageAvailable,
  StorageBudgetExceededError,
  type StorageUsage,
} from './storage-monitor';

export {
  createJob,
  getJob,
  getJobForUser,
  claimNextPendingJobs,
  markJobProcessing,
  markJobCompleted,
  markJobFailed,
  incrementJobAttempts,
  timeoutStalledJobs,
  type CreateJobParams,
  type JobCompletionResult,
  type TimeoutResult,
  type TtsJob,
  type TtsJobInsert,
  type TtsJobStatus,
} from './job-service';
