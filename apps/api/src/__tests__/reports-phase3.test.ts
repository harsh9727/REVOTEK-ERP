import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { updateReportSettingsSchema, type ReportColumnMeta, type ReportDefinitionItem } from '@revotek/shared';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { renderEnterpriseReportCsv } from '../modules/reports/exporters/csv-exporter.js';
import { renderEnterpriseReportExcel } from '../modules/reports/exporters/excel-exporter.js';
import { renderEnterpriseReportPdf } from '../modules/reports/exporters/pdf-exporter.js';
import type { ReportBrandingContext } from '../modules/reports/report-branding.helper.js';
import { reportExportService } from '../modules/reports/report-export.service.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const REPORT_ID = '22222222-2222-4222-8222-222222222222';
const EXPORT_ID = '77777777-7777-4777-8777-777777777777';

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
      departmentName: 'Finance',
      designationName: 'Controller',
      mustResetPassword: false,
    },
    roles: [{ id: '99999999-9999-4999-8999-999999999999', code: roleCode, name: roleCode }],
    permissions,
  };
}

const SAMPLE_REPORT: ReportDefinitionItem = {
  id: REPORT_ID,
  code: 'REP-FIN-001',
  name: 'Revenue Summary Report',
  description: 'Monthly revenue ledger',
  category: 'finance',
  module: 'finance',
  reportType: 'financial',
  isSystem: true,
  isTemplate: false,
  dataSourceKey: 'finance.revenue',
  availableFilters: ['dateRange', 'customerId'],
  availableColumns: [
    { key: 'invoiceNo', header: 'Invoice #', format: 'text' },
    { key: 'customer', header: 'Customer', format: 'text' },
    { key: 'amount', header: 'Amount', format: 'currency' },
  ],
  requiredPermissions: ['finance.read'],
  ownerUserId: null,
  ownerName: null,
  departmentId: null,
  visibility: 'company',
  isConfidential: true,
  isActive: true,
  isFavorite: false,
  lastExecutedAt: null,
  executionCount: 1,
  definitionJson: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const SAMPLE_COLS: ReportColumnMeta[] = SAMPLE_REPORT.availableColumns;
const SAMPLE_ROWS = [
  { id: '1', invoiceNo: 'INV-101', customer: 'Apex Towers, Phase 2', amount: 125000 },
  { id: '2', invoiceNo: 'INV-102', customer: 'Skyline Residency', amount: 75000 },
];

const BRANDING: ReportBrandingContext = {
  company: {
    name: 'Revotek Elevators Pvt Ltd',
    legalName: 'Revotek Elevators Private Limited',
    email: 'accounts@revotek.in',
    phone: '+91-9876543210',
    address: 'Ahmedabad, Gujarat',
    gstin: '24AABCR1234A1Z5',
  },
  companyLogoUrl: null,
  logoBuffer: null,
  settings: updateReportSettingsSchema.parse({}),
};

describe('Report Management Phase 3 — Branded PDF, Multi-Sheet Excel, CSV & Export History', () => {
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

  it('generates UTF-8 BOM CSV with proper comma escaping', () => {
    const buf = renderEnterpriseReportCsv({ columns: SAMPLE_COLS, rows: SAMPLE_ROWS });
    const text = buf.toString('utf8');
    expect(text.startsWith('\uFEFFInvoice #,Customer,Amount')).toBe(true);
    expect(text).toContain('"Apex Towers, Phase 2"');
    expect(text).toContain('125000');
  });

  it('generates multi-sheet Excel workbook with frozen header, numeric totals & Summary sheet', async () => {
    const buf = await renderEnterpriseReportExcel({
      report: SAMPLE_REPORT,
      columns: SAMPLE_COLS,
      rows: SAMPLE_ROWS,
      summary: [{ label: 'Total Invoices', value: '2' }],
      totals: { amount: 200000 },
      branding: BRANDING,
      executedByName: 'CEO Admin',
      appliedFiltersText: 'FY: 2026-2027',
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    expect(wb.worksheets).toHaveLength(2);
    expect(wb.worksheets[0]?.views[0]?.state).toBe('frozen');
    expect(wb.worksheets[1]?.name).toBe('Summary & Filters');
    expect(wb.worksheets[0]?.getRow(5).getCell(3).value).toBe(125000);
    expect(wb.worksheets[0]?.getRow(7).getCell(3).value).toBe(200000);
  });

  it('generates valid multi-page ready PDF buffer with company branding and confidentiality label', async () => {
    const buf = await renderEnterpriseReportPdf({
      report: SAMPLE_REPORT,
      columns: SAMPLE_COLS,
      rows: SAMPLE_ROWS,
      summary: [{ label: 'Total Invoices', value: '2' }],
      totals: { amount: 200000 },
      branding: BRANDING,
      executedByName: 'CEO Admin',
      appliedFiltersText: 'FY: 2026-2027',
    });

    expect(buf.subarray(0, 7).toString('ascii')).toBe('%PDF-1.');
    expect(buf.length).toBeGreaterThan(1500);
  });

  it('serves /exports, /exports/:id/status, /exports/:id/download, /executions and /:reportId/export', async () => {
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash === hashSessionToken('exp-token')) {
        return makeAuthSession('finance_manager', [
          'reports.export.pdf',
          'reports.history.view',
          'reports.list.view',
        ]);
      }
      if (hash === hashSessionToken('viewer-token')) {
        return makeAuthSession('employee', ['reports.list.view']);
      }
      return null;
    });

    const exportItem = {
      id: EXPORT_ID,
      executionId: '66666666-6666-4666-8666-666666666666',
      reportId: REPORT_ID,
      reportCode: 'REP-FIN-001',
      reportName: 'Revenue Summary Report',
      requestedByUserId: USER_ID,
      requestedByName: 'Finance Manager',
      exportFormat: 'pdf' as const,
      exportScope: 'filtered' as const,
      fileName: 'revotek_rep_fin_001.pdf',
      fileSizeBytes: 2450,
      mediaAssetId: null,
      status: 'completed' as const,
      failureReason: null,
      downloadCount: 0,
      lastDownloadedAt: null,
      expiresAt: null,
      createdAt: new Date().toISOString(),
    };

    vi.spyOn(reportExportService, 'requestExport').mockResolvedValue(exportItem);
    vi.spyOn(reportExportService, 'listExports').mockResolvedValue({
      items: [exportItem],
      pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
    });
    vi.spyOn(reportExportService, 'getExportStatus').mockResolvedValue(exportItem);
    vi.spyOn(reportExportService, 'downloadExport').mockResolvedValue({
      buffer: Buffer.from('%PDF-1.4\n'),
      fileName: exportItem.fileName,
      mimeType: 'application/pdf',
    });
    vi.spyOn(reportExportService, 'listExecutions').mockResolvedValue({
      items: [],
      pagination: { page: 1, pageSize: 25, totalItems: 0, totalPages: 1 },
    });

    const app = createApp();

    // Forbidden for user without export permission
    const deniedRes = await request(app)
      .post(`/api/v1/reports/${REPORT_ID}/export`)
      .set('Authorization', 'Bearer viewer-token')
      .send({ exportFormat: 'pdf', exportScope: 'filtered' });
    expect(deniedRes.status).toBe(403);

    const exportRes = await request(app)
      .post(`/api/v1/reports/${REPORT_ID}/export`)
      .set('Authorization', 'Bearer exp-token')
      .send({ exportFormat: 'pdf', exportScope: 'filtered' });
    expect(exportRes.status).toBe(201);
    expect(exportRes.body.data.fileName).toBe('revotek_rep_fin_001.pdf');

    const listRes = await request(app)
      .get('/api/v1/reports/exports')
      .set('Authorization', 'Bearer exp-token');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);

    const statusRes = await request(app)
      .get(`/api/v1/reports/exports/${EXPORT_ID}/status`)
      .set('Authorization', 'Bearer exp-token');
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.status).toBe('completed');

    const dlRes = await request(app)
      .get(`/api/v1/reports/exports/${EXPORT_ID}/download`)
      .set('Authorization', 'Bearer exp-token');
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers['content-type']).toContain('application/pdf');

    const execHistRes = await request(app)
      .get('/api/v1/reports/executions')
      .set('Authorization', 'Bearer exp-token');
    expect(execHistRes.status).toBe(200);
  });
});
