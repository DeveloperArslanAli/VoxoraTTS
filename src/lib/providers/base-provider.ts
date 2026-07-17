/**
 * Base TTS Provider — Abstract Foundation
 *
 * Provides common infrastructure that concrete providers inherit:
 * - Request timeout with configurable limit
 * - Retry mechanism with exponential backoff
 * - Error normalization into ProviderError
 * - Request/response logging hooks
 *
 * @see docs/10-PROVIDER-INTEGRATION-GUIDE.md — Section 5 & 6
 *
 * Sprint: S2.04 — Provider Interface Contract
 */

import type {
  ITTSProvider,
  TTSRequest,
  TTSResponse,
  CloneRequest,
  CloneResponse,
  StyleRequest,
  HealthCheckResult,
  ProviderCapabilities,
  CostEstimateRequest,
  CostEstimate,
} from './types';
import { ProviderError } from './types';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Default values matching Doc 10 circuit-breaker config */
export const BASE_PROVIDER_DEFAULTS = {
  /** Default request timeout (ms) — per Doc 10 §5.2 */
  TIMEOUT_MS: 8000,
  /** Maximum retry attempts for retryable errors */
  MAX_RETRIES: 2,
  /** Base delay for exponential backoff (ms) */
  RETRY_BASE_DELAY_MS: 500,
  /** Maximum backoff delay cap (ms) */
  RETRY_MAX_DELAY_MS: 4000,
} as const;

// ---------------------------------------------------------------------------
// Base Provider
// ---------------------------------------------------------------------------

/**
 * Abstract base class for all TTS providers.
 *
 * Concrete providers extend this and implement the `_doXxx` template methods.
 * The base class wraps every call with timeout + retry + error normalization.
 *
 * @example
 *   class ElevenLabsProvider extends BaseTTSProvider {
 *     readonly slug = 'elevenlabs';
 *     readonly name = 'ElevenLabs';
 *     readonly capabilities = { ... };
 *     protected async _doGenerateSpeech(req: TTSRequest) { ... }
 *   }
 */
export abstract class BaseTTSProvider implements ITTSProvider {
  // ---- Identity (concrete classes MUST set these) ----
  abstract readonly slug: string;
  abstract readonly name: string;
  abstract readonly capabilities: ProviderCapabilities;

  // ---- Configurable limits ----
  protected readonly timeoutMs: number;
  protected readonly maxRetries: number;
  protected readonly retryBaseDelayMs: number;
  protected readonly retryMaxDelayMs: number;

  constructor(options?: {
    timeoutMs?: number;
    maxRetries?: number;
    retryBaseDelayMs?: number;
    retryMaxDelayMs?: number;
  }) {
    this.timeoutMs = options?.timeoutMs ?? BASE_PROVIDER_DEFAULTS.TIMEOUT_MS;
    this.maxRetries = options?.maxRetries ?? BASE_PROVIDER_DEFAULTS.MAX_RETRIES;
    this.retryBaseDelayMs = options?.retryBaseDelayMs ?? BASE_PROVIDER_DEFAULTS.RETRY_BASE_DELAY_MS;
    this.retryMaxDelayMs = options?.retryMaxDelayMs ?? BASE_PROVIDER_DEFAULTS.RETRY_MAX_DELAY_MS;
  }

  // ===========================================================================
  // Public API — wraps template methods with infrastructure
  // ===========================================================================

  async generateSpeech(request: TTSRequest): Promise<TTSResponse> {
    return this.executeWithRetry(
      () => this.executeWithTimeout(() => this._doGenerateSpeech(request)),
      'generateSpeech',
    );
  }

  async cloneVoice(request: CloneRequest): Promise<CloneResponse> {
    if (!this.capabilities.voiceCloning) {
      throw new ProviderError(
        `${this.name} does not support voice cloning`,
        this.slug,
        'UNSUPPORTED_FEATURE',
        undefined,
        false,
      );
    }
    return this.executeWithRetry(
      () => this.executeWithTimeout(() => this._doCloneVoice(request)),
      'cloneVoice',
    );
  }

  async generateWithStyle(request: StyleRequest): Promise<TTSResponse> {
    if (!this.capabilities.styleSynthesis) {
      throw new ProviderError(
        `${this.name} does not support style synthesis`,
        this.slug,
        'UNSUPPORTED_FEATURE',
        undefined,
        false,
      );
    }
    return this.executeWithRetry(
      () => this.executeWithTimeout(() => this._doGenerateWithStyle(request)),
      'generateWithStyle',
    );
  }

  async healthCheck(): Promise<HealthCheckResult> {
    // Health checks should NOT retry — single attempt with timeout
    return this.executeWithTimeout(() => this._doHealthCheck());
  }

  async estimateCost(request: CostEstimateRequest): Promise<CostEstimate> {
    return this._doEstimateCost(request);
  }

  async deleteClonedVoice(providerVoiceId: string): Promise<void> {
    return this._doDeleteClonedVoice(providerVoiceId);
  }

  // ===========================================================================
  // Template methods — concrete providers override these
  // ===========================================================================

  /**
   * Provider-specific speech generation logic.
   * Must return a TTSResponse or throw a ProviderError.
   */
  protected abstract _doGenerateSpeech(request: TTSRequest): Promise<TTSResponse>;

  /**
   * Provider-specific voice cloning logic.
   * Default throws UNSUPPORTED_FEATURE — override if supported.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected async _doCloneVoice(request: CloneRequest): Promise<CloneResponse> {
    throw new ProviderError(
      `${this.name} does not implement voice cloning`,
      this.slug,
      'UNSUPPORTED_FEATURE',
      undefined,
      false,
    );
  }

  /**
   * Provider-specific style synthesis logic.
   * Default throws UNSUPPORTED_FEATURE — override if supported.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected async _doGenerateWithStyle(request: StyleRequest): Promise<TTSResponse> {
    throw new ProviderError(
      `${this.name} does not implement style synthesis`,
      this.slug,
      'UNSUPPORTED_FEATURE',
      undefined,
      false,
    );
  }

  /**
   * Provider-specific health check logic.
   * Default returns healthy — override for real checks.
   */
  protected async _doHealthCheck(): Promise<HealthCheckResult> {
    return { healthy: true, latencyMs: 0, message: 'Default health check' };
  }

  /**
   * Provider-specific cost estimation logic.
   * Default computes a simple character-based estimate.
   */
  protected async _doEstimateCost(request: CostEstimateRequest): Promise<CostEstimate> {
    // Default: 1 token per 100 characters, 1.5x for high quality
    const qualityMultiplier = request.qualityTier === 'high' ? 1.5 : 1.0;
    const baseCost = Math.ceil(request.characterCount / 100);
    const cloningCost = request.useCloning ? Math.ceil(baseCost * 0.5) : 0;
    const styleCost = request.useStyle ? Math.ceil(baseCost * 0.3) : 0;
    const total = Math.ceil((baseCost + cloningCost + styleCost) * qualityMultiplier);

    return {
      estimatedTokens: total,
      breakdown: {
        base: baseCost,
        cloning: cloningCost,
        style: styleCost,
        qualityMultiplier,
        total,
      },
    };
  }

  /**
   * Provider-specific cloned voice deletion logic.
   * Default is a no-op — override to clean up on the provider's backend.
   */
  protected async _doDeleteClonedVoice(_providerVoiceId: string): Promise<void> {
    // No-op by default — providers override if they manage remote voice state
  }

  // ===========================================================================
  // Infrastructure helpers
  // ===========================================================================

  /**
   * Wraps a provider call with a timeout.
   * Rejects with a TIMEOUT ProviderError when exceeded.
   */
  protected async executeWithTimeout<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(
          new ProviderError(
            `Request to ${this.name} timed out after ${this.timeoutMs}ms`,
            this.slug,
            'TIMEOUT',
            undefined,
            true, // timeouts are retryable
          ),
        );
      }, this.timeoutMs);

      fn()
        .then((result) => {
          clearTimeout(timer);
          resolve(result);
        })
        .catch((error) => {
          clearTimeout(timer);
          reject(this.normaliseError(error));
        });
    });
  }

  /**
   * Retries a function up to `maxRetries` times with exponential backoff.
   * Only retries errors where `retryable === true`.
   */
  protected async executeWithRetry<T>(fn: () => Promise<T>, operation: string): Promise<T> {
    let lastError: ProviderError | undefined;

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = this.normaliseError(error);

        // Don't retry non-retryable errors
        if (!lastError.retryable) {
          throw lastError;
        }

        // Don't retry after last attempt
        if (attempt === this.maxRetries) {
          break;
        }

        // Exponential backoff with jitter
        const delay = Math.min(
          this.retryBaseDelayMs * Math.pow(2, attempt) + Math.random() * this.retryBaseDelayMs,
          this.retryMaxDelayMs,
        );

        this.onRetry(operation, attempt + 1, delay, lastError);
        await this.sleep(delay);
      }
    }

    // All retries exhausted
    throw lastError!;
  }

  /**
   * Normalises any error into a ProviderError.
   * Ensures the orchestrator always receives a typed, structured error.
   */
  protected normaliseError(error: unknown): ProviderError {
    if (error instanceof ProviderError) {
      return error;
    }

    if (error instanceof Error) {
      return new ProviderError(error.message, this.slug, 'INTERNAL_ERROR', undefined, false, error);
    }

    return new ProviderError(String(error), this.slug, 'INTERNAL_ERROR', undefined, false);
  }

  // ===========================================================================
  // Hooks — subclasses can override for logging / metrics
  // ===========================================================================

  /**
   * Called before a retry attempt. Override for logging.
   */
  protected onRetry(
    _operation: string,
    _attempt: number,
    _delayMs: number,
    _error: ProviderError,
  ): void {
    // Override in subclass for logging / metrics
  }

  // ===========================================================================
  // Utilities
  // ===========================================================================

  /** Promise-based sleep */
  protected sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
