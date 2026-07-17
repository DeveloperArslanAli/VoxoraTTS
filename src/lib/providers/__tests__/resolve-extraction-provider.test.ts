/**
 * Resolve Extraction Provider Tests
 *
 * Tests for resolveExtractionProvider() with ProviderRegistry wiring:
 * - Returns registry provider with voiceCloning capability
 * - Falls back to MockTTSProvider when no cloning providers registered
 * - Uses env-configured provider slug when set
 * - Falls back gracefully on registry errors
 *
 * Sprint: S3.03 — Embedding Extraction
 */

import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';

import { resolveExtractionProvider } from '@/lib/providers/resolve-extraction-provider';
import { ProviderRegistry } from '@/lib/providers/registry';
import { MockTTSProvider } from '@/lib/providers/mock-provider';
import { BaseTTSProvider } from '@/lib/providers/base-provider';
import type { TTSRequest, TTSResponse, ProviderCapabilities } from '@/lib/providers/types';

// ---------------------------------------------------------------------------
// Test provider with voiceCloning: true
// ---------------------------------------------------------------------------

class CloningProvider extends BaseTTSProvider {
  readonly slug = 'cloning-test';
  readonly name = 'Cloning Test Provider';
  readonly capabilities: ProviderCapabilities = {
    tts: true,
    voiceCloning: true,
    styleSynthesis: false,
    supportedFormats: ['mp3'],
    maxCharacters: 3000,
    estimatedLatencyMs: 100,
  };

  protected async _doGenerateSpeech(request: TTSRequest): Promise<TTSResponse> {
    return {
      audio: Buffer.alloc(100, 0),
      format: request.format,
      durationSec: 1.0,
      sampleRate: 24000,
      metadata: { provider: this.slug },
    };
  }
}

// ---------------------------------------------------------------------------
// Test provider without voiceCloning
// ---------------------------------------------------------------------------

class NonCloningProvider extends BaseTTSProvider {
  readonly slug = 'non-cloning-test';
  readonly name = 'Non-Cloning Test Provider';
  readonly capabilities: ProviderCapabilities = {
    tts: true,
    voiceCloning: false,
    styleSynthesis: false,
    supportedFormats: ['mp3'],
    maxCharacters: 3000,
    estimatedLatencyMs: 100,
  };

  protected async _doGenerateSpeech(request: TTSRequest): Promise<TTSResponse> {
    return {
      audio: Buffer.alloc(100, 0),
      format: request.format,
      durationSec: 1.0,
      sampleRate: 24000,
      metadata: { provider: this.slug },
    };
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('resolveExtractionProvider', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    ProviderRegistry.resetInstance();
    process.env = { ...originalEnv };
    delete process.env.VOICE_CLONING_PROVIDER;
  });

  afterEach(() => {
    ProviderRegistry.resetInstance();
    process.env = originalEnv;
  });

  it('returns MockTTSProvider when registry is empty', () => {
    const provider = resolveExtractionProvider();
    expect(provider).toBeInstanceOf(MockTTSProvider);
  });

  it('returns provider with voiceCloning from registry', () => {
    const registry = ProviderRegistry.getInstance();
    const cloningProvider = new CloningProvider();
    registry.register(cloningProvider);

    const result = resolveExtractionProvider();
    expect(result.slug).toBe('cloning-test');
    expect(result).toBe(cloningProvider);
  });

  it('skips providers without voiceCloning capability', () => {
    const registry = ProviderRegistry.getInstance();
    registry.register(new NonCloningProvider());

    const result = resolveExtractionProvider();
    expect(result).toBeInstanceOf(MockTTSProvider);
  });

  it('returns first cloning provider when multiple are registered', () => {
    const registry = ProviderRegistry.getInstance();
    registry.register(new NonCloningProvider());
    const cloningProvider = new CloningProvider();
    registry.register(cloningProvider);

    const result = resolveExtractionProvider();
    expect(result.slug).toBe('cloning-test');
  });

  it('uses env-configured provider slug when set', () => {
    const registry = ProviderRegistry.getInstance();
    const cloningProvider = new CloningProvider();
    registry.register(cloningProvider);

    process.env.VOICE_CLONING_PROVIDER = 'cloning-test';

    const result = resolveExtractionProvider();
    expect(result.slug).toBe('cloning-test');
  });

  it('falls back to registry lookup when env slug is not registered', () => {
    const registry = ProviderRegistry.getInstance();
    const cloningProvider = new CloningProvider();
    registry.register(cloningProvider);

    process.env.VOICE_CLONING_PROVIDER = 'non-existent';

    const result = resolveExtractionProvider();
    expect(result.slug).toBe('cloning-test');
  });

  it('falls back to mock when env slug has no voiceCloning capability', () => {
    const registry = ProviderRegistry.getInstance();
    const nonCloning = new NonCloningProvider();
    registry.register(nonCloning);

    process.env.VOICE_CLONING_PROVIDER = 'non-cloning-test';

    const result = resolveExtractionProvider();
    expect(result).toBeInstanceOf(MockTTSProvider);
  });

  it('falls back to mock when registry throws', () => {
    // Spy on ProviderRegistry.getInstance to throw
    vi.spyOn(ProviderRegistry, 'getInstance').mockImplementation(() => {
      throw new Error('Registry init failed');
    });

    const result = resolveExtractionProvider();
    expect(result).toBeInstanceOf(MockTTSProvider);

    vi.restoreAllMocks();
  });
});
