import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { canAccessReportDefinition } from '../modules/reports/report-scope.guard.js';
import { reportShareService } from '../modules/reports/report-share.service.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const TARGET_USER_ID = '99999999-9999-4999-8999-999999999998';
const REPORT_ID = '22222222-2222-4222-8222-222222222222';
const SHARE_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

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
      departmentName: 'Operations',
      designationName: 'Manager',
      mustResetPassword: false,
    },
    roles: [{ id: '99999999-9999-4999-8999-999999999999', code: roleCode, name: roleCode }],
    permissions,
  };
}

describe('Report Management Phase 6 — Sharing, RBAC Boundaries & Audit Hardening', () => {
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

  it('denies shared payroll report access if recipient lacks underlying payroll.read permission', () => {
    const authWithoutPayroll = {
      ...makeAuthSession('crm_exec', ['reports.list.view', 'crm.read']),
      authScheme: 'bearer' as const,
    };

    const allowed = canAccessReportDefinition(
      authWithoutPayroll,
      {
        isSystem: false,
        ownerUserId: TARGET_USER_ID,
        visibility: 'private',
        departmentId: null,
        requiredPermissions: ['payroll.read'],
        isConfidential: true,
      },
      {
        sharedReportIds: new Set([REPORT_ID]),
        reportId: REPORT_ID,
      },
    );

    expect(allowed).toBe(false);
  });

  it('serves /shared-with-me and /:reportId/shares CRUD with RBAC enforcement', async () => {
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash === hashSessionToken('share-mgr')) {
        return makeAuthSession('ops_manager', ['reports.share', 'reports.list.view', 'reports.read']);
      }
      if (hash === hashSessionToken('no-share')) {
        return makeAuthSession('employee', ['reports.list.view']);
      }
      return null;
    });

    const shareGrant = {
      id: SHARE_ID,
      reportId: REPORT_ID,
      shareTargetType: 'user' as const,
      targetUserId: TARGET_USER_ID,
      targetUserName: 'Sneha Mehta',
      targetDepartmentId: null,
      targetDepartmentName: null,
      targetRoleId: null,
      targetRoleName: null,
      canEdit: false,
      canExport: true,
      sharedByUserId: USER_ID,
      createdAt: new Date().toISOString(),
    };

    vi.spyOn(reportShareService, 'listSharedWithMe').mockResolvedValue([]);
    vi.spyOn(reportShareService, 'listSharesForReport').mockResolvedValue([shareGrant]);
    vi.spyOn(reportShareService, 'createShare').mockResolvedValue(shareGrant);
    vi.spyOn(reportShareService, 'revokeShare').mockResolvedValue({ revoked: true });

    const app = createApp();

    const deniedPost = await request(app)
      .post(`/api/v1/reports/${REPORT_ID}/shares`)
      .set('Authorization', 'Bearer no-share')
      .send({ shareTargetType: 'user', targetUserId: TARGET_USER_ID, canExport: true });
    expect(deniedPost.status).toBe(403);

    const sharedList = await request(app)
      .get('/api/v1/reports/shared-with-me')
      .set('Authorization', 'Bearer share-mgr');
    expect(sharedList.status).toBe(200);

    const grantRes = await request(app)
      .post(`/api/v1/reports/${REPORT_ID}/shares`)
      .set('Authorization', 'Bearer share-mgr')
      .send({ shareTargetType: 'user', targetUserId: TARGET_USER_ID, canEdit: false, canExport: true });
    expect(grantRes.status).toBe(201);
    expect(grantRes.body.data.targetUserName).toBe('Sneha Mehta');

    const getShares = await request(app)
      .get(`/api/v1/reports/${REPORT_ID}/shares`)
      .set('Authorization', 'Bearer share-mgr');
    expect(getShares.status).toBe(200);
    expect(getShares.body.data).toHaveLength(1);

    const revokeRes = await request(app)
      .delete(`/api/v1/reports/${REPORT_ID}/shares/${SHARE_ID}`)
      .set('Authorization', 'Bearer share-mgr');
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.data.revoked).toBe(true);
  });
});
