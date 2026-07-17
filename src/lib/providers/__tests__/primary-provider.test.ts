/**
 * Primary TTS Provider Tests
 *
 * Three test layers:
 *   1. Contract tests — the shared ITTSProvider contract suite
 *   2. HTTP behaviour — mocked `fetch` verifying error mapping,
 *      quality-tier model selection, and response parsing
 *   3. Gated integration — real API calls (skipped unless
 *      TTS_PRIMARY_API_KEY is set in the environment)
 *
 * @see docs/sprints/phase-2-core-tts/S2.05-first-tts-provider.md §3.7
 *
 * Sprint: S2.05 — First TTS Provider Integration
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { PrimaryTTSProvider } from '@/lib/providers/primary-provider';
import type { PrimaryProviderConfig } from '@/lib/providers/config/primary-config';
import { ProviderError } from '@/lib/providers/types';
import type { TTSRequest, CostEstimateRequest } from '@/lib/providers/types';
import { runProviderContractTests } from './contract.test';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Default config overrides for tests — fake key, no real API calls */
const TEST_CONFIG: PrimaryProviderConfig = {
  apiKey: 'test-key-abc123',
  apiUrl: 'https://api.openai.com/v1',
  modelStandard: 'tts-1',
  modelHigh: 'tts-1-hd',
  defaultVoice: 'alloy',
  timeoutMs: 8000,
  maxRetries: 0, // no retries in unit tests for predictable assertions
};

function createTestProvider(overrides?: Partial<PrimaryProviderConfig>): PrimaryTTSProvider {
  return new PrimaryTTSProvider({ ...TEST_CONFIG, ...overrides });
}

function validRequest(overrides?: Partial<TTSRequest>): TTSRequest {
  return {
    text: 'Hello, this is a test sentence for TTS generation.',
    format: 'mp3',
    qualityTier: 'standard',
    ...overrides,
  };
}

/**
 * Build a mock `Response` whose `arrayBuffer()` returns the given data.
 */
function mockAudioResponse(bytes: number = 4096, status: number = 200): Response {
  const buf = new ArrayBuffer(bytes);
  // Fill with non-zero data so Buffer.length > 0
  new Uint8Array(buf).fill(0xff);

  return new Response(buf, {
    status,
    statusText: 'OK',
    headers: { 'Content-Type': 'audio/mpeg' },
  });
}

/**
 * Build a mock error `Response` with JSON body.
 */
function mockErrorResponse(status: number, message: string = 'Something went wrong'): Response {
  return new Response(JSON.stringify({ error: { message } }), {
    status,
    statusText: 'Error',
    headers: { 'Content-Type': 'application/json' },
  });
}

// ---------------------------------------------------------------------------
// 1. Contract test suite — validates PrimaryTTSProvider against the
//    shared ITTSProvider contract (identity, capabilities, generate, etc.)
// ---------------------------------------------------------------------------

// We need fetch mocked for the contract tests since PrimaryTTSProvider
// actually calls fetch.
describe('PrimaryTTSProvider — Contract Suite', () => {
  beforeEach(() => {
    vi.spyOn(global, 'fetch').mockResolvedValue(mockAudioResponse());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  runProviderContractTests('PrimaryTTSProvider', () => createTestProvider());
});

// ---------------------------------------------------------------------------
// 2. HTTP behaviour tests
// ---------------------------------------------------------------------------

describe('PrimaryTTSProvider — HTTP behaviour', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(mockAudioResponse());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ===================================================================
  // 2.1  Request mapping
  // ===================================================================

  describe('request mapping', () => {
    it('sends POST to /audio/speech with correct headers', async () => {
      const provider = createTestProvider();
      await provider.generateSpeech(validRequest());

      expect(fetchSpy).toHaveBeenCalledOnce();
      const [url, init] = fetchSpy.mock.calls[0]!;
      expect(url).toBe('https://api.openai.com/v1/audio/speech');
      expect((init as RequestInit).method).toBe('POST');

      const headers = (init as RequestInit).headers as Record<string, string>;
      expect(headers['Authorization']).toBe('Bearer test-key-abc123');
      expect(headers['Content-Type']).toBe('application/json');
    });

    it('maps standard quality to tts-1 model', async () => {
      const provider = createTestProvider();
      await provider.generateSpeech(validRequest({ qualityTier: 'standard' }));

      const body = JSON.parse((fetchSpy.mock.calls[0]![1] as RequestInit).body as string);
      expect(body.model).toBe('tts-1');
    });

    it('maps high quality to tts-1-hd model', async () => {
      const provider = createTestProvider();
      await provider.generateSpeech(validRequest({ qualityTier: 'high' }));

      const body = JSON.parse((fetchSpy.mock.calls[0]![1] as RequestInit).body as string);
      expect(body.model).toBe('tts-1-hd');
    });

    it('uses default voice when voiceId is not specified', async () => {
      const provider = createTestProvider({ defaultVoice: 'nova' });
      await provider.generateSpeech(validRequest());

      const body = JSON.parse((fetchSpy.mock.calls[0]![1] as RequestInit).body as string);
      expect(body.voice).toBe('nova');
    });

    it('uses voiceId from request when specified', async () => {
      const provider = createTestProvider();
      await provider.generateSpeech(validRequest({ voiceId: 'echo' }));

      const body = JSON.parse((fetchSpy.mock.calls[0]![1] as RequestInit).body as string);
      expect(body.voice).toBe('echo');
    });

    it('sends input text and response_format in body', async () => {
      const provider = createTestProvider();
      await provider.generateSpeech(validRequest({ text: 'Test text', format: 'wav' }));

      const body = JSON.parse((fetchSpy.mock.calls[0]![1] as RequestInit).body as string);
      expect(body.input).toBe('Test text');
      expect(body.response_format).toBe('wav');
    });
  });

  // ===================================================================
  // 2.2  Response parsing
  // ===================================================================

  describe('response parsing', () => {
    it('returns Buffer with correct format', async () => {
      const provider = createTestProvider();
      const result = await provider.generateSpeech(validRequest({ format: 'mp3' }));

      expect(result.audio).toBeInstanceOf(Buffer);
      expect(result.audio.length).toBe(4096);
      expect(result.format).toBe('mp3');
    });

    it('estimates positive duration', async () => {
      const provider = createTestProvider();
      const result = await provider.generateSpeech(validRequest());

      expect(result.durationSec).toBeGreaterThan(0);
    });

    it('reports sampleRate of 24000', async () => {
      const provider = createTestProvider();
      const result = await provider.generateSpeech(validRequest());

      expect(result.sampleRate).toBe(24000);
    });

    it('includes provider metadata', async () => {
      const provider = createTestProvider();
      const result = await provider.generateSpeech(validRequest({ qualityTier: 'high' }));

      expect(result.metadata).toMatchObject({
        provider: 'openai-tts',
        model: 'tts-1-hd',
        qualityTier: 'high',
      });
    });

    it('throws PROVIDER_UNAVAILABLE for empty audio response', async () => {
      fetchSpy.mockResolvedValueOnce(mockAudioResponse(0));
      const provider = createTestProvider();

      await expect(provider.generateSpeech(validRequest())).rejects.toMatchObject({
        code: 'PROVIDER_UNAVAILABLE',
        providerSlug: 'openai-tts',
      });
    });
  });

  // ===================================================================
  // 2.3  Error mapping (S2.05 §3.4)
  // ===================================================================

  describe('error mapping', () => {
    it('maps 400 → INVALID_REQUEST (not retryable)', async () => {
      fetchSpy.mockResolvedValueOnce(mockErrorResponse(400, 'Invalid input'));
      const provider = createTestProvider();

      try {
        await provider.generateSpeech(validRequest());
        expect.fail('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ProviderError);
        const pe = err as ProviderError;
        expect(pe.code).toBe('INVALID_REQUEST');
        expect(pe.statusCode).toBe(400);
        expect(pe.retryable).toBe(false);
        expect(pe.providerSlug).toBe('openai-tts');
      }
    });

    it('maps 401 → AUTHENTICATION_ERROR (not retryable)', async () => {
      fetchSpy.mockResolvedValueOnce(mockErrorResponse(401, 'Invalid API key'));
      const provider = createTestProvider();

      try {
        await provider.generateSpeech(validRequest());
        expect.fail('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ProviderError);
        const pe = err as ProviderError;
        expect(pe.code).toBe('AUTHENTICATION_ERROR');
        expect(pe.statusCode).toBe(401);
        expect(pe.retryable).toBe(false);
      }
    });

    it('maps 403 → AUTHENTICATION_ERROR (not retryable)', async () => {
      fetchSpy.mockResolvedValueOnce(mockErrorResponse(403, 'Forbidden'));
      const provider = createTestProvider();

      try {
        await provider.generateSpeech(validRequest());
        expect.fail('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ProviderError);
        expect((err as ProviderError).code).toBe('AUTHENTICATION_ERROR');
        expect((err as ProviderError).statusCode).toBe(403);
      }
    });

    it('maps 429 → RATE_LIMITED (retryable)', async () => {
      fetchSpy.mockResolvedValueOnce(mockErrorResponse(429, 'Rate limit exceeded'));
      const provider = createTestProvider();

      try {
        await provider.generateSpeech(validRequest());
        expect.fail('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ProviderError);
        const pe = err as ProviderError;
        expect(pe.code).toBe('RATE_LIMITED');
        expect(pe.statusCode).toBe(429);
        expect(pe.retryable).toBe(true);
      }
    });

    it('maps 500 → PROVIDER_UNAVAILABLE (retryable)', async () => {
      fetchSpy.mockResolvedValueOnce(mockErrorResponse(500, 'Internal server error'));
      const provider = createTestProvider();

      try {
        await provider.generateSpeech(validRequest());
        expect.fail('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ProviderError);
        const pe = err as ProviderError;
        expect(pe.code).toBe('PROVIDER_UNAVAILABLE');
        expect(pe.statusCode).toBe(500);
        expect(pe.retryable).toBe(true);
      }
    });

    it('maps 503 → PROVIDER_UNAVAILABLE (retryable)', async () => {
      fetchSpy.mockResolvedValueOnce(mockErrorResponse(503, 'Service unavailable'));
      const provider = createTestProvider();

      try {
        await provider.generateSpeech(validRequest());
        expect.fail('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ProviderError);
        expect((err as ProviderError).code).toBe('PROVIDER_UNAVAILABLE');
        expect((err as ProviderError).retryable).toBe(true);
      }
    });

    it('maps network error → NETWORK_ERROR (retryable)', async () => {
      fetchSpy.mockRejectedValueOnce(new TypeError('fetch failed'));
      const provider = createTestProvider();

      try {
        await provider.generateSpeech(validRequest());
        expect.fail('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ProviderError);
        const pe = err as ProviderError;
        expect(pe.code).toBe('NETWORK_ERROR');
        expect(pe.retryable).toBe(true);
        expect(pe.providerSlug).toBe('openai-tts');
      }
    });

    it('includes error detail from JSON response body', async () => {
      fetchSpy.mockResolvedValueOnce(mockErrorResponse(400, 'The input text is too long'));
      const provider = createTestProvider();

      try {
        await provider.generateSpeech(validRequest());
        expect.fail('Should have thrown');
      } catch (err) {
        expect((err as ProviderError).message).toContain('The input text is too long');
      }
    });

    it('handles non-JSON error response gracefully', async () => {
      fetchSpy.mockResolvedValueOnce(
        new Response('Bad Gateway', {
          status: 502,
          statusText: 'Bad Gateway',
        }),
      );
      const provider = createTestProvider();

      try {
        await provider.generateSpeech(validRequest());
        expect.fail('Should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ProviderError);
        expect((err as ProviderError).code).toBe('PROVIDER_UNAVAILABLE');
      }
    });
  });

  // ===================================================================
  // 2.4  Input validation
  // ===================================================================

  describe('input validation', () => {
    it('rejects empty text with INVALID_REQUEST', async () => {
      const provider = createTestProvider();

      await expect(provider.generateSpeech(validRequest({ text: '' }))).rejects.toMatchObject({
        code: 'INVALID_REQUEST',
        providerSlug: 'openai-tts',
      });

      // fetch should NOT be called for validation errors
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('rejects text exceeding maxCharacters', async () => {
      const provider = createTestProvider();
      const longText = 'x'.repeat(4097);

      await expect(provider.generateSpeech(validRequest({ text: longText }))).rejects.toMatchObject(
        { code: 'INVALID_REQUEST' },
      );

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('accepts text exactly at maxCharacters limit', async () => {
      const provider = createTestProvider();
      const text = 'x'.repeat(4096);

      const result = await provider.generateSpeech(validRequest({ text }));
      expect(result.audio.length).toBeGreaterThan(0);
    });
  });

  // ===================================================================
  // 2.5  Health check
  // ===================================================================

  describe('healthCheck', () => {
    it('returns healthy: true when API responds OK', async () => {
      const provider = createTestProvider();
      const result = await provider.healthCheck();

      expect(result.healthy).toBe(true);
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.message).toBeDefined();
    });

    it('returns healthy: false when API returns error', async () => {
      fetchSpy.mockResolvedValueOnce(mockErrorResponse(401, 'Invalid API key'));
      const provider = createTestProvider();
      const result = await provider.healthCheck();

      expect(result.healthy).toBe(false);
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    });

    it('returns healthy: false on network failure', async () => {
      fetchSpy.mockRejectedValueOnce(new Error('Network unreachable'));
      const provider = createTestProvider();
      const result = await provider.healthCheck();

      expect(result.healthy).toBe(false);
    });

    it('sends a lightweight request to /audio/speech', async () => {
      const provider = createTestProvider();
      await provider.healthCheck();

      expect(fetchSpy).toHaveBeenCalledOnce();
      const body = JSON.parse((fetchSpy.mock.calls[0]![1] as RequestInit).body as string);
      expect(body.input).toBe('ok');
      expect(body.model).toBe('tts-1');
    });
  });

  // ===================================================================
  // 2.6  Cost estimation
  // ===================================================================

  describe('estimateCost', () => {
    function costReq(overrides?: Partial<CostEstimateRequest>): CostEstimateRequest {
      return {
        characterCount: 400,
        qualityTier: 'standard',
        useCloning: false,
        useStyle: false,
        ...overrides,
      };
    }

    it('estimates tokens based on character count', async () => {
      const provider = createTestProvider();
      const est = await provider.estimateCost(costReq({ characterCount: 400 }));
      // 400 chars / 4 = 100 tokens
      expect(est.estimatedTokens).toBe(100);
      expect(est.breakdown.base).toBe(100);
    });

    it('high quality costs more than standard', async () => {
      const provider = createTestProvider();
      const std = await provider.estimateCost(costReq({ qualityTier: 'standard' }));
      const high = await provider.estimateCost(costReq({ qualityTier: 'high' }));
      expect(high.estimatedTokens).toBeGreaterThan(std.estimatedTokens);
    });

    it('cloning adds cost', async () => {
      const provider = createTestProvider();
      const without = await provider.estimateCost(costReq({ useCloning: false }));
      const withClone = await provider.estimateCost(costReq({ useCloning: true }));
      expect(withClone.estimatedTokens).toBeGreaterThan(without.estimatedTokens);
    });

    it('style adds cost', async () => {
      const provider = createTestProvider();
      const without = await provider.estimateCost(costReq({ useStyle: false }));
      const withStyle = await provider.estimateCost(costReq({ useStyle: true }));
      expect(withStyle.estimatedTokens).toBeGreaterThan(without.estimatedTokens);
    });
  });

  // ===================================================================
  // 2.7  Feature support verification
  // ===================================================================

  describe('feature support verification', () => {
    it('cloneVoice returns a valid response', async () => {
      const provider = createTestProvider();

      const response = await provider.cloneVoice({
        sampleAudio: Buffer.from('test'),
        sampleFormat: 'wav',
        name: 'Test',
      });

      expect(response.providerVoiceId).toBeTruthy();
      expect(response.embeddingData).toBeDefined();
      expect(response.metadata).toBeDefined();
    });

    it('generateWithStyle returns styled audio (S3.07)', async () => {
      const provider = createTestProvider();

      const response = await provider.generateWithStyle({
        text: 'Hello',
        format: 'mp3',
        voiceId: 'test',
        qualityTier: 'standard',
        styleParams: { pitch: 0, speed: 1, intensity: 0.5 },
      });

      expect(response.audio).toBeInstanceOf(Buffer);
      expect(response.audio.length).toBeGreaterThan(0);
      expect(response.format).toBe('mp3');
    });
  });
});

// ---------------------------------------------------------------------------
// 3. Config tests
// ---------------------------------------------------------------------------

describe('PrimaryTTSProvider — config', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('strips trailing slashes from apiUrl', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(mockAudioResponse());

    const provider = createTestProvider({
      apiUrl: 'https://api.openai.com/v1/',
    });
    await provider.generateSpeech(validRequest());

    const [url] = fetchSpy.mock.calls[0]!;
    expect(url).toBe('https://api.openai.com/v1/audio/speech');
  });

  it('uses custom model names when configured', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(mockAudioResponse());

    const provider = createTestProvider({
      modelStandard: 'custom-std',
      modelHigh: 'custom-hd',
    });
    await provider.generateSpeech(validRequest({ qualityTier: 'high' }));

    const body = JSON.parse((fetchSpy.mock.calls[0]![1] as RequestInit).body as string);
    expect(body.model).toBe('custom-hd');
  });
});

// ---------------------------------------------------------------------------
// 4. Gated integration test — only runs when API key is set
// ---------------------------------------------------------------------------

const HAS_API_KEY = Boolean(process.env.TTS_PRIMARY_API_KEY);

describe.skipIf(!HAS_API_KEY)('PrimaryTTSProvider — LIVE integration', () => {
  it('generates real speech from the OpenAI API', async () => {
    const provider = new PrimaryTTSProvider();
    const result = await provider.generateSpeech({
      text: 'Integration test.',
      format: 'mp3',
      qualityTier: 'standard',
    });

    expect(result.audio).toBeInstanceOf(Buffer);
    expect(result.audio.length).toBeGreaterThan(100);
    expect(result.format).toBe('mp3');
    expect(result.durationSec).toBeGreaterThan(0);
  }, 15_000); // generous timeout for real API

  it('health check reports healthy', async () => {
    const provider = new PrimaryTTSProvider();
    const result = await provider.healthCheck();

    expect(result.healthy).toBe(true);
    expect(result.latencyMs).toBeGreaterThan(0);
  }, 15_000);
});
