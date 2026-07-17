/**
 * Provider Selector
 *
 * Weighted random provider selection with fallback ordering.
 *
 * Selection pipeline:
 *   1. Filter candidates by health (healthy only)
 *   2. Filter by capability (mode support)
 *   3. Group by priority (lowest number = highest priority)
 *   4. Within the top priority group, apply weighted random selection
 *   5. Return primary + ordered fallback list for retry loop
 *
 * When no healthy candidates match, returns `null` so the caller can
 * decide how to handle (e.g. return 503 to the client).
 *
 * @see docs/10-PROVIDER-INTEGRATION-GUIDE.md — §4.1 Routing, §4.3 Weighted
 * @see docs/sprints/phase-2-core-tts/S2.06-tts-orchestrator-core.md §3.4
 * @see docs/sprints/phase-2-core-tts/S2.10-second-provider-fallback.md §3.3
 *
 * Sprint: S2.06 — TTS Orchestrator Core
 * Updated: S2.10 — Second Provider + Fallback
 */

import type { ITTSProvider } from '@/lib/providers/types';
import type { ProviderCandidate, OrchestrationMode } from './types';
import { modeToCapabilityFilter } from './mode-detector';

// ---------------------------------------------------------------------------
// Selection result (with fallback ordering)
// ---------------------------------------------------------------------------

/**
 * Result of `selectProviderWithFallback()`.
 * `primary` is the first provider to try.
 * `fallbacks` are ordered alternatives if the primary fails.
 */
export interface ProviderSelection {
  primary: ITTSProvider;
  fallbacks: ITTSProvider[];
}

// ---------------------------------------------------------------------------
// Candidate builder
// ---------------------------------------------------------------------------

/**
 * Build a list of `ProviderCandidate` from registered providers.
 *
 * Supports per-provider overrides for weight, priority, and health.
 * In production these come from `provider_config` / `provider_health`
 * DB tables and the `CircuitBreakerManager`.
 */
export function buildCandidates(
  providers: ITTSProvider[],
  overrides?: Partial<Omit<ProviderCandidate, 'provider'>>,
): ProviderCandidate[];

/**
 * Build candidates with per-provider metadata.
 */
export function buildCandidates(
  providers: ITTSProvider[],
  perProvider?: Map<string, Partial<Omit<ProviderCandidate, 'provider'>>>,
): ProviderCandidate[];

export function buildCandidates(
  providers: ITTSProvider[],
  arg?:
    | Partial<Omit<ProviderCandidate, 'provider'>>
    | Map<string, Partial<Omit<ProviderCandidate, 'provider'>>>,
): ProviderCandidate[] {
  // Map-based per-provider overrides
  if (arg instanceof Map) {
    return providers.map((provider) => {
      const meta = arg.get(provider.slug);
      return {
        provider,
        weight: meta?.weight ?? 1,
        priority: meta?.priority ?? 0,
        healthy: meta?.healthy ?? true,
      };
    });
  }

  // Uniform overrides (original behaviour)
  const overrides = arg;
  return providers.map((provider) => ({
    provider,
    weight: overrides?.weight ?? 1,
    priority: overrides?.priority ?? 0,
    healthy: overrides?.healthy ?? true,
  }));
}

// ---------------------------------------------------------------------------
// Selection (original — single provider)
// ---------------------------------------------------------------------------

/**
 * Select a single provider from the candidate list.
 *
 * @param candidates — All registered providers with routing metadata
 * @param mode       — The detected orchestration mode (filters by capability)
 * @param _randomFn  — Inject a deterministic random for testing (default: Math.random)
 *
 * @returns The selected provider, or `null` if no candidate matches.
 */
export function selectProvider(
  candidates: ProviderCandidate[],
  mode: OrchestrationMode,
  _randomFn: () => number = Math.random,
): ITTSProvider | null {
  const pool = filterAndSort(candidates, mode);
  if (pool.length === 0) return null;

  const topPriority = pool[0]!.priority;
  const topGroup = pool.filter((c) => c.priority === topPriority);

  return weightedRandomSelect(topGroup, _randomFn);
}

// ---------------------------------------------------------------------------
// Selection with fallback ordering (S2.10)
// ---------------------------------------------------------------------------

/**
 * Select a primary provider and an ordered list of fallbacks.
 *
 * Steps:
 *   1. Filter healthy + capable candidates
 *   2. Sort by priority (ascending)
 *   3. Pick primary via weighted random from the top-priority group
 *   4. Order remaining candidates as fallbacks (by priority, then weight desc)
 *
 * @returns `null` if no candidate matches.
 */
export function selectProviderWithFallback(
  candidates: ProviderCandidate[],
  mode: OrchestrationMode,
  _randomFn: () => number = Math.random,
): ProviderSelection | null {
  const pool = filterAndSort(candidates, mode);
  if (pool.length === 0) return null;

  // Pick primary from top-priority group
  const topPriority = pool[0]!.priority;
  const topGroup = pool.filter((c) => c.priority === topPriority);
  const primary = weightedRandomSelect(topGroup, _randomFn);

  if (!primary) return null;

  // Build fallback list: all others, sorted by priority → weight desc
  const fallbacks = pool
    .filter((c) => c.provider.slug !== primary.slug)
    .sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return b.weight - a.weight;
    })
    .map((c) => c.provider);

  return { primary, fallbacks };
}

// ---------------------------------------------------------------------------
// Shared filtering & sorting
// ---------------------------------------------------------------------------

/**
 * Filter candidates by health + capability, then sort by priority.
 */
function filterAndSort(
  candidates: ProviderCandidate[],
  mode: OrchestrationMode,
): ProviderCandidate[] {
  const capFilter = modeToCapabilityFilter(mode);
  const pool = candidates
    .filter((c) => c.healthy)
    .filter((c) => matchesCapabilities(c.provider, capFilter));
  pool.sort((a, b) => a.priority - b.priority);
  return pool;
}

// ---------------------------------------------------------------------------
// Weighted random selection
// ---------------------------------------------------------------------------

/**
 * Pick one provider from a list using weighted random selection.
 *
 * A provider with weight 80 will be selected 4× as often as one with
 * weight 20. If all weights are equal, selection is uniform random.
 *
 * @param candidates — Non-empty array of candidates (same priority)
 * @param randomFn   — Returns a value in [0, 1)
 *
 * @returns The selected provider (never null when candidates is non-empty).
 */
export function weightedRandomSelect(
  candidates: ProviderCandidate[],
  randomFn: () => number = Math.random,
): ITTSProvider | null {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0]!.provider;

  const totalWeight = candidates.reduce((sum, c) => sum + c.weight, 0);
  if (totalWeight <= 0) return candidates[0]!.provider;

  const roll = randomFn() * totalWeight;
  let cumulative = 0;

  for (const candidate of candidates) {
    cumulative += candidate.weight;
    if (roll < cumulative) {
      return candidate.provider;
    }
  }

  // Fallback (floating-point edge case)
  return candidates[candidates.length - 1]!.provider;
}

// ---------------------------------------------------------------------------
// Capability matching
// ---------------------------------------------------------------------------

/**
 * Check whether a provider's capabilities satisfy the required filter.
 */
function matchesCapabilities(
  provider: ITTSProvider,
  filter: { tts?: boolean; voiceCloning?: boolean; styleSynthesis?: boolean },
): boolean {
  const caps = provider.capabilities;
  if (filter.tts && !caps.tts) return false;
  if (filter.voiceCloning && !caps.voiceCloning) return false;
  if (filter.styleSynthesis && !caps.styleSynthesis) return false;
  return true;
}
