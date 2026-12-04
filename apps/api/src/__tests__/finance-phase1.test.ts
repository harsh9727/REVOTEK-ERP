import { describe, expect, it } from 'vitest';
import {
  FINANCE_REPORT_TYPES,
  financeDashboardQuerySchema,
  updateFinanceSettingsSchema,
} from '@revotek/shared';
import { INITIAL_ROLES, PERMISSION_CATALOG } from '../db/seed/rbac-catalog.js';
import { resolveFinanceScope } from '../modules/finance/finance.scope.js';
import {
  getFinancialYearForDate,
  isValidGstin,
  maskBankAccountNumber,
  resolveDashboardDateRange,
  round2,
  splitGstAmount,
} from '../modules/finance/finance.utils.js';

describe('Finance Management Phase 1 — Contracts, Precision, RBAC & Utilities', () => {
  it('validates GST split in paise arithmetic for intra-state and inter-state supplies', () => {
    const intra = splitGstAmount(1000.33, 18, false);
    expect(intra.igstAmount).toBe(0);
    expect(round2(intra.cgstAmount + intra.sgstAmount)).toBe(intra.gstAmount);
    expect(intra.totalAmount).toBe(1180.39);

    const inter = splitGstAmount(1000.33, 18, true);
    expect(inter.cgstAmount).toBe(0);
    expect(inter.sgstAmount).toBe(0);
    expect(inter.igstAmount).toBe(180.06);
    expect(inter.totalAmount).toBe(1180.39);
  });

  it('validates Indian GSTIN format and rejects malformed numbers', () => {
    expect(isValidGstin('24AABCR1234F1Z5')).toBe(true);
    expect(isValidGstin('')).toBe(true);
    expect(isValidGstin('INVALID-GST')).toBe(false);
    expect(isValidGstin('24AABCR1234F1A5')).toBe(false);
  });

  it('validates Finance Settings Zod schema & all 25 report identifiers', () => {
    expect(FINANCE_REPORT_TYPES).toHaveLength(25);
    const parsed = updateFinanceSettingsSchema.parse({
      companyLegalName: 'Revotek Elevators Pvt. Ltd.',
      companyGstin: '24AABCR1234F1Z5',
      companyPan: 'AABCR1234F',
      companyStateCode: '24',
      companyStateName: 'Gujarat',
      companyAddress: 'Ahmedabad',
      financialYear: 'FY2026-27',
      financialYearStartMonth: 4,
      currencyCode: 'INR',
      roundingPolicy: 'half_up',
      invoicePrefix: 'INV-',
      receiptPrefix: 'RCPT-',
      paymentVoucherPrefix: 'SPAY-',
      journalVoucherPrefix: 'JV-',
      creditNotePrefix: 'CN-',
      debitNotePrefix: 'DN-',
      incomePrefix: 'INC-',
      expensePrefix: 'EXP-',
      defaultGstRatePercent: 18,
      defaultPaymentTerms: 'Net 30 Days',
      defaultCreditPeriodDays: 30,
    });
    expect(parsed.companyGstin).toBe('24AABCR1234F1Z5');

    const bad = updateFinanceSettingsSchema.safeParse({
      companyLegalName: 'Revotek',
      companyGstin: 'BAD',
    });
    expect(bad.success).toBe(false);
  });

  it('computes Indian Financial Year bounds accurately across April and March boundary dates', () => {
    expect(getFinancialYearForDate('2026-04-01', 4)).toBe('FY2026-27');
    expect(getFinancialYearForDate('2027-03-31', 4)).toBe('FY2026-27');
    expect(getFinancialYearForDate('2026-03-31', 4)).toBe('FY2025-26');

    const customQuery = financeDashboardQuerySchema.parse({
      period: 'custom',
      fromDate: '2026-04-01',
      toDate: '2026-12-31',
    });
    const resolved = resolveDashboardDateRange(customQuery.period, customQuery.fromDate, customQuery.toDate, 4);
    expect(resolved.fromDate).toBe('2026-04-01');
    expect(resolved.toDate).toBe('2026-12-31');
    expect(resolved.financialYear).toBe('FY2026-27');
  });

  it('masks sensitive bank account numbers unless caller is explicitly authorized', () => {
    expect(maskBankAccountNumber('123456789012', false)).toBe('XXXXXXXX9012');
    expect(maskBankAccountNumber('123456789012', true)).toBe('123456789012');
    expect(maskBankAccountNumber('999', false)).toBe('XXXX');

    const unprivilegedScope = resolveFinanceScope({
      sessionId: 's1',
      user: {
        id: 'u1',
        employeeCode: 'E1',
        fullName: 'Viewer',
        email: 'v@revotek.in',
        status: 'active',
        mustChangePassword: false,
      },
      roles: [{ id: 'r1', code: 'technician', name: 'Technician' }],
      permissions: ['finance.read'],
    });
    expect(unprivilegedScope.canViewBankDetails).toBe(false);
    expect(unprivilegedScope.canManageSettings).toBe(false);

    const financeMgrScope = resolveFinanceScope({
      sessionId: 's2',
      user: {
        id: 'u2',
        employeeCode: 'E2',
        fullName: 'Finance Lead',
        email: 'fin@revotek.in',
        status: 'active',
        mustChangePassword: false,
      },
      roles: [{ id: 'r2', code: 'finance_manager', name: 'Finance Manager' }],
      permissions: ['finance.read', 'finance.account.bank_details', 'finance.settings.manage'],
    });
    expect(financeMgrScope.canViewBankDetails).toBe(true);
    expect(financeMgrScope.canManageSettings).toBe(true);
  });

  it('registers Finance RBAC permissions and excludes sensitive bank details from readonly_user', () => {
    const codes = new Set(PERMISSION_CATALOG.map((p) => p.code));
    expect(codes.has('finance.dashboard.view')).toBe(true);
    expect(codes.has('finance.settings.manage')).toBe(true);
    expect(codes.has('finance.account.bank_details')).toBe(true);

    const financeManager = INITIAL_ROLES.find((r) => r.code === 'finance_manager');
    const readonlyUser = INITIAL_ROLES.find((r) => r.code === 'readonly_user');
    expect(financeManager).toBeDefined();
    expect(financeManager?.permissionCodes).toContain('finance.settings.manage');
    expect(readonlyUser?.permissionCodes).not.toContain('finance.account.bank_details');
  });
});
