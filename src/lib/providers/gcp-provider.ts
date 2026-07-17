/**
 * GCP TTS Provider — Google Cloud Text-to-Speech
 *
 * Uses OAuth2 service-account authentication (JWT bearer flow).
 */

import { createSign } from 'node:crypto';

import { BaseTTSProvider } from './base-provider';
import type {
  AudioFormat,
  CostEstimate,
  CostEstimateRequest,
  HealthCheckResult,
  ProviderCapabilities,
  ProviderErrorCode,
  TTSRequest,
  TTSResponse,
} from './types';
import { ProviderError } from './types';
import { loadGcpConfig, type GcpProviderConfig } from './config/gcp-config';

const MP3_BITRATE_BPS = 128_000;
const LINEAR16_SAMPLE_RATE = 24_000;
const LINEAR16_BYTES_PER_SAMPLE = 2;

interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  token_type?: string;
}

interface TokenCacheEntry {
  token: string;
  expiresAtMs: number;
}

function toBase64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function estimateDuration(bytes: number, format: AudioFormat): number {
  if (format === 'wav') {
    return bytes / (LINEAR16_SAMPLE_RATE * LINEAR16_BYTES_PER_SAMPLE);
  }

  return (bytes * 8) / MP3_BITRATE_BPS;
}

function sampleRateFor(_format: AudioFormat): number {
  return LINEAR16_SAMPLE_RATE;
}

function mapHttpStatus(status: number): { code: ProviderErrorCode; retryable: boolean } {
  if (status === 400) return { code: 'INVALID_REQUEST', retryable: false };
  if (status === 401 || status === 403) return { code: 'AUTHENTICATION_ERROR', retryable: false };
  if (status === 429) return { code: 'RATE_LIMITED', retryable: true };
  if (status >= 500) return { code: 'PROVIDER_UNAVAILABLE', retryable: true };
  return { code: 'INTERNAL_ERROR', retryable: false };
}

const MAX_CHARACTERS = 5000;

export class GcpTTSProvider extends BaseTTSProvider {
  readonly slug = 'gcp-tts' as const;
  readonly name = 'Google Cloud Text-to-Speech';
  readonly capabilities: ProviderCapabilities = {
    tts: true,
    voiceCloning: false,
    styleSynthesis: false,
    supportedFormats: ['mp3', 'wav'] as AudioFormat[],
    maxCharacters: MAX_CHARACTERS,
    estimatedLatencyMs: 2000,
  };

  private readonly config: GcpProviderConfig;
  private tokenCache: TokenCacheEntry | null = null;

  constructor(config?: Partial<GcpProviderConfig>) {
    const resolved = { ...loadGcpConfig(), ...config };
    resolved.apiUrl = resolved.apiUrl.replace(/\/+$/, '');

    super({
      timeoutMs: resolved.timeoutMs,
      maxRetries: resolved.maxRetries,
    });

    this.config = resolved;
  }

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

    const accessToken = await this.getAccessToken();
    const voiceName = request.voiceId ?? this.config.defaultVoice;
    const audioEncoding = request.format === 'wav' ? 'LINEAR16' : 'MP3';

    const body: {
      input: { text: string };
      voice: { languageCode: string; name?: string };
      audioConfig: { audioEncoding: 'LINEAR16' | 'MP3' };
    } = {
      input: { text: request.text },
      voice: {
        languageCode: this.config.languageCode,
      },
      audioConfig: {
        audioEncoding,
      },
    };

    if (voiceName) {
      body.voice.name = voiceName;
    }

    const response = await this.fetchWithErrorHandling(`${this.config.apiUrl}/text:synthesize`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(body),
    });

    const json = (await response.json()) as { audioContent?: string };
    if (!json.audioContent) {
      throw new ProviderError(
        'Provider returned no audio content',
        this.slug,
        'PROVIDER_UNAVAILABLE',
        response.status,
        true,
      );
    }

    const audio = Buffer.from(json.audioContent, 'base64');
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

    return {
      audio,
      format,
      durationSec: Math.max(0.01, durationSec),
      sampleRate: sampleRateFor(format),
      metadata: {
        provider: this.slug,
        voice: voiceName ?? null,
        languageCode: this.config.languageCode,
        qualityTier: request.qualityTier,
        audioEncoding,
        audioBytes: audio.length,
        generatedAt: new Date().toISOString(),
      },
    };
  }

  protected async _doHealthCheck(): Promise<HealthCheckResult> {
    const startedAt = Date.now();

    try {
      const accessToken = await this.getAccessToken();
      const url = `${this.config.apiUrl}/voices?languageCode=${encodeURIComponent(this.config.languageCode)}`;
      const response = await this.fetchWithErrorHandling(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
      });

      const payload = (await response.json()) as { voices?: unknown[] };

      return {
        healthy: Array.isArray(payload.voices),
        latencyMs: Date.now() - startedAt,
        message: 'GCP Text-to-Speech API is reachable',
      };
    } catch (error) {
      return {
        healthy: false,
        latencyMs: Date.now() - startedAt,
        message: error instanceof ProviderError ? error.message : 'Health check failed',
      };
    }
  }

  protected async _doEstimateCost(request: CostEstimateRequest): Promise<CostEstimate> {
    const baseCost = Math.ceil(request.characterCount / 4);
    const qualityMultiplier = request.qualityTier === 'high' ? 1.2 : 1.0;
    const total = Math.ceil(baseCost * qualityMultiplier);

    return {
      estimatedTokens: total,
      breakdown: {
        base: baseCost,
        qualityMultiplier,
        total,
      },
    };
  }

  private async getAccessToken(): Promise<string> {
    const now = Date.now();
    if (this.tokenCache && now < this.tokenCache.expiresAtMs - 60_000) {
      return this.tokenCache.token;
    }

    if (!this.config.clientEmail || !this.config.privateKey) {
      throw new ProviderError(
        'GCP service account credentials are not configured',
        this.slug,
        'AUTHENTICATION_ERROR',
        401,
        false,
      );
    }

    const assertion = this.createJwtAssertion();
    const formBody = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    });

    let tokenResponse: Response;
    try {
      tokenResponse = await fetch(this.config.tokenUri, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: formBody,
      });
    } catch (error) {
      throw new ProviderError(
        `Failed to fetch OAuth token: ${error instanceof Error ? error.message : String(error)}`,
        this.slug,
        'NETWORK_ERROR',
        undefined,
        true,
        error instanceof Error ? error : undefined,
      );
    }

    if (!tokenResponse.ok) {
      const detail = await tokenResponse.text();
      throw new ProviderError(
        `Failed to obtain OAuth token (${tokenResponse.status}): ${detail.slice(0, 200)}`,
        this.slug,
        'AUTHENTICATION_ERROR',
        tokenResponse.status,
        false,
      );
    }

    const payload = (await tokenResponse.json()) as GoogleTokenResponse;
    if (!payload.access_token) {
      throw new ProviderError(
        'OAuth token response did not include access_token',
        this.slug,
        'AUTHENTICATION_ERROR',
        tokenResponse.status,
        false,
      );
    }

    const expiresInSec = typeof payload.expires_in === 'number' ? payload.expires_in : 3600;
    this.tokenCache = {
      token: payload.access_token,
      expiresAtMs: now + expiresInSec * 1000,
    };

    return payload.access_token;
  }

  private createJwtAssertion(): string {
    const nowSec = Math.floor(Date.now() / 1000);
    const header = {
      alg: 'RS256',
      typ: 'JWT',
    };

    const payload = {
      iss: this.config.clientEmail,
      scope: this.config.scope,
      aud: this.config.tokenUri,
      iat: nowSec,
      exp: nowSec + 3600,
    };

    const encodedHeader = toBase64Url(JSON.stringify(header));
    const encodedPayload = toBase64Url(JSON.stringify(payload));
    const unsignedToken = `${encodedHeader}.${encodedPayload}`;

    const signer = createSign('RSA-SHA256');
    signer.update(unsignedToken);
    signer.end();

    const signature = signer.sign(this.config.privateKey);
    return `${unsignedToken}.${toBase64Url(signature)}`;
  }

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
          error?: { message?: string };
        };
        detail = json?.error?.message ?? '';
      } catch {
        // Ignore non-JSON body
      }

      const message = detail
        ? `${this.slug} API error ${response.status}: ${detail}`
        : `${this.slug} API error ${response.status}`;

      throw new ProviderError(message, this.slug, code, response.status, retryable);
    }

    return response;
  }
}
