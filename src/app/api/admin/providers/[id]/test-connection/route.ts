import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { requireAdmin } from '@/lib/auth/api-guard';
import { bootstrapProviders } from '@/lib/providers/bootstrap';
import { validateProviderApiUrl } from '@/lib/providers/config/endpoint-allowlist';
import { ProviderRegistry } from '@/lib/providers/registry';
import { ProviderHealthService } from '@/lib/services/provider-health-service';
import { createAdminClient } from '@/lib/supabase/server';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const testConnectionSchema = z.object({
  mode: z.enum(['adapter', 'probe']).default('adapter'),
  timeout_ms: z
    .number()
    .int('Timeout must be an integer.')
    .min(1000, 'Timeout must be between 1000 and 30000 ms.')
    .max(30_000, 'Timeout must be between 1000 and 30000 ms.')
    .default(5000),
  persist_result: z.boolean().default(true),
});

type TestResult = {
  healthy: boolean;
  latencyMs: number;
  message: string | null;
  statusCode: number | null;
};

function jsonSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

function jsonError(code: string, message: string, status: number) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

function isValidUuid(value: string) {
  return UUID_REGEX.test(value);
}

function sanitizeErrorMessage(message: string) {
  return message
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_API_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/(api[_-]?key=)[^&\s]+/gi, '$1[REDACTED]');
}

async function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timeoutId: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<T>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error('Connection test timed out.'));
    }, timeoutMs);
  });

  try {
    return await Promise.race([work, timeoutPromise]);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
}

function buildProbeUrl(endpoint: string) {
  const base = endpoint.endsWith('/') ? endpoint.slice(0, -1) : endpoint;
  return `${base}/health`;
}

function toProbeMessage(status: number) {
  if (status >= 200 && status < 300) return 'Endpoint probe succeeded.';
  if (status === 401 || status === 403) return 'Endpoint reachable (auth required).';
  if (status === 404) return 'Endpoint reachable (health path not found).';
  return `Endpoint probe returned HTTP ${status}.`;
}

function isProbeHealthy(status: number) {
  return (status >= 200 && status < 300) || status === 401 || status === 403 || status === 404;
}

async function probeEndpoint(endpoint: string, timeoutMs: number): Promise<TestResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  try {
    const response = await fetch(buildProbeUrl(endpoint), {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });

    const latencyMs = Date.now() - startedAt;
    return {
      healthy: isProbeHealthy(response.status),
      latencyMs,
      message: toProbeMessage(response.status),
      statusCode: response.status,
    };
  } catch (error) {
    const latencyMs = Date.now() - startedAt;
    const message =
      error instanceof Error ? sanitizeErrorMessage(error.message) : 'Endpoint probe failed.';
    return {
      healthy: false,
      latencyMs,
      message,
      statusCode: null,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function runAdapterCheck(slug: string, timeoutMs: number): Promise<TestResult> {
  bootstrapProviders();
  const registry = ProviderRegistry.getInstance();
  const provider = registry.get(slug);

  if (!provider) {
    return {
      healthy: false,
      latencyMs: 0,
      message: 'Provider adapter is not bootstrapped in this runtime.',
      statusCode: null,
    };
  }

  const startedAt = Date.now();

  try {
    const result = await withTimeout(provider.healthCheck(), timeoutMs);
    return {
      healthy: result.healthy,
      latencyMs: result.latencyMs,
      message: result.message ?? null,
      statusCode: null,
    };
  } catch (error) {
    const latencyMs = Date.now() - startedAt;
    const message =
      error instanceof Error ? sanitizeErrorMessage(error.message) : 'Connection test failed.';

    return {
      healthy: false,
      latencyMs,
      message,
      statusCode: null,
    };
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { id } = await params;
  if (!isValidUuid(id)) {
    return jsonError('BAD_REQUEST', 'Invalid provider id.', 400);
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = testConnectionSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Validation failed.';
    return jsonError('VALIDATION_ERROR', message, 422);
  }

  const { mode, timeout_ms, persist_result } = parsed.data;

  try {
    const admin = await createAdminClient();

    const { data: providerConfig, error: providerError } = await admin
      .from('provider_config')
      .select('id, name, slug, enabled, api_endpoint')
      .eq('id', id)
      .single();

    if (providerError || !providerConfig) {
      return jsonError('NOT_FOUND', 'Provider not found.', 404);
    }

    let result: TestResult;
    if (mode === 'adapter') {
      result = await runAdapterCheck(providerConfig.slug, timeout_ms);
    } else {
      if (!providerConfig.api_endpoint) {
        return jsonError(
          'VALIDATION_ERROR',
          'Provider API endpoint is required for probe mode.',
          422,
        );
      }

      let normalizedEndpoint: string;
      try {
        normalizedEndpoint = validateProviderApiUrl(providerConfig.api_endpoint, {
          providerSlug: providerConfig.slug,
        });
      } catch (error) {
        const message =
          error instanceof Error ? sanitizeErrorMessage(error.message) : 'Invalid API endpoint.';
        return jsonError('VALIDATION_ERROR', message, 422);
      }

      result = await probeEndpoint(normalizedEndpoint, timeout_ms);
    }

    const checkedAt = new Date().toISOString();
    let persistedHealth: {
      status: string;
      circuit_state: string;
      success_rate: number | null;
      failure_count: number;
      last_checked_at: string | null;
    } | null = null;

    if (persist_result) {
      const healthService = new ProviderHealthService(admin);
      const updated = await healthService.recordHealthCheck(
        providerConfig.id,
        result.healthy,
        result.latencyMs,
      );

      const { error: logError } = await admin.from('provider_health_logs').insert({
        provider_id: providerConfig.id,
        is_healthy: result.healthy,
        latency_ms: result.latencyMs,
        error_message: result.healthy ? null : result.message,
        event_type: 'health_check',
        trigger_mode: 'manual',
        details: {
          source: '/api/admin/providers/[id]/test-connection#POST',
          admin_user_id: auth.user.id,
          provider_slug: providerConfig.slug,
          mode,
          status_code: result.statusCode,
        },
        checked_at: checkedAt,
      });

      if (logError) {
        throw new Error(logError.message);
      }

      persistedHealth = {
        status: updated.status,
        circuit_state: updated.circuit_state,
        success_rate: updated.success_rate,
        failure_count: updated.failure_count,
        last_checked_at: updated.last_checked_at,
      };
    }

    return jsonSuccess({
      provider: {
        id: providerConfig.id,
        name: providerConfig.name,
        slug: providerConfig.slug,
        enabled: providerConfig.enabled,
      },
      check: {
        mode,
        healthy: result.healthy,
        latency_ms: result.latencyMs,
        message: result.message,
        status_code: result.statusCode,
        checked_at: checkedAt,
      },
      persisted: persist_result,
      health: persistedHealth,
    });
  } catch (error) {
    console.error(
      '[POST /api/admin/providers/[id]/test-connection] Failed to run connection test:',
      error,
    );
    return jsonError('INTERNAL_ERROR', 'Failed to test provider connection.', 500);
  }
}
