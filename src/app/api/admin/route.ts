import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/api-guard';

// GET /api/admin — Admin API index
export async function GET() {
  const authResult = await requireAdmin();
  if (authResult.error) return authResult.error;

  return NextResponse.json(
    {
      success: true,
      data: {
        namespace: 'admin',
        version: 'v1',
        status: 'active',
        routes: {
          overview: '/api/admin/overview',
          users: '/api/admin/users',
          providers: '/api/admin/providers',
          provider_config: '/api/admin/providers/config',
          analytics: {
            providers: '/api/admin/analytics/providers',
            overview: '/api/admin/overview',
            tokens: '/api/admin/analytics/tokens',
            token_users: '/api/admin/analytics/tokens/users',
          },
          storage: '/api/admin/storage',
          monitoring: {
            health: '/api/admin/monitoring/health',
            metrics: '/api/admin/monitoring/metrics',
            alerts: '/api/admin/monitoring/alerts',
            alert_rules: '/api/admin/monitoring/alerts/config',
          },
          circuit_breaker: '/api/admin/circuit-breaker/[providerId]/override',
        },
        compatibility_aliases: {
          analytics_overview: '/api/admin/analytics/overview',
          provider_health_check: '/api/admin/providers/[id]/health-check',
          provider_circuit_reset: '/api/admin/providers/[id]/circuit-reset',
        },
        generated_at: new Date().toISOString(),
      },
    },
    { status: 200 },
  );
}
