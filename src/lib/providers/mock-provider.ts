/**
 * Mock TTS Provider
 *
 * Full ITTSProvider implementation for development and testing.
 * Generates deterministic audio (silence buffer) with configurable
 * latency and failure modes.
 *
 * @see docs/10-PROVIDER-INTEGRATION-GUIDE.md — Section 6
 *
 * Sprint: S2.04 — Provider Interface Contract
 */

import { BaseTTSProvider } from './base-provider';
import type {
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

export interface MockProviderOptions {
  /** Simulated latency in ms (default: 200) */
  latencyMs?: number;
  /**
   * Failure mode for testing error paths.
   * - 'none' — always succeed (default)
   * - 'always' — always fail
   * - 'intermittent' — fail every Nth request (controlled by failureInterval)
   * - 'timeout' — simulate timeout
   */
  failureMode?: 'none' | 'always' | 'intermittent' | 'timeout';
  /** For 'intermittent' mode: fail every N requests (default: 3) */
  failureInterval?: number;
  /** For 'timeout' mode: simulated timeout duration (default: 15000) */
  timeoutDurationMs?: number;
}

// ---------------------------------------------------------------------------
// Mock Provider
// ---------------------------------------------------------------------------

export class MockTTSProvider extends BaseTTSProvider {
  readonly slug = 'mock' as const;
  readonly name = 'Mock TTS Provider';
  readonly capabilities: ProviderCapabilities = {
    tts: true,
    voiceCloning: true,
    styleSynthesis: true,
    supportedFormats: ['wav', 'mp3'],
    maxCharacters: 5000,
    estimatedLatencyMs: 200,
  };

  private readonly latencyMs: number;
  private readonly failureMode: NonNullable<MockProviderOptions['failureMode']>;
  private readonly failureInterval: number;
  private readonly timeoutDurationMs: number;
  private requestCount = 0;

  constructor(options?: MockProviderOptions) {
    super({
      timeoutMs: options?.failureMode === 'timeout' ? 500 : 8000,
      maxRetries: 0, // Don't retry in tests — makes assertions simpler
    });
    this.latencyMs = options?.latencyMs ?? 200;
    this.failureMode = options?.failureMode ?? 'none';
    this.failureInterval = options?.failureInterval ?? 3;
    this.timeoutDurationMs = options?.timeoutDurationMs ?? 15000;
  }

  // ===========================================================================
  // Template method implementations
  // ===========================================================================

  protected async _doGenerateSpeech(request: TTSRequest): Promise<TTSResponse> {
    this.requestCount++;
    await this.simulateLatency();
    this.maybeThrow('generateSpeech');

    // Validate request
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

    // Generate a valid WAV file with an audible tone so playback is verifiable
    const durationSec = Math.max(0.5, request.text.length / 100);
    const sampleRate = 24000;
    const numSamples = Math.ceil(durationSec * sampleRate);
    const dataSize = numSamples * 2; // 16-bit PCM = 2 bytes per sample
    const headerSize = 44;
    const buffer = Buffer.alloc(headerSize + dataSize, 0);

    // WAV header
    buffer.write('RIFF', 0);
    buffer.writeUInt32LE(36 + dataSize, 4);
    buffer.write('WAVE', 8);
    buffer.write('fmt ', 12);
    buffer.writeUInt32LE(16, 16); // chunk size
    buffer.writeUInt16LE(1, 20); // PCM format
    buffer.writeUInt16LE(1, 22); // mono
    buffer.writeUInt32LE(sampleRate, 24);
    buffer.writeUInt32LE(sampleRate * 2, 28); // byte rate
    buffer.writeUInt16LE(2, 32); // block align
    buffer.writeUInt16LE(16, 34); // bits per sample
    buffer.write('data', 36);
    buffer.writeUInt32LE(dataSize, 40);

    // Generate a short 440Hz tone (0.3 amplitude) so audio is audible
    for (let i = 0; i < numSamples; i++) {
      const t = i / sampleRate;
      const sample = Math.sin(2 * Math.PI * 440 * t) * 0.3;
      buffer.writeInt16LE(Math.round(sample * 32767), headerSize + i * 2);
    }

    return {
      audio: buffer,
      format: 'wav',
      durationSec,
      sampleRate,
      metadata: {
        provider: this.slug,
        model: 'mock-v1',
        characters: request.text.length,
        qualityTier: request.qualityTier,
        generatedAt: new Date().toISOString(),
      },
    };
  }

  protected async _doCloneVoice(request: CloneRequest): Promise<CloneResponse> {
    this.requestCount++;
    await this.simulateLatency();
    this.maybeThrow('cloneVoice');

    if (!request.sampleAudio || request.sampleAudio.length === 0) {
      throw new ProviderError(
        'Sample audio is required for voice cloning',
        this.slug,
        'INVALID_REQUEST',
        400,
        false,
      );
    }

    return {
      providerVoiceId: `mock-voice-${Date.now()}`,
      embeddingData: {
        provider: this.slug,
        format: request.sampleFormat,
        sampleSize: request.sampleAudio.length,
      },
      metadata: {
        provider: this.slug,
        name: request.name,
        createdAt: new Date().toISOString(),
      },
    };
  }

  protected async _doGenerateWithStyle(request: StyleRequest): Promise<TTSResponse> {
    this.requestCount++;
    await this.simulateLatency();
    this.maybeThrow('generateWithStyle');

    if (!request.text || request.text.length === 0) {
      throw new ProviderError(
        'Text is required for style synthesis',
        this.slug,
        'INVALID_REQUEST',
        400,
        false,
      );
    }

    const durationSec = Math.max(0.5, request.text.length / 100);
    const sampleRate = 24000;
    const audioBytes = Math.ceil(durationSec * sampleRate * 2);
    const audio = Buffer.alloc(audioBytes, 0);

    return {
      audio,
      format: request.format,
      durationSec,
      sampleRate,
      metadata: {
        provider: this.slug,
        model: 'mock-style-v1',
        characters: request.text.length,
        qualityTier: request.qualityTier,
        voiceId: request.voiceId,
        styleParams: request.styleParams,
        generatedAt: new Date().toISOString(),
      },
    };
  }

  protected async _doHealthCheck(): Promise<HealthCheckResult> {
    const start = Date.now();
    await this.simulateLatency();

    if (this.failureMode === 'always') {
      return {
        healthy: false,
        latencyMs: Date.now() - start,
        message: 'Mock provider configured to fail',
      };
    }

    return {
      healthy: true,
      latencyMs: Date.now() - start,
      message: 'Mock provider is healthy',
    };
  }

  protected async _doEstimateCost(request: CostEstimateRequest): Promise<CostEstimate> {
    // Mock: simple 1 token per 50 characters formula
    const baseCost = Math.ceil(request.characterCount / 50);
    const qualityMultiplier = request.qualityTier === 'high' ? 2 : 1;
    const cloningCost = request.useCloning ? 5 : 0;
    const styleCost = request.useStyle ? 3 : 0;
    const total = (baseCost + cloningCost + styleCost) * qualityMultiplier;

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
  // Failure simulation helpers
  // ===========================================================================

  /**
   * Conditionally throws based on failure mode.
   */
  private maybeThrow(operation: string): void {
    switch (this.failureMode) {
      case 'always':
        throw new ProviderError(
          `Mock provider configured to always fail on ${operation}`,
          this.slug,
          'PROVIDER_UNAVAILABLE',
          503,
          true,
        );

      case 'intermittent':
        if (this.requestCount % this.failureInterval === 0) {
          throw new ProviderError(
            `Mock provider intermittent failure on ${operation} (request #${this.requestCount})`,
            this.slug,
            'PROVIDER_UNAVAILABLE',
            503,
            true,
          );
        }
        break;

      case 'timeout':
        // The base provider timeout will catch this
        throw new ProviderError(
          `Mock provider simulated timeout on ${operation}`,
          this.slug,
          'TIMEOUT',
          undefined,
          true,
        );

      case 'none':
      default:
        break;
    }
  }

  /**
   * Simulates network latency.
   */
  private async simulateLatency(): Promise<void> {
    if (this.latencyMs > 0) {
      await this.sleep(this.latencyMs);
    }
  }

  // ===========================================================================
  // Test helpers
  // ===========================================================================

  /** Reset internal request counter (useful between tests) */
  resetCounter(): void {
    this.requestCount = 0;
  }

  /** Get current request count */
  getRequestCount(): number {
    return this.requestCount;
  }
}
