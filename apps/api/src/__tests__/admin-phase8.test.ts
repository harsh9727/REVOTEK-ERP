import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import {
  adminSecurityService,
  DEFAULT_SECURITY_POLICY,
} from '../modules/admin/admin-security.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { SYSTEM_REPORT_CATALOG } from '../modules/reports/report-catalog.js';

function mockTechnicianSession() {
  const rawToken = 'phase8-tech-token';
  const csrfToken = 'phase8-tech-csrf';
  const tokenHash = hashSessionToken(rawToken);

  vi.spyOn(adminSecurityService, 'getSecurityPolicy').mockResolvedValue(DEFAULT_SECURITY_POLICY);
  vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
    if (hash !== tokenHash) return null;
    return {
      sessionId: '55555555-5555-4555-8555-555555555555',
      csrfToken,
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'tech@revotek.in',
        fullName: 'Technician User',
        phone: null,
        status: 'active',
        mustChangePassword: false,
        lastLoginAt: new Date().toISOString(),
      },
      roles: [{ id: '99999999-9999-4999-8999-999999999999', code: 'technician', name: 'Technician' }],
      permissions: ['tasks.read'],
    };
  });

  return {
    cookie: `revotek_session=${rawToken}; revotek_csrf=${csrfToken}`,
    csrfToken,
  };
}

describe('Administration Module Phase 8: 15 Admin Reports & Security Penetration QA', () => {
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

  it('registers all 15 Administration reports (REP-ADM-001 through REP-ADM-015)', () => {
    const adminReports = SYSTEM_REPORT_CATALOG.filter((r) => r.category === 'admin');
    expect(adminReports.length).toBe(15);

    const codes = adminReports.map((r) => r.code);
    for (let i = 1; i <= 15; i += 1) {
      const code = `REP-ADM-${String(i).padStart(3, '0')}`;
      expect(codes).toContain(code);
    }

    for (const report of adminReports) {
      expect(report.dataSourceKey.startsWith('admin.')).toBe(true);
      expect(report.availableColumns.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('rejects unauthenticated requests (401) across protected administration endpoints', async () => {
    const app = createApp();
    const endpoints = [
      '/api/v1/admin/dashboard',
      '/api/v1/admin/security-policy',
      '/api/v1/admin/login-events',
      '/api/v1/admin/sessions',
      '/api/v1/admin/backups',
      '/api/v1/admin/system-health',
      '/api/v1/admin/features',
      '/api/v1/admin/settings',
    ];

    for (const url of endpoints) {
      const res = await request(app).get(url);
      expect(res.status).toBe(401);
    }
  });

  it('enforces RBAC denial (403) when non-admin technician attempts to view/modify administration endpoints', async () => {
    const auth = mockTechnicianSession();
    const app = createApp();

    const getUrls = [
      '/api/v1/admin/dashboard',
      '/api/v1/admin/security-policy',
      '/api/v1/admin/login-events',
      '/api/v1/admin/sessions',
      '/api/v1/admin/backups',
      '/api/v1/admin/system-health',
      '/api/v1/admin/features',
      '/api/v1/admin/import-export',
      '/api/v1/admin/settings',
      '/api/v1/admin/audit-logs',
    ];

    for (const url of getUrls) {
      const res = await request(app).get(url).set('Cookie', auth.cookie);
      expect(res.status).toBe(403);
    }

    const patchFeature = await request(app)
      .patch('/api/v1/admin/features/reports_module')
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken)
      .send({ isEnabled: false });
    expect(patchFeature.status).toBe(403);
  });
});
