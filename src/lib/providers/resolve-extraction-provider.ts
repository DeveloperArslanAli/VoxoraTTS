/**
 * Resolve Extraction Provider
 *
 * Returns the ITTSProvider instance to use for voice embedding extraction.
 * Looks up the ProviderRegistry for the first provider with voiceCloning
 * capability. Falls back to MockTTSProvider when no real providers are
 * registered (e.g. during testing or early development).
 *
 * Sprint: S3.03 — Embedding Extraction
 */

import type { ITTSProvider } from './types';
import { MockTTSProvider } from './mock-provider';
import { ProviderRegistry } from './registry';
import { bootstrapProviders } from './bootstrap';

/**
 * Resolve the provider to use for voice cloning / embedding extraction.
 *
 * Resolution order:
 *  1. Environment-configured provider slug (VOICE_CLONING_PROVIDER env var)
 *  2. Registry lookup for first provider with `voiceCloning: true`
 *  3. Fallback to MockTTSProvider
 */
export function resolveExtractionProvider(): ITTSProvider {
  try {
    bootstrapProviders();
    const registry = ProviderRegistry.getInstance();

    // 1. Check for environment-configured provider
    const envSlug = process.env.VOICE_CLONING_PROVIDER;
    if (envSlug) {
      const envProvider = registry.get(envSlug);
      if (envProvider && envProvider.capabilities.voiceCloning) {
        return envProvider;
      }
    }

    // 2. Registry lookup — first provider with voiceCloning capability
    const cloningProviders = registry.getByCapability({ voiceCloning: true });
    if (cloningProviders.length > 0) {
      return cloningProviders[0]!;
    }
  } catch {
    // Registry not initialised or other error — fall through to mock
  }

  // 3. Fallback to mock provider
  return new MockTTSProvider({ latencyMs: 50 });
}
