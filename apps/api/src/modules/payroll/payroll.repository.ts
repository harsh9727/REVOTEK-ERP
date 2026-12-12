import { and, desc, eq, gte, inArray, isNull, lte, ne, notInArray, or, sql } from 'drizzle-orm';
import type {
  AttendancePayrollPreviewItem,
  CreateEmployeeLoanInput,
  CreateSalaryAdvanceInput,
  EmployeeLoanItem,
  PayrollAttendancePreviewResponse,
  PayrollPolicy,
  PayrollRunItem,
  PayslipItem,
  RunMonthlyPayrollInput,
  SalaryAdvanceItem,
  SalaryStructureItem,
  UpsertAttendanceReviewInput,
  UpsertSalaryStructureInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  attendanceRecords,
  employeeLoans,
  employees,
  expenseCategories,
  expenses,
  holidays,
  leaveRequests,
  leaveTypes,
  payrollAttendanceReviews,
  payrollItems,
  payrollRuns,
  salaryAdvances,
  salaryStructures,
  shifts,
} from '../../db/schema/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { adminRepository } from '../admin/admin.repository.js';
import { maskBankAccount, maskStatutoryId } from '../hr/hr.scope.js';
import {
  aggregateEmployeeMonthAttendance,
  computeOvertimePay,
  computeProratedSalaryFromAttendance,
  computeStatutoryDeductions,
  DEFAULT_PAYROLL_POLICY,
  getEmployedWindow,
  getMonthDateRange,
  resolveEffectiveOvertimeMultiplier,
  reviewFitsEmployedDays,
  roundCurrency,
} from './payroll-attendance.js';

const LEFT_STATUSES: (typeof employees.$inferSelect)['status'][] = [
  'resigned',
  'terminated',
  'retired',
  'archived',
];

/** Staff to pay for a month: employed on at least one day of it. A leaver without an exit date is not paid. */
function payableInMonth(startDate: string, endDate: string) {
  return and(
    eq(salaryStructures.isActive, true),
    isNull(employees.deletedAt),
    lte(employees.joiningDate, endDate),
    or(
      gte(employees.exitDate, startDate),
      and(isNull(employees.exitDate), notInArray(employees.status, LEFT_STATUSES)),
    ),
  );
}

export const payrollRepository = {
  getPayrollPolicy(): Promise<PayrollPolicy> {
    return adminRepository.getSetting('payroll_policy', DEFAULT_PAYROLL_POLICY);
  },

  updatePayrollPolicy(input: PayrollPolicy, actorUserId: string): Promise<PayrollPolicy> {
    return adminRepository.upsertSetting(
      'payroll_policy',
      input,
      'Revotek attendance deduction & monthly payroll policy',
      actorUserId,
    );
  },

  async listSalaryStructures(employeeId?: string): Promise<SalaryStructureItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        s: salaryStructures,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
      })
      .from(salaryStructures)
      .innerJoin(employees, eq(salaryStructures.employeeId, employees.id))
      .where(employeeId ? eq(salaryStructures.employeeId, employeeId) : undefined)
      .orderBy(employees.employeeCode);

    return rows.map(({ s, employeeCode, employeeName }) => {
      const gross = Number(s.basicPay) + Number(s.hra) + Number(s.allowances);
      const ded =
        (s.pfApplicable ? Number(s.pfDeduction) : 0) +
        (s.esiApplicable ? Number(s.esiDeduction) : 0) +
        (s.ptApplicable ? Number(s.professionalTax) : 0);
      return {
        id: s.id,
        employeeId: s.employeeId,
        employeeCode,
        employeeName,
        basicPay: s.basicPay,
        hra: s.hra,
        allowances: s.allowances,
        pfDeduction: s.pfDeduction,
        esiDeduction: s.esiDeduction,
        professionalTax: s.professionalTax,
        bankName: s.bankName ?? null,
        bankAccountNumber: maskBankAccount(s.bankAccountNumber, false),
        ifscCode: s.ifscCode ?? null,
        uanNumber: maskStatutoryId(s.uanNumber, false),
        esicNumber: maskStatutoryId(s.esicNumber, false),
        pfApplicable: s.pfApplicable,
        esiApplicable: s.esiApplicable,
        ptApplicable: s.ptApplicable,
        netMonthlyEstimate: Math.max(0, roundCurrency(gross - ded)),
        effectiveFrom: s.effectiveFrom,
        isActive: s.isActive,
      };
    });
  },

  async upsertSalaryStructure(input: UpsertSalaryStructureInput, actorUserId: string) {
    const db = getDb();
    const [emp] = await db
      .select()
      .from(employees)
      .where(and(eq(employees.id, input.employeeId), isNull(employees.deletedAt)))
      .limit(1);
    if (!emp) throw new NotFoundError('Employee not found');

    const [existing] = await db
      .select()
      .from(salaryStructures)
      .where(eq(salaryStructures.employeeId, input.employeeId))
      .limit(1);

    const payload = {
      basicPay: input.basicPay.toFixed(2),
      hra: input.hra.toFixed(2),
      allowances: input.allowances.toFixed(2),
      pfDeduction: input.pfDeduction.toFixed(2),
      esiDeduction: input.esiDeduction.toFixed(2),
      professionalTax: input.professionalTax.toFixed(2),
      ...(input.bankName !== undefined ? { bankName: input.bankName.trim() || null } : {}),
      ...(input.bankAccountNumber !== undefined && !input.bankAccountNumber.includes('*')
        ? { bankAccountNumber: input.bankAccountNumber.trim() || null }
        : {}),
      ...(input.ifscCode !== undefined
        ? { ifscCode: input.ifscCode.trim().toUpperCase() || null }
        : {}),
      ...(input.uanNumber !== undefined && !input.uanNumber.includes('*')
        ? { uanNumber: input.uanNumber.trim() || null }
        : {}),
      ...(input.esicNumber !== undefined && !input.esicNumber.includes('*')
        ? { esicNumber: input.esicNumber.trim() || null }
        : {}),
      pfApplicable: input.pfApplicable,
      esiApplicable: input.esiApplicable,
      ptApplicable: input.ptApplicable,
      effectiveFrom: input.effectiveFrom,
      isActive: input.isActive,
      updatedBy: actorUserId,
      updatedAt: new Date(),
    };

    if (existing) {
      const [updated] = await db
        .update(salaryStructures)
        .set(payload)
        .where(eq(salaryStructures.id, existing.id))
        .returning();
      return updated;
    }

    const [created] = await db
      .insert(salaryStructures)
      .values({
        employeeId: input.employeeId,
        ...payload,
        bankName: input.bankName?.trim() || null,
        bankAccountNumber: input.bankAccountNumber?.trim() || null,
        ifscCode: input.ifscCode?.trim().toUpperCase() || null,
        uanNumber: input.uanNumber?.trim() || null,
        esicNumber: input.esicNumber?.trim() || null,
        createdBy: actorUserId,
      })
      .returning();
    return created;
  },

  async listSalaryAdvances(employeeId?: string): Promise<SalaryAdvanceItem[]> {
    const db = getDb();
    return db
      .select({
        id: salaryAdvances.id,
        advanceNumber: salaryAdvances.advanceNumber,
        employeeId: salaryAdvances.employeeId,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
        advanceDate: salaryAdvances.advanceDate,
        amount: salaryAdvances.amount,
        recoveredAmount: salaryAdvances.recoveredAmount,
        recoveryInstallmentAmount: salaryAdvances.recoveryInstallmentAmount,
        reason: salaryAdvances.reason,
        status: salaryAdvances.status,
      })
      .from(salaryAdvances)
      .innerJoin(employees, eq(salaryAdvances.employeeId, employees.id))
      .where(employeeId ? eq(salaryAdvances.employeeId, employeeId) : undefined)
      .orderBy(desc(salaryAdvances.createdAt));
  },

  async createSalaryAdvance(input: CreateSalaryAdvanceInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(72001)`);
      const maxRes = await tx.execute<{ max_num: number }>(sql`
        SELECT COALESCE(MAX(CASE WHEN advance_number ~ '^ADV-[0-9]+$'
          THEN CAST(SUBSTRING(advance_number FROM '([0-9]+)$') AS INTEGER) ELSE 0 END), 0) AS max_num
        FROM salary_advances
      `);
      const advanceNumber = `ADV-${String(Number(maxRes.rows[0]?.max_num ?? 0) + 1).padStart(4, '0')}`;
      const [created] = await tx
        .insert(salaryAdvances)
        .values({
          advanceNumber,
          employeeId: input.employeeId,
          advanceDate: input.advanceDate,
          amount: input.amount.toFixed(2),
          recoveredAmount: '0.00',
          recoveryInstallmentAmount: input.recoveryInstallmentAmount
            ? input.recoveryInstallmentAmount.toFixed(2)
            : null,
          reason: input.reason,
          status: 'approved',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async listEmployeeLoans(employeeId?: string): Promise<EmployeeLoanItem[]> {
    const db = getDb();
    return db
      .select({
        id: employeeLoans.id,
        loanNumber: employeeLoans.loanNumber,
        employeeId: employeeLoans.employeeId,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
        disbursedDate: employeeLoans.disbursedDate,
        principalAmount: employeeLoans.principalAmount,
        monthlyEmi: employeeLoans.monthlyEmi,
        remainingBalance: employeeLoans.remainingBalance,
        reason: employeeLoans.reason,
        status: employeeLoans.status,
      })
      .from(employeeLoans)
      .innerJoin(employees, eq(employeeLoans.employeeId, employees.id))
      .where(employeeId ? eq(employeeLoans.employeeId, employeeId) : undefined)
      .orderBy(desc(employeeLoans.createdAt));
  },

  async createEmployeeLoan(input: CreateEmployeeLoanInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      if (input.monthlyEmi > input.principalAmount) {
        throw new BadRequestError('Monthly EMI cannot exceed loan principal');
      }
      await tx.execute(sql`SELECT pg_advisory_xact_lock(72002)`);
      const maxRes = await tx.execute<{ max_num: number }>(sql`
        SELECT COALESCE(MAX(CASE WHEN loan_number ~ '^LOAN-[0-9]+$'
          THEN CAST(SUBSTRING(loan_number FROM '([0-9]+)$') AS INTEGER) ELSE 0 END), 0) AS max_num
        FROM employee_loans
      `);
      const loanNumber = `LOAN-${String(Number(maxRes.rows[0]?.max_num ?? 0) + 1).padStart(4, '0')}`;
      const [created] = await tx
        .insert(employeeLoans)
        .values({
          loanNumber,
          employeeId: input.employeeId,
          disbursedDate: input.disbursedDate,
          principalAmount: input.principalAmount.toFixed(2),
          monthlyEmi: input.monthlyEmi.toFixed(2),
          remainingBalance: input.principalAmount.toFixed(2),
          reason: input.reason,
          status: 'active',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async buildMonthPreview(payrollMonth: string): Promise<PayrollAttendancePreviewResponse> {
    const db = getDb();
    const policy = await this.getPayrollPolicy();
    const { startDate, endDate, calendarDays } = getMonthDateRange(payrollMonth);

    const activeStructs = await db
      .select({
        structure: salaryStructures,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
        joiningDate: employees.joiningDate,
        exitDate: employees.exitDate,
        shiftOvertimeEnabled: shifts.overtimeEnabled,
        shiftOvertimeMultiplier: shifts.overtimeRateMultiplier,
      })
      .from(salaryStructures)
      .innerJoin(employees, eq(salaryStructures.employeeId, employees.id))
      .leftJoin(shifts, eq(employees.assignedShiftId, shifts.id))
      .where(payableInMonth(startDate, endDate))
      .orderBy(employees.employeeCode);

    const [existingRun] = await db
      .select({ id: payrollRuns.id })
      .from(payrollRuns)
      .where(eq(payrollRuns.payrollMonth, payrollMonth))
      .limit(1);

    const empIds = activeStructs.map((s) => s.structure.employeeId);
    if (empIds.length === 0) {
      return {
        payrollMonth,
        calendarDays,
        policy,
        alreadyProcessed: Boolean(existingRun),
        items: [],
      };
    }

    const [attRows, holidayRows, leaveRows, reviewRows, existingItems, advRows, loanRows] =
      await Promise.all([
        db
          .select({
            employeeId: attendanceRecords.employeeId,
            attendanceDate: attendanceRecords.attendanceDate,
            status: attendanceRecords.status,
            overtimeMinutes: attendanceRecords.overtimeMinutes,
            overtimeApproved: attendanceRecords.overtimeApproved,
          })
          .from(attendanceRecords)
          .where(
            and(
              inArray(attendanceRecords.employeeId, empIds),
              gte(attendanceRecords.attendanceDate, startDate),
              lte(attendanceRecords.attendanceDate, endDate),
            ),
          ),
        db
          .select({ holidayDate: holidays.holidayDate, isOptional: holidays.isOptional })
          .from(holidays)
          .where(and(gte(holidays.holidayDate, startDate), lte(holidays.holidayDate, endDate))),
        db
          .select({
            employeeId: leaveRequests.employeeId,
            startDate: leaveRequests.startDate,
            endDate: leaveRequests.endDate,
            isPaid: leaveTypes.isPaid,
          })
          .from(leaveRequests)
          .innerJoin(leaveTypes, eq(leaveRequests.leaveTypeId, leaveTypes.id))
          .where(
            and(
              inArray(leaveRequests.employeeId, empIds),
              eq(leaveRequests.status, 'approved'),
              lte(leaveRequests.startDate, endDate),
              gte(leaveRequests.endDate, startDate),
            ),
          ),
        db
          .select()
          .from(payrollAttendanceReviews)
          .where(eq(payrollAttendanceReviews.payrollMonth, payrollMonth)),
        db
          .select({ employeeId: payrollItems.employeeId })
          .from(payrollItems)
          .where(eq(payrollItems.payrollMonth, payrollMonth)),
        db.select().from(salaryAdvances).where(eq(salaryAdvances.status, 'approved')),
        db.select().from(employeeLoans).where(eq(employeeLoans.status, 'active')),
      ]);

    const reviewByEmp = new Map(reviewRows.map((r) => [r.employeeId, r]));
    const processedEmpSet = new Set(existingItems.map((i) => i.employeeId));

    const items: AttendancePayrollPreviewItem[] = activeStructs.map(
      ({
        structure,
        employeeCode,
        employeeName,
        joiningDate,
        exitDate,
        shiftOvertimeEnabled,
        shiftOvertimeMultiplier,
      }) => {
        const empRecords = attRows.filter((a) => a.employeeId === structure.employeeId);
        const empLeaves = leaveRows.filter((l) => l.employeeId === structure.employeeId);

        const computed = aggregateEmployeeMonthAttendance({
          payrollMonth,
          policy,
          records: empRecords,
          approvedLeaves: empLeaves,
          holidays: holidayRows,
          joiningDate,
          exitDate,
        });

        const storedReview = reviewByEmp.get(structure.employeeId);
        const review =
          storedReview && reviewFitsEmployedDays(storedReview, computed.employedDays ?? 0, calendarDays)
            ? storedReview
            : undefined;
        const breakdown = review
          ? {
              calendarDays,
              employedDays: computed.employedDays,
              presentDays: Number(review.presentDays),
              absentDays: Number(review.absentDays),
              halfDays: Number(review.halfDays),
              paidLeaves: Number(review.paidLeaves),
              unpaidLeaves: Number(review.unpaidLeaves),
              weeklyOffs: Number(review.weeklyOffs),
              publicHolidays: Number(review.publicHolidays),
              lateDays: computed.lateDays,
              approvedOvertimeMinutes: computed.approvedOvertimeMinutes,
            }
          : computed;

        const baseGrossPay = roundCurrency(
          Number(structure.basicPay) + Number(structure.hra) + Number(structure.allowances),
        );

        const { payableDays, attendanceDeduction, earnedGrossPay } =
          computeProratedSalaryFromAttendance({
            breakdown,
            baseGrossPay,
            policy,
          });

        const basisDays = policy.prorationBasis === 'fixed_30' ? 30 : calendarDays;
        const overtimeMultiplier = resolveEffectiveOvertimeMultiplier({
          shiftMultiplier: shiftOvertimeMultiplier,
          shiftOvertimeEnabled,
          policyDefaultMultiplier: policy.defaultOvertimeRateMultiplier,
        });
        const overtimePay = computeOvertimePay({
          baseGrossPay,
          basisDays,
          overtimeMinutes: computed.approvedOvertimeMinutes ?? 0,
          multiplier: overtimeMultiplier,
        });
        const totalEarnedGross = roundCurrency(earnedGrossPay + overtimePay);

        const stat = computeStatutoryDeductions({
          basicPay: Number(structure.basicPay),
          earnedGrossPay: totalEarnedGross,
          pfDeduction: Number(structure.pfDeduction),
          esiDeduction: Number(structure.esiDeduction),
          professionalTax: Number(structure.professionalTax),
          pfApplicable: structure.pfApplicable,
          esiApplicable: structure.esiApplicable,
          ptApplicable: structure.ptApplicable,
          policy,
        });

        const advPending = advRows
          .filter((a) => a.employeeId === structure.employeeId)
          .reduce((acc, a) => {
            const open = Math.max(0, Number(a.amount) - Number(a.recoveredAmount));
            if (policy.allowInstallmentAdvanceRecovery && a.recoveryInstallmentAmount) {
              return acc + Math.min(open, Number(a.recoveryInstallmentAmount));
            }
            return acc + open;
          }, 0);

        const emiDue = loanRows
          .filter((l) => l.employeeId === structure.employeeId)
          .reduce(
            (acc, l) => acc + Math.min(Number(l.monthlyEmi), Number(l.remainingBalance)),
            0,
          );

        const afterStatutory = Math.max(0, totalEarnedGross - stat.total);
        const advanceDed = roundCurrency(Math.min(advPending, afterStatutory));
        const loanDed = roundCurrency(Math.min(emiDue, Math.max(0, afterStatutory - advanceDed)));
        const estimatedNetPay = roundCurrency(
          Math.max(0, totalEarnedGross - stat.total - advanceDed - loanDed),
        );

        return {
          employeeId: structure.employeeId,
          employeeCode,
          employeeName,
          payrollMonth,
          calendarDays,
          presentDays: breakdown.presentDays,
          absentDays: breakdown.absentDays,
          halfDays: breakdown.halfDays,
          paidLeaves: breakdown.paidLeaves,
          unpaidLeaves: breakdown.unpaidLeaves,
          weeklyOffs: breakdown.weeklyOffs,
          publicHolidays: breakdown.publicHolidays,
          payableDays,
          baseGrossPay,
          attendanceDeduction,
          earnedGrossPay: totalEarnedGross,
          estimatedNetPay,
          approvalStatus: review?.status === 'approved' ? 'approved' : 'pending',
          adjustmentReason: review?.adjustmentReason ?? null,
          alreadyProcessed: Boolean(existingRun) || processedEmpSet.has(structure.employeeId),
        };
      },
    );

    return {
      payrollMonth,
      calendarDays,
      policy,
      alreadyProcessed: Boolean(existingRun),
      items,
    };
  },

  async upsertAttendanceReview(input: UpsertAttendanceReviewInput, actorUserId: string) {
    const db = getDb();
    const [existingRun] = await db
      .select({ status: payrollRuns.status })
      .from(payrollRuns)
      .where(eq(payrollRuns.payrollMonth, input.payrollMonth))
      .limit(1);
    if (existingRun && existingRun.status === 'paid') {
      throw new ConflictError(`Payroll for ${input.payrollMonth} is paid and attendance cannot be edited`);
    }

    const [employee] = await db
      .select({ joiningDate: employees.joiningDate, exitDate: employees.exitDate })
      .from(employees)
      .where(eq(employees.id, input.employeeId))
      .limit(1);
    if (!employee) throw new NotFoundError('Employee not found.');
    const employedDays =
      getEmployedWindow(input.payrollMonth, employee.joiningDate, employee.exitDate)?.employedDays ?? 0;
    const { calendarDays } = getMonthDateRange(input.payrollMonth);
    if (!reviewFitsEmployedDays(input, employedDays, calendarDays)) {
      throw new BadRequestError(
        `This employee was employed for ${employedDays} day(s) in ${input.payrollMonth}. The reviewed days cannot add up to more.`,
      );
    }

    const [existing] = await db
      .select()
      .from(payrollAttendanceReviews)
      .where(
        and(
          eq(payrollAttendanceReviews.payrollMonth, input.payrollMonth),
          eq(payrollAttendanceReviews.employeeId, input.employeeId),
        ),
      )
      .limit(1);

    if (existing) {
      const [updated] = await db
        .update(payrollAttendanceReviews)
        .set({
          presentDays: input.presentDays.toFixed(1),
          absentDays: input.absentDays.toFixed(1),
          halfDays: input.halfDays.toFixed(1),
          paidLeaves: input.paidLeaves.toFixed(1),
          unpaidLeaves: input.unpaidLeaves.toFixed(1),
          weeklyOffs: input.weeklyOffs.toFixed(1),
          publicHolidays: input.publicHolidays.toFixed(1),
          adjustmentReason: input.adjustmentReason,
          status: 'approved',
          approvedBy: actorUserId,
          approvedAt: new Date(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(payrollAttendanceReviews.id, existing.id))
        .returning();
      return updated;
    }

    const [created] = await db
      .insert(payrollAttendanceReviews)
      .values({
        payrollMonth: input.payrollMonth,
        employeeId: input.employeeId,
        presentDays: input.presentDays.toFixed(1),
        absentDays: input.absentDays.toFixed(1),
        halfDays: input.halfDays.toFixed(1),
        paidLeaves: input.paidLeaves.toFixed(1),
        unpaidLeaves: input.unpaidLeaves.toFixed(1),
        weeklyOffs: input.weeklyOffs.toFixed(1),
        publicHolidays: input.publicHolidays.toFixed(1),
        adjustmentReason: input.adjustmentReason,
        status: 'approved',
        approvedBy: actorUserId,
        approvedAt: new Date(),
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async approveAllMonthAttendance(payrollMonth: string, actorUserId: string) {
    const preview = await this.buildMonthPreview(payrollMonth);
    const pendingItems = preview.items.filter((i) => i.approvalStatus !== 'approved');
    for (const item of pendingItems) {
      await this.upsertAttendanceReview(
        {
          payrollMonth,
          employeeId: item.employeeId,
          presentDays: item.presentDays,
          absentDays: item.absentDays,
          halfDays: item.halfDays,
          paidLeaves: item.paidLeaves,
          unpaidLeaves: item.unpaidLeaves,
          weeklyOffs: item.weeklyOffs,
          publicHolidays: item.publicHolidays,
          adjustmentReason: 'Approved monthly attendance register for payroll processing',
        },
        actorUserId,
      );
    }
    return { approvedCount: pendingItems.length };
  },

  async listPayrollRuns(): Promise<PayrollRunItem[]> {
    const db = getDb();
    const rows = await db.select().from(payrollRuns).orderBy(desc(payrollRuns.payrollMonth));
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },

  async getRunDetails(runId: string): Promise<{ run: PayrollRunItem; items: PayslipItem[] }> {
    const db = getDb();
    const [run] = await db.select().from(payrollRuns).where(eq(payrollRuns.id, runId)).limit(1);
    if (!run) throw new NotFoundError('Payroll run not found.');

    const rows = await db
      .select({
        item: payrollItems,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
      })
      .from(payrollItems)
      .innerJoin(employees, eq(payrollItems.employeeId, employees.id))
      .where(eq(payrollItems.payrollRunId, runId))
      .orderBy(employees.employeeCode);

    return {
      run: { ...run, createdAt: run.createdAt.toISOString() },
      items: rows.map((r) => ({
        id: r.item.id,
        payslipNumber: r.item.payslipNumber,
        payrollRunId: r.item.payrollRunId,
        payrollMonth: r.item.payrollMonth,
        runStatus: run.status,
        employeeId: r.item.employeeId,
        employeeCode: r.employeeCode,
        employeeName: r.employeeName,
        calendarDays: r.item.calendarDays,
        presentDays: r.item.presentDays,
        absentDays: r.item.absentDays,
        halfDays: r.item.halfDays,
        paidLeaves: r.item.paidLeaves,
        unpaidLeaves: r.item.unpaidLeaves,
        weeklyOffs: r.item.weeklyOffs,
        publicHolidays: r.item.publicHolidays,
        payableDays: r.item.payableDays,
        baseGrossPay: r.item.baseGrossPay,
        attendanceDeduction: r.item.attendanceDeduction,
        overtimeMinutes: r.item.overtimeMinutes,
        overtimePay: r.item.overtimePay,
        grossPay: r.item.grossPay,
        statutoryDeductions: r.item.statutoryDeductions,
        tdsDeduction: r.item.tdsDeduction,
        advanceDeduction: r.item.advanceDeduction,
        loanEmiDeduction: r.item.loanEmiDeduction,
        netPay: r.item.netPay,
        calculationBreakdown: (r.item.calculationBreakdown as Record<string, unknown> | null) ?? null,
      })),
    };
  },

  async computeMonthPayrollItemsInTx(
    tx: Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0],
    payrollMonth: string,
    policy: PayrollPolicy,
  ) {
    const { startDate, endDate, calendarDays } = getMonthDateRange(payrollMonth);
    const activeStructs = await tx
      .select({
        structure: salaryStructures,
        employeeCode: employees.employeeCode,
        joiningDate: employees.joiningDate,
        exitDate: employees.exitDate,
        shiftOvertimeEnabled: shifts.overtimeEnabled,
        shiftOvertimeMultiplier: shifts.overtimeRateMultiplier,
      })
      .from(salaryStructures)
      .innerJoin(employees, eq(salaryStructures.employeeId, employees.id))
      .leftJoin(shifts, eq(employees.assignedShiftId, shifts.id))
      .where(payableInMonth(startDate, endDate));

    if (activeStructs.length === 0) {
      throw new BadRequestError('Configure active employee salary structures before running payroll');
    }

    const empIds = activeStructs.map((s) => s.structure.employeeId);
    const [attRows, holidayRows, leaveRows, reviewRows, pendingAdvances, activeLoans] =
      await Promise.all([
        tx
          .select({
            employeeId: attendanceRecords.employeeId,
            attendanceDate: attendanceRecords.attendanceDate,
            status: attendanceRecords.status,
            overtimeMinutes: attendanceRecords.overtimeMinutes,
            overtimeApproved: attendanceRecords.overtimeApproved,
          })
          .from(attendanceRecords)
          .where(
            and(
              inArray(attendanceRecords.employeeId, empIds),
              gte(attendanceRecords.attendanceDate, startDate),
              lte(attendanceRecords.attendanceDate, endDate),
            ),
          ),
        tx
          .select({ holidayDate: holidays.holidayDate, isOptional: holidays.isOptional })
          .from(holidays)
          .where(and(gte(holidays.holidayDate, startDate), lte(holidays.holidayDate, endDate))),
        tx
          .select({
            employeeId: leaveRequests.employeeId,
            startDate: leaveRequests.startDate,
            endDate: leaveRequests.endDate,
            isPaid: leaveTypes.isPaid,
          })
          .from(leaveRequests)
          .innerJoin(leaveTypes, eq(leaveRequests.leaveTypeId, leaveTypes.id))
          .where(
            and(
              inArray(leaveRequests.employeeId, empIds),
              eq(leaveRequests.status, 'approved'),
              lte(leaveRequests.startDate, endDate),
              gte(leaveRequests.endDate, startDate),
            ),
          ),
        tx
          .select()
          .from(payrollAttendanceReviews)
          .where(eq(payrollAttendanceReviews.payrollMonth, payrollMonth)),
        tx.select().from(salaryAdvances).where(eq(salaryAdvances.status, 'approved')),
        tx.select().from(employeeLoans).where(eq(employeeLoans.status, 'active')),
      ]);

    const reviewByEmp = new Map(reviewRows.map((r) => [r.employeeId, r]));

    if (
      policy.requireApprovedAttendance &&
      activeStructs.some((s) => {
        const review = reviewByEmp.get(s.structure.employeeId);
        const employedDays =
          getEmployedWindow(payrollMonth, s.joiningDate, s.exitDate)?.employedDays ?? 0;
        return (
          review?.status !== 'approved' || !reviewFitsEmployedDays(review, employedDays, calendarDays)
        );
      })
    ) {
      throw new BadRequestError(
        'Review and approve monthly attendance adjustments before processing payroll',
      );
    }

    let totalGross = 0;
    let totalDeductions = 0;
    let totalNet = 0;

    const computedItems = activeStructs.map(
      ({
        structure,
        employeeCode,
        joiningDate,
        exitDate,
        shiftOvertimeEnabled,
        shiftOvertimeMultiplier,
      }) => {
        const empRecords = attRows.filter((a) => a.employeeId === structure.employeeId);
        const empLeaves = leaveRows.filter((l) => l.employeeId === structure.employeeId);
        const computed = aggregateEmployeeMonthAttendance({
          payrollMonth,
          policy,
          records: empRecords,
          approvedLeaves: empLeaves,
          holidays: holidayRows,
          joiningDate,
          exitDate,
        });

        const storedReview = reviewByEmp.get(structure.employeeId);
        const review =
          storedReview && reviewFitsEmployedDays(storedReview, computed.employedDays ?? 0, calendarDays)
            ? storedReview
            : undefined;
        const breakdown = review
          ? {
              calendarDays,
              employedDays: computed.employedDays,
              presentDays: Number(review.presentDays),
              absentDays: Number(review.absentDays),
              halfDays: Number(review.halfDays),
              paidLeaves: Number(review.paidLeaves),
              unpaidLeaves: Number(review.unpaidLeaves),
              weeklyOffs: Number(review.weeklyOffs),
              publicHolidays: Number(review.publicHolidays),
              lateDays: computed.lateDays,
            }
          : computed;

        const baseGrossPay = roundCurrency(
          Number(structure.basicPay) + Number(structure.hra) + Number(structure.allowances),
        );
        const { payableDays, attendanceDeduction, earnedGrossPay } =
          computeProratedSalaryFromAttendance({
            breakdown,
            baseGrossPay,
            policy,
          });

        const basisDays = policy.prorationBasis === 'fixed_30' ? 30 : calendarDays;
        const overtimeMinutes = computed.approvedOvertimeMinutes ?? 0;
        const overtimeMultiplier = resolveEffectiveOvertimeMultiplier({
          shiftMultiplier: shiftOvertimeMultiplier,
          shiftOvertimeEnabled,
          policyDefaultMultiplier: policy.defaultOvertimeRateMultiplier,
        });
        const overtimePay = computeOvertimePay({
          baseGrossPay,
          basisDays,
          overtimeMinutes,
          multiplier: overtimeMultiplier,
        });
      const totalEarnedGross = roundCurrency(earnedGrossPay + overtimePay);

      const stat = computeStatutoryDeductions({
        basicPay: Number(structure.basicPay),
        earnedGrossPay: totalEarnedGross,
        pfDeduction: Number(structure.pfDeduction),
        esiDeduction: Number(structure.esiDeduction),
        professionalTax: Number(structure.professionalTax),
        pfApplicable: structure.pfApplicable,
        esiApplicable: structure.esiApplicable,
        ptApplicable: structure.ptApplicable,
        policy,
      });

      const advPending = pendingAdvances
        .filter((a) => a.employeeId === structure.employeeId)
        .reduce((acc, a) => {
          const open = Math.max(0, Number(a.amount) - Number(a.recoveredAmount));
          if (policy.allowInstallmentAdvanceRecovery && a.recoveryInstallmentAmount) {
            return acc + Math.min(open, Number(a.recoveryInstallmentAmount));
          }
          return acc + open;
        }, 0);

      const emiDue = activeLoans
        .filter((l) => l.employeeId === structure.employeeId)
        .reduce(
          (acc, l) => acc + Math.min(Number(l.monthlyEmi), Number(l.remainingBalance)),
          0,
        );

      const afterStatutory = Math.max(0, totalEarnedGross - stat.total);
      const advanceDed = roundCurrency(Math.min(advPending, afterStatutory));
      const loanDed = roundCurrency(Math.min(emiDue, Math.max(0, afterStatutory - advanceDed)));
      const net = roundCurrency(Math.max(0, totalEarnedGross - stat.total - advanceDed - loanDed));

      totalGross += totalEarnedGross;
      totalDeductions += roundCurrency(stat.total + advanceDed + loanDed);
      totalNet += net;

      return {
        payrollMonth,
        employeeId: structure.employeeId,
        salaryStructureId: structure.id,
        calendarDays,
        presentDays: breakdown.presentDays.toFixed(1),
        absentDays: breakdown.absentDays.toFixed(1),
        halfDays: breakdown.halfDays.toFixed(1),
        paidLeaves: breakdown.paidLeaves.toFixed(1),
        unpaidLeaves: breakdown.unpaidLeaves.toFixed(1),
        weeklyOffs: breakdown.weeklyOffs.toFixed(1),
        publicHolidays: breakdown.publicHolidays.toFixed(1),
        payableDays: payableDays.toFixed(1),
        baseGrossPay: baseGrossPay.toFixed(2),
        attendanceDeduction: attendanceDeduction.toFixed(2),
        overtimeMinutes,
        overtimePay: overtimePay.toFixed(2),
        grossPay: totalEarnedGross.toFixed(2),
        statutoryDeductions: stat.total.toFixed(2),
        tdsDeduction: '0.00',
        advanceDeduction: advanceDed.toFixed(2),
        loanEmiDeduction: loanDed.toFixed(2),
        netPay: net.toFixed(2),
        calculationBreakdown: {
          basicPay: Number(structure.basicPay),
          hra: Number(structure.hra),
          allowances: Number(structure.allowances),
          pf: stat.pf,
          esi: stat.esi,
          pt: stat.pt,
          overtimeMinutes,
          overtimePay,
          prorationBasis: policy.prorationBasis,
          basisDays,
          employedDays: breakdown.employedDays,
          payableDays,
        },
        payslipNumber: `PS-${payrollMonth.replace('-', '')}-${employeeCode}`,
      };
    });

    return {
      computedItems,
      totalGross: roundCurrency(totalGross).toFixed(2),
      totalDeductions: roundCurrency(totalDeductions).toFixed(2),
      totalNetPay: roundCurrency(totalNet).toFixed(2),
    };
  },

  async runMonthlyPayroll(input: RunMonthlyPayrollInput, actorUserId: string) {
    const policy = await this.getPayrollPolicy();
    const db = getDb();
    return db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(72003)`);
      const [dup] = await tx
        .select({ id: payrollRuns.id })
        .from(payrollRuns)
        .where(eq(payrollRuns.payrollMonth, input.payrollMonth))
        .limit(1);
      if (dup) {
        throw new ConflictError(`Payroll run for month ${input.payrollMonth} already exists`);
      }

      const { computedItems, totalGross, totalDeductions, totalNetPay } =
        await this.computeMonthPayrollItemsInTx(tx, input.payrollMonth, policy);

      const runNumber = `PAY-${input.payrollMonth.replace('-', '')}`;
      const [run] = await tx
        .insert(payrollRuns)
        .values({
          runNumber,
          payrollMonth: input.payrollMonth,
          totalEmployees: computedItems.length,
          totalGross,
          totalDeductions,
          totalNetPay,
          status: 'draft',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      await tx.insert(payrollItems).values(
        computedItems.map((item) => ({
          ...item,
          payrollRunId: run!.id,
        })),
      );

      return run;
    });
  },

  async recalculateDraftRun(runId: string, actorUserId: string) {
    const policy = await this.getPayrollPolicy();
    const db = getDb();
    return db.transaction(async (tx) => {
      const [run] = await tx
        .select()
        .from(payrollRuns)
        .where(eq(payrollRuns.id, runId))
        .for('update');
      if (!run) throw new NotFoundError('Payroll run not found.');
      if (run.status !== 'draft') {
        throw new ConflictError('Only draft payroll runs can be recalculated.');
      }

      const { computedItems, totalGross, totalDeductions, totalNetPay } =
        await this.computeMonthPayrollItemsInTx(tx, run.payrollMonth, policy);

      await tx.delete(payrollItems).where(eq(payrollItems.payrollRunId, run.id));
      await tx.insert(payrollItems).values(
        computedItems.map((item) => ({
          ...item,
          payrollRunId: run.id,
        })),
      );

      const [updated] = await tx
        .update(payrollRuns)
        .set({
          totalEmployees: computedItems.length,
          totalGross,
          totalDeductions,
          totalNetPay,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(payrollRuns.id, run.id))
        .returning();

      return updated;
    });
  },

  async updatePayrollRunStatus(id: string, nextStatus: 'approved' | 'paid', actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [run] = await tx.select().from(payrollRuns).where(eq(payrollRuns.id, id)).for('update');
      if (!run) throw new NotFoundError('Payroll run not found');
      if (run.status === 'paid') {
        throw new ConflictError('Paid payroll run is immutable and cannot be modified');
      }
      if (run.status === nextStatus) return run;

      if (nextStatus === 'paid' && run.status === 'draft') {
        throw new ConflictError(
          'Payroll run must be approved before it can be marked paid (advances/loans must settle on approval).',
        );
      }

      if (nextStatus === 'approved' && run.status === 'draft') {
        const itemsRows = await tx
          .select()
          .from(payrollItems)
          .where(eq(payrollItems.payrollRunId, run.id));

        for (const item of itemsRows) {
          let advRem = Number(item.advanceDeduction);
          if (advRem > 0) {
            const advs = await tx
              .select()
              .from(salaryAdvances)
              .where(
                and(
                  eq(salaryAdvances.employeeId, item.employeeId),
                  eq(salaryAdvances.status, 'approved'),
                ),
              );
            for (const adv of advs) {
              if (advRem <= 0) break;
              const open = Number(adv.amount) - Number(adv.recoveredAmount);
              const take = Math.min(open, advRem);
              const nextRec = roundCurrency(Number(adv.recoveredAmount) + take);
              await tx
                .update(salaryAdvances)
                .set({
                  recoveredAmount: nextRec.toFixed(2),
                  status: nextRec >= Number(adv.amount) ? 'recovered' : 'approved',
                  updatedBy: actorUserId,
                  updatedAt: new Date(),
                })
                .where(eq(salaryAdvances.id, adv.id));
              advRem -= take;
            }
          }

          let loanRem = Number(item.loanEmiDeduction);
          if (loanRem > 0) {
            const loans = await tx
              .select()
              .from(employeeLoans)
              .where(
                and(
                  eq(employeeLoans.employeeId, item.employeeId),
                  eq(employeeLoans.status, 'active'),
                ),
              );
            for (const loan of loans) {
              if (loanRem <= 0) break;
              const take = Math.min(Number(loan.remainingBalance), loanRem);
              const nextBal = Math.max(0, roundCurrency(Number(loan.remainingBalance) - take));
              await tx
                .update(employeeLoans)
                .set({
                  remainingBalance: nextBal.toFixed(2),
                  status: nextBal <= 0 ? 'closed' : 'active',
                  updatedBy: actorUserId,
                  updatedAt: new Date(),
                })
                .where(eq(employeeLoans.id, loan.id));
              loanRem -= take;
            }
          }
        }
      }

      if (nextStatus === 'paid' && run.status === 'approved') {
        let [payCat] = await tx
          .select()
          .from(expenseCategories)
          .where(eq(expenseCategories.code, 'PAYROLL'))
          .limit(1);

        if (!payCat) {
          [payCat] = await tx
            .insert(expenseCategories)
            .values({
              code: 'PAYROLL',
              name: 'Payroll & Salaries',
              description: 'Employee monthly net salaries and statutory disbursements',
              isActive: true,
              createdBy: actorUserId,
              updatedBy: actorUserId,
            })
            .returning();
        }

        await tx.execute(sql`SELECT pg_advisory_xact_lock(72004)`);
        const maxExp = await tx.execute<{ max_num: number }>(sql`
          SELECT COALESCE(MAX(CASE WHEN expense_number ~ '^EXP-[0-9]+$'
            THEN CAST(SUBSTRING(expense_number FROM '([0-9]+)$') AS INTEGER) ELSE 0 END), 0) AS max_num
          FROM expenses
        `);
        const expenseNumber = `EXP-${String(Number(maxExp.rows[0]?.max_num ?? 0) + 1).padStart(4, '0')}`;

        await tx.insert(expenses).values({
          expenseNumber,
          categoryId: payCat!.id,
          expenseDate: new Date().toISOString().slice(0, 10),
          vendorName: `Revotek Employees (${run.payrollMonth})`,
          amount: run.totalNetPay,
          description: `Monthly payroll disbursement ${run.runNumber} (${run.totalEmployees} employees)`,
          status: 'approved',
          approvedBy: actorUserId,
          approvedAt: new Date(),
          createdBy: actorUserId,
          updatedBy: actorUserId,
        });
      }

      const [updated] = await tx
        .update(payrollRuns)
        .set({
          status: nextStatus,
          approvedBy: actorUserId,
          approvedAt: new Date(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(payrollRuns.id, id))
        .returning();
      return updated;
    });
  },

  async getStatutorySummary(payrollMonth?: string) {
    const db = getDb();
    const runs = await db
      .select()
      .from(payrollRuns)
      .where(payrollMonth ? eq(payrollRuns.payrollMonth, payrollMonth) : undefined)
      .orderBy(desc(payrollRuns.payrollMonth));

    const items = await db
      .select({
        payrollMonth: payrollItems.payrollMonth,
        overtimePay: payrollItems.overtimePay,
        statutoryDeductions: payrollItems.statutoryDeductions,
        tdsDeduction: payrollItems.tdsDeduction,
        advanceDeduction: payrollItems.advanceDeduction,
        loanEmiDeduction: payrollItems.loanEmiDeduction,
        grossPay: payrollItems.grossPay,
        netPay: payrollItems.netPay,
        calculationBreakdown: payrollItems.calculationBreakdown,
      })
      .from(payrollItems)
      .where(payrollMonth ? eq(payrollItems.payrollMonth, payrollMonth) : undefined);

    const byMonth = new Map<
      string,
      {
        payrollMonth: string;
        employees: number;
        totalGross: number;
        totalOvertimePay: number;
        totalPf: number;
        totalEsi: number;
        totalPt: number;
        totalTds: number;
        totalAdvanceRecovery: number;
        totalLoanRecovery: number;
        totalNetPay: number;
      }
    >();

    for (const item of items) {
      const entry = byMonth.get(item.payrollMonth) ?? {
        payrollMonth: item.payrollMonth,
        employees: 0,
        totalGross: 0,
        totalOvertimePay: 0,
        totalPf: 0,
        totalEsi: 0,
        totalPt: 0,
        totalTds: 0,
        totalAdvanceRecovery: 0,
        totalLoanRecovery: 0,
        totalNetPay: 0,
      };
      const br = (item.calculationBreakdown as Record<string, unknown> | null) ?? {};
      entry.employees += 1;
      entry.totalGross = roundCurrency(entry.totalGross + Number(item.grossPay));
      entry.totalOvertimePay = roundCurrency(entry.totalOvertimePay + Number(item.overtimePay));
      entry.totalPf = roundCurrency(entry.totalPf + Number(br.pf ?? 0));
      entry.totalEsi = roundCurrency(entry.totalEsi + Number(br.esi ?? 0));
      entry.totalPt = roundCurrency(entry.totalPt + Number(br.pt ?? 0));
      entry.totalTds = roundCurrency(entry.totalTds + Number(item.tdsDeduction));
      entry.totalAdvanceRecovery = roundCurrency(
        entry.totalAdvanceRecovery + Number(item.advanceDeduction),
      );
      entry.totalLoanRecovery = roundCurrency(
        entry.totalLoanRecovery + Number(item.loanEmiDeduction),
      );
      entry.totalNetPay = roundCurrency(entry.totalNetPay + Number(item.netPay));
      byMonth.set(item.payrollMonth, entry);
    }

    return {
      runsCount: runs.length,
      months: Array.from(byMonth.values()).sort((a, b) =>
        b.payrollMonth.localeCompare(a.payrollMonth),
      ),
    };
  },

  async listPayslips(employeeUserIdFilter?: string): Promise<PayslipItem[]> {
    const db = getDb();
    const conds = employeeUserIdFilter
      ? [eq(employees.userId, employeeUserIdFilter), ne(payrollRuns.status, 'draft')]
      : [];

    const rows = await db
      .select({
        id: payrollItems.id,
        payslipNumber: payrollItems.payslipNumber,
        payrollRunId: payrollItems.payrollRunId,
        payrollMonth: payrollRuns.payrollMonth,
        runStatus: payrollRuns.status,
        employeeId: payrollItems.employeeId,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
        calendarDays: payrollItems.calendarDays,
        presentDays: payrollItems.presentDays,
        absentDays: payrollItems.absentDays,
        halfDays: payrollItems.halfDays,
        paidLeaves: payrollItems.paidLeaves,
        unpaidLeaves: payrollItems.unpaidLeaves,
        weeklyOffs: payrollItems.weeklyOffs,
        publicHolidays: payrollItems.publicHolidays,
        payableDays: payrollItems.payableDays,
        baseGrossPay: payrollItems.baseGrossPay,
        attendanceDeduction: payrollItems.attendanceDeduction,
        overtimeMinutes: payrollItems.overtimeMinutes,
        overtimePay: payrollItems.overtimePay,
        grossPay: payrollItems.grossPay,
        statutoryDeductions: payrollItems.statutoryDeductions,
        tdsDeduction: payrollItems.tdsDeduction,
        advanceDeduction: payrollItems.advanceDeduction,
        loanEmiDeduction: payrollItems.loanEmiDeduction,
        netPay: payrollItems.netPay,
        calculationBreakdown: payrollItems.calculationBreakdown,
      })
      .from(payrollItems)
      .innerJoin(payrollRuns, eq(payrollItems.payrollRunId, payrollRuns.id))
      .innerJoin(employees, eq(payrollItems.employeeId, employees.id))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(payrollRuns.payrollMonth), employees.employeeCode);

    return rows.map((r) => ({
      ...r,
      calculationBreakdown: (r.calculationBreakdown as Record<string, unknown> | null) ?? null,
    }));
  },

  async findPayslipById(id: string): Promise<(PayslipItem & { userId: string | null }) | null> {
    const db = getDb();
    const [row] = await db
      .select({
        id: payrollItems.id,
        payslipNumber: payrollItems.payslipNumber,
        payrollRunId: payrollItems.payrollRunId,
        payrollMonth: payrollRuns.payrollMonth,
        runStatus: payrollRuns.status,
        employeeId: payrollItems.employeeId,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
        calendarDays: payrollItems.calendarDays,
        presentDays: payrollItems.presentDays,
        absentDays: payrollItems.absentDays,
        halfDays: payrollItems.halfDays,
        paidLeaves: payrollItems.paidLeaves,
        unpaidLeaves: payrollItems.unpaidLeaves,
        weeklyOffs: payrollItems.weeklyOffs,
        publicHolidays: payrollItems.publicHolidays,
        payableDays: payrollItems.payableDays,
        baseGrossPay: payrollItems.baseGrossPay,
        attendanceDeduction: payrollItems.attendanceDeduction,
        overtimeMinutes: payrollItems.overtimeMinutes,
        overtimePay: payrollItems.overtimePay,
        grossPay: payrollItems.grossPay,
        statutoryDeductions: payrollItems.statutoryDeductions,
        tdsDeduction: payrollItems.tdsDeduction,
        advanceDeduction: payrollItems.advanceDeduction,
        loanEmiDeduction: payrollItems.loanEmiDeduction,
        netPay: payrollItems.netPay,
        calculationBreakdown: payrollItems.calculationBreakdown,
        userId: employees.userId,
      })
      .from(payrollItems)
      .innerJoin(payrollRuns, eq(payrollItems.payrollRunId, payrollRuns.id))
      .innerJoin(employees, eq(payrollItems.employeeId, employees.id))
      .where(eq(payrollItems.id, id))
      .limit(1);

    if (!row) return null;
    return {
      ...row,
      calculationBreakdown: (row.calculationBreakdown as Record<string, unknown> | null) ?? null,
    };
  },
};
