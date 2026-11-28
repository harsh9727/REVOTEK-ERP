import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { adminRepository } from '../modules/admin/admin.repository.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';

describe('Administration & Settings API', () => {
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

    const readHash = hashSessionToken('adm-read-token');
    const writeHash = hashSessionToken('adm-write-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== readHash && hash !== writeHash) return null;
      return {
        sessionId: '11111111-1111-4111-8111-111111111111',
        csrfToken: 'csrf-adm',
        user: {
          id: '22222222-2222-4222-8222-222222222222',
          email: 'sys@revotek.in',
          fullName: 'System Admin',
          phone: null,
          status: 'active',
          mustChangePassword: false,
          lastLoginAt: null,
        },
        roles: [{ id: 'r-sys', code: 'system_admin', name: 'System Admin' }],
        permissions:
          hash === writeHash
            ? ['workflows.read', 'workflows.update', 'audit_logs.read', 'settings.read', 'settings.update']
            : ['workflows.read', 'audit_logs.read', 'settings.read'],
      };
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('enforces settings.update and returns audit logs', async () => {
    vi.spyOn(adminRepository, 'listAuditLogs').mockResolvedValue({
      totalItems: 1,
      items: [
        {
          id: 'log-1',
          actorName: 'System Admin',
          actorEmail: 'sys@revotek.in',
          action: 'admin.company_settings_update',
          entityType: 'system_setting',
          entityId: 'company_profile',
          ipAddress: '127.0.0.1',
          requestId: 'req-1',
          createdAt: new Date().toISOString(),
        },
      ],
    });

    const app = createApp();
    const auditRes = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', 'Bearer adm-read-token');
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data[0].action).toBe('admin.company_settings_update');

    const denyRes = await request(app)
      .patch('/api/v1/admin/company-settings')
      .set('Authorization', 'Bearer adm-read-token')
      .send({});
    expect(denyRes.status).toBe(403);
  });
});
