import type {
  CreateEmployeeLoanInput,
  CreateSalaryAdvanceInput,
  PayrollPolicy,
  RecalculatePayrollRunInput,
  RunMonthlyPayrollInput,
  UpsertAttendanceReviewInput,
  UpsertSalaryStructureInput,
} from '@revotek/shared';
import { ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { hrScopeRepository } from '../hr/hr.scope.js';
import { dispatchDomainEvent } from '../notifications/notification-dispatcher.service.js';
import { payrollRepository } from './payroll.repository.js';
import { renderPayslipPdf } from './payslip-pdf.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

function canReadAllPayslips(auth: AuthContext): boolean {
  const roleCodes = new Set(auth.roles.map((r) => r.code));
  return (
    roleCodes.has('ceo_super_admin') ||
    roleCodes.has('super_admin') ||
    roleCodes.has('system_admin') ||
    roleCodes.has('admin') ||
    roleCodes.has('finance_manager') ||
    roleCodes.has('accountant') ||
    roleCodes.has('accounts_manager') ||
    roleCodes.has('hr_manager') ||
    auth.permissions.includes('*') ||
    auth.permissions.includes('payroll.read') ||
    auth.permissions.includes('payroll.approve')
  );
}

export const payrollService = {
  getPolicy: () => payrollRepository.getPayrollPolicy(),

  async updatePolicy(input: PayrollPolicy, meta: ActorMeta) {
    const before = await payrollRepository.getPayrollPolicy();
    const updated = await payrollRepository.updatePayrollPolicy(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'payroll.policy_update',
      entityType: 'system_setting',
      beforeData: before,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  listStructures: () => payrollRepository.listSalaryStructures(),

  async getMySalaryStructure(auth: AuthContext) {
    const scope = await hrScopeRepository.findUserEmployeeScope(auth.user.id);
    if (!scope.ownEmployeeId) return null;
    const rows = await payrollRepository.listSalaryStructures(scope.ownEmployeeId);
    return rows[0] ?? null;
  },

  async upsertStructure(input: UpsertSalaryStructureInput, meta: ActorMeta) {
    const updated = await payrollRepository.upsertSalaryStructure(input, meta.actorUserId);
    if (!updated) throw new NotFoundError('Salary structure not found');
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'payroll.salary_structure_upsert',
      entityType: 'salary_structure',
      entityId: updated.id,
      afterData: {
        employeeId: updated.employeeId,
        basicPay: updated.basicPay,
        hra: updated.hra,
        allowances: updated.allowances,
        pfApplicable: updated.pfApplicable,
        esiApplicable: updated.esiApplicable,
        ptApplicable: updated.ptApplicable,
        isActive: updated.isActive,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  listAdvances: () => payrollRepository.listSalaryAdvances(),

  async listMyAdvances(auth: AuthContext) {
    const scope = await hrScopeRepository.findUserEmployeeScope(auth.user.id);
    if (!scope.ownEmployeeId) return [];
    return payrollRepository.listSalaryAdvances(scope.ownEmployeeId);
  },

  async createAdvance(input: CreateSalaryAdvanceInput, meta: ActorMeta) {
    const created = await payrollRepository.createSalaryAdvance(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'payroll.salary_advance_create',
      entityType: 'salary_advance',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  listLoans: () => payrollRepository.listEmployeeLoans(),

  async listMyLoans(auth: AuthContext) {
    const scope = await hrScopeRepository.findUserEmployeeScope(auth.user.id);
    if (!scope.ownEmployeeId) return [];
    return payrollRepository.listEmployeeLoans(scope.ownEmployeeId);
  },

  async createLoan(input: CreateEmployeeLoanInput, meta: ActorMeta) {
    const created = await payrollRepository.createEmployeeLoan(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'payroll.employee_loan_create',
      entityType: 'employee_loan',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  getAttendancePreview: (payrollMonth: string) =>
    payrollRepository.buildMonthPreview(payrollMonth),

  async upsertAttendanceReview(input: UpsertAttendanceReviewInput, meta: ActorMeta) {
    const review = await payrollRepository.upsertAttendanceReview(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'payroll.attendance_review_approve',
      entityType: 'payroll_attendance_review',
      entityId: review?.id ?? null,
      afterData: review,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return review;
  },

  async approveAllMonthAttendance(payrollMonth: string, meta: ActorMeta) {
    const res = await payrollRepository.approveAllMonthAttendance(payrollMonth, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'payroll.attendance_approve_all',
      entityType: 'payroll_attendance_review',
      afterData: { payrollMonth, approvedCount: res.approvedCount },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return res;
  },

  listRuns: () => payrollRepository.listPayrollRuns(),

  getRunDetails: (runId: string) => payrollRepository.getRunDetails(runId),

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

  async recalculateDraftRun(runId: string, input: RecalculatePayrollRunInput, meta: ActorMeta) {
    const updated = await payrollRepository.recalculateDraftRun(runId, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'payroll.run_recalculate',
      entityType: 'payroll_run',
      entityId: runId,
      afterData: { ...updated, reason: input.reason },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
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
    if (updated) {
      void dispatchDomainEvent({
        module: 'payroll',
        eventType: `payroll.${status}`,
        priority: 'normal',
        title: `Payroll Run ${status.toUpperCase()}: ${updated.runNumber}`,
        message: `Payroll run ${updated.runNumber} (${updated.payrollMonth}) is now ${status}.`,
        actionPath: '/payroll/monthly',
        relatedEntityType: 'payroll_run',
        relatedEntityId: id,
        requiredPermission: 'payroll.read',
        recipients: { roleCodes: ['hr_manager', 'finance_manager', 'accountant'] },
        createdByUserId: meta.actorUserId,
      }).catch(() => {});
    }
    return updated;
  },

  getStatutorySummary: (payrollMonth?: string) =>
    payrollRepository.getStatutorySummary(payrollMonth),

  listPayslips(auth: AuthContext) {
    const allAccess = canReadAllPayslips(auth);
    return payrollRepository.listPayslips(allAccess ? undefined : auth.user.id);
  },

  async generatePayslipPdf(id: string, auth: AuthContext) {
    const payslip = await payrollRepository.findPayslipById(id);
    if (!payslip) {
      throw new NotFoundError('Payslip not found');
    }
    const allAccess = canReadAllPayslips(auth);
    if (!allAccess && payslip.userId !== auth.user.id) {
      throw new ForbiddenError('You can only download your own payslips');
    }
    if (!allAccess && payslip.runStatus === 'draft') {
      throw new ForbiddenError('Draft payslips are not available for download before approval');
    }

    const buffer = await renderPayslipPdf(payslip);
    return {
      filename: `${payslip.payslipNumber}.pdf`,
      buffer,
    };
  },
};
