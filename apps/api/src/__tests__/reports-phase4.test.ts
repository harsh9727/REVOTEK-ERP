import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import {
  listAllowedBuilderSources,
  resolveBuilderSource,
} from '../modules/reports/custom-builder.compiler.js';
import { reportExecutorService } from '../modules/reports/report-executor.service.js';
import { reportLibraryRepository } from '../modules/reports/report-library.repository.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const CUSTOM_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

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

describe('Report Management Phase 4 — No-Code Custom Report Builder', () => {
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

  it('filters builder data sources by module RBAC and blocks unapproved sources', () => {
    const restrictedAuth = {
      ...makeAuthSession('service_lead', ['reports.custom.create', 'amc.read']),
      authScheme: 'bearer' as const,
    };

    const allowed = listAllowedBuilderSources(restrictedAuth);
    expect(allowed.some((s) => s.key === 'amc_contracts')).toBe(true);
    expect(allowed.some((s) => s.key === 'payroll')).toBe(false);

    expect(() => resolveBuilderSource('payroll', restrictedAuth)).toThrow();
    expect(() => resolveBuilderSource('SELECT * FROM users', restrictedAuth)).toThrow();
  });

  it('serves /builder/sources, /builder/preview, create/update/duplicate/archive custom report endpoints', async () => {
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash === hashSessionToken('builder-token')) {
        return makeAuthSession('ops_manager', [
          'reports.custom.create',
          'reports.custom.edit',
          'reports.custom.archive',
          'amc.read',
        ]);
      }
      return null;
    });

    const customReport = {
      id: CUSTOM_ID,
      code: 'REP-CUST-AB12CD',
      name: 'Custom AMC Expiry Monitor',
      description: 'Custom builder report',
      category: 'amc' as const,
      module: 'amc',
      reportType: 'custom' as const,
      isSystem: false,
      isTemplate: false,
      dataSourceKey: 'amc_contracts',
      availableFilters: ['dateRange' as const],
      availableColumns: [{ key: 'contractNumber', header: 'Contract #', format: 'text' as const }],
      requiredPermissions: ['amc.read'],
      ownerUserId: USER_ID,
      ownerName: 'User ops_manager',
      departmentId: null,
      visibility: 'private' as const,
      isConfidential: false,
      isActive: true,
      isFavorite: false,
      lastExecutedAt: null,
      executionCount: 0,
      definitionJson: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    vi.spyOn(reportExecutorService, 'previewCustomReport').mockResolvedValue({
      executionId: 'preview',
      columns: customReport.availableColumns,
      rows: [{ id: 'row-1', contractNumber: 'AMC-2026-01' }],
      summary: [{ label: 'Matching Records', value: '1' }],
      totals: {},
      pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
      unavailableReason: null,
    });
    vi.spyOn(reportLibraryRepository, 'createCustomReport').mockResolvedValue(customReport);
    vi.spyOn(reportLibraryRepository, 'updateCustomReport').mockResolvedValue({
      ...customReport,
      name: 'Custom AMC Expiry v2',
    });
    vi.spyOn(reportLibraryRepository, 'duplicateCustomReport').mockResolvedValue({
      ...customReport,
      name: 'Custom AMC Expiry Monitor (Copy)',
    });
    vi.spyOn(reportLibraryRepository, 'archiveCustomReport').mockResolvedValue({
      archived: true,
      id: CUSTOM_ID,
    });

    const app = createApp();

    const sourcesRes = await request(app)
      .get('/api/v1/reports/builder/sources')
      .set('Authorization', 'Bearer builder-token');
    expect(sourcesRes.status).toBe(200);
    expect(sourcesRes.body.data.some((s: { key: string }) => s.key === 'amc_contracts')).toBe(true);

    const previewRes = await request(app)
      .post('/api/v1/reports/builder/preview')
      .set('Authorization', 'Bearer builder-token')
      .send({
        definition: {
          dataSourceKey: 'amc_contracts',
          columns: [{ field: 'contractNumber', label: 'Contract #', format: 'text', visible: true, aggregation: 'none', order: 0 }],
        },
      });
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.data.rows[0].contractNumber).toBe('AMC-2026-01');

    const createRes = await request(app)
      .post('/api/v1/reports/library')
      .set('Authorization', 'Bearer builder-token')
      .send({
        name: 'Custom AMC Expiry Monitor',
        category: 'amc',
        visibility: 'private',
        definition: {
          dataSourceKey: 'amc_contracts',
          columns: [{ field: 'contractNumber', label: 'Contract #', format: 'text', visible: true, aggregation: 'none', order: 0 }],
        },
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.code).toBe('REP-CUST-AB12CD');

    const updateRes = await request(app)
      .patch(`/api/v1/reports/library/${CUSTOM_ID}`)
      .set('Authorization', 'Bearer builder-token')
      .send({ name: 'Custom AMC Expiry v2' });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.name).toBe('Custom AMC Expiry v2');

    const dupRes = await request(app)
      .post(`/api/v1/reports/library/${CUSTOM_ID}/duplicate`)
      .set('Authorization', 'Bearer builder-token');
    expect(dupRes.status).toBe(201);

    const archRes = await request(app)
      .post(`/api/v1/reports/library/${CUSTOM_ID}/archive`)
      .set('Authorization', 'Bearer builder-token');
    expect(archRes.status).toBe(200);
    expect(archRes.body.data.archived).toBe(true);
  });
});
