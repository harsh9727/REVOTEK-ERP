import type {
  CreateEmployeeLoanInput,
  CreateSalaryAdvanceInput,
  PayrollPolicy,
  RunMonthlyPayrollInput,
  UpsertAttendanceReviewInput,
  UpsertSalaryStructureInput,
} from '@revotek/shared';
import { ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { payrollRepository } from './payroll.repository.js';
import { renderPayslipPdf } from './payslip-pdf.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

function canViewAllPayroll(auth: AuthContext): boolean {
  return (
    auth.roles.some((r) => r.code === 'ceo_super_admin') ||
    auth.permissions.includes('payroll.read')
  );
}

export const payrollService = {
  getPolicy: () => payrollRepository.getPayrollPolicy(),
  async updatePolicy(input: PayrollPolicy, meta: ActorMeta) {
    const saved = await payrollRepository.updatePayrollPolicy(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'payroll.policy_update',
      entityType: 'system_setting',
      entityId: 'payroll_policy',
      afterData: saved,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return saved;
  },

  listStructures: () => payrollRepository.listSalaryStructures(),
  async upsertStructure(input: UpsertSalaryStructureInput, meta: ActorMeta) {
    const saved = await payrollRepository.upsertSalaryStructure(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'payroll.structure_upsert',
      entityType: 'salary_structure',
      entityId: saved?.id ?? null,
      afterData: saved,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return saved;
  },

  listAdvances: () => payrollRepository.listSalaryAdvances(),
  async createAdvance(input: CreateSalaryAdvanceInput, meta: ActorMeta) {
    const created = await payrollRepository.createSalaryAdvance(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'payroll.advance_create',
      entityType: 'salary_advance',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  listLoans: () => payrollRepository.listEmployeeLoans(),
  async createLoan(input: CreateEmployeeLoanInput, meta: ActorMeta) {
    const created = await payrollRepository.createEmployeeLoan(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'payroll.loan_create',
      entityType: 'employee_loan',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  getAttendancePreview: (payrollMonth: string) => payrollRepository.buildMonthPreview(payrollMonth),

  async upsertAttendanceReview(input: UpsertAttendanceReviewInput, meta: ActorMeta) {
    const saved = await payrollRepository.upsertAttendanceReview(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'payroll.attendance_review_approve',
      entityType: 'payroll_attendance_review',
      entityId: saved?.id ?? null,
      afterData: saved,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return saved;
  },

  async approveAllMonthAttendance(payrollMonth: string, meta: ActorMeta) {
    const result = await payrollRepository.approveAllMonthAttendance(payrollMonth, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'payroll.attendance_approve_all',
      entityType: 'payroll_attendance_review',
      entityId: payrollMonth,
      afterData: result,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return result;
  },

  listRuns: () => payrollRepository.listPayrollRuns(),
  async runMonthly(input: RunMonthlyPayrollInput, meta: ActorMeta) {
    const run = await payrollRepository.runMonthlyPayroll(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'payroll.run_create',
      entityType: 'payroll_run',
      entityId: run?.id ?? null,
      afterData: run,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return run;
  },

  async updateRunStatus(id: string, status: 'approved' | 'paid', meta: ActorMeta) {
    const updated = await payrollRepository.updatePayrollRunStatus(id, status, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `payroll.run_${status}`,
      entityType: 'payroll_run',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  listPayslips(auth: AuthContext) {
    return payrollRepository.listPayslips(canViewAllPayroll(auth) ? undefined : auth.user.id);
  },

  async generatePayslipPdf(itemId: string, auth: AuthContext) {
    const payslip = await payrollRepository.findPayslipById(itemId);
    if (!payslip) throw new NotFoundError('Payslip not found');
    if (!canViewAllPayroll(auth) && payslip.userId !== auth.user.id) {
      throw new ForbiddenError('You may only download your own payslip');
    }
    const buffer = await renderPayslipPdf(payslip);
    return { filename: `${payslip.payslipNumber}.pdf`, buffer };
  },
};
