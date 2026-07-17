import { describe, expect, it } from 'vitest';

import {
  isPlaceholderValue,
  normalizePrivateKey,
  parseGcpTtsEnv,
  validateGcpTtsApiUrl,
} from '@/lib/validations/gcp-tts-env';

const TEST_PRIVATE_KEY =
  '-----BEGIN PRIVATE KEY-----\\nMIIBVwIBADANBgkqhkiG9w0BAQEFAASCAT8wggE7AgEAAkEAuX\\n-----END PRIVATE KEY-----';

describe('gcp tts env validation', () => {
  it('accepts valid config and applies defaults', () => {
    const config = parseGcpTtsEnv({
      TTS_GCP_CLIENT_EMAIL: 'tts-service@voxora.iam.gserviceaccount.com',
      TTS_GCP_PRIVATE_KEY: TEST_PRIVATE_KEY,
    });

    expect(config.clientEmail).toBe('tts-service@voxora.iam.gserviceaccount.com');
    expect(config.privateKey).toContain('BEGIN PRIVATE KEY');
    expect(config.tokenUri).toBe('https://oauth2.googleapis.com/token');
    expect(config.scope).toBe('https://www.googleapis.com/auth/cloud-platform');
    expect(config.apiUrl).toBe('https://texttospeech.googleapis.com/v1');
    expect(config.languageCode).toBe('en-US');
    expect(config.timeoutMs).toBe(8000);
  });

  it('rejects missing service account email', () => {
    expect(() =>
      parseGcpTtsEnv({
        TTS_GCP_PRIVATE_KEY: TEST_PRIVATE_KEY,
      }),
    ).toThrow('TTS_GCP_CLIENT_EMAIL is required');
  });

  it('rejects placeholder client email values', () => {
    expect(() =>
      parseGcpTtsEnv({
        TTS_GCP_CLIENT_EMAIL: 'your-service-account-email',
        TTS_GCP_PRIVATE_KEY: TEST_PRIVATE_KEY,
      }),
    ).toThrow('placeholder');
  });

  it('rejects missing private key', () => {
    expect(() =>
      parseGcpTtsEnv({
        TTS_GCP_CLIENT_EMAIL: 'tts-service@voxora.iam.gserviceaccount.com',
      }),
    ).toThrow('TTS_GCP_PRIVATE_KEY is required');
  });

  it('rejects invalid private key shape', () => {
    expect(() =>
      parseGcpTtsEnv({
        TTS_GCP_CLIENT_EMAIL: 'tts-service@voxora.iam.gserviceaccount.com',
        TTS_GCP_PRIVATE_KEY: 'invalid-key',
      }),
    ).toThrow('valid PEM');
  });

  it('rejects non-https api url', () => {
    expect(() =>
      parseGcpTtsEnv({
        TTS_GCP_CLIENT_EMAIL: 'tts-service@voxora.iam.gserviceaccount.com',
        TTS_GCP_PRIVATE_KEY: TEST_PRIVATE_KEY,
        TTS_GCP_API_URL: 'http://texttospeech.googleapis.com/v1',
      }),
    ).toThrow('must use HTTPS');
  });

  it('rejects non-allowlisted api host by default', () => {
    expect(() => validateGcpTtsApiUrl('https://custom.example/v1', undefined)).toThrow(
      'is not allowlisted',
    );
  });

  it('accepts custom host when explicitly allowlisted', () => {
    expect(validateGcpTtsApiUrl('https://custom.example/v1', 'custom.example')).toBe(
      'https://custom.example/v1',
    );
  });

  it('rejects out-of-range timeout values', () => {
    expect(() =>
      parseGcpTtsEnv({
        TTS_GCP_CLIENT_EMAIL: 'tts-service@voxora.iam.gserviceaccount.com',
        TTS_GCP_PRIVATE_KEY: TEST_PRIVATE_KEY,
        TTS_GCP_TIMEOUT_MS: '200',
      }),
    ).toThrow('between 1000 and 60000');
  });

  it('rejects non-https token uri', () => {
    expect(() =>
      parseGcpTtsEnv({
        TTS_GCP_CLIENT_EMAIL: 'tts-service@voxora.iam.gserviceaccount.com',
        TTS_GCP_PRIVATE_KEY: TEST_PRIVATE_KEY,
        TTS_GCP_TOKEN_URI: 'http://oauth2.googleapis.com/token',
      }),
    ).toThrow('TTS_GCP_TOKEN_URI must use HTTPS');
  });

  it('normalizes escaped newlines in private key', () => {
    const normalized = normalizePrivateKey(TEST_PRIVATE_KEY);
    expect(normalized).toContain('\n');
    expect(normalized).not.toContain('\\n');
  });

  it('detects placeholder values reliably', () => {
    expect(isPlaceholderValue('your-value-here')).toBe(true);
    expect(isPlaceholderValue('real_api_key_123456')).toBe(false);
  });
});
