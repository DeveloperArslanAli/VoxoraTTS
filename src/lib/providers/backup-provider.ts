/**
 * Backup TTS Provider — ElevenLabs-Compatible
 *
 * Second concrete ITTSProvider implementation that calls an
 * ElevenLabs-compatible TTS API as a fallback when the primary
 * provider (OpenAI) is down or degraded.
 *
 * Capabilities:
 *   - tts: true (standard text-to-speech)
 *   - voiceCloning: true (Phase 3 — clone TTS generation)
 *   - styleSynthesis: true (Phase 3 — S3.07 style synthesis)
 *
 * Quality tiers are mapped to ElevenLabs model IDs via env vars.
 *
 * Error mapping follows the same pattern as PrimaryTTSProvider:
 *   HTTP 400     → INVALID_REQUEST
 *   HTTP 401/403 → AUTHENTICATION_ERROR
 *   HTTP 429     → RATE_LIMITED
 *   HTTP 500+    → PROVIDER_UNAVAILABLE
 *
 * @see docs/10-PROVIDER-INTEGRATION-GUIDE.md — Section 3 & 5
 * @see docs/sprints/phase-2-core-tts/S2.10-second-provider-fallback.md
 *
 * Sprint: S2.10 — Second Provider + Fallback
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
  loadBackupConfig,
  backupModelForQuality,
  type BackupProviderConfig,
} from './config/backup-config';

// ---------------------------------------------------------------------------
// Audio estimation helpers
// ---------------------------------------------------------------------------

/** Average MP3 bitrate for ElevenLabs TTS output (~128 kbps) */
const MP3_BITRATE_BPS = 128_000;
/** WAV sample rate for ElevenLabs output */
const WAV_SAMPLE_RATE = 44_100;
/** WAV bytes per sample (16-bit mono) */
const WAV_BYTES_PER_SAMPLE = 2;
/** WAV header size */
const WAV_HEADER_BYTES = 44;

/**
 * Estimate audio duration from binary payload size.
 */
function estimateDuration(bytes: number, format: AudioFormat): number {
  if (format === 'wav') {
    const dataBytes = Math.max(0, bytes - WAV_HEADER_BYTES);
    return dataBytes / (WAV_SAMPLE_RATE * WAV_BYTES_PER_SAMPLE);
  }
  return (bytes * 8) / MP3_BITRATE_BPS;
}

function sampleRateFor(format: AudioFormat): number {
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
  return { code: 'INTERNAL_ERROR', retryable: false };
}

// ---------------------------------------------------------------------------
// Backup TTS Provider
// ---------------------------------------------------------------------------

/** ElevenLabs max input length */
const MAX_CHARACTERS = 5000;

export class BackupTTSProvider extends BaseTTSProvider {
  readonly slug = 'elevenlabs-tts' as const;
  readonly name = 'ElevenLabs TTS';
  readonly capabilities: ProviderCapabilities = {
    tts: true,
    voiceCloning: true,
    styleSynthesis: true,
    supportedFormats: ['mp3', 'wav'] as AudioFormat[],
    maxCharacters: MAX_CHARACTERS,
    estimatedLatencyMs: 2500,
  };

  private readonly config: BackupProviderConfig;

  constructor(config?: Partial<BackupProviderConfig>) {
    const resolved = { ...loadBackupConfig(), ...config };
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

    const model = backupModelForQuality(this.config, request.qualityTier);
    const voiceId = request.voiceId ?? this.config.defaultVoice;
    const outputFormat = request.format === 'wav' ? 'pcm_44100' : 'mp3_44100_128';

    // ElevenLabs TTS endpoint: POST /text-to-speech/{voice_id}
    const url = `${this.config.apiUrl}/text-to-speech/${voiceId}`;
    const body = JSON.stringify({
      text: request.text,
      model_id: model,
      output_format: outputFormat,
    });

    const response = await this.fetchWithErrorHandling(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'xi-api-key': this.config.apiKey,
        Accept: request.format === 'wav' ? 'audio/wav' : 'audio/mpeg',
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
        voice: voiceId,
        characters: request.text.length,
        qualityTier: request.qualityTier,
        outputFormat,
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

    // ElevenLabs voice cloning: POST /voices/add
    const url = `${this.config.apiUrl}/voices/add`;
    const formData = new FormData();
    formData.append('name', request.name);
    formData.append(
      'files',
      new Blob([new Uint8Array(request.sampleAudio)]),
      `sample.${request.sampleFormat}`,
    );

    const response = await this.fetchWithErrorHandling(url, {
      method: 'POST',
      headers: {
        'xi-api-key': this.config.apiKey,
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
      providerVoiceId: json.voice_id ?? `elevenlabs-clone-${Date.now()}`,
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
    // ElevenLabs voice deletion: DELETE /voices/{voice_id}
    const url = `${this.config.apiUrl}/voices/${encodeURIComponent(providerVoiceId)}`;
    try {
      await this.fetchWithErrorHandling(url, {
        method: 'DELETE',
        headers: {
          'xi-api-key': this.config.apiKey,
        },
      });
    } catch (error) {
      // Log but don't throw — deletion is best-effort
      console.warn(
        `[BackupTTSProvider] Failed to delete cloned voice ${providerVoiceId}:`,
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

    const model = backupModelForQuality(this.config, request.qualityTier);
    const voiceId = request.voiceId ?? this.config.defaultVoice;
    const outputFormat = request.format === 'wav' ? 'pcm_44100' : 'mp3_44100_128';

    // ElevenLabs style synthesis: POST /text-to-speech/{voice_id}
    // with voice_settings including style parameters
    const url = `${this.config.apiUrl}/text-to-speech/${voiceId}`;
    const body = JSON.stringify({
      text: request.text,
      model_id: model,
      output_format: outputFormat,
      voice_settings: {
        stability: 1.0 - request.styleParams.intensity,
        similarity_boost: 0.75,
        style: request.styleParams.intensity,
        speaking_rate: request.styleParams.speed,
        pitch_shift: request.styleParams.pitch,
      },
    });

    const response = await this.fetchWithErrorHandling(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'xi-api-key': this.config.apiKey,
        Accept: request.format === 'wav' ? 'audio/wav' : 'audio/mpeg',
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
        voice: voiceId,
        characters: request.text.length,
        qualityTier: request.qualityTier,
        outputFormat,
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
    try {
      // ElevenLabs lightweight health check: GET /models
      const url = `${this.config.apiUrl}/models`;
      const response = await this.fetchWithErrorHandling(url, {
        method: 'GET',
        headers: {
          'xi-api-key': this.config.apiKey,
        },
      });
      // Consume body
      await response.json();
      return {
        healthy: true,
        latencyMs: Date.now() - start,
        message: 'ElevenLabs API is reachable',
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
    // Silent — structured logging may be added later
  }

  // ===========================================================================
  // HTTP helper — centralised error mapping
  // ===========================================================================

  private async fetchWithErrorHandling(url: string, init: RequestInit): Promise<Response> {
    let response: Response;

    try {
      response = await fetch(url, init);
    } catch (error) {
      throw new ProviderError(
        `Network error calling ${this.slug}: ${error instanceof Error ? error.message : String(error)}`,
        this.slug,
        'NETWORK_ERROR',
        undefined,
        true,
        error instanceof Error ? error : undefined,
      );
    }

    if (!response.ok) {
      const { code, retryable } = mapHttpStatus(response.status);

      let detail = '';
      try {
        const json = (await response.json()) as {
          detail?: { message?: string } | string;
        };
        detail =
          typeof json?.detail === 'string'
            ? json.detail
            : ((json?.detail as { message?: string })?.message ?? '');
      } catch {
        // Body may not be JSON
      }

      const message = detail
        ? `${this.slug} API error ${response.status}: ${detail}`
        : `${this.slug} API error ${response.status}`;

      throw new ProviderError(message, this.slug, code, response.status, retryable);
    }

    return response;
  }
}
