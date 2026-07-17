/**
 * Provider Health Checker Tests
 *
 * Tests for the health checker that probes registered providers and
 * updates circuit breaker state + DB records:
 *   - checkAll() runs health checks in parallel
 *   - checkOne() probes a provider and persists results
 *   - Circuit breaker state updates based on health
 *   - DB persistence (best-effort — errors don't break the check)
 *
 * @see src/lib/providers/health-checker.ts
 *
 * Sprint: S2.10 — Second Provider + Fallback
 */

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

import { ProviderHealthChecker } from '@/lib/providers/health-checker';
import type { HealthCheckerDeps } from '@/lib/providers/health-checker';
import { ProviderRegistry } from '@/lib/providers/registry';
import { CircuitBreakerManager } from '@/lib/providers/circuit-breaker-manager';
import type {
  ITTSProvider,
  ProviderCapabilities,
  TTSRequest,
  TTSResponse,
  CloneRequest,
  CloneResponse,
  StyleRequest,
  HealthCheckResult,
  CostEstimateRequest,
  CostEstimate,
} from '@/lib/providers/types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeProvider(
  slug: string,
  healthResult: HealthCheckResult = { healthy: true, latencyMs: 50 },
): ITTSProvider {
  const caps: ProviderCapabilities = {
    tts: true,
    voiceCloning: false,
    styleSynthesis: false,
    supportedFormats: ['mp3'],
    maxCharacters: 5000,
    estimatedLatencyMs: 200,
  };

  return {
    slug,
    name: `Provider ${slug}`,
    capabilities: caps,
    generateSpeech: vi.fn(
      async (_req: TTSRequest): Promise<TTSResponse> => ({
        audio: Buffer.alloc(10),
        format: 'mp3',
        durationSec: 1,
        sampleRate: 24000,
        metadata: {},
      }),
    ),
    cloneVoice: vi.fn(async (_req: CloneRequest): Promise<CloneResponse> => {
      throw new Error('Not supported');
    }),
    generateWithStyle: vi.fn(async (_req: StyleRequest): Promise<TTSResponse> => {
      throw new Error('Not supported');
    }),
    healthCheck: vi.fn(async (): Promise<HealthCheckResult> => healthResult),
    estimateCost: vi.fn(
      async (_req: CostEstimateRequest): Promise<CostEstimate> => ({
        estimatedTokens: 10,
        breakdown: {},
      }),
    ),
  };
}

function makeDeps(overrides: Partial<HealthCheckerDeps> = {}): HealthCheckerDeps {
  return {
    getProviderIdBySlug: vi.fn(async (slug: string) => `id-${slug}`),
    recordHealthCheck: vi.fn(async () => {}),
    insertHealthLog: vi.fn(async () => {}),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ProviderHealthChecker', () => {
  let registry: ProviderRegistry;
  let cbManager: CircuitBreakerManager;

  beforeEach(() => {
    ProviderRegistry.resetInstance();
    CircuitBreakerManager.resetInstance();
    registry = ProviderRegistry.getInstance();
    cbManager = CircuitBreakerManager.getInstance();
  });

  afterEach(() => {
    ProviderRegistry.resetInstance();
    CircuitBreakerManager.resetInstance();
  });

  // =========================================================================
  // checkAll
  // =========================================================================

  describe('checkAll', () => {
    it('returns a report with all healthy providers', async () => {
      const a = makeProvider('openai-tts');
      const b = makeProvider('elevenlabs-tts');
      registry.register(a);
      registry.register(b);

      const deps = makeDeps();
      const checker = new ProviderHealthChecker(registry, cbManager, deps);

      const report = await checker.checkAll();

      expect(report.totalProviders).toBe(2);
      expect(report.healthyCount).toBe(2);
      expect(report.unhealthyCount).toBe(0);
      expect(report.results).toHaveLength(2);
    });

    it('counts unhealthy providers correctly', async () => {
      const healthy = makeProvider('openai-tts');
      const unhealthy = makeProvider('elevenlabs-tts', {
        healthy: false,
        latencyMs: 0,
        message: 'Connection refused',
      });
      registry.register(healthy);
      registry.register(unhealthy);

      const deps = makeDeps();
      const checker = new ProviderHealthChecker(registry, cbManager, deps);

      const report = await checker.checkAll();

      expect(report.healthyCount).toBe(1);
      expect(report.unhealthyCount).toBe(1);
    });

    it('returns an empty report when no providers are registered', async () => {
      const deps = makeDeps();
      const checker = new ProviderHealthChecker(registry, cbManager, deps);

      const report = await checker.checkAll();

      expect(report.totalProviders).toBe(0);
      expect(report.results).toHaveLength(0);
    });
  });

  // =========================================================================
  // checkOne
  // =========================================================================

  describe('checkOne', () => {
    it('calls provider.healthCheck()', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps();
      const checker = new ProviderHealthChecker(registry, cbManager, deps);

      const entry = await checker.checkOne(provider);

      expect(provider.healthCheck).toHaveBeenCalledOnce();
      expect(entry.healthy).toBe(true);
      expect(entry.latencyMs).toBe(50);
      expect(entry.providerSlug).toBe('openai-tts');
    });

    it('persists to DB via deps', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps();
      const checker = new ProviderHealthChecker(registry, cbManager, deps);

      await checker.checkOne(provider);

      expect(deps.getProviderIdBySlug).toHaveBeenCalledWith('openai-tts');
      expect(deps.recordHealthCheck).toHaveBeenCalledWith('id-openai-tts', true, 50, undefined);
      expect(deps.insertHealthLog).toHaveBeenCalledOnce();
    });

    it('records unhealthy check with error message', async () => {
      const provider = makeProvider('elevenlabs-tts', {
        healthy: false,
        latencyMs: 0,
        message: 'API timeout',
      });
      registry.register(provider);

      const deps = makeDeps();
      const checker = new ProviderHealthChecker(registry, cbManager, deps);

      const entry = await checker.checkOne(provider);

      expect(entry.healthy).toBe(false);
      expect(entry.message).toBe('API timeout');
    });

    it('handles healthCheck throwing an exception', async () => {
      const provider = makeProvider('openai-tts');
      (provider.healthCheck as ReturnType<typeof vi.fn>).mockRejectedValue(
        new Error('Network error'),
      );
      registry.register(provider);

      const deps = makeDeps();
      const checker = new ProviderHealthChecker(registry, cbManager, deps);

      const entry = await checker.checkOne(provider);

      expect(entry.healthy).toBe(false);
      expect(entry.latencyMs).toBe(0);
    });
  });

  // =========================================================================
  // Circuit breaker integration
  // =========================================================================

  describe('circuit breaker updates', () => {
    it('transitions open breaker to half_open on healthy check', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);
      cbManager.forceState('openai-tts', 'open');

      const deps = makeDeps();
      const checker = new ProviderHealthChecker(registry, cbManager, deps);

      await checker.checkOne(provider);

      expect(cbManager.getState('openai-tts')).toBe('half_open');
    });

    it('does not change closed breaker on healthy check', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const deps = makeDeps();
      const checker = new ProviderHealthChecker(registry, cbManager, deps);

      await checker.checkOne(provider);

      expect(cbManager.getState('openai-tts')).toBe('closed');
    });
  });

  // =========================================================================
  // DB persistence resilience
  // =========================================================================

  describe('DB persistence resilience', () => {
    it('still returns a result when DB persistence fails', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const deps = makeDeps({
        recordHealthCheck: vi.fn(async () => {
          throw new Error('DB write failed');
        }),
      });
      const checker = new ProviderHealthChecker(registry, cbManager, deps);

      const entry = await checker.checkOne(provider);

      expect(entry.healthy).toBe(true);
      expect(entry.providerSlug).toBe('openai-tts');

      consoleError.mockRestore();
    });

    it('still returns a result when provider ID lookup fails', async () => {
      const provider = makeProvider('openai-tts');
      registry.register(provider);

      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      const deps = makeDeps({
        getProviderIdBySlug: vi.fn(async () => null),
      });
      const checker = new ProviderHealthChecker(registry, cbManager, deps);

      const entry = await checker.checkOne(provider);

      expect(entry.healthy).toBe(true);
      // DB methods should not be called when provider ID is null
      expect(deps.recordHealthCheck).not.toHaveBeenCalled();

      consoleError.mockRestore();
    });
  });
});
