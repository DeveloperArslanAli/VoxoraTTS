/**
 * GET /api/cron/health-check — Provider Health Check
 *
 * Probes all registered TTS providers and updates their health
 * status in `provider_health` and `provider_health_logs` tables.
 * Circuit breaker state is also updated based on probe results.
 *
 * Triggered by Vercel cron (every 5 minutes) or on-demand.
 * Protected by CRON_SECRET — rejects unauthenticated requests with 401.
 *
 * @see docs/sprints/phase-2-core-tts/S2.10-second-provider-fallback.md §3.4
 * Sprint: S2.10 — Second Provider + Fallback
 */

import { type NextRequest, NextResponse } from 'next/server';

import { ProviderRegistry } from '@/lib/providers/registry';
import { bootstrapProviders } from '@/lib/providers/bootstrap';
import { CircuitBreakerManager } from '@/lib/providers/circuit-breaker-manager';
import { ProviderHealthChecker } from '@/lib/providers/health-checker';
import type { HealthCheckerDeps } from '@/lib/providers/health-checker';
import { createClient } from '@/lib/supabase/server';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const maxDuration = 15;

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function GET(request: NextRequest) {
  // ─── Verify CRON_SECRET ─────────────────────────────────────────
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const timestamp = new Date().toISOString();

  try {
    const supabase = await createClient();

    // Build dependencies
    const deps: HealthCheckerDeps = {
      getProviderIdBySlug: async (slug: string) => {
        const { data } = await supabase
          .from('provider_config')
          .select('id')
          .eq('slug', slug)
          .eq('enabled', true)
          .single();
        return data?.id ?? null;
      },
      recordHealthCheck: async (
        providerId: string,
        healthy: boolean,
        latencyMs: number,
        message?: string,
      ) => {
        const status = healthy ? 'healthy' : 'unhealthy';
        await supabase.from('provider_health').upsert(
          {
            provider_id: providerId,
            status: status as 'healthy' | 'degraded' | 'unhealthy' | 'offline',
            latency_ms: latencyMs,
            last_checked_at: new Date().toISOString(),
            last_failure_at: healthy ? undefined : new Date().toISOString(),
            metadata: message ? { last_error: message } : undefined,
          },
          { onConflict: 'provider_id' },
        );
      },
      insertHealthLog: async (entry) => {
        const logInsert: Database['public']['Tables']['provider_health_logs']['Insert'] = {
          ...entry,
          event_type: entry.event_type ?? 'health_check',
          trigger_mode: entry.trigger_mode ?? 'auto',
          details: (entry.details ?? {
            source: '/api/cron/health-check#GET',
          }) as Database['public']['Tables']['provider_health_logs']['Insert']['details'],
        };

        await supabase.from('provider_health_logs').insert(logInsert);
      },
    };

    bootstrapProviders();
    const registry = ProviderRegistry.getInstance();
    const cbManager = CircuitBreakerManager.getInstance();
    const checker = new ProviderHealthChecker(registry, cbManager, deps);

    const report = await checker.checkAll();

    return NextResponse.json({
      success: true,
      checkedAt: report.checkedAt.toISOString(),
      totalProviders: report.totalProviders,
      healthyCount: report.healthyCount,
      unhealthyCount: report.unhealthyCount,
      results: report.results.map((r) => ({
        slug: r.providerSlug,
        healthy: r.healthy,
        latencyMs: r.latencyMs,
        message: r.message ?? null,
      })),
      timestamp,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[cron/health-check] Error:', message);
    return NextResponse.json(
      {
        success: false,
        error: 'Health check failed',
        details: message,
        timestamp,
      },
      { status: 500 },
    );
  }
}
