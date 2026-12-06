import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { adminRepository } from '../modules/admin/admin.repository.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { BadRequestError } from '../shared/errors/app-error.js';

function mockSession(permissions: string[]) {
  const rawToken = 'phase4-token';
  const csrfToken = 'phase4-csrf';
  const tokenHash = hashSessionToken(rawToken);

  vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
    if (hash !== tokenHash) return null;
    return {
      sessionId: '55555555-5555-4555-8555-555555555555',
      csrfToken,
      user: {
        id: '11111111-1111-4111-8111-111111111111',
        email: 'ceo@revotek.in',
        fullName: 'CEO Admin',
        phone: null,
        status: 'active',
        mustChangePassword: false,
        lastLoginAt: new Date(),
      },
      roles: [{ id: '99999999-9999-4999-8999-999999999999', code: 'ceo_super_admin', name: 'CEO' }],
      permissions,
    };
  });

  return {
    cookie: `revotek_session=${rawToken}; revotek_csrf=${csrfToken}`,
    csrfToken,
  };
}

describe('Administration Module Phase 4: Settings, Branding Banner & Workflow Edit API', () => {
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

  it('serves /admin/public-config with maintenance banner and zero secrets', async () => {
    const auth = mockSession(['tasks.read']);
    vi.spyOn(adminRepository, 'getPublicConfig').mockResolvedValue({
      companyName: 'Revotek Elevators',
      legalName: 'Revotek Elevators Pvt. Ltd.',
      logoUrl: 'https://cdn.example.com/logo.png',
      logoMediaId: null,
      website: 'https://www.revotekelevators.com',
      email: 'revotekservices@gmail.com',
      phone: '+91 92659 99898',
      currencyCode: 'INR',
      timezone: 'Asia/Kolkata',
      dateFormat: 'DD MMM YYYY',
      timeFormat: '12h',
      applicationName: 'Revotek Elevators ERP',
      applicationVersion: '2.0.0',
      maintenanceBanner: 'Database maintenance tonight at 23:00 IST',
      maintenanceMode: true,
      defaultCurrencySymbol: '₹',
      defaultPageSize: 25,
    });

    const app = createApp();
    const res = await request(app).get('/api/v1/admin/public-config').set('Cookie', auth.cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.maintenanceMode).toBe(true);
    expect(res.body.data.maintenanceBanner).toContain('23:00 IST');
    expect(res.body.data.gstin).toBeUndefined();
  });

  it('supports full PATCH and PUT /admin/workflows/:id updates and rejects invalid approver roles', async () => {
    const auth = mockSession(['workflows.update']);
    const wfId = '22222222-2222-4222-8222-222222222222';
    const updateSpy = vi.spyOn(adminRepository, 'updateWorkflow').mockResolvedValue({
      id: wfId,
      workflowCode: 'WF-PO-1',
      moduleName: 'Purchase Management',
      workflowName: 'PO High Approval',
      approverRoleCode: 'finance_manager',
      minAmountThreshold: '50000.00',
      maxAmountThreshold: '250000.00',
      stepOrder: 2,
      departmentId: null,
      description: 'Updated rule',
      isActive: true,
      createdBy: '11111111-1111-4111-8111-111111111111',
      updatedBy: '11111111-1111-4111-8111-111111111111',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const app = createApp();
    const putRes = await request(app)
      .put(`/api/v1/admin/workflows/${wfId}`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken)
      .send({
        workflowName: 'PO High Approval',
        approverRoleCode: 'finance_manager',
        minAmountThreshold: 50000,
        maxAmountThreshold: 250000,
        stepOrder: 2,
      });

    expect(putRes.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith(
      wfId,
      expect.objectContaining({
        workflowName: 'PO High Approval',
        approverRoleCode: 'finance_manager',
        stepOrder: 2,
      }),
      '11111111-1111-4111-8111-111111111111',
    );

    vi.spyOn(adminRepository, 'updateWorkflow').mockRejectedValueOnce(
      new BadRequestError("Approver role 'fake_role' does not exist or is inactive"),
    );
    const badRes = await request(app)
      .patch(`/api/v1/admin/workflows/${wfId}`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken)
      .send({ approverRoleCode: 'fake_role' });
    expect(badRes.status).toBe(400);
  });
});
