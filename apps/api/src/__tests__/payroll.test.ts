import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { payrollRepository } from '../modules/payroll/payroll.repository.js';
import { ConflictError } from '../shared/errors/app-error.js';

describe('Payroll Management API', () => {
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
      return null;
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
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
      payableDays: 30,
      grossPay: '45000.00',
      statutoryDeductions: '3600.00',
      advanceDeduction: '0.00',
      loanEmiDeduction: '0.00',
      netPay: '41400.00',
      userId: '99999999-9999-4999-8999-999999999999',
    });

    const app = createApp();
    const res = await request(app)
      .get('/api/v1/payroll/payslips/55555555-5555-4555-8555-555555555555/pdf')
      .set('Authorization', 'Bearer emp-payslip-token');

    expect(res.status).toBe(403);
  });

  it('streams PDF payslip for authorized user and blocks re-modifying paid payroll', async () => {
    vi.spyOn(payrollRepository, 'findPayslipById').mockResolvedValue({
      id: '55555555-5555-4555-8555-555555555555',
      payslipNumber: 'PS-202611-EMP01',
      payrollRunId: 'run-1',
      payrollMonth: '2026-11',
      runStatus: 'paid',
      employeeId: 'emp-1',
      employeeCode: 'EMP01',
      employeeName: 'Arjun Nair',
      payableDays: 30,
      grossPay: '45000.00',
      statutoryDeductions: '3600.00',
      advanceDeduction: '2000.00',
      loanEmiDeduction: '1500.00',
      netPay: '37900.00',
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
