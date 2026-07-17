import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ProviderRoutingSnapshot } from '@/lib/orchestrator';
import {
  __resetProviderRoutingSnapshotCacheForTests,
  getProviderRoutingSnapshotCached,
  invalidateProviderRoutingSnapshotCache,
} from '@/lib/services/provider-routing-snapshot-cache';

function makeSnapshot(tag: string): ProviderRoutingSnapshot {
  return {
    generatedAt: `2026-04-17T00:00:00.000Z#${tag}`,
    providersBySlug: {
      elevenlabs: {
        enabled: true,
        weight: 100,
        priority: 1,
        qualityTier: 'high',
        healthy: true,
      },
    },
  };
}

afterEach(() => {
  __resetProviderRoutingSnapshotCacheForTests();
  vi.clearAllMocks();
});

describe('provider-routing-snapshot-cache', () => {
  it('returns cached snapshot within TTL', async () => {
    const loadSnapshot = vi.fn().mockResolvedValue(makeSnapshot('v1'));

    const first = await getProviderRoutingSnapshotCached(loadSnapshot, {
      nowMs: 1000,
      ttlMs: 30_000,
    });
    const second = await getProviderRoutingSnapshotCached(loadSnapshot, {
      nowMs: 1500,
      ttlMs: 30_000,
    });

    expect(first).toEqual(second);
    expect(loadSnapshot).toHaveBeenCalledTimes(1);
  });

  it('refreshes snapshot after TTL expires', async () => {
    const loadSnapshot = vi
      .fn<() => Promise<ProviderRoutingSnapshot | null>>()
      .mockResolvedValueOnce(makeSnapshot('v1'))
      .mockResolvedValueOnce(makeSnapshot('v2'));

    const first = await getProviderRoutingSnapshotCached(loadSnapshot, {
      nowMs: 1000,
      ttlMs: 1000,
    });

    const second = await getProviderRoutingSnapshotCached(loadSnapshot, {
      nowMs: 2501,
      ttlMs: 1000,
    });

    expect(first?.generatedAt).not.toEqual(second?.generatedAt);
    expect(loadSnapshot).toHaveBeenCalledTimes(2);
  });

  it('invalidates cache explicitly', async () => {
    const loadSnapshot = vi
      .fn<() => Promise<ProviderRoutingSnapshot | null>>()
      .mockResolvedValueOnce(makeSnapshot('v1'))
      .mockResolvedValueOnce(makeSnapshot('v2'));

    const first = await getProviderRoutingSnapshotCached(loadSnapshot, {
      nowMs: 1000,
      ttlMs: 30_000,
    });

    invalidateProviderRoutingSnapshotCache();

    const second = await getProviderRoutingSnapshotCached(loadSnapshot, {
      nowMs: 1500,
      ttlMs: 30_000,
    });

    expect(first?.generatedAt).not.toEqual(second?.generatedAt);
    expect(loadSnapshot).toHaveBeenCalledTimes(2);
  });

  it('deduplicates concurrent cache misses', async () => {
    const loadSnapshot = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return makeSnapshot('v1');
    });

    const [first, second] = await Promise.all([
      getProviderRoutingSnapshotCached(loadSnapshot, {
        nowMs: 1000,
        ttlMs: 30_000,
      }),
      getProviderRoutingSnapshotCached(loadSnapshot, {
        nowMs: 1000,
        ttlMs: 30_000,
      }),
    ]);

    expect(first).toEqual(second);
    expect(loadSnapshot).toHaveBeenCalledTimes(1);
  });
});
