/**
 * Provider Config Service
 *
 * Reads and writes the `provider_config` table.  Exposes the Doc 10 §4
 * routing helpers: filter by capability / quality-tier / circuit state,
 * then sort by priority ASC → weight DESC.
 *
 * All queries go through Supabase admin client (service-role) so RLS
 * does not interfere with server-side orchestrator logic.
 *
 * @see docs/07-DATABASE-SCHEMA.md  — §3.9 provider_config
 * @see docs/10-PROVIDER-INTEGRATION-GUIDE.md — §4 Routing
 *
 * Sprint: S2.04 — Provider Interface Contract
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/types/database';
import type { ProviderCapabilitiesJson, ProviderQuality } from '@/types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Columns of the provider_config table (row type) */
export type ProviderConfigRow = Database['public']['Tables']['provider_config']['Row'];

/** Insert payload for provider_config */
export type ProviderConfigInsert = Database['public']['Tables']['provider_config']['Insert'];

/** Update payload for provider_config */
export type ProviderConfigUpdate = Database['public']['Tables']['provider_config']['Update'];

/**
 * provider_config row with capabilities parsed from JSONB into
 * the typed ProviderCapabilitiesJson shape.
 */
export interface ProviderConfigParsed extends Omit<ProviderConfigRow, 'capabilities'> {
  capabilities: ProviderCapabilitiesJson;
}

/**
 * Filters for the routing algorithm (Doc 10 §4.2).
 */
export interface RoutingFilter {
  /** Only providers whose capabilities.tts === true */
  requireTTS?: boolean;
  /** Only providers whose capabilities.voiceCloning === true */
  requireClone?: boolean;
  /** Only providers whose capabilities.styleSynthesis === true */
  requireStyle?: boolean;
  /** Quality tier from the user's plan */
  qualityTier?: ProviderQuality;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Parse the JSONB `capabilities` column into a typed object.
 * Falls back to safe defaults if the JSON is malformed.
 */
export function parseCapabilities(raw: Json): ProviderCapabilitiesJson {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    return {
      tts: obj.tts === true,
      voiceCloning: obj.voiceCloning === true,
      styleSynthesis: obj.styleSynthesis === true,
      supportedFormats: Array.isArray(obj.supportedFormats)
        ? (obj.supportedFormats as string[]).filter(
            (f): f is 'mp3' | 'wav' => f === 'mp3' || f === 'wav',
          )
        : ['mp3'],
      maxCharacters: typeof obj.maxCharacters === 'number' ? obj.maxCharacters : 5000,
      estimatedLatencyMs:
        typeof obj.estimatedLatencyMs === 'number' ? obj.estimatedLatencyMs : 1000,
    };
  }
  return {
    tts: true,
    voiceCloning: false,
    styleSynthesis: false,
    supportedFormats: ['mp3'],
    maxCharacters: 5000,
    estimatedLatencyMs: 1000,
  };
}

/** Convert a ProviderConfigRow to its parsed form */
function toParsed(row: ProviderConfigRow): ProviderConfigParsed {
  return { ...row, capabilities: parseCapabilities(row.capabilities) };
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export class ProviderConfigService {
  constructor(private readonly supabase: SupabaseClient<Database>) {}

  // =========================================================================
  // CRUD
  // =========================================================================

  /** Fetch all provider configs, parsed */
  async getAll(): Promise<ProviderConfigParsed[]> {
    const { data, error } = await this.supabase
      .from('provider_config')
      .select('*')
      .order('priority', { ascending: true })
      .order('weight', { ascending: false });

    if (error) throw error;
    return (data ?? []).map(toParsed);
  }

  /** Fetch a single provider config by slug */
  async getBySlug(slug: string): Promise<ProviderConfigParsed | null> {
    const { data, error } = await this.supabase
      .from('provider_config')
      .select('*')
      .eq('slug', slug)
      .maybeSingle();

    if (error) throw error;
    return data ? toParsed(data) : null;
  }

  /** Fetch a single provider config by id */
  async getById(id: string): Promise<ProviderConfigParsed | null> {
    const { data, error } = await this.supabase
      .from('provider_config')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    return data ? toParsed(data) : null;
  }

  /** Insert a new provider config row */
  async create(row: ProviderConfigInsert): Promise<ProviderConfigParsed> {
    const { data, error } = await this.supabase
      .from('provider_config')
      .insert(row)
      .select()
      .single();

    if (error) throw error;
    return toParsed(data);
  }

  /** Update an existing provider config by slug */
  async updateBySlug(slug: string, updates: ProviderConfigUpdate): Promise<ProviderConfigParsed> {
    const { data, error } = await this.supabase
      .from('provider_config')
      .update(updates)
      .eq('slug', slug)
      .select()
      .single();

    if (error) throw error;
    return toParsed(data);
  }

  /** Delete a provider config by slug */
  async deleteBySlug(slug: string): Promise<void> {
    const { error } = await this.supabase.from('provider_config').delete().eq('slug', slug);

    if (error) throw error;
  }

  // =========================================================================
  // Routing helpers (Doc 10 §4)
  // =========================================================================

  /**
   * Get all enabled provider configs sorted for routing.
   * Applies capability and quality-tier filters per Doc 10 §4.2.
   *
   * Sort order: priority ASC, weight DESC.
   */
  async getRoutingCandidates(filter?: RoutingFilter): Promise<ProviderConfigParsed[]> {
    const all = await this.getAll();

    return all.filter((p) => {
      // Must be enabled
      if (!p.enabled) return false;

      // Capability filters
      if (filter?.requireTTS && !p.capabilities.tts) return false;
      if (filter?.requireClone && !p.capabilities.voiceCloning) return false;
      if (filter?.requireStyle && !p.capabilities.styleSynthesis) return false;

      // Quality tier filter (Doc 10 §4.2):
      //   "high" plan → any tier;  "standard" plan → only 'standard' tier
      if (filter?.qualityTier === 'standard' && p.quality_tier !== 'standard') {
        return false;
      }

      return true;
    });
    // getAll() already sorts by priority ASC, weight DESC
  }

  /**
   * Toggle the `enabled` flag for a provider (admin action).
   */
  async setEnabled(slug: string, enabled: boolean): Promise<ProviderConfigParsed> {
    return this.updateBySlug(slug, { enabled });
  }

  /**
   * Update routing weight for a provider (admin action, Doc 10 §9.3).
   */
  async setWeight(slug: string, weight: number): Promise<ProviderConfigParsed> {
    return this.updateBySlug(slug, { weight });
  }
}
