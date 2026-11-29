import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { AppError } from '../shared/errors/app-error.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashPassword, hashSessionToken, verifyPassword } from '../modules/auth/password.js';
import { rolesRepository } from '../modules/roles/roles.repository.js';
import { usersRepository } from '../modules/users/users.repository.js';
import * as mailer from '../shared/mail/mailer.js';

describe('Auth, RBAC, and Users API', () => {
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

  it('hashes and verifies passwords with scrypt securely', async () => {
    const hash = await hashPassword('Revotek@2026');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('Revotek@2026', hash)).toBe(true);
    expect(await verifyPassword('WrongPass1', hash)).toBe(false);
    expect(await verifyPassword('Revotek@2026', 'invalid-format')).toBe(false);
  });

  it('rejects unauthenticated requests to /api/v1/auth/me and /api/v1/users', async () => {
    const app = createApp();
    const meRes = await request(app).get('/api/v1/auth/me');
    const usersRes = await request(app).get('/api/v1/users');

    expect(meRes.status).toBe(401);
    expect(usersRes.status).toBe(401);
  });

  it('logs in user, sets HttpOnly cookie, enforces CSRF on logout, and returns /auth/me', async () => {
    const passwordHash = await hashPassword('StrongPass1');
    const userId = '11111111-1111-4111-8111-111111111111';

    vi.spyOn(authRepository, 'findUserByEmail').mockResolvedValue({
      id: userId,
      email: 'ceo@revotek.in',
      fullName: 'CEO Admin',
      phone: null,
      passwordHash,
      status: 'active',
      mustChangePassword: false,
      lastLoginAt: null,
      failedLoginAttempts: 0,
      lockedUntil: null,
      createdBy: null,
      updatedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    });
    vi.spyOn(authRepository, 'recordLoginSuccess').mockResolvedValue();
    vi.spyOn(authRepository, 'getUserRolesAndPermissions').mockResolvedValue({
      roles: [{ id: '22222222-2222-4222-8222-222222222222', code: 'ceo_super_admin', name: 'CEO / Super Admin' }],
      permissions: ['users.read'],
    });

    let storedTokenHash = '';
    let storedCsrf = '';
    vi.spyOn(authRepository, 'createSession').mockImplementation(async (input) => {
      storedTokenHash = input.tokenHash;
      storedCsrf = input.csrfToken;
      return {
        id: '33333333-3333-4333-8333-333333333333',
        userId,
        tokenHash: input.tokenHash,
        csrfToken: input.csrfToken,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        expiresAt: input.expiresAt,
        revokedAt: null,
        lastSeenAt: new Date(),
        createdAt: new Date(),
      };
    });
    vi.spyOn(authRepository, 'insertLoginEvent').mockResolvedValue();
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== storedTokenHash) return null;
      return {
        sessionId: '33333333-3333-4333-8333-333333333333',
        csrfToken: storedCsrf,
        user: {
          id: userId,
          email: 'ceo@revotek.in',
          fullName: 'CEO Admin',
          phone: null,
          status: 'active',
          mustChangePassword: false,
          lastLoginAt: null,
        },
        roles: [{ id: '22222222-2222-4222-8222-222222222222', code: 'ceo_super_admin', name: 'CEO / Super Admin' }],
        permissions: ['users.read'],
      };
    });
    vi.spyOn(authRepository, 'revokeSessionById').mockResolvedValue();

    const app = createApp();
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ceo@revotek.in', password: 'StrongPass1' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.email).toBe('ceo@revotek.in');
    expect(loginRes.body.data.csrfToken).toBe(storedCsrf);

    const setCookieHeader = loginRes.headers['set-cookie'];
    expect(setCookieHeader).toBeDefined();
    const cookieStr = Array.isArray(setCookieHeader) ? setCookieHeader[0] : String(setCookieHeader);
    expect(cookieStr).toContain('HttpOnly');

    const meRes = await request(app).get('/api/v1/auth/me').set('Cookie', cookieStr);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.fullName).toBe('CEO Admin');

    const logoutNoCsrf = await request(app).post('/api/v1/auth/logout').set('Cookie', cookieStr);
    expect(logoutNoCsrf.status).toBe(403);

    const logoutWithCsrf = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', cookieStr)
      .set('X-CSRF-Token', storedCsrf);
    expect(logoutWithCsrf.status).toBe(200);
  });

  it('enforces backend permission checks on /api/v1/users and /api/v1/roles', async () => {
    const tokenHash = hashSessionToken('tech-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== tokenHash) return null;
      return {
        sessionId: '44444444-4444-4444-8444-444444444444',
        csrfToken: 'csrf-tech',
        user: {
          id: '55555555-5555-4555-8555-555555555555',
          email: 'tech@revotek.in',
          fullName: 'Field Technician',
          phone: null,
          status: 'active',
          mustChangePassword: false,
          lastLoginAt: null,
        },
        roles: [{ id: '66666666-6666-4666-8666-666666666666', code: 'technician', name: 'Technician' }],
        permissions: ['tasks.read'],
      };
    });

    const app = createApp();
    const forbiddenUsers = await request(app)
      .get('/api/v1/users')
      .set('Authorization', 'Bearer tech-token');
    expect(forbiddenUsers.status).toBe(403);

    const forbiddenRoles = await request(app)
      .get('/api/v1/roles')
      .set('Authorization', 'Bearer tech-token');
    expect(forbiddenRoles.status).toBe(403);
  });

  it('allows authorized admin to list users and prevents deactivating ceo_super_admin role', async () => {
    const tokenHash = hashSessionToken('admin-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== tokenHash) return null;
      return {
        sessionId: '77777777-7777-4777-8777-777777777777',
        csrfToken: 'csrf-admin',
        user: {
          id: '88888888-8888-4888-8888-888888888888',
          email: 'sysadmin@revotek.in',
          fullName: 'System Admin',
          phone: null,
          status: 'active',
          mustChangePassword: false,
          lastLoginAt: null,
        },
        roles: [{ id: '99999999-9999-4999-8999-999999999999', code: 'system_admin', name: 'System Admin' }],
        permissions: ['users.read', 'roles.update'],
      };
    });

    vi.spyOn(usersRepository, 'list').mockResolvedValue({
      items: [],
      totalItems: 0,
    });
    vi.spyOn(rolesRepository, 'findRoleById').mockResolvedValue({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      code: 'ceo_super_admin',
      name: 'CEO / Super Admin',
      description: null,
      isSystem: true,
      isActive: true,
      permissionIds: [],
      userCount: 1,
    });

    const app = createApp();
    const listRes = await request(app)
      .get('/api/v1/users')
      .set('Authorization', 'Bearer admin-token');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toEqual([]);

    const deactivateCeoRes = await request(app)
      .patch('/api/v1/roles/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
      .set('Authorization', 'Bearer admin-token')
      .send({ isActive: false });
    expect(deactivateCeoRes.status).toBe(400);
  });

  it('supports full SMTP OTP forgot-password, resend, attempt limits, rate limit, and password reset', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    let currentPasswordHash = await hashPassword('OldPass@123');
    let savedOtpHash = '';
    let savedGrantHash = '';
    let activeOtpId = '';
    let currentAttempts = 0;
    let otpConsumed = false;
    let grantConsumed = false;

    vi.spyOn(authRepository, 'findUserByEmail').mockImplementation(async (email) => {
      if (email !== 'ceo@revotek.in') return null;
      return {
        id: userId,
        email: 'ceo@revotek.in',
        fullName: 'CEO Admin',
        phone: null,
        passwordHash: currentPasswordHash,
        status: 'active',
        mustChangePassword: false,
        lastLoginAt: null,
        failedLoginAttempts: 2,
        lockedUntil: null,
        createdBy: null,
        updatedBy: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      };
    });

    const createOtpSpy = vi
      .spyOn(authRepository, 'createPasswordResetOtp')
      .mockImplementation(async (input) => {
        savedOtpHash = input.tokenHash;
        activeOtpId = `otp-${Date.now()}-${Math.random()}`;
        currentAttempts = 0;
        otpConsumed = false;
        return activeOtpId;
      });
    const deleteOtpSpy = vi
      .spyOn(authRepository, 'deletePasswordResetTokenById')
      .mockImplementation(async () => {
        otpConsumed = true;
      });

    let sentOtp = '';
    const sendMailSpy = vi
      .spyOn(mailer, 'sendPasswordResetOtpEmail')
      .mockImplementation(async (input) => {
        sentOtp = input.otp;
      });

    const app = createApp();

    // 1. Invalid email validation
    const invalidEmailRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'not-an-email' });
    expect(invalidEmailRes.status).toBe(422);

    // 2. Unregistered email returns generic message without creating OTP or sending email
    const unknownRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody@revotek.in' });
    expect(unknownRes.status).toBe(200);
    expect(unknownRes.body.data.message).toBe(
      'If an account exists with this email, a verification OTP has been sent.',
    );
    expect(createOtpSpy).not.toHaveBeenCalled();
    expect(sendMailSpy).not.toHaveBeenCalled();

    // 3. SMTP delivery failure cleans up unsent OTP and returns safe 503 error
    sendMailSpy.mockRejectedValueOnce(
      new AppError({
        statusCode: 503,
        code: 'EMAIL_DELIVERY_FAILED',
        message: 'Unable to send verification email right now. Please try again later.',
      }),
    );
    const smtpFailRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'ceo@revotek.in' });
    expect(smtpFailRes.status).toBe(503);
    expect(deleteOtpSpy).toHaveBeenCalledTimes(1);

    // 4. Valid registered email generates 6-digit OTP (5 min expiry) and never returns OTP
    const knownRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'ceo@revotek.in' });
    expect(knownRes.status).toBe(200);
    expect(knownRes.body.data.expiresInMinutes).toBe(5);
    expect(JSON.stringify(knownRes.body)).not.toContain(sentOtp);
    const firstOtp = sentOtp;
    expect(firstOtp).toMatch(/^\d{6}$/);

    // 5. Resend OTP replaces the previous OTP
    const resendRes = await request(app)
      .post('/api/v1/auth/resend-reset-otp')
      .send({ email: 'ceo@revotek.in' });
    expect(resendRes.status).toBe(200);
    const secondOtp = sentOtp;
    expect(secondOtp).toMatch(/^\d{6}$/);

    vi.spyOn(authRepository, 'findActivePasswordResetOtpByEmail').mockImplementation(async (email) => {
      if (email !== 'ceo@revotek.in' || otpConsumed) return null;
      return {
        tokenId: activeOtpId,
        userId,
        email: 'ceo@revotek.in',
        tokenHash: savedOtpHash,
        attempts: currentAttempts,
      };
    });
    vi.spyOn(authRepository, 'recordOtpAttemptFailure').mockImplementation(
      async (_id, nextAttempts, invalidate) => {
        currentAttempts = nextAttempts;
        if (invalidate) otpConsumed = true;
      },
    );
    vi.spyOn(authRepository, 'consumeOtpAndCreateResetGrant').mockImplementation(async (input) => {
      otpConsumed = true;
      grantConsumed = false;
      savedGrantHash = input.grantTokenHash;
      return true;
    });

    // 6. Wrong OTP counting and max attempts exhaustion
    const wrongOtp = secondOtp === '123456' ? '654321' : '123456';
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const wrongRes = await request(app)
        .post('/api/v1/auth/verify-reset-otp')
        .send({ email: 'ceo@revotek.in', otp: wrongOtp });
      expect(wrongRes.status).toBe(400);
      expect(currentAttempts).toBe(attempt);
    }
    expect(otpConsumed).toBe(true);

    // Expired/exhausted OTP rejected
    const afterExhaustRes = await request(app)
      .post('/api/v1/auth/verify-reset-otp')
      .send({ email: 'ceo@revotek.in', otp: secondOtp });
    expect(afterExhaustRes.status).toBe(400);

    // 7. Re-issue fresh OTP and verify successfully
    const freshRes = await request(app)
      .post('/api/v1/auth/resend-reset-otp')
      .send({ email: 'ceo@revotek.in' });
    expect(freshRes.status).toBe(200);

    const verifyOtpRes = await request(app)
      .post('/api/v1/auth/verify-reset-otp')
      .send({ email: 'ceo@revotek.in', otp: sentOtp });
    expect(verifyOtpRes.status).toBe(200);
    expect(verifyOtpRes.body.data.message).toBe('OTP verified successfully.');
    const resetToken = String(verifyOtpRes.body.data.resetToken);
    expect(resetToken.length).toBeGreaterThanOrEqual(32);

    vi.spyOn(authRepository, 'findActivePasswordResetToken').mockImplementation(async (hash) => {
      if (hash !== savedGrantHash || grantConsumed) return null;
      return {
        tokenId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        userId,
        email: 'ceo@revotek.in',
        fullName: 'CEO Admin',
        expiresAt: new Date(Date.now() + 15 * 60_000),
      };
    });

    // 8. Weak password and mismatch validation
    const weakRes = await request(app).post('/api/v1/auth/reset-password').send({
      resetToken,
      newPassword: 'WeakPassword1',
      confirmPassword: 'WeakPassword1',
    });
    expect(weakRes.status).toBe(422);

    const mismatchRes = await request(app).post('/api/v1/auth/reset-password').send({
      resetToken,
      newPassword: 'NewStrongPass@1',
      confirmPassword: 'DifferentPass@1',
    });
    expect(mismatchRes.status).toBe(422);

    // 9. Successful password update and single-use token enforcement
    vi.spyOn(authRepository, 'completePasswordReset').mockImplementation(async (input) => {
      if (grantConsumed) return false;
      grantConsumed = true;
      currentPasswordHash = input.passwordHash;
      return true;
    });
    vi.spyOn(authRepository, 'insertLoginEvent').mockResolvedValue();
    vi.spyOn(authRepository, 'recordLoginSuccess').mockResolvedValue();
    vi.spyOn(authRepository, 'recordLoginFailure').mockResolvedValue();
    vi.spyOn(authRepository, 'getUserRolesAndPermissions').mockResolvedValue({
      roles: [],
      permissions: [],
    });
    vi.spyOn(authRepository, 'createSession').mockResolvedValue({
      id: '33333333-3333-4333-8333-333333333333',
      userId,
      tokenHash: 'sess-hash',
      csrfToken: 'csrf',
      ipAddress: null,
      userAgent: null,
      expiresAt: new Date(Date.now() + 3600_000),
      revokedAt: null,
      lastSeenAt: new Date(),
      createdAt: new Date(),
    });

    const resetRes = await request(app).post('/api/v1/auth/reset-password').send({
      resetToken,
      newPassword: 'NewStrongPass@1',
      confirmPassword: 'NewStrongPass@1',
    });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.data.message).toBe('Password reset successfully.');

    // Reuse of same resetToken fails
    const reuseRes = await request(app).post('/api/v1/auth/reset-password').send({
      resetToken,
      newPassword: 'AnotherPass@1',
      confirmPassword: 'AnotherPass@1',
    });
    expect(reuseRes.status).toBe(400);

    // Old password no longer works, new password works
    const oldLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ceo@revotek.in', password: 'OldPass@123' });
    expect(oldLoginRes.status).toBe(401);

    const newLoginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ceo@revotek.in', password: 'NewStrongPass@1' });
    expect(newLoginRes.status).toBe(200);
  });

  it('enforces per-email rate limiting on forgot-password requests', async () => {
    process.env.ENABLE_RATE_LIMIT_IN_TEST = 'true';
    try {
      vi.spyOn(authRepository, 'findUserByEmail').mockResolvedValue(null);
      const app = createApp();

      for (let i = 0; i < 5; i += 1) {
        const res = await request(app)
          .post('/api/v1/auth/forgot-password')
          .send({ email: 'ratelimit@revotek.in' });
        expect(res.status).toBe(200);
      }

      const blockedRes = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'ratelimit@revotek.in' });
      expect(blockedRes.status).toBe(429);
      expect(blockedRes.body.error.code).toBe('PASSWORD_RESET_EMAIL_RATE_LIMIT');
    } finally {
      delete process.env.ENABLE_RATE_LIMIT_IN_TEST;
    }
  });
});
