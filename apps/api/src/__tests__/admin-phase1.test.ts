import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminDashboardSummary, UserListItem } from '@revotek/shared';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { adminDashboardService } from '../modules/admin/admin-dashboard.service.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { usersRepository } from '../modules/users/users.repository.js';
import { usersService } from '../modules/users/users.service.js';

const ACTOR_ID = '11111111-1111-4111-8111-111111111111';
const TARGET_ID = '22222222-2222-4222-8222-222222222222';
const SUPER_ROLE_ID = '33333333-3333-4333-8333-333333333333';
const STAFF_ROLE_ID = '44444444-4444-4444-8444-444444444444';

function makeUserItem(overrides: Partial<UserListItem> = {}): UserListItem {
  return {
    id: TARGET_ID,
    email: 'staff@revotek.in',
    username: 'staff.user',
    fullName: 'Staff User',
    phone: '+91 9876543210',
    status: 'active',
    mustChangePassword: false,
    lastLoginAt: null,
    createdAt: new Date().toISOString(),
    employeeId: null,
    employeeCode: null,
    departmentId: null,
    departmentName: null,
    designationId: null,
    designationName: null,
    activeSessionCount: 1,
    failedLoginAttempts: 0,
    lockedUntil: null,
    lockedReason: null,
    suspendedReason: null,
    invitedAt: null,
    invitationStatus: null,
    deletedAt: null,
    roles: [{ id: STAFF_ROLE_ID, code: 'service_coordinator', name: 'Service Coordinator' }],
    ...overrides,
  };
}

function mockAuthenticatedSession(roleCodes: string[], permissions: string[]) {
  const rawToken = 'test-session-token';
  const csrfToken = 'test-csrf-token';
  const tokenHash = hashSessionToken(rawToken);

  vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
    if (hash !== tokenHash) return null;
    return {
      sessionId: '55555555-5555-4555-8555-555555555555',
      csrfToken,
      user: {
        id: ACTOR_ID,
        email: 'actor@revotek.in',
        fullName: 'Actor User',
        phone: null,
        status: 'active',
        mustChangePassword: false,
        lastLoginAt: new Date(),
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

describe('Administration Module Phase 1 API & Security Guards', () => {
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

  it('prevents non-CEO system_admin from assigning ceo_super_admin role (privilege escalation block)', async () => {
    const auth = mockAuthenticatedSession(['system_admin'], ['users.create', 'users.read']);
    vi.spyOn(usersRepository, 'emailExists').mockResolvedValue(false);
    vi.spyOn(usersRepository, 'countValidRoles').mockResolvedValue(1);
    vi.spyOn(usersRepository, 'getRoleCodesByIds').mockResolvedValue(['ceo_super_admin']);

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/users')
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken)
      .send({
        fullName: 'Escalated User',
        email: 'escalate@revotek.in',
        password: 'StrongPass1',
        status: 'active',
        mustChangePassword: true,
        roleIds: [SUPER_ROLE_ID],
      });

    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('prevents non-CEO system_admin from suspending or unlocking a ceo_super_admin account', async () => {
    const auth = mockAuthenticatedSession(['system_admin'], ['users.update', 'users.read']);
    vi.spyOn(usersService, 'getUserById').mockResolvedValue(
      makeUserItem({
        roles: [{ id: SUPER_ROLE_ID, code: 'ceo_super_admin', name: 'CEO / Super Admin' }],
      }),
    );

    const app = createApp();
    const suspendRes = await request(app)
      .post(`/api/v1/users/${TARGET_ID}/suspend`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken)
      .send({ reason: 'Unauthorized test attempt' });

    const unlockRes = await request(app)
      .post(`/api/v1/users/${TARGET_ID}/unlock`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken);

    expect(suspendRes.status).toBe(403);
    expect(unlockRes.status).toBe(403);
  });

  it('prevents user from suspending or deactivating their own active account', async () => {
    const auth = mockAuthenticatedSession(['ceo_super_admin'], ['users.update', 'users.delete']);
    const app = createApp();

    const suspendSelf = await request(app)
      .post(`/api/v1/users/${ACTOR_ID}/suspend`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken)
      .send({ reason: 'Self lock test' });

    const archiveSelf = await request(app)
      .post(`/api/v1/users/${ACTOR_ID}/archive`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken);

    expect(suspendSelf.status).toBe(400);
    expect(archiveSelf.status).toBe(400);
  });

  it('protects the last remaining CEO / Super Admin from role removal or archive', async () => {
    const auth = mockAuthenticatedSession(['ceo_super_admin'], ['users.update', 'users.delete']);
    vi.spyOn(usersService, 'getUserById').mockResolvedValue(
      makeUserItem({
        id: TARGET_ID,
        roles: [{ id: SUPER_ROLE_ID, code: 'ceo_super_admin', name: 'CEO / Super Admin' }],
      }),
    );
    vi.spyOn(usersRepository, 'countValidRoles').mockResolvedValue(1);
    vi.spyOn(usersRepository, 'getRoleCodesByIds').mockResolvedValue(['service_coordinator']);
    vi.spyOn(usersRepository, 'countActiveSuperAdmins').mockResolvedValue(0);

    const app = createApp();
    const downgradeRes = await request(app)
      .patch(`/api/v1/users/${TARGET_ID}`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken)
      .send({ roleIds: [STAFF_ROLE_ID] });

    const archiveRes = await request(app)
      .post(`/api/v1/users/${TARGET_ID}/archive`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken);

    expect(downgradeRes.status).toBe(400);
    expect(archiveRes.status).toBe(400);
  });

  it('supports unlock, suspend, reactivate, and revoke-sessions endpoints with audit logging', async () => {
    const auth = mockAuthenticatedSession(['ceo_super_admin'], ['users.update', 'users.read']);
    const lockedUser = makeUserItem({ status: 'locked', failedLoginAttempts: 5 });
    const activeUser = makeUserItem({ status: 'active', failedLoginAttempts: 0 });
    const suspendedUser = makeUserItem({ status: 'suspended', suspendedReason: 'Policy hold' });

    const getSpy = vi
      .spyOn(usersService, 'getUserById')
      .mockResolvedValueOnce(lockedUser)
      .mockResolvedValueOnce(activeUser)
      .mockResolvedValueOnce(activeUser)
      .mockResolvedValueOnce(suspendedUser)
      .mockResolvedValueOnce(suspendedUser)
      .mockResolvedValueOnce(activeUser)
      .mockResolvedValueOnce(activeUser);

    vi.spyOn(usersRepository, 'updateUserWithRoles').mockResolvedValue();
    vi.spyOn(usersRepository, 'revokeAllUserSessions').mockResolvedValue(1);

    const app = createApp();
    const unlockRes = await request(app)
      .post(`/api/v1/users/${TARGET_ID}/unlock`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken);
    expect(unlockRes.status).toBe(200);
    expect(unlockRes.body.data.status).toBe('active');

    const suspendRes = await request(app)
      .post(`/api/v1/users/${TARGET_ID}/suspend`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken)
      .send({ reason: 'Policy hold' });
    expect(suspendRes.status).toBe(200);
    expect(suspendRes.body.data.status).toBe('suspended');

    const reactivateRes = await request(app)
      .post(`/api/v1/users/${TARGET_ID}/reactivate`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken);
    expect(reactivateRes.status).toBe(200);
    expect(reactivateRes.body.data.status).toBe('active');

    const revokeRes = await request(app)
      .post(`/api/v1/users/${TARGET_ID}/revoke-sessions`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken);
    expect(revokeRes.status).toBe(200);
    expect(getSpy).toHaveBeenCalled();
  });

  it('serves GET /api/v1/admin/dashboard only to authorized admin.read callers', async () => {
    const unauthorized = mockAuthenticatedSession(['technician'], ['tasks.read']);
    const app = createApp();

    const denied = await request(app).get('/api/v1/admin/dashboard').set('Cookie', unauthorized.cookie);
    expect(denied.status).toBe(403);

    const authorized = mockAuthenticatedSession(['system_admin'], ['admin.read']);
    const summary: AdminDashboardSummary = {
      kpis: {
        totalUsers: 18,
        activeUsers: 15,
        inactiveUsers: 2,
        lockedOrSuspendedUsers: 1,
        pendingInvitations: 1,
        totalRoles: 12,
        totalDepartments: 8,
        activeSessions: 7,
        failedLogins24h: 2,
        pendingAccessRequests: 0,
        securityAlertsOpen: 1,
      },
      monthlyUserGrowth: [{ month: '2026-12', newUsers: 3, totalUsers: 18 }],
      departmentDistribution: [{ departmentName: 'Field Service', userCount: 6 }],
      roleDistribution: [{ roleName: 'Technician', userCount: 6 }],
      loginTrends: [{ date: '2026-12-06', success: 22, failed: 2 }],
      recentAdminActivities: [],
      recentSecurityEvents: [],
      healthSummary: {
        apiStatus: 'healthy',
        databaseStatus: 'healthy',
        smtpConfigured: true,
        cloudinaryConfigured: true,
        maintenanceMode: false,
      },
    };
    vi.spyOn(adminDashboardService, 'getDashboardSummary').mockResolvedValue(summary);

    const okRes = await request(app).get('/api/v1/admin/dashboard').set('Cookie', authorized.cookie);
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.kpis.totalUsers).toBe(18);
    expect(okRes.body.data.healthSummary.databaseStatus).toBe('healthy');
  });
});
