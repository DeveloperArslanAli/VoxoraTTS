/**
 * Provider Registry Tests
 *
 * Tests for the ProviderRegistry singleton:
 * - Singleton pattern
 * - register / unregister
 * - get / getOrThrow / has
 * - getAll / getSlugs / size
 * - getByCapability filtering
 * - Duplicate registration prevention
 *
 * Sprint: S2.04 — Provider Interface Contract
 */

import { describe, expect, it, beforeEach, afterEach } from 'vitest';

import { ProviderRegistry } from '@/lib/providers/registry';
import { MockTTSProvider } from '@/lib/providers/mock-provider';
import { BaseTTSProvider } from '@/lib/providers/base-provider';
import type { TTSRequest, TTSResponse, ProviderCapabilities } from '@/lib/providers/types';

// ---------------------------------------------------------------------------
// A minimal provider for testing registry (no cloning, no style)
// ---------------------------------------------------------------------------

class TTSOnlyProvider extends BaseTTSProvider {
  readonly slug = 'tts-only';
  readonly name = 'TTS Only Provider';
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

describe('ProviderRegistry', () => {
  beforeEach(() => {
    ProviderRegistry.resetInstance();
  });

  afterEach(() => {
    ProviderRegistry.resetInstance();
  });

  // ======================================================================
  // Singleton
  // ======================================================================

  describe('Singleton', () => {
    it('returns the same instance on multiple calls', () => {
      const a = ProviderRegistry.getInstance();
      const b = ProviderRegistry.getInstance();
      expect(a).toBe(b);
    });

    it('resetInstance clears all providers', () => {
      const reg = ProviderRegistry.getInstance();
      reg.register(new MockTTSProvider({ latencyMs: 0 }));
      expect(reg.size).toBe(1);

      ProviderRegistry.resetInstance();
      const reg2 = ProviderRegistry.getInstance();
      expect(reg2.size).toBe(0);
    });

    it('resetInstance yields a new object', () => {
      const a = ProviderRegistry.getInstance();
      ProviderRegistry.resetInstance();
      const b = ProviderRegistry.getInstance();
      expect(a).not.toBe(b);
    });
  });

  // ======================================================================
  // Registration
  // ======================================================================

  describe('register / unregister', () => {
    it('registers a provider', () => {
      const reg = ProviderRegistry.getInstance();
      const provider = new MockTTSProvider({ latencyMs: 0 });
      reg.register(provider);
      expect(reg.has('mock')).toBe(true);
    });

    it('throws on duplicate slug', () => {
      const reg = ProviderRegistry.getInstance();
      reg.register(new MockTTSProvider({ latencyMs: 0 }));
      expect(() => reg.register(new MockTTSProvider({ latencyMs: 0 }))).toThrow(
        'already registered',
      );
    });

    it('unregisters a provider', () => {
      const reg = ProviderRegistry.getInstance();
      reg.register(new MockTTSProvider({ latencyMs: 0 }));
      expect(reg.unregister('mock')).toBe(true);
      expect(reg.has('mock')).toBe(false);
    });

    it('unregister returns false for unknown slug', () => {
      const reg = ProviderRegistry.getInstance();
      expect(reg.unregister('nonexistent')).toBe(false);
    });

    it('allows re-registration after unregister', () => {
      const reg = ProviderRegistry.getInstance();
      reg.register(new MockTTSProvider({ latencyMs: 0 }));
      reg.unregister('mock');
      reg.register(new MockTTSProvider({ latencyMs: 0 }));
      expect(reg.has('mock')).toBe(true);
    });
  });

  // ======================================================================
  // Lookup
  // ======================================================================

  describe('get / getOrThrow / has', () => {
    it('get returns the provider', () => {
      const reg = ProviderRegistry.getInstance();
      const provider = new MockTTSProvider({ latencyMs: 0 });
      reg.register(provider);
      expect(reg.get('mock')).toBe(provider);
    });

    it('get returns undefined for unknown slug', () => {
      const reg = ProviderRegistry.getInstance();
      expect(reg.get('unknown')).toBeUndefined();
    });

    it('getOrThrow returns the provider', () => {
      const reg = ProviderRegistry.getInstance();
      const provider = new MockTTSProvider({ latencyMs: 0 });
      reg.register(provider);
      expect(reg.getOrThrow('mock')).toBe(provider);
    });

    it('getOrThrow throws for unknown slug', () => {
      const reg = ProviderRegistry.getInstance();
      expect(() => reg.getOrThrow('unknown')).toThrow('not registered');
    });

    it('has returns true for registered, false for unregistered', () => {
      const reg = ProviderRegistry.getInstance();
      reg.register(new MockTTSProvider({ latencyMs: 0 }));
      expect(reg.has('mock')).toBe(true);
      expect(reg.has('unknown')).toBe(false);
    });
  });

  // ======================================================================
  // Collection queries
  // ======================================================================

  describe('getAll / getSlugs / size', () => {
    it('getAll returns all providers', () => {
      const reg = ProviderRegistry.getInstance();
      reg.register(new MockTTSProvider({ latencyMs: 0 }));
      reg.register(new TTSOnlyProvider());
      const all = reg.getAll();
      expect(all).toHaveLength(2);
      expect(all.map((p) => p.slug).sort()).toEqual(['mock', 'tts-only']);
    });

    it('getSlugs returns all slugs', () => {
      const reg = ProviderRegistry.getInstance();
      reg.register(new MockTTSProvider({ latencyMs: 0 }));
      reg.register(new TTSOnlyProvider());
      expect(reg.getSlugs().sort()).toEqual(['mock', 'tts-only']);
    });

    it('size reflects the count', () => {
      const reg = ProviderRegistry.getInstance();
      expect(reg.size).toBe(0);
      reg.register(new MockTTSProvider({ latencyMs: 0 }));
      expect(reg.size).toBe(1);
      reg.register(new TTSOnlyProvider());
      expect(reg.size).toBe(2);
    });

    it('getAll returns empty array when no providers', () => {
      const reg = ProviderRegistry.getInstance();
      expect(reg.getAll()).toEqual([]);
    });
  });

  // ======================================================================
  // Capability filtering
  // ======================================================================

  describe('getByCapability', () => {
    it('filters by tts capability', () => {
      const reg = ProviderRegistry.getInstance();
      reg.register(new MockTTSProvider({ latencyMs: 0 }));
      reg.register(new TTSOnlyProvider());
      const ttsProviders = reg.getByCapability({ tts: true });
      expect(ttsProviders).toHaveLength(2);
    });

    it('filters by voiceCloning capability', () => {
      const reg = ProviderRegistry.getInstance();
      reg.register(new MockTTSProvider({ latencyMs: 0 })); // has cloning
      reg.register(new TTSOnlyProvider()); // no cloning
      const cloningProviders = reg.getByCapability({ voiceCloning: true });
      expect(cloningProviders).toHaveLength(1);
      expect(cloningProviders[0]!.slug).toBe('mock');
    });

    it('filters by styleSynthesis capability', () => {
      const reg = ProviderRegistry.getInstance();
      reg.register(new MockTTSProvider({ latencyMs: 0 })); // has style
      reg.register(new TTSOnlyProvider()); // no style
      const styleProviders = reg.getByCapability({ styleSynthesis: true });
      expect(styleProviders).toHaveLength(1);
      expect(styleProviders[0]!.slug).toBe('mock');
    });

    it('filters by multiple capabilities', () => {
      const reg = ProviderRegistry.getInstance();
      reg.register(new MockTTSProvider({ latencyMs: 0 }));
      reg.register(new TTSOnlyProvider());
      const both = reg.getByCapability({ tts: true, voiceCloning: true });
      expect(both).toHaveLength(1);
      expect(both[0]!.slug).toBe('mock');
    });

    it('returns all providers for empty filter', () => {
      const reg = ProviderRegistry.getInstance();
      reg.register(new MockTTSProvider({ latencyMs: 0 }));
      reg.register(new TTSOnlyProvider());
      const all = reg.getByCapability({});
      expect(all).toHaveLength(2);
    });

    it('returns empty array when no providers match', () => {
      const reg = ProviderRegistry.getInstance();
      reg.register(new TTSOnlyProvider());
      const result = reg.getByCapability({ voiceCloning: true });
      expect(result).toEqual([]);
    });
  });
});
