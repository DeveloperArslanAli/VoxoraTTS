/**
 * Provider Registry
 *
 * Singleton registry that manages all ITTSProvider instances.
 * Provides lookup by slug, filtering by capability, and
 * collection of all registered providers.
 *
 * The orchestrator (S2.06) uses the registry to discover eligible
 * providers for routing.
 *
 * @see docs/10-PROVIDER-INTEGRATION-GUIDE.md — Section 3
 *
 * Sprint: S2.04 — Provider Interface Contract
 */

import type { ITTSProvider, ProviderCapabilities } from './types';

// ---------------------------------------------------------------------------
// Capability filter type
// ---------------------------------------------------------------------------

/**
 * Partial capability filter — only specified keys are checked.
 * e.g. `{ tts: true, voiceCloning: true }` filters to providers
 * that support both TTS and voice cloning.
 */
export type CapabilityFilter = Partial<
  Pick<ProviderCapabilities, 'tts' | 'voiceCloning' | 'styleSynthesis'>
>;

// ---------------------------------------------------------------------------
// ProviderRegistry
// ---------------------------------------------------------------------------

export class ProviderRegistry {
  /** Singleton instance */
  private static instance: ProviderRegistry | null = null;

  /** Internal map: slug → provider */
  private readonly providers = new Map<string, ITTSProvider>();

  /** Private constructor — use getInstance() */
  private constructor() {}

  // ===========================================================================
  // Singleton access
  // ===========================================================================

  /**
   * Returns the singleton ProviderRegistry instance.
   * Creates it on first access.
   */
  static getInstance(): ProviderRegistry {
    if (!ProviderRegistry.instance) {
      ProviderRegistry.instance = new ProviderRegistry();
    }
    return ProviderRegistry.instance;
  }

  /**
   * Reset the singleton (only for testing).
   * Clears all registered providers and destroys the instance.
   */
  static resetInstance(): void {
    if (ProviderRegistry.instance) {
      ProviderRegistry.instance.providers.clear();
    }
    ProviderRegistry.instance = null;
  }

  // ===========================================================================
  // Registration
  // ===========================================================================

  /**
   * Register a provider. Throws if a provider with the same slug is
   * already registered.
   */
  register(provider: ITTSProvider): void {
    if (this.providers.has(provider.slug)) {
      throw new Error(
        `Provider with slug "${provider.slug}" is already registered. ` +
          `Unregister it first or use a different slug.`,
      );
    }
    this.providers.set(provider.slug, provider);
  }

  /**
   * Unregister a provider by slug. No-op if not found.
   * Returns true if a provider was removed.
   */
  unregister(slug: string): boolean {
    return this.providers.delete(slug);
  }

  // ===========================================================================
  // Lookup
  // ===========================================================================

  /**
   * Get a provider by its slug.
   * Returns undefined if not found.
   */
  get(slug: string): ITTSProvider | undefined {
    return this.providers.get(slug);
  }

  /**
   * Get a provider by slug, throwing if not found.
   */
  getOrThrow(slug: string): ITTSProvider {
    const provider = this.providers.get(slug);
    if (!provider) {
      throw new Error(`Provider "${slug}" is not registered`);
    }
    return provider;
  }

  /**
   * Check if a provider with the given slug is registered.
   */
  has(slug: string): boolean {
    return this.providers.has(slug);
  }

  // ===========================================================================
  // Collection queries
  // ===========================================================================

  /**
   * Get all registered providers.
   */
  getAll(): ITTSProvider[] {
    return Array.from(this.providers.values());
  }

  /**
   * Get all registered provider slugs.
   */
  getSlugs(): string[] {
    return Array.from(this.providers.keys());
  }

  /**
   * Get providers that match a capability filter.
   * Only the specified capability keys are checked — unspecified ones
   * are ignored.
   *
   * @example
   *   // All providers that support TTS
   *   registry.getByCapability({ tts: true });
   *
   *   // Providers that support both TTS and voice cloning
   *   registry.getByCapability({ tts: true, voiceCloning: true });
   */
  getByCapability(filter: CapabilityFilter): ITTSProvider[] {
    return this.getAll().filter((provider) => {
      for (const [key, required] of Object.entries(filter)) {
        const capKey = key as keyof CapabilityFilter;
        if (required && !provider.capabilities[capKey]) {
          return false;
        }
      }
      return true;
    });
  }

  /**
   * Get total number of registered providers.
   */
  get size(): number {
    return this.providers.size;
  }
}
