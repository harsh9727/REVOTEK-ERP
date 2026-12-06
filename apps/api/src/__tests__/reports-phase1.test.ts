import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { SYSTEM_REPORT_CATALOG } from '../modules/reports/report-catalog.js';
import { reportLibraryRepository } from '../modules/reports/report-library.repository.js';
import { canAccessReportDefinition } from '../modules/reports/report-scope.guard.js';
import { reportsRepository } from '../modules/reports/reports.repository.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const REPORT_ID = '22222222-2222-4222-8222-222222222222';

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

describe('Report Management Phase 1 — Catalog, Dashboard, Library & RBAC', () => {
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

  it('defines unique report codes across all 18 ERP & CEO categories', () => {
    const codes = SYSTEM_REPORT_CATALOG.map((r) => r.code);
    expect(new Set(codes).size).toBe(codes.length);
    const categories = new Set(SYSTEM_REPORT_CATALOG.map((r) => r.category));
    for (const expected of [
      'hr',
      'attendance',
      'leave',
      'payroll',
      'tasks',
      'crm',
      'customers',
      'sites_elevators',
      'amc',
      'complaints',
      'service',
      'inventory',
      'purchases',
      'finance',
      'documents',
      'notifications',
      'admin',
      'ceo',
    ]) {
      expect(categories.has(expected as never)).toBe(true);
    }
  });

  it('prevents shared custom reports from bypassing underlying module permissions', () => {
    const auth = {
      ...makeAuthSession('hr_manager', ['reports.list.view', 'employees.read']),
      authScheme: 'bearer' as const,
    };

    const allowed = canAccessReportDefinition(
      auth,
      {
        isSystem: false,
        ownerUserId: null,
        visibility: 'shared',
        departmentId: null,
        requiredPermissions: ['employees.read'],
      },
      { sharedReportIds: new Set([REPORT_ID]), reportId: REPORT_ID },
    );
    expect(allowed).toBe(true);

    const deniedFinance = canAccessReportDefinition(
      auth,
      {
        isSystem: false,
        ownerUserId: null,
        visibility: 'shared',
        departmentId: null,
        requiredPermissions: ['finance.read'],
      },
      { sharedReportIds: new Set([REPORT_ID]), reportId: REPORT_ID },
    );
    expect(deniedFinance).toBe(false);
  });

  it('serves /reports/dashboard, /reports/library, and /favorite with RBAC enforcement', async () => {
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash === hashSessionToken('mgr-token')) {
        return makeAuthSession('hr_manager', [
          'reports.dashboard.view',
          'reports.list.view',
          'employees.read',
        ]);
      }
      if (hash === hashSessionToken('basic-token')) {
        return makeAuthSession('employee', ['tasks.read']);
      }
      return null;
    });

    vi.spyOn(reportLibraryRepository, 'getDashboardSummary').mockResolvedValue({
      kpis: {
        totalAvailableReports: 24,
        reportsGeneratedToday: 3,
        scheduledReports: 2,
        failedReportJobs: 0,
        totalExports: 9,
        pendingReportJobs: 1,
        mostViewedReportName: 'Employee Master Report',
        mostViewedReportCount: 12,
      },
      monthlyGeneration: [{ month: '2026-12', executions: 14, exports: 9 }],
      moduleUsage: [{ module: 'hr', label: 'HR', count: 10 }],
      exportFormatStats: [{ format: 'PDF', count: 6 }],
      topReports: [],
      scheduledVsManual: [{ triggerType: 'manual', count: 14 }],
      recentActivity: [],
    });

    vi.spyOn(reportLibraryRepository, 'listLibrary').mockResolvedValue({
      items: [
        {
          id: REPORT_ID,
          code: 'REP-HR-001',
          name: 'Employee Master Report',
          description: 'Employee directory',
          category: 'hr',
          module: 'hr',
          reportType: 'detailed',
          isSystem: true,
          isTemplate: false,
          dataSourceKey: 'hr.employee_master',
          availableFilters: ['dateRange', 'departmentId', 'status'],
          availableColumns: [{ key: 'employeeCode', header: 'Emp Code' }],
          requiredPermissions: ['employees.read'],
          ownerUserId: null,
          ownerName: null,
          departmentId: null,
          visibility: 'company',
          isConfidential: false,
          isActive: true,
          isFavorite: false,
          lastExecutedAt: null,
          executionCount: 0,
          definitionJson: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      pagination: { page: 1, pageSize: 50, totalItems: 1, totalPages: 1 },
    });

    vi.spyOn(reportLibraryRepository, 'toggleFavorite').mockResolvedValue({
      reportId: REPORT_ID,
      isFavorite: true,
    });

    const app = createApp();

    const deniedDash = await request(app)
      .get('/api/v1/reports/dashboard')
      .set('Authorization', 'Bearer basic-token');
    expect(deniedDash.status).toBe(403);

    const okDash = await request(app)
      .get('/api/v1/reports/dashboard')
      .set('Authorization', 'Bearer mgr-token');
    expect(okDash.status).toBe(200);
    expect(okDash.body.data.kpis.totalAvailableReports).toBe(24);

    const okLib = await request(app)
      .get('/api/v1/reports/library?category=hr')
      .set('Authorization', 'Bearer mgr-token');
    expect(okLib.status).toBe(200);
    expect(okLib.body.data[0].code).toBe('REP-HR-001');

    const favRes = await request(app)
      .post(`/api/v1/reports/library/${REPORT_ID}/favorite`)
      .set('Authorization', 'Bearer mgr-token');
    expect(favRes.status).toBe(200);
    expect(favRes.body.data.isFavorite).toBe(true);
  });

  it('allows /reports/payroll with payroll.read + payroll.export (fixed permission bug)', async () => {
    vi.spyOn(authRepository, 'findActiveSessionContext').mockResolvedValue(
      makeAuthSession('finance_manager', ['payroll.read', 'payroll.export']),
    );
    vi.spyOn(reportsRepository, 'generate').mockResolvedValue({
      domain: 'payroll',
      title: 'Payroll Report',
      description: 'Payroll register',
      columns: [{ key: 'runNumber', header: 'Run #' }],
      rows: [{ runNumber: 'PAY-2026-12' }],
      summary: [{ label: 'Runs', value: '1' }],
    });

    const app = createApp();
    const res = await request(app)
      .get('/api/v1/reports/payroll')
      .set('Authorization', 'Bearer payroll-token');
    expect(res.status).toBe(200);
    expect(res.body.data.rows[0].runNumber).toBe('PAY-2026-12');
  });
});
