import { afterEach, describe, expect, it, vi } from 'vitest';

import { validateProviderApiUrl } from '@/lib/providers/config/endpoint-allowlist';

describe('validateProviderApiUrl', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('accepts default allowlisted https hosts', () => {
    const endpoint = validateProviderApiUrl('https://api.openai.com/v1', {
      providerSlug: 'openai-tts',
      defaultHosts: ['api.openai.com'],
    });

    expect(endpoint).toBe('https://api.openai.com/v1');
  });

  it('rejects non-https provider endpoint URLs', () => {
    expect(() =>
      validateProviderApiUrl('http://api.openai.com/v1', {
        providerSlug: 'openai-tts',
        defaultHosts: ['api.openai.com'],
      }),
    ).toThrow('must use HTTPS');
  });

  it('rejects hosts that are not in the allowlist', () => {
    expect(() =>
      validateProviderApiUrl('https://evil.example/v1', {
        providerSlug: 'openai-tts',
        defaultHosts: ['api.openai.com'],
      }),
    ).toThrow('is not allowlisted');
  });

  it('uses env allowlist override when configured', () => {
    vi.stubEnv('TTS_PROVIDER_ENDPOINT_ALLOWLIST', 'custom.api');

    expect(
      validateProviderApiUrl('https://custom.api/v1', {
        providerSlug: 'openai-tts',
        defaultHosts: ['api.openai.com'],
      }),
    ).toBe('https://custom.api/v1');

    expect(() =>
      validateProviderApiUrl('https://api.openai.com/v1', {
        providerSlug: 'openai-tts',
        defaultHosts: ['api.openai.com'],
      }),
    ).toThrow('is not allowlisted');
  });

  it('normalizes trailing slashes in accepted URLs', () => {
    const endpoint = validateProviderApiUrl('https://api.openai.com/v1/', {
      providerSlug: 'openai-tts',
      defaultHosts: ['api.openai.com'],
    });

    expect(endpoint).toBe('https://api.openai.com/v1');
  });
});
