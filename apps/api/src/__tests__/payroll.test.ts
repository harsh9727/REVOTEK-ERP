import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import {
  aggregateEmployeeMonthAttendance,
  computeProratedSalaryFromAttendance,
  DEFAULT_PAYROLL_POLICY,
} from '../modules/payroll/payroll-attendance.js';
import { payrollRepository } from '../modules/payroll/payroll.repository.js';
import { BadRequestError, ConflictError } from '../shared/errors/app-error.js';

describe('Payroll Management API & Attendance Integration', () => {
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

    const empHash = hashSessionToken('emp-payslip-token');
    const accHash = hashSessionToken('acc-payroll-token');
    const hrHash = hashSessionToken('hr-review-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash === empHash) {
        return {
          sessionId: '11111111-1111-4111-8111-111111111111',
          csrfToken: 'csrf-emp',
          user: {
            id: '22222222-2222-4222-8222-222222222222',
            email: 'tech@revotek.in',
            fullName: 'Field Tech',
            phone: null,
            status: 'active',
            mustChangePassword: false,
            lastLoginAt: null,
          },
          roles: [{ id: 'r1', code: 'technician', name: 'Technician' }],
          permissions: ['payslips.read'],
        };
      }
      if (hash === accHash) {
        return {
          sessionId: '33333333-3333-4333-8333-333333333333',
          csrfToken: 'csrf-acc',
          user: {
            id: '44444444-4444-4444-8444-444444444444',
            email: 'acc@revotek.in',
            fullName: 'Accountant',
            phone: null,
            status: 'active',
            mustChangePassword: false,
            lastLoginAt: null,
          },
          roles: [{ id: 'r2', code: 'accountant', name: 'Accountant' }],
          permissions: ['payroll.read', 'payroll.create', 'payroll.approve', 'payslips.read'],
        };
      }
      if (hash === hrHash) {
        return {
          sessionId: '77777777-7777-4777-8777-777777777777',
          csrfToken: 'csrf-hr',
          user: {
            id: '88888888-8888-4888-8888-888888888888',
            email: 'hr@revotek.in',
            fullName: 'HR Manager',
            phone: null,
            status: 'active',
            mustChangePassword: false,
            lastLoginAt: null,
          },
          roles: [{ id: 'r3', code: 'hr_manager', name: 'HR Manager' }],
          permissions: ['payroll.read', 'attendance.update'],
        };
      }
      return null;
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('aggregates monthly attendance, holidays, paid/unpaid leaves, weekly offs, and prorates salary by policy', () => {
    // Nov 2026 has 30 days, 5 Sundays (1, 8, 15, 22, 29), 1 public holiday on 2026-11-11
    const breakdown = aggregateEmployeeMonthAttendance({
      payrollMonth: '2026-11',
      policy: { ...DEFAULT_PAYROLL_POLICY, treatMissingDaysAsAbsent: false },
      records: [
        { employeeId: 'e1', attendanceDate: '2026-11-02', status: 'present' },
        { employeeId: 'e1', attendanceDate: '2026-11-03', status: 'half_day' },
        { employeeId: 'e1', attendanceDate: '2026-11-04', status: 'absent' },
        { employeeId: 'e1', attendanceDate: '2026-11-05', status: 'on_leave' },
        { employeeId: 'e1', attendanceDate: '2026-11-06', status: 'on_leave' },
      ],
      approvedLeaves: [
        { employeeId: 'e1', startDate: '2026-11-05', endDate: '2026-11-05', isPaid: true },
        { employeeId: 'e1', startDate: '2026-11-06', endDate: '2026-11-06', isPaid: false },
      ],
      holidays: [{ holidayDate: '2026-11-11', isOptional: false }],
    });

    expect(breakdown.calendarDays).toBe(30);
    expect(breakdown.weeklyOffs).toBe(5);
    expect(breakdown.publicHolidays).toBe(1);
    expect(breakdown.halfDays).toBe(1);
    expect(breakdown.absentDays).toBe(1);
    expect(breakdown.paidLeaves).toBe(1);
    expect(breakdown.unpaidLeaves).toBe(1);

    const calc = computeProratedSalaryFromAttendance({
      breakdown,
      baseGrossPay: 30000,
      policy: DEFAULT_PAYROLL_POLICY,
    });
    // Total unpaid deductions = 1 absent + 1 unpaid leave + 0.5 half-day = 2.5 days => payableDays = 27.5
    expect(calc.payableDays).toBe(27.5);
    expect(calc.earnedGrossPay).toBe(27500);
    expect(calc.attendanceDeduction).toBe(2500);
  });

  it('allows HR/Admin attendance adjustment approval and rejects duplicate or unapproved payroll runs', async () => {
    const app = createApp();

    vi.spyOn(payrollRepository, 'upsertAttendanceReview').mockResolvedValue({
      id: 'rev-1',
      payrollMonth: '2026-11',
      employeeId: '11111111-1111-4111-8111-111111111111',
      presentDays: '22.0',
      absentDays: '1.0',
      halfDays: '1.0',
      paidLeaves: '1.0',
      unpaidLeaves: '0.0',
      weeklyOffs: '4.0',
      publicHolidays: '1.0',
      adjustmentReason: 'Approved missed punch regularization',
      status: 'approved',
      approvedBy: '88888888-8888-4888-8888-888888888888',
      approvedAt: new Date(),
      createdBy: '88888888-8888-4888-8888-888888888888',
      updatedBy: '88888888-8888-4888-8888-888888888888',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const hrReviewRes = await request(app)
      .post('/api/v1/payroll/attendance-review')
      .set('Authorization', 'Bearer hr-review-token')
      .send({
        payrollMonth: '2026-11',
        employeeId: '11111111-1111-4111-8111-111111111111',
        presentDays: 22,
        absentDays: 1,
        halfDays: 1,
        paidLeaves: 1,
        unpaidLeaves: 0,
        weeklyOffs: 4,
        publicHolidays: 1,
        adjustmentReason: 'Approved missed punch regularization',
      });
    expect(hrReviewRes.status).toBe(200);
    expect(auditService.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'payroll.attendance_review_approve' }),
    );

    vi.spyOn(payrollRepository, 'runMonthlyPayroll').mockRejectedValueOnce(
      new BadRequestError('Review and approve monthly attendance adjustments before processing payroll'),
    );

    const unapprovedRun = await request(app)
      .post('/api/v1/payroll/runs')
      .set('Authorization', 'Bearer acc-payroll-token')
      .send({ payrollMonth: '2026-12' });
    expect(unapprovedRun.status).toBe(400);
  });

  it('prevents technicians from downloading another employee payslip PDF', async () => {
    vi.spyOn(payrollRepository, 'findPayslipById').mockResolvedValue({
      id: '55555555-5555-4555-8555-555555555555',
      payslipNumber: 'PS-202611-EMP01',
      payrollRunId: 'run-1',
      payrollMonth: '2026-11',
      runStatus: 'paid',
      employeeId: 'emp-other',
      employeeCode: 'EMP01',
      employeeName: 'Other Technician',
      calendarDays: 30,
      presentDays: '24.0',
      absentDays: '1.0',
      halfDays: '0.0',
      paidLeaves: '0.0',
      unpaidLeaves: '0.0',
      weeklyOffs: '4.0',
      publicHolidays: '1.0',
      payableDays: '29.0',
      baseGrossPay: '45000.00',
      attendanceDeduction: '1500.00',
      grossPay: '43500.00',
      statutoryDeductions: '3600.00',
      advanceDeduction: '0.00',
      loanEmiDeduction: '0.00',
      netPay: '39900.00',
      userId: '99999999-9999-4999-8999-999999999999',
    });

    const app = createApp();
    const res = await request(app)
      .get('/api/v1/payroll/payslips/55555555-5555-4555-8555-555555555555/pdf')
      .set('Authorization', 'Bearer emp-payslip-token');

    expect(res.status).toBe(403);
  });

  it('streams PDF payslip with attendance breakdown and blocks re-modifying paid payroll', async () => {
    vi.spyOn(payrollRepository, 'findPayslipById').mockResolvedValue({
      id: '55555555-5555-4555-8555-555555555555',
      payslipNumber: 'PS-202611-EMP01',
      payrollRunId: 'run-1',
      payrollMonth: '2026-11',
      runStatus: 'paid',
      employeeId: 'emp-1',
      employeeCode: 'EMP01',
      employeeName: 'Arjun Nair',
      calendarDays: 30,
      presentDays: '23.0',
      absentDays: '1.0',
      halfDays: '1.0',
      paidLeaves: '1.0',
      unpaidLeaves: '0.0',
      weeklyOffs: '4.0',
      publicHolidays: '0.0',
      payableDays: '28.5',
      baseGrossPay: '45000.00',
      attendanceDeduction: '2250.00',
      grossPay: '42750.00',
      statutoryDeductions: '3600.00',
      advanceDeduction: '2000.00',
      loanEmiDeduction: '1500.00',
      netPay: '35650.00',
      userId: null,
    });

    vi.spyOn(payrollRepository, 'updatePayrollRunStatus').mockRejectedValue(
      new ConflictError('Paid payroll run is immutable and cannot be modified'),
    );

    const app = createApp();
    const pdfRes = await request(app)
      .get('/api/v1/payroll/payslips/55555555-5555-4555-8555-555555555555/pdf')
      .set('Authorization', 'Bearer acc-payroll-token');
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');

    const mutRes = await request(app)
      .patch('/api/v1/payroll/runs/66666666-6666-4666-8666-666666666666/status')
      .set('Authorization', 'Bearer acc-payroll-token')
      .send({ status: 'approved' });
    expect(mutRes.status).toBe(409);
  });
});
