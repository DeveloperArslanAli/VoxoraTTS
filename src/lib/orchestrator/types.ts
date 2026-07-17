/**
 * TTS Orchestrator Types
 *
 * Shared types for the orchestration layer that coordinates mode detection,
 * plan validation, provider selection, token deduction, and usage logging.
 *
 * @see docs/sprints/phase-2-core-tts/S2.06-tts-orchestrator-core.md
 *
 * Sprint: S2.06 — TTS Orchestrator Core
 */

import type { AudioFormat } from '@/lib/providers/types';
import type { ProviderQuality } from '@/types';

// ---------------------------------------------------------------------------
// Orchestration mode
// ---------------------------------------------------------------------------

/**
 * The detected generation mode based on request parameters.
 *
 * TTS-only runtime supports only `standard` mode.
 */
export type OrchestrationMode = 'standard';

// ---------------------------------------------------------------------------
// Generation request / result
// ---------------------------------------------------------------------------

/**
 * Input to `TTSOrchestrator.generate()`.
 *
 * The API route handler builds this from the HTTP body + authenticated user.
 */
export interface GenerationRequest {
  /** Authenticated user UUID */
  userId: string;
  /** Raw text to synthesise */
  text: string;
  /** Desired audio format (default: mp3) */
  format?: AudioFormat;
  /** Legacy field ignored in TTS-only mode */
  voiceProfileId?: string;
  /** Legacy field ignored in TTS-only mode */
  stylePreset?: string;
  /** Legacy field ignored in TTS-only mode */
  styleParams?: {
    pitch?: number;
    speed?: number;
    intensity?: number;
  };
}

/**
 * Output from `TTSOrchestrator.generate()`.
 */
export interface GenerationResult {
  /** Generated audio buffer */
  audio: Buffer;
  /** Audio format that was generated */
  format: AudioFormat;
  /** Estimated audio duration in seconds */
  durationSec: number;
  /** Audio sample rate in Hz */
  sampleRate: number;
  /** Number of tokens consumed */
  tokensConsumed: number;
  /** Slug of the provider that was used */
  providerUsed: string;
  /** End-to-end latency in milliseconds */
  latencyMs: number;
  /** Detected orchestration mode */
  mode: OrchestrationMode;
  /** Slug of the provider that failed (present when a fallback occurred) */
  fallbackFrom?: string;
  /** Reason the primary provider failed (present when a fallback occurred) */
  fallbackReason?: string;
}

// ---------------------------------------------------------------------------
// Runtime provider routing snapshot
// ---------------------------------------------------------------------------

/**
 * Provider routing metadata loaded at request-time from provider_config/provider_health.
 */
export interface ProviderRoutingSnapshotItem {
  enabled: boolean;
  weight: number;
  priority: number;
  qualityTier: ProviderQuality;
  healthy: boolean;
}

/**
 * Request-time provider routing snapshot keyed by provider slug.
 */
export interface ProviderRoutingSnapshot {
  providersBySlug: Record<string, ProviderRoutingSnapshotItem>;
  generatedAt: string;
}

// ---------------------------------------------------------------------------
// Plan validation
// ---------------------------------------------------------------------------

/**
 * Result of checking whether the user's plan allows the requested mode.
 */
export interface PlanValidationResult {
  /** Whether the plan allows the requested mode */
  valid: boolean;
  /** Human-readable reason when `valid` is false */
  reason?: string;
}

// ---------------------------------------------------------------------------
// Provider candidate (for weighted selection)
// ---------------------------------------------------------------------------

/**
 * A provider packaged with routing metadata for the selection algorithm.
 */
export interface ProviderCandidate {
  /** The live provider instance */
  provider: import('@/lib/providers/types').ITTSProvider;
  /** Routing weight (higher = more traffic share) */
  weight: number;
  /** Routing priority (lower number = higher priority) */
  priority: number;
  /** Whether the provider is considered healthy */
  healthy: boolean;
}
