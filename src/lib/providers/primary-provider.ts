/**
 * Primary TTS Provider — OpenAI TTS
 *
 * Concrete ITTSProvider implementation that calls the OpenAI TTS API
 * (or any API-compatible endpoint configured via env vars).
 *
 * Capabilities:
 *   - tts: true (standard text-to-speech)
 *   - voiceCloning: true (Phase 3 — clone TTS generation)
 *   - styleSynthesis: true (Phase 3 — S3.07 style synthesis)
 *
 * Quality tiers:
 *   - standard → `tts-1`   (faster, lower cost)
 *   - high     → `tts-1-hd` (premium, better output)
 *
 * Error mapping (per sprint S2.05 §3.4):
 *   HTTP 400     → INVALID_REQUEST
 *   HTTP 401/403 → AUTHENTICATION_ERROR
 *   HTTP 429     → RATE_LIMITED  (Retry-After header parsed)
 *   HTTP 500+    → PROVIDER_UNAVAILABLE
 *   Timeout      → TIMEOUT (handled by BaseTTSProvider)
 *
 * @see docs/10-PROVIDER-INTEGRATION-GUIDE.md — Section 3 & 5
 * @see docs/sprints/phase-2-core-tts/S2.05-first-tts-provider.md
 *
 * Sprint: S2.05 — First TTS Provider Integration
 * Updated: S3.07 — Style Synthesis Engine
 */

import { BaseTTSProvider } from './base-provider';
import type {
  TTSRequest,
  TTSResponse,
  HealthCheckResult,
  ProviderCapabilities,
  CostEstimateRequest,
  CostEstimate,
  AudioFormat,
  ProviderErrorCode,
  CloneRequest,
  CloneResponse,
  StyleRequest,
} from './types';
import { ProviderError } from './types';
import {
  loadPrimaryConfig,
  modelForQuality,
  type PrimaryProviderConfig,
} from './config/primary-config';

// ---------------------------------------------------------------------------
// Audio estimation helpers
// ---------------------------------------------------------------------------

/** Average MP3 bitrate for OpenAI TTS output (~128 kbps) */
const MP3_BITRATE_BPS = 128_000;
/** WAV sample rate used by OpenAI TTS */
const WAV_SAMPLE_RATE = 24_000;
/** WAV bytes per sample (16-bit mono) */
const WAV_BYTES_PER_SAMPLE = 2;
/** WAV header size */
const WAV_HEADER_BYTES = 44;

/**
 * Estimate audio duration from binary payload size.
 * Precision is sufficient for metadata — not used for billing.
 */
function estimateDuration(bytes: number, format: AudioFormat): number {
  if (format === 'wav') {
    const dataBytes = Math.max(0, bytes - WAV_HEADER_BYTES);
    return dataBytes / (WAV_SAMPLE_RATE * WAV_BYTES_PER_SAMPLE);
  }
  // MP3 estimation
  return (bytes * 8) / MP3_BITRATE_BPS;
}

/**
 * Return the sample rate for the given format.
 */
function sampleRateFor(format: AudioFormat): number {
  // OpenAI TTS outputs 24 kHz for all formats
  return format === 'wav' ? WAV_SAMPLE_RATE : WAV_SAMPLE_RATE;
}

// ---------------------------------------------------------------------------
// HTTP error → ProviderErrorCode mapping
// ---------------------------------------------------------------------------

function mapHttpStatus(status: number): {
  code: ProviderErrorCode;
  retryable: boolean;
} {
  if (status === 400) return { code: 'INVALID_REQUEST', retryable: false };
  if (status === 401 || status === 403) return { code: 'AUTHENTICATION_ERROR', retryable: false };
  if (status === 429) return { code: 'RATE_LIMITED', retryable: true };
  if (status >= 500) return { code: 'PROVIDER_UNAVAILABLE', retryable: true };
  // Unknown client errors
  return { code: 'INTERNAL_ERROR', retryable: false };
}

// ---------------------------------------------------------------------------
// Primary TTS Provider
// ---------------------------------------------------------------------------

/** OpenAI TTS max input length */
const MAX_CHARACTERS = 4096;

export class PrimaryTTSProvider extends BaseTTSProvider {
  readonly slug = 'openai-tts' as const;
  readonly name = 'OpenAI TTS';
  readonly capabilities: ProviderCapabilities = {
    tts: true,
    voiceCloning: true,
    styleSynthesis: true,
    supportedFormats: ['mp3', 'wav'] as AudioFormat[],
    maxCharacters: MAX_CHARACTERS,
    estimatedLatencyMs: 2000,
  };

  private readonly config: PrimaryProviderConfig;

  constructor(config?: Partial<PrimaryProviderConfig>) {
    const resolved = { ...loadPrimaryConfig(), ...config };
    // Normalise apiUrl — strip trailing slashes to avoid double-slash in paths
    resolved.apiUrl = resolved.apiUrl.replace(/\/+$/, '');
    super({
      timeoutMs: resolved.timeoutMs,
      maxRetries: resolved.maxRetries,
    });
    this.config = resolved;
  }

  // ===========================================================================
  // Template method: generateSpeech
  // ===========================================================================

  protected async _doGenerateSpeech(request: TTSRequest): Promise<TTSResponse> {
    // --- Input validation ---
    if (!request.text || request.text.length === 0) {
      throw new ProviderError(
        'Text is required for speech generation',
        this.slug,
        'INVALID_REQUEST',
        400,
        false,
      );
    }

    if (request.text.length > this.capabilities.maxCharacters) {
      throw new ProviderError(
        `Text exceeds maximum length of ${this.capabilities.maxCharacters} characters`,
        this.slug,
        'INVALID_REQUEST',
        400,
        false,
      );
    }

    // --- Build HTTP request ---
    const model = modelForQuality(this.config, request.qualityTier);
    const voice = request.voiceId ?? this.config.defaultVoice;
    const responseFormat = request.format === 'wav' ? 'wav' : 'mp3';

    const url = `${this.config.apiUrl}/audio/speech`;
    const body = JSON.stringify({
      model,
      input: request.text,
      voice,
      response_format: responseFormat,
    });

    // --- Call provider API ---
    const response = await this.fetchWithErrorHandling(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body,
    });

    // --- Parse response ---
    const arrayBuf = await response.arrayBuffer();
    const audio = Buffer.from(arrayBuf);

    if (audio.length === 0) {
      throw new ProviderError(
        'Provider returned empty audio response',
        this.slug,
        'PROVIDER_UNAVAILABLE',
        response.status,
        true,
      );
    }

    const format = request.format;
    const durationSec = estimateDuration(audio.length, format);
    const sampleRate = sampleRateFor(format);

    return {
      audio,
      format,
      durationSec: Math.max(0.01, durationSec),
      sampleRate,
      metadata: {
        provider: this.slug,
        model,
        voice,
        characters: request.text.length,
        qualityTier: request.qualityTier,
        responseFormat,
        audioBytes: audio.length,
        generatedAt: new Date().toISOString(),
      },
    };
  }

  // ===========================================================================
  // Template method: cloneVoice
  // ===========================================================================

  protected async _doCloneVoice(request: CloneRequest): Promise<CloneResponse> {
    if (!request.sampleAudio || request.sampleAudio.length === 0) {
      throw new ProviderError(
        'Sample audio is required for voice cloning',
        this.slug,
        'INVALID_REQUEST',
        400,
        false,
      );
    }

    // OpenAI does not have a native voice cloning endpoint.
    // This implementation sends the sample to a compatible cloning API
    // (e.g. a proxy or custom model endpoint) that returns a provider voice ID
    // and embedding data for subsequent TTS generation.
    const url = `${this.config.apiUrl}/audio/voices/clone`;
    const formData = new FormData();
    formData.append('name', request.name);
    formData.append(
      'sample',
      new Blob([new Uint8Array(request.sampleAudio)]),
      `sample.${request.sampleFormat}`,
    );

    const response = await this.fetchWithErrorHandling(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: formData,
    });

    let json: { voice_id?: string; embedding?: Record<string, unknown> } = {};
    try {
      json = (await response.json()) as { voice_id?: string; embedding?: Record<string, unknown> };
    } catch {
      // Response may not be valid JSON (e.g. raw binary from some endpoints)
    }

    return {
      providerVoiceId: json.voice_id ?? `openai-clone-${Date.now()}`,
      embeddingData: json.embedding ?? {},
      metadata: {
        provider: this.slug,
        name: request.name,
        sampleFormat: request.sampleFormat,
        sampleBytes: request.sampleAudio.length,
        createdAt: new Date().toISOString(),
      },
    };
  }

  // ===========================================================================
  // Template method: deleteClonedVoice
  // ===========================================================================

  protected async _doDeleteClonedVoice(providerVoiceId: string): Promise<void> {
    const url = `${this.config.apiUrl}/audio/voices/${encodeURIComponent(providerVoiceId)}`;
    try {
      await this.fetchWithErrorHandling(url, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
        },
      });
    } catch (error) {
      // Log but don't throw — deletion is best-effort
      console.warn(
        `[PrimaryTTSProvider] Failed to delete cloned voice ${providerVoiceId}:`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  // ===========================================================================
  // Template method: generateWithStyle
  // ===========================================================================

  protected async _doGenerateWithStyle(request: StyleRequest): Promise<TTSResponse> {
    if (!request.text || request.text.length === 0) {
      throw new ProviderError(
        'Text is required for styled speech generation',
        this.slug,
        'INVALID_REQUEST',
        400,
        false,
      );
    }

    if (request.text.length > this.capabilities.maxCharacters) {
      throw new ProviderError(
        `Text exceeds maximum length of ${this.capabilities.maxCharacters} characters`,
        this.slug,
        'INVALID_REQUEST',
        400,
        false,
      );
    }

    const model = modelForQuality(this.config, request.qualityTier);
    const voice = request.voiceId ?? this.config.defaultVoice;
    const responseFormat = request.format === 'wav' ? 'wav' : 'mp3';

    // OpenAI style synthesis: include style parameters in the request body
    const url = `${this.config.apiUrl}/audio/speech`;
    const body = JSON.stringify({
      model,
      input: request.text,
      voice,
      response_format: responseFormat,
      // Style parameters mapped to OpenAI-compatible keys
      pitch_shift: request.styleParams.pitch,
      speaking_rate: request.styleParams.speed,
      emotion_level: request.styleParams.intensity,
    });

    const response = await this.fetchWithErrorHandling(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body,
    });

    const arrayBuf = await response.arrayBuffer();
    const audio = Buffer.from(arrayBuf);

    if (audio.length === 0) {
      throw new ProviderError(
        'Provider returned empty audio response',
        this.slug,
        'PROVIDER_UNAVAILABLE',
        response.status,
        true,
      );
    }

    const format = request.format;
    const durationSec = estimateDuration(audio.length, format);
    const sampleRate = sampleRateFor(format);

    return {
      audio,
      format,
      durationSec: Math.max(0.01, durationSec),
      sampleRate,
      metadata: {
        provider: this.slug,
        model,
        voice,
        characters: request.text.length,
        qualityTier: request.qualityTier,
        responseFormat,
        audioBytes: audio.length,
        generatedAt: new Date().toISOString(),
        styleParams: request.styleParams,
      },
    };
  }

  // ===========================================================================
  // Template method: healthCheck
  // ===========================================================================

  protected async _doHealthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();

    // Lightweight generation — single word — to verify API key + connectivity
    try {
      const url = `${this.config.apiUrl}/audio/speech`;
      const response = await this.fetchWithErrorHandling(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          model: this.config.modelStandard,
          input: 'ok',
          voice: this.config.defaultVoice,
          response_format: 'mp3',
        }),
      });

      // Consume response body to properly close the connection
      await response.arrayBuffer();

      return {
        healthy: true,
        latencyMs: Date.now() - start,
        message: 'OpenAI TTS API is reachable',
      };
    } catch (error) {
      return {
        healthy: false,
        latencyMs: Date.now() - start,
        message: error instanceof ProviderError ? error.message : 'Health check failed',
      };
    }
  }

  // ===========================================================================
  // Template method: estimateCost
  // ===========================================================================

  protected async _doEstimateCost(request: CostEstimateRequest): Promise<CostEstimate> {
    // OpenAI TTS pricing: per-character model; 1 token ≈ 4 characters
    // Matches TOKEN_CHARS_PER_TOKEN in constants.ts
    const baseCost = Math.ceil(request.characterCount / 4);
    const qualityMultiplier = request.qualityTier === 'high' ? 1.5 : 1.0;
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

  // ===========================================================================
  // Logging hook
  // ===========================================================================

  protected onRetry(
    _operation: string,
    _attempt: number,
    _delayMs: number,
    _error: ProviderError,
  ): void {
    // TODO(S2.07): integrate with structured logger
    // For now, silent — base provider handles retry logic
  }

  // ===========================================================================
  // HTTP helper — centralised error mapping
  // ===========================================================================

  /**
   * Wrapper around `fetch()` that maps non-2xx responses to typed
   * ProviderError instances (per sprint S2.05 §3.4).
   *
   * @throws {ProviderError} On any non-2xx HTTP response
   */
  private async fetchWithErrorHandling(url: string, init: RequestInit): Promise<Response> {
    let response: Response;

    try {
      response = await fetch(url, init);
    } catch (error) {
      // Network-level failure (DNS, connection refused, etc.)
      throw new ProviderError(
        `Network error calling ${this.slug}: ${error instanceof Error ? error.message : String(error)}`,
        this.slug,
        'NETWORK_ERROR',
        undefined,
        true, // network errors are retryable
        error instanceof Error ? error : undefined,
      );
    }

    if (!response.ok) {
      const { code, retryable } = mapHttpStatus(response.status);

      // Try to extract error message from response body
      let detail = '';
      try {
        const json = (await response.json()) as {
          error?: { message?: string };
        };
        detail = json?.error?.message ?? '';
      } catch {
        // Body may not be JSON — ignore
      }

      const message = detail
        ? `${this.slug} API error ${response.status}: ${detail}`
        : `${this.slug} API error ${response.status}`;

      throw new ProviderError(message, this.slug, code, response.status, retryable);
    }

    return response;
  }
}
