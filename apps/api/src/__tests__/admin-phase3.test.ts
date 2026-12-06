import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { adminOrganizationService } from '../modules/admin/admin-organization.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';

function mockSession(roleCodes: string[], permissions: string[]) {
  const rawToken = 'phase3-token';
  const csrfToken = 'phase3-csrf';
  const tokenHash = hashSessionToken(rawToken);

  vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
    if (hash !== tokenHash) return null;
    return {
      sessionId: '55555555-5555-4555-8555-555555555555',
      csrfToken,
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'admin@revotek.in',
        fullName: 'Org Admin',
        phone: null,
        status: 'active',
        mustChangePassword: false,
        lastLoginAt: new Date(),
      },
      roles: roleCodes.map((code, idx) => ({
        id: `88888888-8888-4888-8888-88888888888${idx}`,
        code,
        name: code,
      })),
      permissions,
    };
  });

  return { cookie: `revotek_session=${rawToken}; revotek_csrf=${csrfToken}` };
}

describe('Administration Module Phase 3: Organization & Hierarchy Integration API', () => {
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

  it('serves departments-summary and org-hierarchy only to authorized callers', async () => {
    const denied = mockSession(['technician'], ['tasks.read']);
    const app = createApp();
    expect((await request(app).get('/api/v1/admin/departments-summary').set('Cookie', denied.cookie)).status).toBe(403);
    expect((await request(app).get('/api/v1/admin/org-hierarchy').set('Cookie', denied.cookie)).status).toBe(403);

    const allowed = mockSession(['system_admin'], ['admin.read']);
    vi.spyOn(adminOrganizationService, 'getDepartmentsSummary').mockResolvedValue([
      {
        id: 'd-1',
        code: 'ENG',
        name: 'Field Engineering',
        description: 'Installation & service',
        isActive: true,
        headEmployeeId: 'e-1',
        headEmployeeName: 'Suresh Verma',
        headEmployeeCode: 'EMP-002',
        employeeCount: 12,
        linkedUserCount: 10,
        designationCount: 2,
        designations: [
          { id: 'des-1', code: 'SR_TECH', name: 'Senior Technician', level: 2, isActive: true },
        ],
      },
    ]);
    vi.spyOn(adminOrganizationService, 'getOrgHierarchy').mockResolvedValue({
      nodes: [
        {
          id: 'e-1',
          employeeCode: 'EMP-002',
          fullName: 'Suresh Verma',
          email: 'suresh@revotek.in',
          status: 'active',
          departmentId: 'd-1',
          departmentName: 'Field Engineering',
          designationId: 'des-1',
          designationName: 'Senior Technician',
          designationLevel: 2,
          reportingManagerId: null,
          userId: 'u-1',
          userStatus: 'active',
          userRoles: ['Field Lead'],
          directReportCount: 0,
        },
      ],
      stats: { totalEmployees: 1, linkedErpUsers: 1, departmentsCovered: 1, rootLeaders: 1 },
    });

    const deptRes = await request(app).get('/api/v1/admin/departments-summary').set('Cookie', allowed.cookie);
    expect(deptRes.status).toBe(200);
    expect(deptRes.body.data[0].linkedUserCount).toBe(10);

    const orgRes = await request(app).get('/api/v1/admin/org-hierarchy').set('Cookie', allowed.cookie);
    expect(orgRes.status).toBe(200);
    expect(orgRes.body.data.stats.totalEmployees).toBe(1);
    expect(orgRes.body.data.nodes[0].userRoles).toContain('Field Lead');
  });
});
