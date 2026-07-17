/**
 * TTS Orchestrator Core
 *
 * Central coordinator that wires together mode detection, plan validation,
 * token deduction, provider selection, speech generation, and usage logging.
 *
 * Pipeline:
 *   1. Detect mode from request params
 *   2. Look up user's active subscription (plan features + quality tier)
 *   3. Validate plan allows the requested mode
 *   4. Calculate token cost
 *   5. Pre-deduct tokens (atomic — auto-refund on failure)
 *   6. Select provider + fallbacks via weighted routing
 *   7. Try primary provider → on fail → try fallbacks in order
 *   8. On success → log usage + fallback event if applicable
 *   9. On all fail → tokens refunded by withTokenDeduction, log failure
 *
 * The circuit breaker manager (S2.10) is optionally injected. When present,
 * each provider call is wrapped through the breaker, and circuit state is
 * checked before attempting a provider.
 *
 * @see docs/02-SYSTEM-ARCHITECTURE.md — Orchestrator layer
 * @see docs/10-PROVIDER-INTEGRATION-GUIDE.md — Routing algorithm
 * @see docs/sprints/phase-2-core-tts/S2.06-tts-orchestrator-core.md
 * @see docs/sprints/phase-2-core-tts/S2.10-second-provider-fallback.md
 *
 * Sprint: S2.06 — TTS Orchestrator Core
 * Updated: S2.10 — Second Provider + Fallback
 * Updated: S3.07 — Style Synthesis Engine
 */

import type {
  TTSRequest,
  TTSResponse,
  AudioFormat,
  QualityTier,
  ITTSProvider,
} from '@/lib/providers/types';
import type { ProviderRegistry } from '@/lib/providers/registry';
import type { CircuitBreakerManager } from '@/lib/providers/circuit-breaker-manager';
import type { TokenEstimate } from '@/lib/services/token-service';
import type { DeductParams, DeductResult } from '@/lib/services/token-deduction';
import type { PlanFeatures } from '@/types/subscription';
import type {
  GenerationRequest,
  GenerationResult,
  ProviderCandidate,
  ProviderRoutingSnapshot,
} from './types';
import { detectMode, modeToGenType, modeToCapabilityFilter } from './mode-detector';
import { validatePlanFeatures } from './plan-validator';
import { selectProviderWithFallback, buildCandidates } from './provider-selector';

// ---------------------------------------------------------------------------
// Error classes
// ---------------------------------------------------------------------------

/**
 * Thrown when the user's plan does not allow the requested feature.
 */
export class PlanValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlanValidationError';
  }
}

/**
 * Thrown when no provider is available for the requested mode.
 */
export class NoProviderAvailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NoProviderAvailableError';
  }
}

/**
 * Thrown when the token cost calculation indicates invalid input.
 */
export class InvalidInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidInputError';
  }
}

// ---------------------------------------------------------------------------
// Dependency contracts (for injection & testing)
// ---------------------------------------------------------------------------

/**
 * Minimal subscription shape the orchestrator needs.
 * Subset of `CurrentSubscription` to keep the interface lean.
 */
export interface SubscriptionInfo {
  id: string;
  provider_quality: string;
  features: PlanFeatures;
  token_balance: number;
}

/**
 * Dependencies injected into the orchestrator.
 *
 * In production these are the real service functions.
 * In tests they are vi.fn() stubs.
 */
export interface OrchestratorDeps {
  /** Return the user's active subscription or null */
  getSubscription: (userId: string) => Promise<SubscriptionInfo | null>;
  /** Calculate token cost from raw text */
  calculateTokenCost: (text: string) => TokenEstimate;
  /** Pre-deduct tokens and run the processing callback */
  withTokenDeduction: <T>(
    params: DeductParams,
    processFn: (deduction: DeductResult) => Promise<T>,
  ) => Promise<T>;
  /** Generate a TTS idempotency key */
  ttsIdempotencyKey: (userId: string, text: string) => string;
  /** Log usage to the database (best-effort) */
  logUsage: (entry: UsageLogEntry) => Promise<void>;
  /** Optional request-time provider routing snapshot from provider_config/provider_health */
  getProviderRoutingSnapshot?: () => Promise<ProviderRoutingSnapshot | null>;
  /** Log a fallback event (best-effort, optional) */
  logFallbackEvent?: (event: FallbackEvent) => Promise<void>;
}

/**
 * Describes a fallback event for audit logging.
 */
export interface FallbackEvent {
  /** Provider slug that failed */
  from: string;
  /** Provider slug that succeeded (or 'none' if all failed) */
  to: string;
  /** Reason the primary failed */
  reason: string;
  /** Timestamp of the event */
  timestamp: Date;
}

/**
 * Data written to `usage_logs` after every generation attempt.
 */
export interface UsageLogEntry {
  user_id: string;
  type: 'tts';
  tokens_consumed: number;
  provider_used: string;
  latency_ms: number;
  status: 'completed' | 'failed';
  input_chars: number;
  output_format: AudioFormat;
  error_message?: string;
}

// ---------------------------------------------------------------------------
// Orchestrator
// ---------------------------------------------------------------------------

export class TTSOrchestrator {
  private readonly registry: ProviderRegistry;
  private readonly deps: OrchestratorDeps;
  private readonly cbManager?: CircuitBreakerManager;

  constructor(
    registry: ProviderRegistry,
    deps: OrchestratorDeps,
    cbManager?: CircuitBreakerManager,
  ) {
    this.registry = registry;
    this.deps = deps;
    this.cbManager = cbManager;
  }

  // =========================================================================
  // Main pipeline
  // =========================================================================

  /**
   * Execute the full TTS generation pipeline.
   *
   * Steps:
   *   1. Detect mode from request params
   *   2. Calculate token cost
   *   3. Look up subscription
   *   4. Validate plan features
   *   5. Determine quality tier
   *   6. Select primary + fallback providers (circuit breaker aware)
   *   7. Build idempotency key
   *   8. Pre-deduct tokens (atomic — auto-refund on failure)
   *   9. Try primary → on fail → try fallbacks in order
   *  10. Log usage + any fallback events
   *
   * @throws {InvalidInputError}       — text fails validation
   * @throws {PlanValidationError}     — plan does not allow the mode
   * @throws {NoProviderAvailableError} — no healthy provider for the mode
   * @throws {InsufficientBalanceError} — not enough tokens (from deduction)
   * @throws {ProviderError}           — all providers failed
   */
  async generate(request: GenerationRequest): Promise<GenerationResult> {
    const startTime = Date.now();

    // 1. Detect mode
    const mode = detectMode(request);
    const genType = modeToGenType(mode);
    const format: AudioFormat = request.format ?? 'mp3';

    // 2. Calculate token cost
    const estimate = this.deps.calculateTokenCost(request.text);
    if (!estimate.isValid) {
      throw new InvalidInputError(estimate.validationError ?? 'Invalid text input');
    }

    const tokenCost = estimate.tokens;

    // 3. Look up subscription
    const subscription = await this.deps.getSubscription(request.userId);
    if (!subscription) {
      throw new PlanValidationError('No active subscription found. Please subscribe to a plan.');
    }

    // 4. Validate plan features
    const validation = validatePlanFeatures(mode, subscription.features);
    if (!validation.valid) {
      throw new PlanValidationError(validation.reason ?? 'Feature not available on your plan.');
    }

    // 5. Determine quality tier from plan
    const qualityTier: QualityTier = subscription.provider_quality === 'high' ? 'high' : 'standard';

    const routingSnapshot = await this.loadRoutingSnapshot();

    // 6. Select provider + fallbacks
    const providers = this.registry.getByCapability(modeToCapabilityFilter(mode));
    const candidates = this.buildCandidatesForRequest(providers, qualityTier, routingSnapshot);
    const selection = selectProviderWithFallback(candidates, mode);

    if (!selection) {
      throw new NoProviderAvailableError(
        'No provider is currently available for the requested mode. Please try again later.',
      );
    }

    // 7. Build the idempotency key
    const idempotencyKey = this.deps.ttsIdempotencyKey(request.userId, request.text);

    // 8. Pre-deduct tokens → generate → auto-refund on failure
    const result = await this.deps.withTokenDeduction(
      {
        userId: request.userId,
        amount: tokenCost,
        referenceId: `tts-${genType}`,
        description: `TTS generation (${mode}, ${format})`,
        idempotencyKey,
      },
      async () => {
        const ttsRequest: TTSRequest = {
          text: request.text,
          format,
          qualityTier,
        };

        // 9. Try primary → fallbacks in order
        const providersToTry: ITTSProvider[] = [selection.primary, ...selection.fallbacks];

        let lastError: Error | null = null;
        let fallbackFrom: string | undefined;

        for (const provider of providersToTry) {
          // Skip if circuit breaker says the provider is open
          if (this.cbManager && !this.cbManager.canExecute(provider.slug)) {
            if (!fallbackFrom) fallbackFrom = provider.slug;
            continue;
          }

          try {
            const response: TTSResponse = await this.callProvider(provider, ttsRequest);

            const latencyMs = Date.now() - startTime;
            const usedFallback = provider.slug !== selection.primary.slug;

            // Log fallback event if we switched providers
            if (usedFallback && fallbackFrom) {
              this.logFallbackSafe({
                from: fallbackFrom,
                to: provider.slug,
                reason: lastError?.message ?? 'circuit_open',
                timestamp: new Date(),
              });
            }

            // Log success (best-effort)
            this.logUsageSafe({
              user_id: request.userId,
              type: genType,
              tokens_consumed: tokenCost,
              provider_used: provider.slug,
              latency_ms: latencyMs,
              status: 'completed',
              input_chars: estimate.characterCount,
              output_format: format,
            });

            return {
              audio: response.audio,
              format: response.format,
              durationSec: response.durationSec,
              sampleRate: response.sampleRate,
              tokensConsumed: tokenCost,
              providerUsed: provider.slug,
              latencyMs,
              mode,
              ...(usedFallback ? { fallbackFrom, fallbackReason: lastError?.message } : {}),
            } satisfies GenerationResult;
          } catch (err) {
            lastError = err instanceof Error ? err : new Error(String(err));
            if (!fallbackFrom) fallbackFrom = provider.slug;

            console.warn(
              `[TTSOrchestrator] Provider "${provider.slug}" failed: ${lastError.message}`,
            );
          }
        }

        // All providers failed — log failure usage entry, then re-throw.
        // The withTokenDeduction wrapper will auto-refund.
        const latencyMs = Date.now() - startTime;
        this.logUsageSafe({
          user_id: request.userId,
          type: genType,
          tokens_consumed: 0,
          provider_used: selection.primary.slug,
          latency_ms: latencyMs,
          status: 'failed',
          input_chars: estimate.characterCount,
          output_format: format,
          error_message: lastError?.message,
        });

        // Log fallback exhaustion event
        if (fallbackFrom) {
          this.logFallbackSafe({
            from: fallbackFrom,
            to: 'none',
            reason: lastError?.message ?? 'all_providers_failed',
            timestamp: new Date(),
          });
        }

        throw lastError ?? new NoProviderAvailableError('All providers failed.');
      },
    );

    return result;
  }

  // =========================================================================
  // Provider call (through circuit breaker when available)
  // =========================================================================

  /**
   * Call a provider, routing through the circuit breaker when the CB manager
   * is present.
   */
  private async callProvider(provider: ITTSProvider, request: TTSRequest): Promise<TTSResponse> {
    if (this.cbManager) {
      return this.cbManager.execute(provider.slug, () => provider.generateSpeech(request));
    }
    return provider.generateSpeech(request);
  }

  // =========================================================================
  // Candidate builder (routing snapshot + CB-aware)
  // =========================================================================

  /**
   * Build candidates with request-time routing metadata and CB health state.
   *
   * Snapshot behavior:
   * - When snapshot is available: provider_config governs enabled/weight/priority,
   *   standard quality only routes to standard providers, and provider_health gates
   *   unhealthy/open-circuit providers.
   * - When snapshot is unavailable: falls back to registry + circuit-breaker only.
   */
  private buildCandidatesForRequest(
    providers: ITTSProvider[],
    qualityTier: QualityTier,
    routingSnapshot: ProviderRoutingSnapshot | null,
  ): ReturnType<typeof buildCandidates> {
    const perProvider = new Map<string, Partial<Omit<ProviderCandidate, 'provider'>>>();
    const providersBySlug = routingSnapshot?.providersBySlug ?? null;
    const hasRoutingConfig = providersBySlug ? Object.keys(providersBySlug).length > 0 : false;

    for (const provider of providers) {
      const cbHealthy = this.cbManager ? this.cbManager.canExecute(provider.slug) : true;

      if (!hasRoutingConfig || !providersBySlug) {
        perProvider.set(provider.slug, { healthy: cbHealthy });
        continue;
      }

      const routingMeta = providersBySlug[provider.slug];
      if (!routingMeta) {
        // Runtime switching is governed by provider_config. Registered but
        // unconfigured providers are excluded when snapshot is present.
        perProvider.set(provider.slug, {
          healthy: false,
          weight: 0,
          priority: 1000,
        });
        continue;
      }

      const qualityAllowed = qualityTier === 'high' || routingMeta.qualityTier === 'standard';
      const enabled = routingMeta.enabled;

      perProvider.set(provider.slug, {
        healthy: cbHealthy && routingMeta.healthy && enabled && qualityAllowed,
        weight: enabled ? routingMeta.weight : 0,
        priority: routingMeta.priority,
      });
    }

    return buildCandidates(providers, perProvider);
  }

  private async loadRoutingSnapshot(): Promise<ProviderRoutingSnapshot | null> {
    if (!this.deps.getProviderRoutingSnapshot) return null;

    try {
      return await this.deps.getProviderRoutingSnapshot();
    } catch (error) {
      console.error(
        '[TTSOrchestrator] Failed to load provider routing snapshot:',
        error instanceof Error ? error.message : error,
      );
      return null;
    }
  }

  // =========================================================================
  // Logging helpers (best-effort — never throw)
  // =========================================================================

  /**
   * Log usage without throwing. Errors are printed to stderr.
   */
  private logUsageSafe(entry: UsageLogEntry): void {
    this.deps.logUsage(entry).catch((err: unknown) => {
      console.error(
        '[TTSOrchestrator] Failed to log usage:',
        err instanceof Error ? err.message : err,
      );
    });
  }

  /**
   * Log a fallback event without throwing.
   */
  private logFallbackSafe(event: FallbackEvent): void {
    if (!this.deps.logFallbackEvent) return;
    this.deps.logFallbackEvent(event).catch((err: unknown) => {
      console.error(
        '[TTSOrchestrator] Failed to log fallback event:',
        err instanceof Error ? err.message : err,
      );
    });
  }
}
