type CacheEntry = {
  value: unknown;
  expiresAtMs: number;
};

type Loader<T> = () => Promise<T>;

export type RuntimeCacheOptions = {
  ttlMs?: number;
  nowMs?: number;
  forceRefresh?: boolean;
};

export type CacheControlScope = 'public' | 'private';

export type CacheControlOptions = {
  scope?: CacheControlScope;
  maxAge?: number;
  sMaxAge?: number;
  staleWhileRevalidate?: number;
  staleIfError?: number;
  immutable?: boolean;
  mustRevalidate?: boolean;
  noStore?: boolean;
};

const DEFAULT_TTL_MS = 30_000;

const cacheStore = new Map<string, CacheEntry>();
const inFlightLoads = new Map<string, Promise<unknown>>();

export const PERFORMANCE_CACHE_TTL_MS = {
  plans: 5 * 60_000,
  monitoringMetrics: 30_000,
  subscription: 5 * 60_000,
  providerHealth: 30_000,
  analytics: 5 * 60_000,
} as const;

export async function getCachedValue<T>(
  key: string,
  load: Loader<T>,
  options: RuntimeCacheOptions = {},
): Promise<T> {
  const nowMs = options.nowMs ?? Date.now();
  const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;

  if (!options.forceRefresh) {
    const cached = cacheStore.get(key);
    if (cached && nowMs < cached.expiresAtMs) {
      return cached.value as T;
    }

    const inFlight = inFlightLoads.get(key);
    if (inFlight) {
      return inFlight as Promise<T>;
    }
  }

  const loadPromise = (async () => {
    const value = await load();
    cacheStore.set(key, {
      value,
      expiresAtMs: nowMs + ttlMs,
    });
    return value;
  })().finally(() => {
    inFlightLoads.delete(key);
  });

  inFlightLoads.set(key, loadPromise as Promise<unknown>);
  return loadPromise;
}

export function invalidateCacheKey(key: string) {
  cacheStore.delete(key);
  inFlightLoads.delete(key);
}

export function invalidateCacheByPrefix(prefix: string) {
  for (const key of cacheStore.keys()) {
    if (key.startsWith(prefix)) cacheStore.delete(key);
  }

  for (const key of inFlightLoads.keys()) {
    if (key.startsWith(prefix)) inFlightLoads.delete(key);
  }
}

export function clearRuntimeCache() {
  cacheStore.clear();
  inFlightLoads.clear();
}

export function buildCacheControlHeader(options: CacheControlOptions = {}) {
  if (options.noStore) {
    return 'no-store';
  }

  const scope = options.scope ?? 'private';
  const directives: string[] = [scope, `max-age=${options.maxAge ?? 30}`];

  if (typeof options.sMaxAge === 'number') {
    directives.push(`s-maxage=${options.sMaxAge}`);
  }

  if (typeof options.staleWhileRevalidate === 'number') {
    directives.push(`stale-while-revalidate=${options.staleWhileRevalidate}`);
  }

  if (typeof options.staleIfError === 'number') {
    directives.push(`stale-if-error=${options.staleIfError}`);
  }

  if (options.immutable) {
    directives.push('immutable');
  }

  if (options.mustRevalidate) {
    directives.push('must-revalidate');
  }

  return directives.join(', ');
}
