import type { ProviderRoutingSnapshot } from '@/lib/orchestrator';

const DEFAULT_TTL_MS = 30_000;

type CacheEntry = {
  snapshot: ProviderRoutingSnapshot | null;
  expiresAtMs: number;
};

type CacheOptions = {
  ttlMs?: number;
  nowMs?: number;
  forceRefresh?: boolean;
};

type SnapshotLoader = () => Promise<ProviderRoutingSnapshot | null>;

let cacheEntry: CacheEntry | null = null;
let inFlightLoad: Promise<ProviderRoutingSnapshot | null> | null = null;

export async function getProviderRoutingSnapshotCached(
  loadSnapshot: SnapshotLoader,
  options: CacheOptions = {},
): Promise<ProviderRoutingSnapshot | null> {
  const nowMs = options.nowMs ?? Date.now();
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;

  if (!options.forceRefresh && cacheEntry && nowMs < cacheEntry.expiresAtMs) {
    return cacheEntry.snapshot;
  }

  if (inFlightLoad) {
    return inFlightLoad;
  }

  inFlightLoad = (async () => {
    const snapshot = await loadSnapshot();
    cacheEntry = {
      snapshot,
      expiresAtMs: nowMs + ttlMs,
    };
    return snapshot;
  })().finally(() => {
    inFlightLoad = null;
  });

  return inFlightLoad;
}

export function invalidateProviderRoutingSnapshotCache() {
  cacheEntry = null;
}

export function __resetProviderRoutingSnapshotCacheForTests() {
  cacheEntry = null;
  inFlightLoad = null;
}
