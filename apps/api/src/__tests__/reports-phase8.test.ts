import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { updateReportSettingsSchema } from '@revotek/shared';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { reportSettingsService } from '../modules/reports/report-settings.service.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';

function makeAuthSession(roleCode: string, permissions: string[]) {
  return {
    sessionId: '88888888-8888-4888-8888-888888888888',
    csrfToken: 'csrf-token',
    user: {
      id: USER_ID,
      email: `${roleCode}@revotek.in`,
      fullName: `User ${roleCode}`,
      phone: null,
      status: 'active' as const,
      departmentName: 'Admin',
      designationName: 'Admin',
      mustResetPassword: false,
    },
    roles: [{ id: '99999999-9999-4999-8999-999999999999', code: roleCode, name: roleCode }],
    permissions,
  };
}

describe('Report Management Phase 8 — Settings, Corporate Branding & Permissions', () => {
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
    vi.spyOn(auditService, 'recordAuditEvent').mockResolvedValue();
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('serves GET & PUT /api/v1/reports/settings with RBAC enforcement', async () => {
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash === hashSessionToken('settings-admin')) {
        return makeAuthSession('sys_admin', ['reports.settings.manage', 'reports.read']);
      }
      if (hash === hashSessionToken('viewer')) {
        return makeAuthSession('employee', ['reports.read']);
      }
      return null;
    });

    const settingsResp = {
      ...updateReportSettingsSchema.parse({}),
      companyName: 'Revotek Elevators Pvt Ltd',
      companyLogoUrl: null,
      companyEmail: 'info@revotek.in',
      companyPhone: '+91-9999999999',
      companyAddress: 'Ahmedabad',
      companyGstin: '24AABCR1234A1Z5',
    };

    vi.spyOn(reportSettingsService, 'getSettings').mockResolvedValue(settingsResp);
    vi.spyOn(reportSettingsService, 'updateSettings').mockResolvedValue({
      ...settingsResp,
      retentionDays: 180,
    });

    const app = createApp();

    const getRes = await request(app)
      .get('/api/v1/reports/settings')
      .set('Authorization', 'Bearer settings-admin');
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.currencySymbol).toBe('₹');
    expect(getRes.body.data.companyName).toBe('Revotek Elevators Pvt Ltd');

    const deniedPut = await request(app)
      .put('/api/v1/reports/settings')
      .set('Authorization', 'Bearer viewer')
      .send(updateReportSettingsSchema.parse({ retentionDays: 180 }));
    expect(deniedPut.status).toBe(403);

    const putRes = await request(app)
      .put('/api/v1/reports/settings')
      .set('Authorization', 'Bearer settings-admin')
      .send(updateReportSettingsSchema.parse({ retentionDays: 180 }));
    expect(putRes.status).toBe(200);
    expect(putRes.body.data.retentionDays).toBe(180);
  });
});
