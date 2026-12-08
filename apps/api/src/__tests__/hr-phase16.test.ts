import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { attendanceRepository } from '../modules/attendance/attendance.repository.js';
import { hrLifecycleRepository } from '../modules/hr/hr-lifecycle.repository.js';
import { hrRepository } from '../modules/hr/hr.repository.js';
import {
  assertNotSelfApproval,
  assertReadableEmployee,
  assertSelfOrHr,
  hrScopeRepository,
  maskBankAccount,
  maskDocumentNumber,
  maskStatutoryId,
  type HrAccessScope,
} from '../modules/hr/hr.scope.js';
import { notificationsRepository } from '../modules/notifications/notifications.repository.js';
import {
  computeOvertimePay,
  computeProratedSalaryFromAttendance,
  computeStatutoryDeductions,
  DEFAULT_PAYROLL_POLICY,
} from '../modules/payroll/payroll-attendance.js';
import { payrollRepository } from '../modules/payroll/payroll.repository.js';
import { reportsRepository } from '../modules/reports/reports.repository.js';
import { ConflictError } from '../shared/errors/app-error.js';

const HR_USER_ID = '11111111-1111-4111-8111-111111111111';
const TECH_USER_ID = '22222222-2222-4222-8222-222222222222';
const OWN_EMP_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_EMP_ID = '44444444-4444-4444-8444-444444444444';
const DOC_ID = '55555555-5555-4555-8555-555555555555';
const RUN_ID = '66666666-6666-4666-8666-666666666666';
const PAYSLIP_ID = '77777777-7777-4777-8777-777777777777';

function buildSessionContext(roleCode: string, userId: string, permissions: string[]) {
  return {
    sessionId: '88888888-8888-4888-8888-888888888888',
    csrfToken: 'csrf-test-token',
    user: {
      id: userId,
      email: `${roleCode}@revotek.in`,
      fullName: `Test ${roleCode}`,
      phone: null,
      status: 'active' as const,
      departmentName: 'HR',
      designationName: 'Manager',
      mustResetPassword: false,
    },
    roles: [{ id: '99999999-9999-4999-8999-999999999999', code: roleCode, name: roleCode }],
    permissions,
  };
}

describe('Phase 16 HR Security, Lifecycle, Payroll Math & Reporting', () => {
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

  it('calculates February 28-day fixed_30 payroll proration without unfair deductions', () => {
    const resFullMonth = computeProratedSalaryFromAttendance({
      breakdown: {
        calendarDays: 28,
        presentDays: 24,
        absentDays: 0,
        halfDays: 0,
        paidLeaves: 0,
        unpaidLeaves: 0,
        weeklyOffs: 4,
        publicHolidays: 0,
        lateDays: 0,
      },
      baseGrossPay: 30000,
      policy: { ...DEFAULT_PAYROLL_POLICY, prorationBasis: 'fixed_30' },
    });

    expect(resFullMonth.payableDays).toBe(30);
    expect(resFullMonth.attendanceDeduction).toBe(0);
    expect(resFullMonth.earnedGrossPay).toBe(30000);

    const resWithAbsent = computeProratedSalaryFromAttendance({
      breakdown: {
        calendarDays: 28,
        presentDays: 22,
        absentDays: 2,
        halfDays: 0,
        paidLeaves: 0,
        unpaidLeaves: 0,
        weeklyOffs: 4,
        publicHolidays: 0,
        lateDays: 0,
      },
      baseGrossPay: 30000,
      policy: { ...DEFAULT_PAYROLL_POLICY, prorationBasis: 'fixed_30' },
    });

    expect(resWithAbsent.payableDays).toBe(28);
    expect(resWithAbsent.earnedGrossPay).toBe(28000);
    expect(resWithAbsent.attendanceDeduction).toBe(2000);
  });

  it('computes statutory PF, ESI, PT, and approved overtime accurately', () => {
    const statutory = computeStatutoryDeductions({
      basicPay: 18000,
      earnedGrossPay: 20000,
      pfDeduction: 0,
      esiDeduction: 0,
      professionalTax: 0,
      pfApplicable: true,
      esiApplicable: true,
      ptApplicable: true,
      policy: {
        ...DEFAULT_PAYROLL_POLICY,
        enableAutoStatutoryCalculation: true,
        pfEmployeeRatePercent: 12,
        pfBasicWageCap: 15000,
        esiEmployeeRatePercent: 0.75,
        esiGrossWageCeiling: 21000,
        defaultProfessionalTax: 200,
      },
    });

    expect(statutory.pf).toBe(1800);
    expect(statutory.esi).toBe(150);
    expect(statutory.pt).toBe(200);
    expect(statutory.total).toBe(2150);

    const otPay = computeOvertimePay({
      baseGrossPay: 24000,
      basisDays: 30,
      overtimeMinutes: 120,
      multiplier: 1.5,
    });
    expect(otPay).toBe(300);
  });

  it('masks sensitive government IDs, bank accounts, and statutory numbers when unauthorized', () => {
    expect(maskDocumentNumber('ABCDE1234F', false)).toBe('******234F');
    expect(maskDocumentNumber('ABCDE1234F', true)).toBe('ABCDE1234F');
    expect(maskBankAccount('918010012345678', false)).toBe('***********5678');
    expect(maskBankAccount('918010012345678', true)).toBe('918010012345678');
    expect(maskStatutoryId('100900800700', false)).toBe('********0700');
  });

  it('enforces HR access scope IDOR isolation and anti-self-approval guards', () => {
    const techScope: HrAccessScope = {
      userId: TECH_USER_ID,
      roleCodes: ['field_technician'],
      permissions: new Set(['employees.read', 'leave.create']),
      isFullHrAdmin: false,
      isPayrollAdmin: false,
      isManager: false,
      canViewSensitiveIdentity: false,
      canViewMaskedSalaryBank: false,
      ownEmployeeId: OWN_EMP_ID,
      managedDepartmentIds: [],
      teamEmployeeIds: [],
    };

    expect(() => assertReadableEmployee(techScope, OWN_EMP_ID)).not.toThrow();
    expect(() => assertReadableEmployee(techScope, OTHER_EMP_ID)).toThrow(/do not have permission/i);
    expect(() => assertSelfOrHr(techScope, OTHER_EMP_ID)).toThrow(/only perform this action/i);

    const auth = { ...buildSessionContext('hr_manager', HR_USER_ID, ['leave.approve']), authScheme: 'bearer' as const };
    expect(() => assertNotSelfApproval(auth, HR_USER_ID, 'leave request')).toThrow(
      /cannot approve or decide your own/i,
    );
    expect(() => assertNotSelfApproval(auth, TECH_USER_ID, 'leave request')).not.toThrow();
  });

  it('blocks colleague employee profile and document download IDOR via HTTP API', async () => {
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash === hashSessionToken('tech-token')) {
        return buildSessionContext('field_technician', TECH_USER_ID, [
          'employees.read',
          'employee_documents.read',
        ]);
      }
      return null;
    });

    vi.spyOn(hrScopeRepository, 'findUserEmployeeScope').mockResolvedValue({
      ownEmployeeId: OWN_EMP_ID,
      managedDepartmentIds: [],
      teamEmployeeIds: [],
    });

    vi.spyOn(hrRepository, 'findDocumentById').mockResolvedValue({
      id: DOC_ID,
      employeeId: OTHER_EMP_ID,
      documentType: 'pan',
      title: 'Other PAN',
      documentNumber: 'ABCDE1234F',
      fileUrl: 'https://res.cloudinary.com/demo/image/upload/v1/doc.pdf',
      mediaAssetId: '99999999-1111-4111-8111-111111111111',
      issueDate: null,
      expiryDate: null,
      verificationStatus: 'verified',
      notes: null,
      createdAt: new Date().toISOString(),
    } as never);

    const app = createApp();
    const profileRes = await request(app)
      .get(`/api/v1/hr/employees/${OTHER_EMP_ID}/profile`)
      .set('Authorization', 'Bearer tech-token');
    expect(profileRes.status).toBe(403);

    const docRes = await request(app)
      .get(`/api/v1/hr/documents/${DOC_ID}/download-url`)
      .set('Authorization', 'Bearer tech-token');
    expect(docRes.status).toBe(403);
  });

  it('returns real HR dashboard summary and enforces leave anti-self-approval via API', async () => {
    vi.spyOn(authRepository, 'findActiveSessionContext').mockResolvedValue(
      buildSessionContext('hr_manager', HR_USER_ID, ['employees.read', 'leave.approve']),
    );
    vi.spyOn(hrRepository, 'getHrDashboardSummary').mockResolvedValue({
      range: { preset: 'month', fromDate: '2026-11-01', toDate: '2026-11-30' },
      employeeOverview: {
        totalEmployees: 25,
        activeEmployees: 22,
        inactiveEmployees: 1,
        probationEmployees: 3,
        newJoinings: 2,
        resignedEmployees: 1,
        departmentCounts: [{ departmentId: 'd1', departmentName: 'Service Operations', count: 14 }],
      },
      attendanceOverview: {
        presentToday: 19,
        absentToday: 1,
        lateArrivals: 2,
        halfDay: 0,
        onLeave: 2,
        attendancePercentage: 86.4,
      },
      activities: {
        pendingLeaveApprovals: 3,
        pendingAttendanceCorrections: 1,
        pendingOnboardingTasks: 4,
        upcomingBirthdays: [],
        workAnniversaries: [],
        expiringDocuments: [],
        expiringCertifications: [],
        upcomingInterviews: [],
      },
    });

    vi.spyOn(attendanceRepository, 'findLeaveRequestById').mockResolvedValue({
      id: 'aaaaaaaa-1111-4111-8111-111111111111',
      employeeId: OWN_EMP_ID,
      leaveTypeId: 'bbbbbbbb-1111-4111-8111-111111111111',
      status: 'pending',
    } as never);
    vi.spyOn(hrRepository, 'findEmployeeById').mockResolvedValue({
      id: OWN_EMP_ID,
      userId: HR_USER_ID,
      fullName: 'HR Manager Self',
    } as never);

    const app = createApp();
    const dashRes = await request(app)
      .get('/api/v1/hr/dashboard?preset=month')
      .set('Authorization', 'Bearer hr-token');

    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.employeeOverview.totalEmployees).toBe(25);
    expect(dashRes.body.data.attendanceOverview.attendancePercentage).toBe(86.4);

    const selfLeaveRes = await request(app)
      .post('/api/v1/attendance/leave-requests/aaaaaaaa-1111-4111-8111-111111111111/review')
      .set('Authorization', 'Bearer hr-token')
      .send({ decision: 'approved' });
    expect(selfLeaveRes.status).toBe(403);
  });

  it('blocks executable/script upload signatures and prevents invalid payroll transitions & draft payslips', async () => {
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash === hashSessionToken('tech-token')) {
        return buildSessionContext('field_technician', TECH_USER_ID, ['media.upload', 'payslips.read']);
      }
      return buildSessionContext('hr_manager', HR_USER_ID, ['media.upload', 'payroll.approve', 'payroll.read']);
    });

    vi.spyOn(payrollRepository, 'updatePayrollRunStatus').mockRejectedValue(
      new ConflictError('Payroll run must be approved before marking as paid.'),
    );
    vi.spyOn(payrollRepository, 'findPayslipById').mockResolvedValue({
      id: PAYSLIP_ID,
      payslipNumber: 'PAY-2026-11-001',
      userId: TECH_USER_ID,
      runStatus: 'draft',
    } as never);

    const app = createApp();

    const sigRes = await request(app)
      .post('/api/v1/media/signature')
      .set('Authorization', 'Bearer hr-token')
      .send({
        category: 'employee_document',
        relatedEntityType: 'employee',
        relatedEntityId: OTHER_EMP_ID,
        filename: 'payload.svg',
        mimeType: 'image/svg+xml',
        bytes: 1024,
      });
    expect(sigRes.status).toBe(400);

    const spoofedExeRes = await request(app)
      .post('/api/v1/media/signature')
      .set('Authorization', 'Bearer hr-token')
      .send({
        category: 'employee_document',
        relatedEntityType: 'employee',
        relatedEntityId: OTHER_EMP_ID,
        filename: 'malware.exe',
        mimeType: 'application/pdf',
        bytes: 1024,
      });
    expect(spoofedExeRes.status).toBe(400);

    const skipPaidRes = await request(app)
      .patch(`/api/v1/payroll/runs/${RUN_ID}/status`)
      .set('Authorization', 'Bearer hr-token')
      .send({ status: 'paid' });
    expect(skipPaidRes.status).toBe(409);

    const draftPayslipRes = await request(app)
      .get(`/api/v1/payroll/payslips/${PAYSLIP_ID}/pdf`)
      .set('Authorization', 'Bearer tech-token');
    expect(draftPayslipRes.status).toBe(403);
  });

  it('blocks exit finalization when clearance checks fail and enforces HR report & notification scoping', async () => {
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash === hashSessionToken('tech-token')) {
        return buildSessionContext('field_technician', TECH_USER_ID, ['tasks.read', 'reports.read']);
      }
      return buildSessionContext('hr_manager', HR_USER_ID, ['exit.approve', 'employees.read', 'reports.read']);
    });

    vi.spyOn(hrLifecycleRepository, 'listExits').mockResolvedValue([
      {
        id: 'cccccccc-1111-4111-8111-111111111111',
        employeeId: OTHER_EMP_ID,
        status: 'requested',
      } as never,
    ]);
    vi.spyOn(hrRepository, 'findEmployeeById').mockResolvedValue({
      id: OTHER_EMP_ID,
      userId: TECH_USER_ID,
    } as never);
    vi.spyOn(hrLifecycleRepository, 'updateExit').mockRejectedValue(
      new ConflictError('Exit cannot complete with 2 unreturned company asset(s).'),
    );
    vi.spyOn(reportsRepository, 'generate').mockResolvedValue({
      domain: 'hr',
      title: 'Document Expiry Report',
      generatedAt: new Date().toISOString(),
      columns: [{ key: 'employeeCode', label: 'Emp ID' }],
      rows: [{ employeeCode: 'EMP-0001' }],
      summary: { totalRows: 1 },
    });
    vi.spyOn(notificationsRepository, 'listFeed').mockResolvedValue([]);

    const app = createApp();

    const exitRes = await request(app)
      .patch('/api/v1/hr/exits/cccccccc-1111-4111-8111-111111111111')
      .set('Authorization', 'Bearer hr-token')
      .send({ status: 'completed', finalSettlementStatus: 'settled' });
    expect(exitRes.status).toBe(409);

    const deniedHrReport = await request(app)
      .get('/api/v1/reports/hr')
      .set('Authorization', 'Bearer tech-token');
    expect(deniedHrReport.status).toBe(403);

    const allowedHrReport = await request(app)
      .get('/api/v1/reports/hr?subType=document_expiry')
      .set('Authorization', 'Bearer hr-token');
    expect(allowedHrReport.status).toBe(200);
    expect(allowedHrReport.body.data.title).toBe('Document Expiry Report');

    const notifRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', 'Bearer tech-token');
    expect(notifRes.status).toBe(200);
    const listFeedCallArg = vi.mocked(notificationsRepository.listFeed).mock.calls[0]?.[1];
    const passedCategories = listFeedCallArg?.allowedCategories;
    expect(passedCategories?.has('task')).toBe(true);
    expect(passedCategories?.has('hr')).toBe(false);
    expect(passedCategories?.has('finance')).toBe(false);
  });
});
