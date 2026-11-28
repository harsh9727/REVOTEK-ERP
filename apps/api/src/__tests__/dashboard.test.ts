import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { dashboardRepository } from '../modules/dashboard/dashboard.repository.js';

describe('Dashboard API', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NODE_ENV: 'test',
      PORT: '4000',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/revotek_erp_test',
      LOG_LEVEL: 'silent',
    };
    resetEnvCache();
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('requires authentication and dashboard.read permission', async () => {
    const tokenHash = hashSessionToken('no-dash-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== tokenHash) return null;
      return {
        sessionId: '11111111-1111-4111-8111-111111111111',
        csrfToken: 'csrf',
        user: {
          id: '22222222-2222-4222-8222-222222222222',
          email: 'tech@revotek.in',
          fullName: 'Technician',
          phone: null,
          status: 'active',
          mustChangePassword: false,
          lastLoginAt: null,
        },
        roles: [{ id: '33333333-3333-4333-8333-333333333333', code: 'technician', name: 'Technician' }],
        permissions: ['tasks.read'],
      };
    });

    const app = createApp();
    expect((await request(app).get('/api/v1/dashboard/overview')).status).toBe(401);
    expect(
      (await request(app).get('/api/v1/dashboard/overview').set('Authorization', 'Bearer no-dash-token'))
        .status,
    ).toBe(403);
  });

  it('returns role-filtered KPIs and validates custom date ranges', async () => {
    const tokenHash = hashSessionToken('sales-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== tokenHash) return null;
      return {
        sessionId: '44444444-4444-4444-8444-444444444444',
        csrfToken: 'csrf',
        user: {
          id: '55555555-5555-4555-8555-555555555555',
          email: 'sales@revotek.in',
          fullName: 'Sales Manager',
          phone: null,
          status: 'active',
          mustChangePassword: false,
          lastLoginAt: null,
        },
        roles: [{ id: '66666666-6666-4666-8666-666666666666', code: 'sales_manager', name: 'Sales Manager' }],
        permissions: ['dashboard.read', 'crm.read', 'customers.read'],
      };
    });
    vi.spyOn(dashboardRepository, 'getPlatformSummary').mockResolvedValue({
      activeUsers: 5,
      configuredRoles: 12,
      databaseConnected: true,
    });

    const app = createApp();
    const res = await request(app)
      .get('/api/v1/dashboard/overview?preset=month')
      .set('Authorization', 'Bearer sales-token');

    expect(res.status).toBe(200);
    expect(res.body.data.platformSummary.activeUsers).toBe(5);
    expect(res.body.data.kpis).toHaveLength(15);

    const leadsKpi = res.body.data.kpis.find((k: { key: string }) => k.key === 'totalLeads');
    const revenueKpi = res.body.data.kpis.find((k: { key: string }) => k.key === 'monthlyRevenue');
    expect(leadsKpi.moduleStatus).toBe('module_pending');
    expect(revenueKpi.moduleStatus).toBe('restricted');
    expect(revenueKpi.value).toBeNull();

    const badCustom = await request(app)
      .get('/api/v1/dashboard/overview?preset=custom&fromDate=2026-11-28&toDate=2026-11-01')
      .set('Authorization', 'Bearer sales-token');
    expect(badCustom.status).toBe(400);
  });
});
