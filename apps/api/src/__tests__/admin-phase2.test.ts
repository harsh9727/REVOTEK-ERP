import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoleDetailResponse, RoleListItem } from '@revotek/shared';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { rolesRepository } from '../modules/roles/roles.repository.js';

const ACTOR_ID = '11111111-1111-4111-8111-111111111111';
const ROLE_ID = '22222222-2222-4222-8222-222222222222';
const PERM_SAFE = '33333333-3333-4333-8333-333333333333';
const PERM_SENSITIVE = '44444444-4444-4444-8444-444444444444';

function mockSession(roleCodes: string[], permissions: string[]) {
  const rawToken = 'phase2-token';
  const csrfToken = 'phase2-csrf';
  const tokenHash = hashSessionToken(rawToken);

  vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
    if (hash !== tokenHash) return null;
    return {
      sessionId: '55555555-5555-4555-8555-555555555555',
      csrfToken,
      user: {
        id: ACTOR_ID,
        email: 'admin@revotek.in',
        fullName: 'Role Admin',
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

  return {
    cookie: `revotek_session=${rawToken}; revotek_csrf=${csrfToken}`,
    csrfToken,
  };
}

function makeRole(overrides: Partial<RoleListItem> = {}): RoleListItem {
  return {
    id: ROLE_ID,
    code: 'custom_branch_lead',
    name: 'Custom Branch Lead',
    description: 'Branch operations lead',
    isSystem: false,
    isActive: true,
    hierarchyLevel: 30,
    permissionIds: [PERM_SAFE],
    userCount: 0,
    ...overrides,
  };
}

describe('Administration Module Phase 2: Roles & Permission Matrix API', () => {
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

  it('serves GET /api/v1/roles/:roleId with role metadata and assigned users', async () => {
    const auth = mockSession(['system_admin'], ['roles.read']);
    const detail: RoleDetailResponse = {
      role: makeRole({ userCount: 1 }),
      assignedUsers: [
        {
          id: '66666666-6666-4666-8666-666666666666',
          fullName: 'Anita Sharma',
          email: 'anita@revotek.in',
          status: 'active',
          departmentName: 'Operations',
        },
      ],
    };
    vi.spyOn(rolesRepository, 'getRoleDetail').mockResolvedValue(detail);

    const app = createApp();
    const res = await request(app).get(`/api/v1/roles/${ROLE_ID}`).set('Cookie', auth.cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.role.code).toBe('custom_branch_lead');
    expect(res.body.data.assignedUsers).toHaveLength(1);
    expect(res.body.data.assignedUsers[0].departmentName).toBe('Operations');
  });

  it('blocks non-CEO callers from granting sensitive or unheld permissions on role update', async () => {
    const auth = mockSession(['system_admin'], ['roles.update', 'roles.read']);
    vi.spyOn(rolesRepository, 'findRoleById').mockResolvedValue(makeRole());
    vi.spyOn(rolesRepository, 'countValidPermissions').mockResolvedValue(2);
    vi.spyOn(rolesRepository, 'getPermissionMetadataByIds').mockResolvedValue([
      { id: PERM_SAFE, code: 'tasks.read', isSensitive: false },
      { id: PERM_SENSITIVE, code: 'payroll.approve', isSensitive: true },
    ]);

    const app = createApp();
    const res = await request(app)
      .patch(`/api/v1/roles/${ROLE_ID}`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken)
      .send({ permissionIds: [PERM_SAFE, PERM_SENSITIVE] });

    expect(res.status).toBe(403);
  });

  it('clones role while stripping sensitive permissions not held by non-CEO caller', async () => {
    const auth = mockSession(['system_admin'], ['roles.create', 'tasks.read']);
    vi.spyOn(rolesRepository, 'findRoleById')
      .mockResolvedValueOnce(makeRole({ permissionIds: [PERM_SAFE, PERM_SENSITIVE] }))
      .mockResolvedValueOnce(makeRole({ id: '77777777-7777-4777-8777-777777777777', code: 'cloned_role', name: 'Cloned Role', permissionIds: [PERM_SAFE] }));
    vi.spyOn(rolesRepository, 'codeExists').mockResolvedValue(false);
    vi.spyOn(rolesRepository, 'getPermissionMetadataByIds').mockResolvedValue([
      { id: PERM_SAFE, code: 'tasks.read', isSensitive: false },
      { id: PERM_SENSITIVE, code: 'payroll.approve', isSensitive: true },
    ]);
    const createSpy = vi
      .spyOn(rolesRepository, 'createRole')
      .mockResolvedValue('77777777-7777-4777-8777-777777777777');

    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/roles/${ROLE_ID}/duplicate`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken)
      .send({ code: 'cloned_role', name: 'Cloned Role' });

    expect(res.status).toBe(201);
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'cloned_role',
        permissionIds: [PERM_SAFE],
      }),
    );
  });

  it('protects system and assigned roles from deletion, and deletes unused custom roles', async () => {
    const auth = mockSession(['system_admin'], ['roles.delete']);
    const app = createApp();

    vi.spyOn(rolesRepository, 'findRoleById').mockResolvedValueOnce(makeRole({ isSystem: true }));
    const sysRes = await request(app)
      .delete(`/api/v1/roles/${ROLE_ID}`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken);
    expect(sysRes.status).toBe(400);

    vi.spyOn(rolesRepository, 'findRoleById').mockResolvedValueOnce(makeRole({ userCount: 2 }));
    const assignedRes = await request(app)
      .delete(`/api/v1/roles/${ROLE_ID}`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken);
    expect(assignedRes.status).toBe(400);

    vi.spyOn(rolesRepository, 'findRoleById').mockResolvedValueOnce(makeRole({ userCount: 0 }));
    const softDeleteSpy = vi.spyOn(rolesRepository, 'softDeleteRole').mockResolvedValue();
    const okRes = await request(app)
      .delete(`/api/v1/roles/${ROLE_ID}`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken);
    expect(okRes.status).toBe(200);
    expect(softDeleteSpy).toHaveBeenCalledWith(ROLE_ID, ACTOR_ID);
  });
});
