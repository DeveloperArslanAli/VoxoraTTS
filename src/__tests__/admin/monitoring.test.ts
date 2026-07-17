import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/auth/api-guard', () => ({
  requireAdmin: vi.fn(),
}));

vi.mock('@/lib/services/health-checker', () => ({
  getMonitoringAlertRules: vi.fn(),
  updateMonitoringAlertRules: vi.fn(),
  getMonitoringAlerts: vi.fn(),
  updateMonitoringAlertStatus: vi.fn(),
}));

import { requireAdmin } from '@/lib/auth/api-guard';
import {
  getMonitoringAlerts,
  getMonitoringAlertRules,
  updateMonitoringAlertRules,
  updateMonitoringAlertStatus,
} from '@/lib/services/health-checker';
import {
  GET as alertRulesGet,
  PUT as alertRulesPut,
} from '@/app/api/admin/monitoring/alerts/config/route';
import { GET as alertsGet, POST as alertsPost } from '@/app/api/admin/monitoring/alerts/route';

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

const rulesFixture = [
  {
    id: '00000000-0000-4000-8000-000000000901',
    component: 'api',
    metric: 'latency',
    operator: '>',
    threshold: 1200,
    unit: 'ms',
    severity: 'warning',
    enabled: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000902',
    component: 'queue',
    metric: 'queue_depth',
    operator: '>=',
    threshold: 100,
    unit: 'count',
    severity: 'critical',
    enabled: true,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Admin monitoring integration tests', () => {
  it('loads and updates monitoring alert rules', async () => {
    const adminId = 'f1a2b3c4-1111-4abc-8def-1234567890ac';
    mockAdminAuthSuccess(adminId);

    vi.mocked(getMonitoringAlertRules).mockResolvedValue({ rules: rulesFixture } as never);
    vi.mocked(updateMonitoringAlertRules).mockResolvedValue({ rules: rulesFixture } as never);

    const getResponse = await alertRulesGet();
    const getBody = await getResponse.json();

    expect(getResponse.status).toBe(200);
    expect(getBody.success).toBe(true);
    expect(getBody.data.rules).toHaveLength(2);

    const putResponse = await alertRulesPut(
      new NextRequest('http://localhost/api/admin/monitoring/alerts/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rules: rulesFixture }),
      }),
    );

    const putBody = await putResponse.json();

    expect(putResponse.status).toBe(200);
    expect(putBody.success).toBe(true);
    expect(updateMonitoringAlertRules).toHaveBeenCalledWith(rulesFixture, adminId);
  });

  it('updates alert status and returns conflict when already resolved', async () => {
    mockAdminAuthSuccess();

    vi.mocked(getMonitoringAlerts).mockResolvedValue({ items: [] } as never);

    const alertGetResponse = await alertsGet();
    const alertGetBody = await alertGetResponse.json();

    expect(alertGetResponse.status).toBe(200);
    expect(alertGetBody.success).toBe(true);

    vi.mocked(updateMonitoringAlertStatus).mockResolvedValue({
      id: '00000000-0000-4000-8000-000000000950',
      status: 'resolved',
      acknowledged_by: 'f1a2b3c4-1111-4abc-8def-1234567890ab',
      acknowledged_at: '2026-04-06T12:00:00.000Z',
      note: 'Investigated and fixed.',
    } as never);

    const resolveResponse = await alertsPost(
      new NextRequest('http://localhost/api/admin/monitoring/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alert_id: '00000000-0000-4000-8000-000000000950',
          action: 'resolve',
          note: 'Investigated and fixed.',
        }),
      }),
    );

    const resolveBody = await resolveResponse.json();

    expect(resolveResponse.status).toBe(200);
    expect(resolveBody.success).toBe(true);
    expect(resolveBody.data.alert.status).toBe('resolved');

    vi.mocked(updateMonitoringAlertStatus).mockRejectedValue(new Error('ALERT_ALREADY_RESOLVED'));

    const conflictResponse = await alertsPost(
      new NextRequest('http://localhost/api/admin/monitoring/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alert_id: '00000000-0000-4000-8000-000000000950',
          action: 'resolve',
        }),
      }),
    );

    const conflictBody = await conflictResponse.json();

    expect(conflictResponse.status).toBe(409);
    expect(conflictBody.success).toBe(false);
    expect(conflictBody.error.code).toBe('CONFLICT');
  });
});
