/**
 * POST /api/tts/generate — TTS Generation Endpoint
 *
 * Accepts text input, runs the full
 * orchestration pipeline (mode detection → plan validation → token
 * deduction → provider selection → speech generation → usage logging),
 * and returns the generated audio.
 *
 * Auth: Required (middleware enforced)
 * Rate limit: 10 req/min (middleware enforced)
 *
 * For text < 500 characters → processed synchronously, audio returned.
 * For text >= 500 characters → creates an async job (S2.07), returns 202
 * with job_id for polling or Realtime subscription.
 *
 * @see docs/08-API-SPECIFICATION.md — POST /api/tts/generate
 * @see docs/sprints/phase-2-core-tts/S2.06-tts-orchestrator-core.md §3.6
 * @see docs/sprints/phase-2-core-tts/S2.07-async-job-system.md §3.2
 *
 * Sprint: S2.06 — TTS Orchestrator Core
 * Sprint: S2.07 — Async Job System (async path)
 * Sprint: S2.08 — Audio Storage & Delivery (audio persistence)
 */

import { NextResponse } from 'next/server';
import { z } from 'zod';

import { requireAuth } from '@/lib/auth/api-guard';
import { ProviderRegistry } from '@/lib/providers/registry';
import { bootstrapProviders } from '@/lib/providers/bootstrap';
import { CircuitBreakerManager } from '@/lib/providers/circuit-breaker-manager';
import { calculateTokenCost } from '@/lib/services/token-service';
import { withTokenDeduction, deductTokens } from '@/lib/services/token-deduction';
import { ttsIdempotencyKey } from '@/lib/utils/idempotency';
import { createAdminClient } from '@/lib/supabase/server';
import { createJob } from '@/lib/services/job-service';
import { storeAudio } from '@/lib/services/audio-storage';
import { getProviderRoutingSnapshotCached } from '@/lib/services/provider-routing-snapshot-cache';
import {
  TTSOrchestrator,
  PlanValidationError,
  NoProviderAvailableError,
  InvalidInputError,
} from '@/lib/orchestrator';
import type {
  OrchestratorDeps,
  UsageLogEntry,
  SubscriptionInfo,
  ProviderRoutingSnapshot,
} from '@/lib/orchestrator';
import type { PlanFeatures } from '@/types/subscription';
import type { Database } from '@/types/database';
import { SYNC_CHAR_LIMIT, JOB_PRIORITY_PREMIUM, JOB_PRIORITY_BASIC } from '@/config/constants';

// ---------------------------------------------------------------------------
// Request schema
// ---------------------------------------------------------------------------

const generateSchema = z.object({
  text: z
    .string()
    .min(1, 'Text must not be empty')
    .max(10_000, 'Text must be 10,000 characters or fewer'),
  format: z.enum(['mp3', 'wav']).optional().default('mp3'),
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

function isProviderHealthy(
  status: Database['public']['Enums']['health_status_enum'] | null | undefined,
  circuitState: Database['public']['Enums']['circuit_enum'] | null | undefined,
) {
  const statusHealthy = !status || status === 'healthy' || status === 'degraded';
  const circuitHealthy = !circuitState || circuitState !== 'open';
  return statusHealthy && circuitHealthy;
}

// ---------------------------------------------------------------------------
// Dependency wiring (production)
// ---------------------------------------------------------------------------

async function getSubscription(userId: string): Promise<SubscriptionInfo | null> {
  const admin = await createAdminClient();

  const { data, error } = await admin
    .from('subscriptions')
    .select(
      `
      id,
      token_balance,
      plans (
        provider_quality,
        features
      )
    `,
    )
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();

  if (error || !data) return null;

  const plan = (Array.isArray(data.plans) ? data.plans[0] : data.plans) as {
    provider_quality: string;
    features: Record<string, boolean>;
  } | null;

  return {
    id: data.id,
    provider_quality: plan?.provider_quality ?? 'standard',
    features: (plan?.features ?? { tts: true }) as PlanFeatures,
    token_balance: data.token_balance,
  };
}

/**
 * No-op logUsage for the sync path.
 *
 * The orchestrator fires logUsageSafe() as fire-and-forget. For the sync
 * path we need the inserted usage_log ID for the audio_files FK, so we
 * perform our own explicit insert after generate() returns. Using a no-op
 * here avoids duplicate usage_log rows.
 *
 * The async path does not use the orchestrator in this route — it creates
 * a job for the background processor (process-jobs cron).
 */
async function _logUsageNoop(_entry: UsageLogEntry): Promise<void> {
  // No-op — sync path inserts usage log explicitly after orchestrator.generate()
}

async function loadProviderRoutingSnapshotFromDb(): Promise<ProviderRoutingSnapshot | null> {
  try {
    const admin = await createAdminClient();

    const [configResult, healthResult] = await Promise.all([
      admin
        .from('provider_config')
        .select('id, slug, enabled, weight, priority, quality_tier')
        .order('priority', { ascending: true }),
      admin.from('provider_health').select('provider_id, status, circuit_state'),
    ]);

    const firstError = configResult.error ?? healthResult.error;
    if (firstError) {
      throw new Error(firstError.message);
    }

    const configRows = configResult.data ?? [];
    if (configRows.length === 0) {
      return null;
    }

    const healthRows = healthResult.data ?? [];
    const healthByProviderId = new Map<string, (typeof healthRows)[number]>();
    for (const row of healthRows) {
      healthByProviderId.set(row.provider_id, row);
    }

    const providersBySlug: ProviderRoutingSnapshot['providersBySlug'] = {};
    for (const row of configRows) {
      const healthRow = healthByProviderId.get(row.id);
      providersBySlug[row.slug] = {
        enabled: row.enabled,
        weight: row.weight,
        priority: row.priority,
        qualityTier: row.quality_tier === 'high' ? 'high' : 'standard',
        healthy: isProviderHealthy(healthRow?.status, healthRow?.circuit_state),
      };
    }

    return {
      providersBySlug,
      generatedAt: new Date().toISOString(),
    };
  } catch (error) {
    console.error(
      '[POST /api/tts/generate] Failed to load provider routing snapshot (fallback to registry defaults):',
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

function buildDeps(): OrchestratorDeps {
  return {
    getSubscription,
    calculateTokenCost,
    withTokenDeduction,
    ttsIdempotencyKey,
    logUsage: _logUsageNoop,
    getProviderRoutingSnapshot: () =>
      getProviderRoutingSnapshotCached(loadProviderRoutingSnapshotFromDb),
  };
}

// ---------------------------------------------------------------------------
// Route handler
// ---------------------------------------------------------------------------

export async function POST(req: Request) {
  try {
    // 1. Auth
    const authResult = await requireAuth();
    if (authResult.error) return authResult.error;
    const { user } = authResult;

    // 2. Parse body
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return jsonError('BAD_REQUEST', 'Invalid JSON body.', 400);
    }

    const parsed = generateSchema.safeParse(body);
    if (!parsed.success) {
      const firstError = parsed.error.issues[0];
      return jsonError('VALIDATION_ERROR', firstError?.message ?? 'Invalid request body.', 400);
    }

    const { text, format } = parsed.data;

    // 3. Async threshold — submit job for long text (S2.07)
    if (text.length >= SYNC_CHAR_LIMIT) {
      // Fetch subscription for priority + quality
      const admin = await createAdminClient();
      const { data: sub, error: subError } = await admin
        .from('subscriptions')
        .select(
          `
          id,
          token_balance,
          plans (
            queue_priority,
            provider_quality
          )
        `,
        )
        .eq('user_id', user.id)
        .eq('status', 'active')
        .maybeSingle();

      if (subError || !sub) {
        return jsonError('NO_SUBSCRIPTION', 'No active subscription found.', 403);
      }

      const planData = (Array.isArray(sub.plans) ? sub.plans[0] : sub.plans) as {
        queue_priority: string;
        provider_quality: string;
      } | null;

      // Calculate tokens and deduct upfront
      const estimate = calculateTokenCost(text);
      const idempKey = ttsIdempotencyKey(user.id, text);

      // Deduct tokens first — throws InsufficientBalanceError if balance is low
      const deduction = await deductTokens({
        userId: user.id,
        amount: estimate.tokens,
        description: `TTS async job: ${text.length} chars`,
        idempotencyKey: idempKey,
      });

      if (!deduction.success) {
        return jsonError('INSUFFICIENT_TOKENS', 'Insufficient token balance.', 402);
      }

      const priority =
        planData?.queue_priority === 'priority' ? JOB_PRIORITY_PREMIUM : JOB_PRIORITY_BASIC;

      // Wrap job creation in try/catch — refund tokens if createJob fails
      let job;
      try {
        job = await createJob({
          userId: user.id,
          subscriptionId: sub.id,
          inputText: text,
          inputChars: text.length,
          tokensCharged: estimate.tokens,
          idempotencyKey: idempKey,
          priority,
          outputFormat: format,
          quality: planData?.provider_quality ?? 'standard',
        });
      } catch (jobError) {
        // Refund tokens since the job was not created
        try {
          const { refundTokens } = await import('@/lib/services/token-deduction');
          await refundTokens({
            userId: user.id,
            amount: estimate.tokens,
            description: `Refund: job creation failed for ${text.length} chars`,
          });
        } catch (refundError) {
          console.error(
            '[POST /api/tts/generate] Token refund failed after job creation error:',
            refundError instanceof Error ? refundError.message : refundError,
          );
        }
        throw jobError;
      }

      return jsonSuccess(
        {
          async: true,
          job_id: job.id,
          status: job.status,
          priority: job.priority,
          tokens_charged: job.tokens_charged,
          message: 'Job submitted. Poll GET /api/tts/jobs/{id} or subscribe via Realtime.',
        },
        202,
      );
    }

    // 4. Build orchestrator (sync path uses no-op logUsage — we insert explicitly below)
    bootstrapProviders();
    const registry = ProviderRegistry.getInstance();
    const cbManager = CircuitBreakerManager.getInstance();
    const orchestrator = new TTSOrchestrator(registry, buildDeps(), cbManager);

    // 5. Generate
    const result = await orchestrator.generate({
      userId: user.id,
      text,
      format,
    });

    // 6. Insert usage log explicitly (returns ID for audio_files FK)
    const admin = await createAdminClient();

    const { data: logRecord, error: logError } = await admin
      .from('usage_logs')
      .insert({
        user_id: user.id,
        type: 'tts' as const,
        tokens_consumed: result.tokensConsumed,
        provider_used: result.providerUsed,
        latency_ms: result.latencyMs,
        status: 'completed' as const,
        input_chars: text.length,
        output_format: result.format,
        voice_profile_id: null,
        style_preset: null,
      })
      .select('id')
      .single();

    if (logError) {
      console.error('[POST /api/tts/generate] Usage log insert error:', logError.message);
    }

    // 7. Store audio to Supabase Storage (best-effort — don't fail the response)
    let audioFileId: string | null = null;
    try {
      const usageLogId = logRecord?.id ?? crypto.randomUUID();
      const stored = await storeAudio({
        userId: user.id,
        usageLogId,
        audioBuffer: result.audio,
        format: result.format as 'mp3' | 'wav',
        durationSeconds: result.durationSec,
      });
      audioFileId = stored.fileId;
    } catch (storageError) {
      console.error(
        '[POST /api/tts/generate] Audio storage failed (non-fatal):',
        storageError instanceof Error ? storageError.message : storageError,
      );
    }

    // 8. Return audio as base64 (sync path) + audio_file_id for re-download
    return jsonSuccess({
      audio: result.audio.toString('base64'),
      format: result.format,
      duration_sec: result.durationSec,
      sample_rate: result.sampleRate,
      tokens_consumed: result.tokensConsumed,
      provider_used: result.providerUsed,
      latency_ms: result.latencyMs,
      mode: result.mode,
      audio_file_id: audioFileId,
    });
  } catch (error) {
    // Map known error types to HTTP status codes
    if (error instanceof InvalidInputError) {
      return jsonError('VALIDATION_ERROR', error.message, 400);
    }
    if (error instanceof PlanValidationError) {
      return jsonError('PLAN_RESTRICTION', error.message, 403);
    }
    if (error instanceof NoProviderAvailableError) {
      return jsonError('SERVICE_UNAVAILABLE', error.message, 503);
    }

    // InsufficientBalanceError from token-deduction
    if (error instanceof Error && error.name === 'InsufficientBalanceError') {
      return jsonError('INSUFFICIENT_TOKENS', error.message, 402);
    }

    console.error('[POST /api/tts/generate] Unexpected error:', error);
    return jsonError('INTERNAL_ERROR', 'An unexpected error occurred. Please try again.', 500);
  }
}
