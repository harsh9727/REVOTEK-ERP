import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccessRequestItem } from '@revotek/shared';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { accessRequestsService } from '../modules/admin/access-requests.service.js';
import { adminRepository } from '../modules/admin/admin.repository.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { ForbiddenError } from '../shared/errors/app-error.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const REQ_ID = '22222222-2222-4222-8222-222222222222';
const LOG_ID = '33333333-3333-4333-8333-333333333333';

function mockSession(roleCodes: string[], permissions: string[]) {
  const rawToken = 'phase6-token';
  const csrfToken = 'phase6-csrf';
  const tokenHash = hashSessionToken(rawToken);

  vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
    if (hash !== tokenHash) return null;
    return {
      sessionId: '55555555-5555-4555-8555-555555555555',
      csrfToken,
      user: {
        id: USER_ID,
        email: 'admin@revotek.in',
        fullName: 'Governance Admin',
        phone: null,
        status: 'active',
        mustChangePassword: false,
        lastLoginAt: new Date().toISOString(),
      },
      roles: roleCodes.map((code, idx) => ({
        id: `99999999-9999-4999-8999-99999999999${idx}`,
        code,
        name: code,
      })),
      permissions,
    };
  });

  return {
    cookie: `revotek_session=${rawToken}; revotek_csrf=${csrfToken}`,
    csrfToken,
  };
}

function makeAccessRequest(overrides: Partial<AccessRequestItem> = {}): AccessRequestItem {
  return {
    id: REQ_ID,
    requestNumber: 'AR-202612-1042',
    requesterUserId: '77777777-7777-4777-8777-777777777777',
    requesterName: 'Neha Kulkarni',
    requesterEmail: 'neha@revotek.in',
    requestType: 'temporary_access',
    targetModule: 'Finance',
    targetPermissionCode: 'finance.export',
    targetRoleId: null,
    targetRoleName: null,
    targetDepartmentId: null,
    targetDepartmentName: null,
    reason: 'Quarter-end GST audit reconciliation',
    durationDays: 14,
    expiresAt: null,
    status: 'pending_admin',
    requiresCeoApproval: true,
    managerComments: 'Approved for Q4 audit',
    adminComments: null,
    ceoComments: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('Administration Module Phase 6: Audit Logs & Access Requests API', () => {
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

  it('serves paginated audit logs, detail diff, and formula-safe CSV export', async () => {
    const auth = mockSession(['system_admin'], ['audit_logs.read']);
    vi.spyOn(adminRepository, 'listAuditLogs').mockResolvedValue({
      items: [
        {
          id: LOG_ID,
          actorUserId: USER_ID,
          actorName: '=FORMULA_NAME',
          actorEmail: 'admin@revotek.in',
          module: 'users',
          action: 'users.update',
          entityType: 'user',
          entityId: 'u-1',
          beforeData: { status: 'inactive' },
          afterData: { status: 'active' },
          ipAddress: '127.0.0.1',
          userAgent: 'Vitest',
          result: 'success',
          remarks: null,
          requestId: 'req-99',
          createdAt: '2026-12-06T08:00:00.000Z',
        },
      ],
      totalItems: 42,
    });
    vi.spyOn(adminRepository, 'getAuditLogById').mockResolvedValue({
      id: LOG_ID,
      actorUserId: USER_ID,
      actorName: 'Admin',
      actorEmail: 'admin@revotek.in',
      module: 'users',
      action: 'users.update',
      entityType: 'user',
      entityId: 'u-1',
      beforeData: { status: 'inactive' },
      afterData: { status: 'active' },
      ipAddress: '127.0.0.1',
      requestId: 'req-99',
      createdAt: '2026-12-06T08:00:00.000Z',
    });

    const app = createApp();
    const listRes = await request(app)
      .get('/api/v1/admin/audit-logs?page=2&pageSize=10&module=users')
      .set('Cookie', auth.cookie);
    expect(listRes.status).toBe(200);
    expect(listRes.body.meta.pagination.totalItems).toBe(42);
    expect(listRes.body.data[0].beforeData.status).toBe('inactive');

    const detailRes = await request(app)
      .get(`/api/v1/admin/audit-logs/${LOG_ID}`)
      .set('Cookie', auth.cookie);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.afterData.status).toBe('active');

    const csvRes = await request(app)
      .get('/api/v1/admin/audit-logs/export')
      .set('Cookie', auth.cookie);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain("'=FORMULA_NAME");
  });

  it('creates access requests, enforces self-approval lock, and processes admin/CEO approval decisions', async () => {
    const auth = mockSession(['system_admin'], ['access_requests.approve']);
    const createdItem = makeAccessRequest({ status: 'pending_manager' });
    const ceoPendingItem = makeAccessRequest({ status: 'pending_ceo' });

    vi.spyOn(accessRequestsService, 'createRequest').mockResolvedValue(createdItem);
    vi.spyOn(accessRequestsService, 'decideRequest')
      .mockResolvedValueOnce(ceoPendingItem)
      .mockRejectedValueOnce(new ForbiddenError('Self-approval of access requests is prohibited'));

    const app = createApp();
    const createRes = await request(app)
      .post('/api/v1/admin/access-requests')
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken)
      .send({
        requestType: 'temporary_access',
        targetModule: 'Finance',
        targetPermissionCode: 'finance.export',
        durationDays: 14,
        reason: 'Quarter-end GST audit reconciliation',
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.requestNumber).toBe('AR-202612-1042');

    const approveRes = await request(app)
      .post(`/api/v1/admin/access-requests/${REQ_ID}/decide/admin`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken)
      .send({ decision: 'approve', comments: 'Escalated to CEO' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('pending_ceo');

    const selfBlocked = await request(app)
      .post(`/api/v1/admin/access-requests/${REQ_ID}/decide/admin`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken)
      .send({ decision: 'approve' });
    expect(selfBlocked.status).toBe(403);
  });
});
