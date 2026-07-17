import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  __resetBootstrapForTests,
  bootstrapProviders,
  getProviderBootstrapSummary,
} from '@/lib/providers/bootstrap';
import { ProviderRegistry } from '@/lib/providers/registry';

const TEST_PRIVATE_KEY =
  '-----BEGIN PRIVATE KEY-----\\nMIIBVwIBADANBgkqhkiG9w0BAQEFAASCAT8wggE7AgEAAkEAuX\\n-----END PRIVATE KEY-----';

describe('bootstrapProviders', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    ProviderRegistry.resetInstance();
    __resetBootstrapForTests();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    ProviderRegistry.resetInstance();
    __resetBootstrapForTests();
  });

  it('skips real providers when no API keys are configured', () => {
    bootstrapProviders();

    const registry = ProviderRegistry.getInstance();
    const summary = getProviderBootstrapSummary();

    expect(registry.size).toBe(0);
    expect(summary).not.toBeNull();
    expect(summary?.configuredProviders).toEqual([]);
    expect(summary?.registeredProviders).toEqual([]);
    expect(summary?.skippedProviders).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ slug: 'openai-tts', reason: 'missing-env' }),
        expect.objectContaining({ slug: 'elevenlabs-tts', reason: 'missing-env' }),
        expect.objectContaining({ slug: 'gcp-tts', reason: 'missing-env' }),
      ]),
    );
  });

  it('registers primary provider when only primary key is configured', () => {
    vi.stubEnv('TTS_PRIMARY_API_KEY', 'primary-key');

    bootstrapProviders();

    const registry = ProviderRegistry.getInstance();
    const summary = getProviderBootstrapSummary();

    expect(registry.has('openai-tts')).toBe(true);
    expect(registry.has('elevenlabs-tts')).toBe(false);
    expect(summary?.configuredProviders).toEqual(['openai-tts']);
    expect(summary?.registeredProviders).toEqual(['openai-tts']);
    expect(summary?.totalRegistered).toBe(1);
  });

  it('registers both providers when both keys are configured', () => {
    vi.stubEnv('TTS_PRIMARY_API_KEY', 'primary-key');
    vi.stubEnv('TTS_BACKUP_API_KEY', 'backup-key');

    bootstrapProviders();

    const registry = ProviderRegistry.getInstance();
    const summary = getProviderBootstrapSummary();

    expect(registry.has('openai-tts')).toBe(true);
    expect(registry.has('elevenlabs-tts')).toBe(true);
    expect(registry.size).toBe(2);
    expect(summary?.registeredProviders.sort()).toEqual(['elevenlabs-tts', 'openai-tts']);
    expect(summary?.totalRegistered).toBe(2);
  });

  it('registers gcp provider when service-account credentials are configured', () => {
    vi.stubEnv('TTS_GCP_CLIENT_EMAIL', 'tts-service@voxora.iam.gserviceaccount.com');
    vi.stubEnv('TTS_GCP_PRIVATE_KEY', TEST_PRIVATE_KEY);

    bootstrapProviders();

    const registry = ProviderRegistry.getInstance();
    const summary = getProviderBootstrapSummary();

    expect(registry.has('gcp-tts')).toBe(true);
    expect(summary?.configuredProviders).toEqual(['gcp-tts']);
    expect(summary?.registeredProviders).toEqual(['gcp-tts']);
    expect(summary?.totalRegistered).toBe(1);
  });

  it('logs bootstrap summary without exposing API keys', () => {
    vi.stubEnv('TTS_PRIMARY_API_KEY', 'super-secret-primary-key');
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

    bootstrapProviders();

    expect(infoSpy).toHaveBeenCalledOnce();
    expect(JSON.stringify(infoSpy.mock.calls)).not.toContain('super-secret-primary-key');
  });

  it('is idempotent after first bootstrap call', () => {
    vi.stubEnv('TTS_PRIMARY_API_KEY', 'primary-key');
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);

    bootstrapProviders();
    bootstrapProviders();

    expect(infoSpy).toHaveBeenCalledOnce();
    expect(ProviderRegistry.getInstance().size).toBe(1);
  });
});
