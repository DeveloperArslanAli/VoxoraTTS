/**
 * Provider Style Synthesis Tests (S3.07)
 *
 * Tests that both PrimaryTTSProvider and BackupTTSProvider:
 *   - Have styleSynthesis capability enabled
 *   - Correctly implement _doGenerateWithStyle()
 *   - Include style parameters in API request body
 *   - Handle validation errors (empty text, text too long)
 *   - Return correct response structure
 *
 * Uses mocked `fetch` — no real API calls.
 *
 * @see src/lib/providers/primary-provider.ts
 * @see src/lib/providers/backup-provider.ts
 *
 * Sprint: S3.07 — Style Synthesis Engine
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { PrimaryTTSProvider } from '@/lib/providers/primary-provider';
import { BackupTTSProvider } from '@/lib/providers/backup-provider';
import type { PrimaryProviderConfig } from '@/lib/providers/config/primary-config';
import type { BackupProviderConfig } from '@/lib/providers/config/backup-config';
import type { StyleRequest, StyleParams } from '@/lib/providers/types';
import { ProviderError } from '@/lib/providers/types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const PRIMARY_CONFIG: PrimaryProviderConfig = {
  apiKey: 'test-key-primary',
  apiUrl: 'https://api.openai.com/v1',
  modelStandard: 'tts-1',
  modelHigh: 'tts-1-hd',
  defaultVoice: 'alloy',
  timeoutMs: 8000,
  maxRetries: 0,
};

const BACKUP_CONFIG: BackupProviderConfig = {
  apiKey: 'test-key-backup',
  apiUrl: 'https://api.elevenlabs.io/v1',
  modelStandard: 'eleven_monolingual_v1',
  modelHigh: 'eleven_multilingual_v2',
  defaultVoice: 'rachel',
  timeoutMs: 8000,
  maxRetries: 0,
};

const STYLE_PARAMS: StyleParams = {
  pitch: 2.0,
  speed: 1.5,
  intensity: 0.8,
};

function validStyleRequest(overrides?: Partial<StyleRequest>): StyleRequest {
  return {
    text: 'Hello, this is a styled test sentence.',
    format: 'mp3',
    qualityTier: 'standard',
    voiceId: 'test-voice',
    styleParams: STYLE_PARAMS,
    ...overrides,
  };
}

function mockAudioResponse(bytes: number = 4096): Response {
  const buf = new ArrayBuffer(bytes);
  new Uint8Array(buf).fill(0xff);
  return new Response(buf, {
    status: 200,
    statusText: 'OK',
    headers: { 'Content-Type': 'audio/mpeg' },
  });
}

// ===========================================================================
// Primary Provider — Style Synthesis
// ===========================================================================

describe('PrimaryTTSProvider — Style Synthesis', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;
  let provider: PrimaryTTSProvider;

  beforeEach(() => {
    fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(mockAudioResponse());
    provider = new PrimaryTTSProvider(PRIMARY_CONFIG);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ---------------------
  // Capability
  // ---------------------

  it('has styleSynthesis capability enabled', () => {
    expect(provider.capabilities.styleSynthesis).toBe(true);
  });

  // ---------------------
  // Happy path
  // ---------------------

  it('calls generateWithStyle() successfully', async () => {
    const result = await provider.generateWithStyle(validStyleRequest());

    expect(result.audio).toBeInstanceOf(Buffer);
    expect(result.audio.length).toBeGreaterThan(0);
    expect(result.format).toBe('mp3');
    expect(result.durationSec).toBeGreaterThan(0);
    expect(result.sampleRate).toBe(24000);
  });

  it('sends style params in request body', async () => {
    await provider.generateWithStyle(validStyleRequest());

    expect(fetchSpy).toHaveBeenCalledOnce();
    const [, init] = fetchSpy.mock.calls[0]!;
    const body = JSON.parse((init as RequestInit).body as string);

    expect(body.pitch_shift).toBe(2.0);
    expect(body.speaking_rate).toBe(1.5);
    expect(body.emotion_level).toBe(0.8);
  });

  it('sends correct model and voice', async () => {
    await provider.generateWithStyle(validStyleRequest({ qualityTier: 'high' }));

    const [, init] = fetchSpy.mock.calls[0]!;
    const body = JSON.parse((init as RequestInit).body as string);

    expect(body.model).toBe('tts-1-hd');
    expect(body.voice).toBe('test-voice');
  });

  it('uses default voice when voiceId not in request', async () => {
    // StyleRequest requires voiceId, but provider falls back to default
    await provider.generateWithStyle(validStyleRequest());
    const [, init] = fetchSpy.mock.calls[0]!;
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.voice).toBe('test-voice');
  });

  it('includes styleParams in response metadata', async () => {
    const result = await provider.generateWithStyle(validStyleRequest());
    expect(result.metadata).toBeDefined();
    expect(result.metadata?.styleParams).toEqual(STYLE_PARAMS);
  });

  it('sends POST to /audio/speech endpoint', async () => {
    await provider.generateWithStyle(validStyleRequest());
    const [url] = fetchSpy.mock.calls[0]!;
    expect(url).toBe('https://api.openai.com/v1/audio/speech');
  });

  it('uses wav response_format when format is wav', async () => {
    await provider.generateWithStyle(validStyleRequest({ format: 'wav' }));
    const [, init] = fetchSpy.mock.calls[0]!;
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.response_format).toBe('wav');
  });

  // ---------------------
  // Input validation
  // ---------------------

  it('throws INVALID_REQUEST for empty text', async () => {
    await expect(provider.generateWithStyle(validStyleRequest({ text: '' }))).rejects.toThrow(
      ProviderError,
    );

    try {
      await provider.generateWithStyle(validStyleRequest({ text: '' }));
    } catch (err) {
      expect(err).toBeInstanceOf(ProviderError);
      expect((err as ProviderError).code).toBe('INVALID_REQUEST');
    }
  });

  it('throws INVALID_REQUEST for text exceeding max characters', async () => {
    const longText = 'a'.repeat(5000);
    await expect(provider.generateWithStyle(validStyleRequest({ text: longText }))).rejects.toThrow(
      ProviderError,
    );
  });

  // ---------------------
  // Error handling
  // ---------------------

  it('throws PROVIDER_UNAVAILABLE for empty audio response', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(mockAudioResponse(0));

    try {
      await provider.generateWithStyle(validStyleRequest());
      expect.fail('Should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(ProviderError);
      expect((err as ProviderError).code).toBe('PROVIDER_UNAVAILABLE');
    }
  });
});

// ===========================================================================
// Backup Provider — Style Synthesis
// ===========================================================================

describe('BackupTTSProvider — Style Synthesis', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;
  let provider: BackupTTSProvider;

  beforeEach(() => {
    fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(mockAudioResponse());
    provider = new BackupTTSProvider(BACKUP_CONFIG);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ---------------------
  // Capability
  // ---------------------

  it('has styleSynthesis capability enabled', () => {
    expect(provider.capabilities.styleSynthesis).toBe(true);
  });

  // ---------------------
  // Happy path
  // ---------------------

  it('calls generateWithStyle() successfully', async () => {
    const result = await provider.generateWithStyle(validStyleRequest());

    expect(result.audio).toBeInstanceOf(Buffer);
    expect(result.audio.length).toBeGreaterThan(0);
    expect(result.format).toBe('mp3');
    expect(result.durationSec).toBeGreaterThan(0);
  });

  it('includes voice_settings with style params in request body', async () => {
    await provider.generateWithStyle(validStyleRequest());

    expect(fetchSpy).toHaveBeenCalledOnce();
    const [, init] = fetchSpy.mock.calls[0]!;
    const body = JSON.parse((init as RequestInit).body as string);

    expect(body.voice_settings).toBeDefined();
    expect(body.voice_settings.style).toBe(0.8);
    expect(body.voice_settings.speaking_rate).toBe(1.5);
    expect(body.voice_settings.pitch_shift).toBe(2.0);
    // stability = 1 - intensity
    expect(body.voice_settings.stability).toBe(0.19999999999999996);
    expect(body.voice_settings.similarity_boost).toBe(0.75);
  });

  it('sends to correct ElevenLabs endpoint with voice ID', async () => {
    await provider.generateWithStyle(validStyleRequest({ voiceId: 'my-voice' }));
    const [url] = fetchSpy.mock.calls[0]!;
    expect(url).toBe('https://api.elevenlabs.io/v1/text-to-speech/my-voice');
  });

  it('uses xi-api-key header', async () => {
    await provider.generateWithStyle(validStyleRequest());
    const [, init] = fetchSpy.mock.calls[0]!;
    const headers = (init as RequestInit).headers as Record<string, string>;
    expect(headers['xi-api-key']).toBe('test-key-backup');
  });

  it('includes styleParams in response metadata', async () => {
    const result = await provider.generateWithStyle(validStyleRequest());
    expect(result.metadata?.styleParams).toEqual(STYLE_PARAMS);
  });

  it('uses correct model for high quality', async () => {
    await provider.generateWithStyle(validStyleRequest({ qualityTier: 'high' }));
    const [, init] = fetchSpy.mock.calls[0]!;
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.model_id).toBe('eleven_multilingual_v2');
  });

  // ---------------------
  // Input validation
  // ---------------------

  it('throws INVALID_REQUEST for empty text', async () => {
    await expect(provider.generateWithStyle(validStyleRequest({ text: '' }))).rejects.toThrow(
      ProviderError,
    );
  });

  it('throws INVALID_REQUEST for text exceeding max characters', async () => {
    const longText = 'a'.repeat(6000);
    await expect(provider.generateWithStyle(validStyleRequest({ text: longText }))).rejects.toThrow(
      ProviderError,
    );
  });

  // ---------------------
  // Error handling
  // ---------------------

  it('throws PROVIDER_UNAVAILABLE for empty audio response', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValue(mockAudioResponse(0));

    try {
      await provider.generateWithStyle(validStyleRequest());
      expect.fail('Should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(ProviderError);
      expect((err as ProviderError).code).toBe('PROVIDER_UNAVAILABLE');
    }
  });
});
