/**
 * TTS Provider Type Definitions
 *
 * Core interface contract that ALL TTS providers must implement.
 * This is the ONLY coupling between the orchestrator and providers.
 *
 * @see docs/10-PROVIDER-INTEGRATION-GUIDE.md — Section 2
 * @see docs/02-SYSTEM-ARCHITECTURE.md — Provider Layer
 *
 * Sprint: S2.04 — Provider Interface Contract
 */

// ---------------------------------------------------------------------------
// Provider Capabilities
// ---------------------------------------------------------------------------

/**
 * Declares what features a provider supports.
 * Used by the routing algorithm to filter eligible providers.
 */
export interface ProviderCapabilities {
  /** Supports standard text-to-speech */
  tts: boolean;
  /** Supports voice cloning from audio samples */
  voiceCloning: boolean;
  /** Supports style synthesis (pitch, speed, intensity) */
  styleSynthesis: boolean;
  /** Audio formats the provider can output */
  supportedFormats: AudioFormat[];
  /** Maximum characters per request */
  maxCharacters: number;
  /** Estimated typical latency in milliseconds */
  estimatedLatencyMs: number;
}

// ---------------------------------------------------------------------------
// Request / Response Types
// ---------------------------------------------------------------------------

/** Supported output audio formats */
export type AudioFormat = 'mp3' | 'wav';

/** Quality tier — maps to plan's provider_quality setting */
export type QualityTier = 'standard' | 'high';

/**
 * Standard TTS generation request.
 * All providers receive this unified shape — they transform it
 * to their own API format internally.
 */
export interface TTSRequest {
  /** Text content to synthesize */
  text: string;
  /** Desired output format */
  format: AudioFormat;
  /** Provider-specific voice ID (for cloned voices) */
  voiceId?: string;
  /** Style preset slug (e.g. 'news-anchor', 'storytelling') */
  stylePreset?: string;
  /** Custom style parameter overrides */
  styleParams?: StyleParams;
  /** Quality tier from the user's plan */
  qualityTier: QualityTier;
}

/**
 * Standardized TTS generation response.
 * Every provider must normalize their output into this shape.
 */
export interface TTSResponse {
  /** Raw audio data */
  audio: Buffer;
  /** Audio format of the output */
  format: AudioFormat;
  /** Duration of the generated audio in seconds */
  durationSec: number;
  /** Sample rate in Hz (e.g. 24000, 44100) */
  sampleRate: number;
  /** Provider-specific metadata (model used, usage stats, etc.) */
  metadata: Record<string, unknown>;
}

/**
 * Voice cloning request — submit an audio sample to create a voice profile.
 */
export interface CloneRequest {
  /** Audio sample for voice cloning */
  sampleAudio: Buffer;
  /** Format of the sample audio */
  sampleFormat: AudioFormat;
  /** Human-readable name for the cloned voice */
  name: string;
}

/**
 * Voice cloning response.
 */
export interface CloneResponse {
  /** Provider's internal reference ID for this cloned voice */
  providerVoiceId: string;
  /** Provider-specific embedding data */
  embeddingData: Record<string, unknown>;
  /** Additional metadata */
  metadata: Record<string, unknown>;
}

/**
 * Style synthesis request — generate speech with style adjustments.
 */
export interface StyleRequest {
  /** Text content to synthesize */
  text: string;
  /** Desired output format */
  format: AudioFormat;
  /** Voice ID to use (required for styled synthesis) */
  voiceId: string;
  /** Quality tier */
  qualityTier: QualityTier;
  /** Style parameters to apply */
  styleParams: StyleParams;
}

/**
 * Adjustable style parameters for synthesis.
 * Providers map these to their own parameter spaces.
 */
export interface StyleParams {
  /** Pitch shift in semitones (-5 to +5) */
  pitch: number;
  /** Speed multiplier (0.5 to 2.0) */
  speed: number;
  /** Emotional intensity (0.0 to 1.0) */
  intensity: number;
}

/**
 * Health check response from a provider.
 */
export interface HealthCheckResult {
  /** Whether the provider is reachable and functional */
  healthy: boolean;
  /** Round-trip latency in milliseconds */
  latencyMs: number;
  /** Optional human-readable status message */
  message?: string;
}

/**
 * Cost estimation request.
 */
export interface CostEstimateRequest {
  /** Number of characters to be synthesized */
  characterCount: number;
  /** Quality tier */
  qualityTier: QualityTier;
  /** Whether voice cloning is involved */
  useCloning: boolean;
  /** Whether style synthesis is involved */
  useStyle: boolean;
}

/**
 * Cost estimation response.
 */
export interface CostEstimate {
  /** Estimated token cost */
  estimatedTokens: number;
  /** Breakdown details */
  breakdown: Record<string, number>;
}

// ---------------------------------------------------------------------------
// Provider Error Types
// ---------------------------------------------------------------------------

/**
 * Typed error thrown by providers.
 * Wraps vendor-specific errors into a consistent shape so the
 * orchestrator can make routing/fallback decisions.
 */
export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly providerSlug: string,
    public readonly code: ProviderErrorCode,
    public readonly statusCode?: number,
    public readonly retryable: boolean = false,
    public readonly cause?: Error,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

/**
 * Standardized error codes for provider failures.
 */
export type ProviderErrorCode =
  | 'AUTHENTICATION_ERROR'
  | 'RATE_LIMITED'
  | 'QUOTA_EXCEEDED'
  | 'INVALID_REQUEST'
  | 'PROVIDER_UNAVAILABLE'
  | 'TIMEOUT'
  | 'UNSUPPORTED_FEATURE'
  | 'INTERNAL_ERROR'
  | 'NETWORK_ERROR';

// ---------------------------------------------------------------------------
// Provider Interface
// ---------------------------------------------------------------------------

/**
 * Core interface that every TTS provider must implement.
 *
 * The orchestrator (S2.06) only interacts with providers through this
 * contract. Real providers (ElevenLabs, OpenAI, etc.) and the mock
 * provider all conform to this shape.
 *
 * @example
 *   class ElevenLabsProvider implements ITTSProvider {
 *     readonly slug = 'elevenlabs';
 *     readonly name = 'ElevenLabs';
 *     readonly capabilities = { tts: true, voiceCloning: true, ... };
 *     async generateSpeech(req) { ... }
 *   }
 */
export interface ITTSProvider {
  /** Unique provider identifier — matches provider_config.slug in DB */
  readonly slug: string;

  /** Human-readable display name */
  readonly name: string;

  /** Declared capabilities for routing decisions */
  readonly capabilities: ProviderCapabilities;

  /**
   * Generate speech from text input.
   * This is the primary method — every provider MUST support this.
   *
   * @throws {ProviderError} On any failure
   */
  generateSpeech(request: TTSRequest): Promise<TTSResponse>;

  /**
   * Clone a voice from an audio sample.
   *
   * @throws {ProviderError} With code UNSUPPORTED_FEATURE if not supported
   */
  cloneVoice(request: CloneRequest): Promise<CloneResponse>;

  /**
   * Generate speech with style parameters applied.
   *
   * @throws {ProviderError} With code UNSUPPORTED_FEATURE if not supported
   */
  generateWithStyle(request: StyleRequest): Promise<TTSResponse>;

  /**
   * Check if the provider's API is reachable and functional.
   * Should be lightweight (no audio generation).
   */
  healthCheck(): Promise<HealthCheckResult>;

  /**
   * Estimate the token cost of a request before executing it.
   * Used by the cost preview component (S2.03).
   */
  estimateCost(request: CostEstimateRequest): Promise<CostEstimate>;

  /**
   * Delete a cloned voice from the provider's backend.
   * Optional — providers that don't manage remote voice state can omit this.
   * Called best-effort when a voice profile is deleted from the platform.
   */
  deleteClonedVoice?(providerVoiceId: string): Promise<void>;
}
