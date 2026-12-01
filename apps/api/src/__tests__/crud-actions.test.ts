import { describe, expect, it } from 'vitest';
import {
  RECORD_EXPORT_ENTITIES,
  recordExportParamsSchema,
  type RecordExportDocument,
} from '@revotek/shared';
import { renderRecordExportPdf } from '../modules/exports/record-export-pdf.js';
import {
  formatMoney,
  sanitizeAuditJsonForExport,
  sanitizeExportFilenameSegment,
} from '../modules/exports/record-export.service.js';
import {
  assertAmcContractDeletable,
  assertEmployeeDeletable,
  assertExpenseEditableOrDeletable,
  assertInventoryItemDeletable,
  assertLeaveRequestDeletable,
  assertPayrollRunDeletable,
  assertPerformanceReviewDeletable,
  assertPurchaseOrderDeletable,
} from '../shared/guards/crud-guards.js';
import { ConflictError } from '../shared/errors/app-error.js';

describe('Global CRUD Safety Guards & Export Security', () => {
  it('blocks deleting an employee when related attendance, payroll, leave, or asset records exist', () => {
    expect(() =>
      assertEmployeeDeletable({
        attendanceCount: 0,
        payrollCount: 0,
        leaveCount: 0,
        assetCount: 0,
      }),
    ).not.toThrow();

    expect(() =>
      assertEmployeeDeletable({
        attendanceCount: 2,
        payrollCount: 0,
        leaveCount: 0,
        assetCount: 0,
      }),
    ).toThrow(ConflictError);

    expect(() =>
      assertEmployeeDeletable({
        attendanceCount: 0,
        payrollCount: 1,
        leaveCount: 0,
        assetCount: 0,
      }),
    ).toThrow(/attendance, payroll, or other related records exist/i);
  });

  it('protects payroll runs, approved expenses, active AMCs, stocked items, approved POs, reviewed leaves, and submitted reviews', () => {
    expect(() => assertPayrollRunDeletable('draft')).toThrow(/cannot be permanently deleted/i);
    expect(() => assertPayrollRunDeletable('paid')).toThrow(ConflictError);

    expect(() => assertExpenseEditableOrDeletable('pending')).not.toThrow();
    expect(() => assertExpenseEditableOrDeletable('approved')).toThrow(ConflictError);

    expect(() => assertAmcContractDeletable('draft')).not.toThrow();
    expect(() => assertAmcContractDeletable('active')).toThrow(ConflictError);

    expect(() => assertInventoryItemDeletable(0, 0)).not.toThrow();
    expect(() => assertInventoryItemDeletable(1, 0)).toThrow(ConflictError);
    expect(() => assertInventoryItemDeletable(0, 5)).toThrow(ConflictError);

    expect(() => assertPurchaseOrderDeletable('draft', false)).not.toThrow();
    expect(() => assertPurchaseOrderDeletable('approved', false)).toThrow(ConflictError);
    expect(() => assertPurchaseOrderDeletable('draft', true)).toThrow(ConflictError);

    expect(() => assertLeaveRequestDeletable('pending')).not.toThrow();
    expect(() => assertLeaveRequestDeletable('approved')).toThrow(ConflictError);

    expect(() => assertPerformanceReviewDeletable('draft')).not.toThrow();
    expect(() => assertPerformanceReviewDeletable('submitted')).toThrow(ConflictError);
  });

  it('sanitizes filenames and redacts secrets from exported audit payloads', () => {
    expect(sanitizeExportFilenameSegment('REV/001 Employee#A')).toBe('REV_001_Employee_A');
    expect(sanitizeExportFilenameSegment('   ')).toBe('RECORD');
    expect(formatMoney('12500.5')).toBe('INR 12500.50');

    const scrubbed = sanitizeAuditJsonForExport({
      email: 'hr@revotek.in',
      passwordHash: '$2b$10$secret',
      csrfToken: 'tok-123',
      nested: { otp: '999999', safeField: 'ok' },
    });
    expect(scrubbed).toContain('hr@revotek.in');
    expect(scrubbed).toContain('ok');
    expect(scrubbed).toContain('[REDACTED]');
    expect(scrubbed).not.toContain('$2b$10$secret');
    expect(scrubbed).not.toContain('tok-123');
    expect(scrubbed).not.toContain('999999');
  });

  it('validates record export parameters across all supported entities', () => {
    const validId = '11111111-1111-4111-8111-111111111111';
    for (const entityType of RECORD_EXPORT_ENTITIES) {
      expect(recordExportParamsSchema.safeParse({ entityType, id: validId }).success).toBe(true);
    }
    expect(
      recordExportParamsSchema.safeParse({ entityType: 'unknown_entity', id: validId }).success,
    ).toBe(false);
    expect(
      recordExportParamsSchema.safeParse({ entityType: 'employee', id: 'not-a-uuid' }).success,
    ).toBe(false);
  });

  it('renders a branded multi-section corporate PDF buffer for an individual record', async () => {
    const doc: RecordExportDocument = {
      entityType: 'employee',
      entityId: '11111111-1111-4111-8111-111111111111',
      filenameBase: 'REV001_Employee_Profile',
      title: 'Employee Profile Report',
      subtitle: 'REV001 — Employee A',
      generatedAt: '2026-12-01T10:00:00.000Z',
      generatedBy: 'hr@revotek.in',
      company: {
        name: 'Revotek Elevators',
        legalName: 'Revotek Elevators Pvt Ltd',
        email: 'info@revotek.in',
        phone: '+91-79-12345678',
        addressLine1: 'Ahmedabad',
        city: 'Ahmedabad',
        state: 'Gujarat',
        country: 'India',
        gstin: '24AAAAA0000A1Z5',
        website: 'https://revotek.in',
      },
      sections: [
        {
          title: 'Employee Information',
          fields: [
            { label: 'Employee ID', value: 'REV001' },
            { label: 'Employee Name', value: 'Employee A' },
            { label: 'Status', value: 'active' },
            { label: 'Bank Account', value: 'XXXX5678' },
          ],
        },
        {
          title: 'Attendance Summary',
          fields: [
            { label: 'Total Present Days', value: '22' },
            { label: 'Paid Leave', value: '2' },
          ],
        },
      ],
      tables: [
        {
          title: 'Leave Summary',
          columns: ['Leave Type', 'Allocated', 'Used', 'Remaining'],
          rows: [
            ['Casual Leave', '12', '2', '10'],
            ['Sick Leave', '6', '1', '5'],
          ],
        },
      ],
      confidentialityNotice: 'Confidential Revotek Elevators internal record.',
    };

    const buffer = await renderRecordExportPdf(doc);
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(1000);
    expect(buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });
});
