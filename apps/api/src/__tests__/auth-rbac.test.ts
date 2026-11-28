import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashPassword, hashSessionToken, verifyPassword } from '../modules/auth/password.js';
import { rolesRepository } from '../modules/roles/roles.repository.js';
import { usersRepository } from '../modules/users/users.repository.js';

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
});
