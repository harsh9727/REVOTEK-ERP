import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReportColumnMeta } from '@revotek/shared';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { SYSTEM_REPORT_CATALOG } from '../modules/reports/report-catalog.js';
import { reportExecutorService } from '../modules/reports/report-executor.service.js';
import {
  applyReportTransforms,
  resolveDateBounds,
  type AdapterRow,
} from '../modules/reports/report-filter.utils.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const DEPT_A = '33333333-3333-4333-8333-333333333333';
const DEPT_B = '44444444-4444-4444-8444-444444444444';
const REPORT_ID = '22222222-2222-4222-8222-222222222222';
const FILTER_ID = '55555555-5555-4555-8555-555555555555';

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

const SAMPLE_COLUMNS: ReportColumnMeta[] = [
  { key: 'code', header: 'Code', format: 'text' },
  { key: 'status', header: 'Status', format: 'badge' },
  { key: 'amount', header: 'Amount', format: 'currency' },
  { key: 'recordDate', header: 'Date', format: 'date' },
];

const SAMPLE_ROWS: AdapterRow[] = [
  {
    id: 'row-1',
    code: 'AMC-001',
    status: 'active',
    amount: 45000,
    recordDate: '2026-06-15',
    _meta: {
      recordDate: '2026-06-15',
      departmentId: DEPT_A,
      status: 'active',
      priority: 'high',
      amountValue: 45000,
    },
  },
  {
    id: 'row-2',
    code: 'AMC-002',
    status: 'expired',
    amount: 18000,
    recordDate: '2025-11-10',
    _meta: {
      recordDate: '2025-11-10',
      departmentId: DEPT_B,
      status: 'expired',
      priority: 'low',
      amountValue: 18000,
    },
  },
  {
    id: 'row-3',
    code: 'SRV-003',
    status: 'active',
    amount: 82500,
    recordDate: '2026-08-22',
    _meta: {
      recordDate: '2026-08-22',
      departmentId: DEPT_A,
      status: 'active',
      priority: 'urgent',
      amountValue: 82500,
    },
  },
];

describe('Report Management Phase 2 — Filter Engine, Adapters & Execute Routes', () => {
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

  it('resolves financial year date bounds accurately in Indian FY (Apr 1 - Mar 31)', () => {
    const bounds = resolveDateBounds({ datePreset: 'financial_year', financialYear: '2026-2027' });
    expect(bounds).toEqual({ fromDate: '2026-04-01', toDate: '2027-03-31' });
  });

  it('filters by global filters, AND/OR rules, sorting, and computes exact column totals', () => {
    const res = applyReportTransforms(
      SAMPLE_ROWS,
      {
        page: 1,
        pageSize: 25,
        sortBy: 'amount',
        sortOrder: 'desc',
        globalFilters: {
          datePreset: 'financial_year',
          financialYear: '2026-2027',
          departmentId: DEPT_A,
          minAmount: 40000,
        },
        filterGroup: {
          conjunction: 'OR',
          conditions: [
            { field: 'code', operator: 'contains', value: 'SRV' },
            { field: 'amount', operator: 'between', value: 40000, valueTo: 50000 },
          ],
        },
      },
      SAMPLE_COLUMNS,
    );

    expect(res.rows.map((r) => r.code)).toEqual(['SRV-003', 'AMC-001']);
    expect(res.rows[0]?._meta).toBeUndefined();
    expect(res.totals.amount).toBe(127500);
    expect(res.pagination.totalItems).toBe(2);
  });

  it('ensures every non-CEO catalog entry specifies a supported module dataSourceKey', () => {
    const operational = SYSTEM_REPORT_CATALOG.filter((r) => r.category !== 'ceo');
    expect(operational.length).toBeGreaterThanOrEqual(105);
    for (const rep of operational) {
      expect(rep.dataSourceKey).toMatch(
        /^(hr|attendance|leave|payroll|tasks|crm|customers|elevators|complaints|service|amc|inventory|purchases|finance|documents|notifications|admin)\./,
      );
      expect(rep.availableColumns.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('serves /reports/filter-options, saved-filters CRUD, and POST /reports/:reportId/execute', async () => {
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash === hashSessionToken('test-token-phase2')) {
        return makeAuthSession('operations_manager', [
          'reports.list.view',
          'reports.execute',
          'amc.read',
        ]);
      }
      return null;
    });
    vi.spyOn(reportExecutorService, 'getFilterOptions').mockResolvedValue({
      departments: [{ id: DEPT_A, name: 'Service Dept' }],
      employees: [{ id: USER_ID, name: 'Amit Patel', code: 'EMP-001' }],
      customers: [],
      suppliers: [],
      sites: [],
      elevators: [],
      users: [],
      financialYears: ['2026-2027'],
    });
    vi.spyOn(reportExecutorService, 'listSavedFilters').mockResolvedValue([
      {
        id: FILTER_ID,
        reportId: REPORT_ID,
        userId: USER_ID,
        name: 'Service FY 26-27',
        filterConfig: { globalFilters: { datePreset: 'financial_year', financialYear: '2026-2027' } },
        isDefault: true,
        createdAt: new Date().toISOString(),
      },
    ]);
    vi.spyOn(reportExecutorService, 'saveFilter').mockResolvedValue({
      id: FILTER_ID,
      reportId: REPORT_ID,
      userId: USER_ID,
      name: 'Service FY 26-27',
      filterConfig: { globalFilters: { datePreset: 'financial_year', financialYear: '2026-2027' } },
      isDefault: true,
      createdAt: new Date().toISOString(),
    });
    vi.spyOn(reportExecutorService, 'deleteSavedFilter').mockResolvedValue({ deleted: true });
    vi.spyOn(reportExecutorService, 'executeReport').mockResolvedValue({
      report: {
        id: REPORT_ID,
        code: 'REP-AMC-001',
        name: 'Active AMC Contracts Report',
        description: 'Live AMC portfolio',
        category: 'amc',
        module: 'amc',
        reportType: 'detailed',
        isSystem: true,
        isTemplate: false,
        dataSourceKey: 'amc.active',
        availableFilters: ['dateRange', 'customerId', 'status'],
        availableColumns: SAMPLE_COLUMNS,
        requiredPermissions: ['amc.read'],
        ownerUserId: null,
        ownerName: null,
        departmentId: null,
        visibility: 'company',
        isConfidential: false,
        isActive: true,
        isFavorite: false,
        lastExecutedAt: new Date().toISOString(),
        executionCount: 4,
        definitionJson: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      executionId: '66666666-6666-4666-8666-666666666666',
      columns: SAMPLE_COLUMNS,
      rows: [{ id: 'row-1', code: 'AMC-001', status: 'active', amount: 45000, recordDate: '2026-06-15' }],
      summary: [{ label: 'Contracts', value: '1' }],
      totals: { amount: 45000 },
      pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
    });

    const app = createApp();
    const token = 'test-token-phase2';
    void hashSessionToken(token);

    const optsRes = await request(app)
      .get('/api/v1/reports/filter-options')
      .set('Authorization', `Bearer ${token}`);
    expect(optsRes.status).toBe(200);
    expect(optsRes.body.data.departments[0].name).toBe('Service Dept');

    const saveRes = await request(app)
      .post('/api/v1/reports/saved-filters')
      .set('Authorization', `Bearer ${token}`)
      .send({
        reportId: REPORT_ID,
        name: 'Service FY 26-27',
        filterConfig: { globalFilters: { datePreset: 'financial_year', financialYear: '2026-2027' } },
        isDefault: true,
      });
    expect(saveRes.status).toBe(201);

    const listSavedRes = await request(app)
      .get(`/api/v1/reports/saved-filters?reportId=${REPORT_ID}`)
      .set('Authorization', `Bearer ${token}`);
    expect(listSavedRes.status).toBe(200);
    expect(listSavedRes.body.data).toHaveLength(1);

    const execRes = await request(app)
      .post(`/api/v1/reports/${REPORT_ID}/execute`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        page: 1,
        pageSize: 25,
        globalFilters: { datePreset: 'financial_year', financialYear: '2026-2027' },
      });
    expect(execRes.status).toBe(200);
    expect(execRes.body.data.rows[0].code).toBe('AMC-001');
    expect(execRes.body.data.totals.amount).toBe(45000);

    const delRes = await request(app)
      .delete(`/api/v1/reports/saved-filters/${FILTER_ID}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delRes.status).toBe(200);
  });
});
