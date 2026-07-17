/**
 * Orchestrator Module — Public API
 *
 * @see docs/sprints/phase-2-core-tts/S2.06-tts-orchestrator-core.md
 *
 * Sprint: S2.06 — TTS Orchestrator Core
 */

// Types
export type {
  OrchestrationMode,
  GenerationRequest,
  GenerationResult,
  PlanValidationResult,
  ProviderCandidate,
  ProviderRoutingSnapshotItem,
  ProviderRoutingSnapshot,
} from './types';

// Mode detection
export { detectMode, modeToGenType, modeToCapabilityFilter } from './mode-detector';

// Plan validation
export { validatePlanFeatures } from './plan-validator';

// Provider selection
export {
  selectProvider,
  selectProviderWithFallback,
  weightedRandomSelect,
  buildCandidates,
} from './provider-selector';
export type { ProviderSelection } from './provider-selector';

// Orchestrator
export {
  TTSOrchestrator,
  PlanValidationError,
  NoProviderAvailableError,
  InvalidInputError,
} from './tts-orchestrator';
export type {
  OrchestratorDeps,
  SubscriptionInfo,
  UsageLogEntry,
  FallbackEvent,
} from './tts-orchestrator';
