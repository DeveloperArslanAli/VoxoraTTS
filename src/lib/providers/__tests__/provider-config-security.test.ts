import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadPrimaryConfig } from '@/lib/providers/config/primary-config';
import { loadBackupConfig } from '@/lib/providers/config/backup-config';

describe('provider config endpoint security', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('rejects primary provider URL when host is not allowlisted', () => {
    vi.stubEnv('TTS_PRIMARY_API_KEY', 'primary-key');
    vi.stubEnv('TTS_PRIMARY_API_URL', 'https://untrusted.example/v1');

    expect(() => loadPrimaryConfig()).toThrow('is not allowlisted');
  });

  it('accepts primary provider URL when env allowlist explicitly includes host', () => {
    vi.stubEnv('TTS_PRIMARY_API_KEY', 'primary-key');
    vi.stubEnv('TTS_PROVIDER_ENDPOINT_ALLOWLIST', 'custom.api');
    vi.stubEnv('TTS_PRIMARY_API_URL', 'https://custom.api/v1');

    const config = loadPrimaryConfig();

    expect(config.apiUrl).toBe('https://custom.api/v1');
  });

  it('rejects backup provider URL when protocol is not https', () => {
    vi.stubEnv('TTS_BACKUP_API_KEY', 'backup-key');
    vi.stubEnv('TTS_BACKUP_API_URL', 'http://api.elevenlabs.io/v1');

    expect(() => loadBackupConfig()).toThrow('must use HTTPS');
  });
});
