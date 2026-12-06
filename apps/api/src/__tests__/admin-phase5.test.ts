import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminSecurityPolicy } from '@revotek/shared';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import {
  adminSecurityService,
  DEFAULT_SECURITY_POLICY,
} from '../modules/admin/admin-security.service.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashPassword, hashSessionToken } from '../modules/auth/password.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const SESS_ID = '22222222-2222-4222-8222-222222222222';

function mockSessionContext(overrides: {
  lastSeenAt?: Date;
  mustChangePassword?: boolean;
  permissions?: string[];
  roles?: Array<{ id: string; code: string; name: string }>;
} = {}) {
  const rawToken = 'phase5-token';
  const csrfToken = 'phase5-csrf-token-value';
  const tokenHash = hashSessionToken(rawToken);

  vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
    if (hash !== tokenHash) return null;
    return {
      sessionId: SESS_ID,
      sessionLastSeenAt: overrides.lastSeenAt,
      csrfToken,
      user: {
        id: USER_ID,
        email: 'secadmin@revotek.in',
        fullName: 'Security Admin',
        phone: null,
        status: 'active',
        mustChangePassword: overrides.mustChangePassword ?? false,
        lastLoginAt: new Date().toISOString(),
      },
      roles: overrides.roles ?? [
        { id: '99999999-9999-4999-8999-999999999999', code: 'system_admin', name: 'System Admin' },
      ],
      permissions: overrides.permissions ?? ['security.manage', 'login_events.read', 'sessions.read', 'sessions.revoke', 'users.read'],
    };
  });

  return {
    cookie: `revotek_session=${rawToken}; revotek_csrf=${csrfToken}`,
    csrfToken,
  };
}

describe('Administration Module Phase 5: Security Policy Enforcement, Login History & Active Sessions', () => {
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

  it('revokes idle sessions exceeding policy sessionTimeoutMinutes', async () => {
    const staleDate = new Date(Date.now() - 30 * 60_000);
    const auth = mockSessionContext({ lastSeenAt: staleDate });
    const policy: AdminSecurityPolicy = {
      ...DEFAULT_SECURITY_POLICY,
      sessionTimeoutMinutes: 15,
    };
    vi.spyOn(adminSecurityService, 'getSecurityPolicy').mockResolvedValue(policy);
    const revokeSpy = vi.spyOn(authRepository, 'revokeSessionById').mockResolvedValue();

    const app = createApp();
    const res = await request(app).get('/api/v1/admin/sessions').set('Cookie', auth.cookie);
    expect(res.status).toBe(401);
    expect(revokeSpy).toHaveBeenCalledWith(SESS_ID);
  });

  it('blocks ERP APIs with 403 when mustChangePassword is true while permitting /auth/me', async () => {
    const auth = mockSessionContext({ mustChangePassword: true });
    vi.spyOn(adminSecurityService, 'getSecurityPolicy').mockResolvedValue({
      ...DEFAULT_SECURITY_POLICY,
      enforceMustChangePassword: true,
    });

    const app = createApp();
    const blocked = await request(app).get('/api/v1/users').set('Cookie', auth.cookie);
    expect(blocked.status).toBe(403);

    const meRes = await request(app).get('/api/v1/auth/me').set('Cookie', auth.cookie);
    expect(meRes.status).toBe(200);
  });

  it('uses configurable maxFailedLoginAttempts and logs security_events upon lockout', async () => {
    const passwordHash = await hashPassword('CorrectPass@1');
    vi.spyOn(authRepository, 'findUserByEmail').mockResolvedValue({
      id: USER_ID,
      email: 'target@revotek.in',
      username: 'target',
      fullName: 'Target User',
      phone: null,
      passwordHash,
      status: 'active',
      mustChangePassword: false,
      lastLoginAt: null,
      failedLoginAttempts: 2,
      lockedUntil: null,
      lockedReason: null,
      suspendedReason: null,
      passwordChangedAt: null,
      invitedAt: null,
      invitedByUserId: null,
      createdBy: null,
      updatedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    });
    vi.spyOn(adminSecurityService, 'getSecurityPolicy').mockResolvedValue({
      ...DEFAULT_SECURITY_POLICY,
      maxFailedLoginAttempts: 3,
      lockoutDurationMinutes: 45,
    });
    const failSpy = vi.spyOn(authRepository, 'recordLoginFailure').mockResolvedValue();
    vi.spyOn(authRepository, 'insertLoginEvent').mockResolvedValue();
    const secSpy = vi.spyOn(adminSecurityService, 'recordSecurityEvent').mockResolvedValue();

    const app = createApp();
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'target@revotek.in', password: 'WrongPassword1!' });

    expect(loginRes.status).toBe(401);
    expect(failSpy).toHaveBeenCalledWith(USER_ID, 3, expect.any(Date));
    expect(secSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'account_lockout',
        severity: 'high',
        userId: USER_ID,
      }),
    );
  });

  it('serves security-policy, login-events, sessions, and revokes sessions securely', async () => {
    const auth = mockSessionContext();
    vi.spyOn(adminSecurityService, 'getSecurityPolicy').mockResolvedValue(DEFAULT_SECURITY_POLICY);
    vi.spyOn(adminSecurityService, 'updateSecurityPolicy').mockResolvedValue({
      ...DEFAULT_SECURITY_POLICY,
      maxFailedLoginAttempts: 4,
    });
    vi.spyOn(adminSecurityService, 'listLoginEvents').mockResolvedValue({
      items: [
        {
          id: 'le-1',
          userId: USER_ID,
          userName: 'Security Admin',
          email: 'secadmin@revotek.in',
          eventType: 'login_success',
          ipAddress: '127.0.0.1',
          userAgent: 'Vitest Browser',
          failureReason: null,
          requestId: 'req-1',
          createdAt: new Date().toISOString(),
        },
      ],
      totalItems: 1,
    });
    vi.spyOn(adminSecurityService, 'listSessions').mockResolvedValue({
      items: [
        {
          id: SESS_ID,
          userId: USER_ID,
          userName: 'Security Admin',
          userEmail: 'secadmin@revotek.in',
          ipAddress: '127.0.0.1',
          userAgent: 'Chrome',
          deviceType: 'web',
          deviceLabel: 'Desktop Web Browser',
          expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
          revokedAt: null,
          revokeReason: null,
          lastSeenAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          isCurrent: true,
        },
      ],
      totalItems: 1,
    });
    const revokeSpy = vi.spyOn(adminSecurityService, 'revokeSession').mockResolvedValue();

    const app = createApp();
    const putPolicy = await request(app)
      .put('/api/v1/admin/security-policy')
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken)
      .send({ ...DEFAULT_SECURITY_POLICY, maxFailedLoginAttempts: 4 });
    expect(putPolicy.status).toBe(200);
    expect(putPolicy.body.data.maxFailedLoginAttempts).toBe(4);

    const eventsRes = await request(app).get('/api/v1/admin/login-events').set('Cookie', auth.cookie);
    expect(eventsRes.status).toBe(200);
    expect(eventsRes.body.data).toHaveLength(1);

    const sessRes = await request(app).get('/api/v1/admin/sessions').set('Cookie', auth.cookie);
    expect(sessRes.status).toBe(200);
    expect(sessRes.body.data[0].isCurrent).toBe(true);

    // Missing CSRF should be rejected
    const noCsrf = await request(app).delete(`/api/v1/admin/sessions/${SESS_ID}`).set('Cookie', auth.cookie);
    expect(noCsrf.status).toBe(403);

    const revOk = await request(app)
      .delete(`/api/v1/admin/sessions/${SESS_ID}`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken);
    expect(revOk.status).toBe(200);
    expect(revokeSpy).toHaveBeenCalled();
  });
});
