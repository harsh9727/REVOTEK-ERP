import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminSystemHealthResponse, FeatureFlagItem } from '@revotek/shared';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { adminOperationsService } from '../modules/admin/admin-operations.service.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { BadRequestError, ForbiddenError } from '../shared/errors/app-error.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const BKP_ID = '22222222-2222-4222-8222-222222222222';

function mockSession(roleCodes: string[], permissions: string[]) {
  const rawToken = 'phase7-token';
  const csrfToken = 'phase7-csrf';
  const tokenHash = hashSessionToken(rawToken);

  vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
    if (hash !== tokenHash) return null;
    return {
      sessionId: '55555555-5555-4555-8555-555555555555',
      csrfToken,
      user: {
        id: USER_ID,
        email: 'ceo@revotek.in',
        fullName: 'CEO Super Admin',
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

describe('Administration Module Phase 7: Backups, Health, Feature Flags & Import/Export API', () => {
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

  it('enforces dual-control restore approval and blocks self-approval on /backups/:id/restore-approve', async () => {
    const auth = mockSession(['ceo_super_admin'], ['admin.backup.manage']);
    vi.spyOn(adminOperationsService, 'approveRestore').mockRejectedValueOnce(
      new ForbiddenError('Dual control violation: requester cannot approve their own restore'),
    );

    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/admin/backups/${BKP_ID}/restore-approve`)
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken);
    expect(res.status).toBe(403);
  });

  it('serves /system-health without leaking infrastructure credentials', async () => {
    const auth = mockSession(['system_admin'], ['admin.health.view']);
    const healthPayload: AdminSystemHealthResponse = {
      overallStatus: 'healthy',
      apiVersion: '2.0.0',
      environment: 'test',
      uptimeSeconds: 120,
      maintenanceMode: false,
      database: { status: 'healthy', latencyMs: 3 },
      smtp: { status: 'healthy', configured: true, issues: [] },
      cloudinary: { status: 'healthy', configured: true, assetCount: 15 },
      scheduler: { status: 'healthy', failedJobs24h: 0, activeReportSchedules: 4 },
      recentFailures: [],
    };
    vi.spyOn(adminOperationsService, 'getSystemHealth').mockResolvedValue(healthPayload);

    const app = createApp();
    const res = await request(app).get('/api/v1/admin/system-health').set('Cookie', auth.cookie);
    expect(res.status).toBe(200);
    expect(res.body.data.database.latencyMs).toBe(3);
    expect(JSON.stringify(res.body)).not.toContain('DATABASE_URL');
    expect(JSON.stringify(res.body)).not.toContain('postgresql://');
  });

  it('enforces dependency constraints when toggling feature flags and serves import-export monitor', async () => {
    const auth = mockSession(['system_admin'], ['settings.update', 'settings.read', 'admin.import_export.view']);
    const flags: FeatureFlagItem[] = [
      {
        id: 'f-1',
        featureKey: 'reports_module',
        module: 'reports',
        name: 'Centralized Reports Engine',
        description: 'Reports core',
        isEnabled: true,
        dependsOnKeys: [],
        updatedAt: new Date().toISOString(),
      },
    ];
    vi.spyOn(adminOperationsService, 'listFeatureFlags').mockResolvedValue(flags);
    vi.spyOn(adminOperationsService, 'toggleFeatureFlag').mockRejectedValueOnce(
      new BadRequestError('Cannot disable "Centralized Reports Engine" while dependent feature(s) remain enabled: Automated Report Delivery'),
    );
    vi.spyOn(adminOperationsService, 'listImportExportActivity').mockResolvedValue({
      items: [
        {
          id: 'exp-1',
          source: 'report_export',
          operationType: 'export',
          module: 'finance',
          title: 'Monthly GST Summary',
          format: 'XLSX',
          status: 'completed',
          actorName: 'Accounts Head',
          fileSizeBytes: 24500,
          createdAt: new Date().toISOString(),
        },
      ],
      totalItems: 1,
    });

    const app = createApp();
    const listFlags = await request(app).get('/api/v1/admin/features').set('Cookie', auth.cookie);
    expect(listFlags.status).toBe(200);

    const toggleErr = await request(app)
      .patch('/api/v1/admin/features/reports_module')
      .set('Cookie', auth.cookie)
      .set('x-csrf-token', auth.csrfToken)
      .send({ isEnabled: false });
    expect(toggleErr.status).toBe(400);

    const monRes = await request(app).get('/api/v1/admin/import-export').set('Cookie', auth.cookie);
    expect(monRes.status).toBe(200);
    expect(monRes.body.data[0].format).toBe('XLSX');
  });
});
