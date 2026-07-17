/**
 * Health Check API Route
 *
 * GET /api/health
 *
 * Verifies application health including database connectivity.
 * Returns current server timestamp and Supabase connection status.
 *
 * This endpoint is unauthenticated and intended for monitoring tools,
 * load balancers, and uptime checks.
 */

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

interface HealthResponse {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  version: string;
  checks: {
    database: {
      status: 'connected' | 'disconnected' | 'not_configured';
      latency_ms?: number;
      server_time?: string;
    };
  };
}

export async function GET() {
  const startTime = Date.now();

  const response: HealthResponse = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version ?? '0.1.0',
    checks: {
      database: {
        status: 'not_configured',
      },
    },
  };

  // Check if Supabase environment variables are configured
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    response.status = 'degraded';
    response.checks.database = {
      status: 'not_configured',
    };

    return NextResponse.json(response, { status: 200 });
  }

  try {
    // Use admin client to bypass RLS for health checks
    const supabase = await createAdminClient();

    const dbStart = Date.now();
    // Query plans table (always has seed data) to verify connectivity
    const { error } = await supabase.from('plans').select('id').limit(1).single();

    const dbLatency = Date.now() - dbStart;

    if (error) {
      response.status = 'unhealthy';
      response.checks.database = {
        status: 'disconnected',
        latency_ms: dbLatency,
      };
    } else {
      response.checks.database = {
        status: 'connected',
        latency_ms: dbLatency,
        server_time: new Date().toISOString(),
      };
    }
  } catch {
    response.status = 'unhealthy';
    response.checks.database = {
      status: 'disconnected',
      latency_ms: Date.now() - startTime,
    };
  }

  const statusCode = response.status === 'unhealthy' ? 503 : 200;

  return NextResponse.json(response, { status: statusCode });
}
