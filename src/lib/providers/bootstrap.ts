/**
 * Provider Bootstrap
 *
 * Registers real TTS providers (OpenAI, ElevenLabs) into the
 * singleton ProviderRegistry when their API keys are available.
 * Falls back gracefully — if a key is missing the provider is
 * simply skipped and the system uses MockTTSProvider.
 *
 * Call once at module scope; subsequent imports are no-ops.
 *
 * Sprint: S3 — Production Readiness
 */

import { ProviderRegistry } from './registry';
import type { ITTSProvider } from './types';
import { PrimaryTTSProvider } from './primary-provider';
import { BackupTTSProvider } from './backup-provider';
import { GcpTTSProvider } from './gcp-provider';

let bootstrapped = false;

type BootstrapSkipReason = 'missing-env' | 'registration-error';

interface BootstrapTarget {
  slug: 'openai-tts' | 'elevenlabs-tts' | 'gcp-tts';
  configuredWhen: () => boolean;
  missingMessage: string;
  loadConstructor: () => new () => ITTSProvider;
}

export interface ProviderBootstrapSkipped {
  slug: string;
  reason: BootstrapSkipReason;
  message?: string;
}

export interface ProviderBootstrapSummary {
  initializedAt: string;
  configuredProviders: string[];
  registeredProviders: string[];
  skippedProviders: ProviderBootstrapSkipped[];
  totalRegistered: number;
}

const bootstrapTargets: BootstrapTarget[] = [
  {
    slug: 'openai-tts',
    configuredWhen: () => Boolean(process.env.TTS_PRIMARY_API_KEY),
    missingMessage: 'TTS_PRIMARY_API_KEY is not set',
    loadConstructor: () => PrimaryTTSProvider,
  },
  {
    slug: 'elevenlabs-tts',
    configuredWhen: () => Boolean(process.env.TTS_BACKUP_API_KEY),
    missingMessage: 'TTS_BACKUP_API_KEY is not set',
    loadConstructor: () => BackupTTSProvider,
  },
  {
    slug: 'gcp-tts',
    configuredWhen: () =>
      Boolean(process.env.TTS_GCP_CLIENT_EMAIL && process.env.TTS_GCP_PRIVATE_KEY),
    missingMessage: 'TTS_GCP_CLIENT_EMAIL and TTS_GCP_PRIVATE_KEY are required',
    loadConstructor: () => GcpTTSProvider,
  },
];

let lastBootstrapSummary: ProviderBootstrapSummary | null = null;

function cloneSummary(summary: ProviderBootstrapSummary): ProviderBootstrapSummary {
  return {
    ...summary,
    configuredProviders: [...summary.configuredProviders],
    registeredProviders: [...summary.registeredProviders],
    skippedProviders: summary.skippedProviders.map((entry) => ({ ...entry })),
  };
}

/**
 * Register real providers when API keys are configured.
 * Safe to call multiple times — only runs once.
 */
export function bootstrapProviders(): void {
  if (bootstrapped) return;
  bootstrapped = true;

  const registry = ProviderRegistry.getInstance();

  const summary: ProviderBootstrapSummary = {
    initializedAt: new Date().toISOString(),
    configuredProviders: [],
    registeredProviders: [],
    skippedProviders: [],
    totalRegistered: 0,
  };

  for (const target of bootstrapTargets) {
    if (!target.configuredWhen()) {
      summary.skippedProviders.push({
        slug: target.slug,
        reason: 'missing-env',
        message: target.missingMessage,
      });
      continue;
    }

    summary.configuredProviders.push(target.slug);

    try {
      const ProviderCtor = target.loadConstructor();
      registry.register(new ProviderCtor());
      summary.registeredProviders.push(target.slug);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      summary.skippedProviders.push({
        slug: target.slug,
        reason: 'registration-error',
        message,
      });

      console.warn(`[bootstrap] Failed to register ${target.slug}:`, message);
    }
  }

  summary.totalRegistered = registry.size;
  lastBootstrapSummary = summary;

  console.info('[bootstrap] Provider registry initialized', {
    configuredProviders: summary.configuredProviders,
    registeredProviders: summary.registeredProviders,
    skippedProviders: summary.skippedProviders.map((entry) => ({
      slug: entry.slug,
      reason: entry.reason,
    })),
    totalRegistered: summary.totalRegistered,
  });
}

/** Returns the one-time bootstrap summary for diagnostics and tests. */
export function getProviderBootstrapSummary(): ProviderBootstrapSummary | null {
  if (!lastBootstrapSummary) return null;
  return cloneSummary(lastBootstrapSummary);
}

/** Test hook: reset module-scoped bootstrap state. */
export function __resetBootstrapForTests(): void {
  bootstrapped = false;
  lastBootstrapSummary = null;
}
