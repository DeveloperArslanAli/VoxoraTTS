import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

vi.mock('@/lib/auth/api-guard', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/lib/services/health-checker', () => ({
  runMonitoringHealthCheck: vi.fn(),
  getMonitoringMetrics: vi.fn(),
  getMonitoringAlerts: vi.fn(),
  updateMonitoringAlertStatus: vi.fn(),
  getMonitoringAlertRules: vi.fn(),
  updateMonitoringAlertRules: vi.fn(),
}));

import { requireAdmin } from '@/lib/auth/api-guard';
import {
  getMonitoringAlertRules,
  getMonitoringAlerts,
  getMonitoringMetrics,
  runMonitoringHealthCheck,
  updateMonitoringAlertRules,
  updateMonitoringAlertStatus,
} from '@/lib/services/health-checker';
import { GET as healthGet, POST as healthPost } from '@/app/api/admin/monitoring/health/route';
import { GET as metricsGet } from '@/app/api/admin/monitoring/metrics/route';
import { GET as alertsGet, POST as alertsPost } from '@/app/api/admin/monitoring/alerts/route';
import {
  GET as alertConfigGet,
  PUT as alertConfigPut,
} from '@/app/api/admin/monitoring/alerts/config/route';

function mockAdminAuthError(
  status: 401 | 403,
  code: 'UNAUTHORIZED' | 'FORBIDDEN',
  message: string,
) {
  vi.mocked(requireAdmin).mockResolvedValue({
    user: null,
    profile: null,
    error: NextResponse.json(
      {
        success: false,
        error: { code, message },
      },
      { status },
    ),
  } as never);
}

function mockAdminAuthSuccess(userId = 'f1a2b3c4-1111-4abc-8def-1234567890ab') {
  vi.mocked(requireAdmin).mockResolvedValue({
    user: {
      id: userId,
      email: 'admin@test.com',
      role: 'admin',
      displayName: 'Admin User',
    },
    profile: {
      id: userId,
      display_name: 'Admin User',
      avatar_url: null,
      role: 'admin',
      status: 'active',
      created_at: '',
      updated_at: '',
    },
    error: null,
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Monitoring admin routes RBAC', () => {
  it('returns 401 for unauthenticated caller', async () => {
    mockAdminAuthError(401, 'UNAUTHORIZED', 'Authentication required.');

    const response = await healthGet(
      new NextRequest('http://localhost/api/admin/monitoring/health', { method: 'GET' }),
    );

    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('UNAUTHORIZED');
    expect(runMonitoringHealthCheck).not.toHaveBeenCalled();
  });

  it('returns 403 for non-admin caller', async () => {
    mockAdminAuthError(403, 'FORBIDDEN', 'Admin access required.');

    const response = await alertConfigGet();
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
    expect(getMonitoringAlertRules).not.toHaveBeenCalled();
  });
});

describe('GET /api/admin/monitoring/health', () => {
  it('returns monitoring health data for admin', async () => {
    mockAdminAuthSuccess();

    vi.mocked(runMonitoringHealthCheck).mockResolvedValue({
      overall_status: 'healthy',
      checked_at: '2026-04-09T12:00:00.000Z',
      components: [],
    } as never);

    const response = await healthGet(
      new NextRequest('http://localhost/api/admin/monitoring/health', {
        method: 'GET',
        headers: {
          host: 'localhost',
          'x-forwarded-proto': 'http',
        },
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(runMonitoringHealthCheck).toHaveBeenCalledWith({
      baseUrl: 'http://localhost',
      trigger: 'auto',
      actorUserId: 'f1a2b3c4-1111-4abc-8def-1234567890ab',
    });
  });

  it('triggers manual check on POST', async () => {
    mockAdminAuthSuccess('11111111-1111-4111-8111-111111111111');

    vi.mocked(runMonitoringHealthCheck).mockResolvedValue({
      overall_status: 'degraded',
      checked_at: '2026-04-09T12:01:00.000Z',
      components: [],
    } as never);

    const response = await healthPost(
      new NextRequest('http://localhost/api/admin/monitoring/health', {
        method: 'POST',
        headers: {
          host: 'localhost',
          'x-forwarded-proto': 'http',
        },
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(runMonitoringHealthCheck).toHaveBeenCalledWith({
      baseUrl: 'http://localhost',
      trigger: 'manual',
      actorUserId: '11111111-1111-4111-8111-111111111111',
    });
  });

  it('returns 503 when monitoring dependencies are missing', async () => {
    mockAdminAuthSuccess();

    vi.mocked(runMonitoringHealthCheck).mockRejectedValue(
      Object.assign(new Error('Required database object public.audio_files is missing.'), {
        code: 'SCHEMA_DEPENDENCY_MISSING',
      }),
    );

    const response = await healthGet(
      new NextRequest('http://localhost/api/admin/monitoring/health', {
        method: 'GET',
        headers: {
          host: 'localhost',
          'x-forwarded-proto': 'http',
        },
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('SCHEMA_MIGRATION_REQUIRED');
  });
});

describe('Metrics and alert route validation', () => {
  it('returns 400 for invalid metrics period', async () => {
    mockAdminAuthSuccess();

    const response = await metricsGet(
      new NextRequest('http://localhost/api/admin/monitoring/metrics?period=2h', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('BAD_REQUEST');
    expect(getMonitoringMetrics).not.toHaveBeenCalled();
  });

  it('returns 422 for invalid alert action payload', async () => {
    mockAdminAuthSuccess();

    const response = await alertsPost(
      new NextRequest('http://localhost/api/admin/monitoring/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alert_id: 'not-a-uuid' }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(updateMonitoringAlertStatus).not.toHaveBeenCalled();
  });

  it('returns 422 for invalid alert rules payload', async () => {
    mockAdminAuthSuccess();

    const response = await alertConfigPut(
      new NextRequest('http://localhost/api/admin/monitoring/alerts/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rules: [] }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(updateMonitoringAlertRules).not.toHaveBeenCalled();
  });

  it('returns 404 when updating missing alert', async () => {
    mockAdminAuthSuccess();

    vi.mocked(updateMonitoringAlertStatus).mockRejectedValue(new Error('ALERT_NOT_FOUND'));

    const response = await alertsPost(
      new NextRequest('http://localhost/api/admin/monitoring/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alert_id: 'f1a2b3c4-1111-4abc-8def-1234567890ab',
          action: 'resolve',
        }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('NOT_FOUND');
  });

  it('returns active alerts for admin caller', async () => {
    mockAdminAuthSuccess();

    vi.mocked(getMonitoringAlerts).mockResolvedValue({
      active_alerts: [],
      history_alerts: [],
      generated_at: '2026-04-09T12:00:00.000Z',
    } as never);

    const response = await alertsGet();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
  });

  it('returns 503 when metrics dependencies are missing', async () => {
    mockAdminAuthSuccess();

    vi.mocked(getMonitoringMetrics).mockRejectedValue(
      Object.assign(new Error('Required database object public.audio_files is missing.'), {
        code: 'SCHEMA_DEPENDENCY_MISSING',
      }),
    );

    const response = await metricsGet(
      new NextRequest('http://localhost/api/admin/monitoring/metrics?period=24h', {
        method: 'GET',
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('SCHEMA_MIGRATION_REQUIRED');
  });

  it('returns 503 when alert status mutation depends on missing monitoring tables', async () => {
    mockAdminAuthSuccess();

    vi.mocked(updateMonitoringAlertStatus).mockRejectedValue(
      Object.assign(new Error('Required database object public.monitoring_alerts is missing.'), {
        code: 'SCHEMA_DEPENDENCY_MISSING',
      }),
    );

    const response = await alertsPost(
      new NextRequest('http://localhost/api/admin/monitoring/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alert_id: 'f1a2b3c4-1111-4abc-8def-1234567890ab',
          action: 'resolve',
        }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('SCHEMA_MIGRATION_REQUIRED');
  });

  it('returns 503 when alert rule mutation depends on missing monitoring tables', async () => {
    mockAdminAuthSuccess();

    vi.mocked(updateMonitoringAlertRules).mockRejectedValue(
      Object.assign(
        new Error('Required database object public.monitoring_alert_rules is missing.'),
        {
          code: 'SCHEMA_DEPENDENCY_MISSING',
        },
      ),
    );

    const response = await alertConfigPut(
      new NextRequest('http://localhost/api/admin/monitoring/alerts/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rules: [
            {
              id: 'f1a2b3c4-1111-4abc-8def-1234567890ab',
              component: 'database',
              metric: 'latency',
              operator: '>=',
              threshold: 100,
              unit: 'ms',
              severity: 'warning',
              enabled: true,
            },
          ],
        }),
      }),
    );

    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('SCHEMA_MIGRATION_REQUIRED');
  });
});
