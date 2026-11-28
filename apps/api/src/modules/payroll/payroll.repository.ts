import { and, desc, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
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
  holidays,
  leaveRequests,
  leaveTypes,
  payrollAttendanceReviews,
  payrollItems,
  payrollRuns,
  salaryAdvances,
  salaryStructures,
} from '../../db/schema/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { adminRepository } from '../admin/admin.repository.js';
import {
  aggregateEmployeeMonthAttendance,
  computeProratedSalaryFromAttendance,
  DEFAULT_PAYROLL_POLICY,
  getMonthDateRange,
  roundCurrency,
} from './payroll-attendance.js';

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

  async listSalaryStructures(): Promise<SalaryStructureItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: salaryStructures.id,
        employeeId: salaryStructures.employeeId,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
        basicPay: salaryStructures.basicPay,
        hra: salaryStructures.hra,
        allowances: salaryStructures.allowances,
        pfDeduction: salaryStructures.pfDeduction,
        esiDeduction: salaryStructures.esiDeduction,
        professionalTax: salaryStructures.professionalTax,
        effectiveFrom: salaryStructures.effectiveFrom,
        isActive: salaryStructures.isActive,
      })
      .from(salaryStructures)
      .innerJoin(employees, eq(salaryStructures.employeeId, employees.id))
      .orderBy(employees.employeeCode);

    return rows.map((r) => {
      const gross = Number(r.basicPay) + Number(r.hra) + Number(r.allowances);
      const ded = Number(r.pfDeduction) + Number(r.esiDeduction) + Number(r.professionalTax);
      return {
        id: r.id,
        employeeId: r.employeeId,
        employeeCode: r.employeeCode,
        employeeName: r.employeeName,
        basicPay: r.basicPay,
        hra: r.hra,
        allowances: r.allowances,
        pfDeduction: r.pfDeduction,
        esiDeduction: r.esiDeduction,
        professionalTax: r.professionalTax,
        netMonthlyEstimate: Math.max(0, roundCurrency(gross - ded)),
        effectiveFrom: r.effectiveFrom,
        isActive: r.isActive,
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

    if (existing) {
      const [updated] = await db
        .update(salaryStructures)
        .set({
          basicPay: input.basicPay.toFixed(2),
          hra: input.hra.toFixed(2),
          allowances: input.allowances.toFixed(2),
          pfDeduction: input.pfDeduction.toFixed(2),
          esiDeduction: input.esiDeduction.toFixed(2),
          professionalTax: input.professionalTax.toFixed(2),
          effectiveFrom: input.effectiveFrom,
          isActive: input.isActive,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(salaryStructures.id, existing.id))
        .returning();
      return updated;
    }

    const [created] = await db
      .insert(salaryStructures)
      .values({
        employeeId: input.employeeId,
        basicPay: input.basicPay.toFixed(2),
        hra: input.hra.toFixed(2),
        allowances: input.allowances.toFixed(2),
        pfDeduction: input.pfDeduction.toFixed(2),
        esiDeduction: input.esiDeduction.toFixed(2),
        professionalTax: input.professionalTax.toFixed(2),
        effectiveFrom: input.effectiveFrom,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async listSalaryAdvances(): Promise<SalaryAdvanceItem[]> {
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
        reason: salaryAdvances.reason,
        status: salaryAdvances.status,
      })
      .from(salaryAdvances)
      .innerJoin(employees, eq(salaryAdvances.employeeId, employees.id))
      .orderBy(desc(salaryAdvances.createdAt));
  },

  async createSalaryAdvance(input: CreateSalaryAdvanceInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [c] = await tx.select({ count: sql<number>`count(*)::int` }).from(salaryAdvances);
      const advanceNumber = `ADV-${String((c?.count ?? 0) + 1).padStart(4, '0')}`;
      const [created] = await tx
        .insert(salaryAdvances)
        .values({
          advanceNumber,
          employeeId: input.employeeId,
          advanceDate: input.advanceDate,
          amount: input.amount.toFixed(2),
          recoveredAmount: '0.00',
          reason: input.reason,
          status: 'approved',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async listEmployeeLoans(): Promise<EmployeeLoanItem[]> {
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
      .orderBy(desc(employeeLoans.createdAt));
  },

  async createEmployeeLoan(input: CreateEmployeeLoanInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      if (input.monthlyEmi > input.principalAmount) {
        throw new BadRequestError('Monthly EMI cannot exceed loan principal');
      }
      const [c] = await tx.select({ count: sql<number>`count(*)::int` }).from(employeeLoans);
      const loanNumber = `LOAN-${String((c?.count ?? 0) + 1).padStart(4, '0')}`;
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
      })
      .from(salaryStructures)
      .innerJoin(employees, eq(salaryStructures.employeeId, employees.id))
      .where(and(eq(salaryStructures.isActive, true), isNull(employees.deletedAt)))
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
      ({ structure, employeeCode, employeeName }) => {
        const empRecords = attRows.filter((a) => a.employeeId === structure.employeeId);
        const empLeaves = leaveRows.filter((l) => l.employeeId === structure.employeeId);

        const computed = aggregateEmployeeMonthAttendance({
          payrollMonth,
          policy,
          records: empRecords,
          approvedLeaves: empLeaves,
          holidays: holidayRows,
        });

        const review = reviewByEmp.get(structure.employeeId);
        const breakdown = review
          ? {
              calendarDays,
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
        const statutory = roundCurrency(
          Number(structure.pfDeduction) +
            Number(structure.esiDeduction) +
            Number(structure.professionalTax),
        );

        const { payableDays, attendanceDeduction, earnedGrossPay } =
          computeProratedSalaryFromAttendance({
            breakdown,
            baseGrossPay,
            policy,
          });

        const advPending = advRows
          .filter((a) => a.employeeId === structure.employeeId)
          .reduce((acc, a) => acc + Math.max(0, Number(a.amount) - Number(a.recoveredAmount)), 0);
        const emiDue = loanRows
          .filter((l) => l.employeeId === structure.employeeId)
          .reduce(
            (acc, l) => acc + Math.min(Number(l.monthlyEmi), Number(l.remainingBalance)),
            0,
          );

        const afterStatutory = Math.max(0, earnedGrossPay - statutory);
        const advanceDed = roundCurrency(Math.min(advPending, afterStatutory));
        const loanDed = roundCurrency(Math.min(emiDue, Math.max(0, afterStatutory - advanceDed)));
        const estimatedNetPay = roundCurrency(
          Math.max(0, earnedGrossPay - statutory - advanceDed - loanDed),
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
          earnedGrossPay,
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
      .select({ id: payrollRuns.id })
      .from(payrollRuns)
      .where(eq(payrollRuns.payrollMonth, input.payrollMonth))
      .limit(1);
    if (existingRun) {
      throw new ConflictError(`Payroll for ${input.payrollMonth} is already processed and locked`);
    }

    const [existing] = await db
      .select({ id: payrollAttendanceReviews.id })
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
    if (preview.alreadyProcessed) {
      throw new ConflictError(`Payroll for ${payrollMonth} is already processed`);
    }

    const pendingItems = preview.items.filter((item) => item.approvalStatus !== 'approved');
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

  async runMonthlyPayroll(input: RunMonthlyPayrollInput, actorUserId: string) {
    const preview = await this.buildMonthPreview(input.payrollMonth);
    if (preview.alreadyProcessed) {
      throw new ConflictError(`Payroll run for month ${input.payrollMonth} already exists`);
    }
    if (preview.items.length === 0) {
      throw new BadRequestError('Configure active employee salary structures before running payroll');
    }
    if (
      preview.policy.requireApprovedAttendance &&
      preview.items.some((item) => item.approvalStatus !== 'approved')
    ) {
      throw new BadRequestError(
        'Review and approve monthly attendance adjustments before processing payroll',
      );
    }

    const db = getDb();
    return db.transaction(async (tx) => {
      const [dup] = await tx
        .select({ id: payrollRuns.id })
        .from(payrollRuns)
        .where(eq(payrollRuns.payrollMonth, input.payrollMonth))
        .limit(1);
      if (dup) {
        throw new ConflictError(`Payroll run for month ${input.payrollMonth} already exists`);
      }

      const activeStructs = await tx
        .select({
          structure: salaryStructures,
          employeeCode: employees.employeeCode,
        })
        .from(salaryStructures)
        .innerJoin(employees, eq(salaryStructures.employeeId, employees.id))
        .where(and(eq(salaryStructures.isActive, true), isNull(employees.deletedAt)));

      const structByEmp = new Map(activeStructs.map((s) => [s.structure.employeeId, s]));
      const existingEmpItems = await tx
        .select({ employeeId: payrollItems.employeeId })
        .from(payrollItems)
        .where(eq(payrollItems.payrollMonth, input.payrollMonth));
      const existingSet = new Set(existingEmpItems.map((e) => e.employeeId));

      const pendingAdvances = await tx
        .select()
        .from(salaryAdvances)
        .where(eq(salaryAdvances.status, 'approved'));
      const activeLoans = await tx
        .select()
        .from(employeeLoans)
        .where(eq(employeeLoans.status, 'active'));

      const runNumber = `PAY-${input.payrollMonth.replace('-', '')}`;
      let totalGross = 0;
      let totalDeductions = 0;
      let totalNet = 0;

      const computedItems = preview.items.map((attItem) => {
        if (existingSet.has(attItem.employeeId)) {
          throw new ConflictError(
            `Payroll for employee ${attItem.employeeCode} in ${input.payrollMonth} already exists`,
          );
        }
        const structWrap = structByEmp.get(attItem.employeeId);
        if (!structWrap) {
          throw new BadRequestError(`Salary structure missing for ${attItem.employeeCode}`);
        }
        const { structure, employeeCode } = structWrap;

        const baseGrossPay = attItem.baseGrossPay;
        const attendanceDeduction = attItem.attendanceDeduction;
        const earnedGross = attItem.earnedGrossPay;
        const statutory = roundCurrency(
          Number(structure.pfDeduction) +
            Number(structure.esiDeduction) +
            Number(structure.professionalTax),
        );

        const advPending = pendingAdvances
          .filter((a) => a.employeeId === structure.employeeId)
          .reduce((acc, a) => acc + Math.max(0, Number(a.amount) - Number(a.recoveredAmount)), 0);

        const emiDue = activeLoans
          .filter((l) => l.employeeId === structure.employeeId)
          .reduce(
            (acc, l) => acc + Math.min(Number(l.monthlyEmi), Number(l.remainingBalance)),
            0,
          );

        const afterStatutory = Math.max(0, earnedGross - statutory);
        const advanceDed = roundCurrency(Math.min(advPending, afterStatutory));
        const loanDed = roundCurrency(Math.min(emiDue, Math.max(0, afterStatutory - advanceDed)));
        const net = roundCurrency(Math.max(0, earnedGross - statutory - advanceDed - loanDed));

        totalGross += earnedGross;
        totalDeductions += roundCurrency(statutory + advanceDed + loanDed);
        totalNet += net;

        return {
          payrollMonth: input.payrollMonth,
          employeeId: structure.employeeId,
          salaryStructureId: structure.id,
          calendarDays: attItem.calendarDays,
          presentDays: attItem.presentDays.toFixed(1),
          absentDays: attItem.absentDays.toFixed(1),
          halfDays: attItem.halfDays.toFixed(1),
          paidLeaves: attItem.paidLeaves.toFixed(1),
          unpaidLeaves: attItem.unpaidLeaves.toFixed(1),
          weeklyOffs: attItem.weeklyOffs.toFixed(1),
          publicHolidays: attItem.publicHolidays.toFixed(1),
          payableDays: attItem.payableDays.toFixed(1),
          baseGrossPay: baseGrossPay.toFixed(2),
          attendanceDeduction: attendanceDeduction.toFixed(2),
          grossPay: earnedGross.toFixed(2),
          statutoryDeductions: statutory.toFixed(2),
          advanceDeduction: advanceDed.toFixed(2),
          loanEmiDeduction: loanDed.toFixed(2),
          netPay: net.toFixed(2),
          payslipNumber: `PS-${input.payrollMonth.replace('-', '')}-${employeeCode}`,
        };
      });

      const [run] = await tx
        .insert(payrollRuns)
        .values({
          runNumber,
          payrollMonth: input.payrollMonth,
          totalEmployees: computedItems.length,
          totalGross: roundCurrency(totalGross).toFixed(2),
          totalDeductions: roundCurrency(totalDeductions).toFixed(2),
          totalNetPay: roundCurrency(totalNet).toFixed(2),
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

  async updatePayrollRunStatus(id: string, nextStatus: 'approved' | 'paid', actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [run] = await tx.select().from(payrollRuns).where(eq(payrollRuns.id, id)).limit(1);
      if (!run) throw new NotFoundError('Payroll run not found');
      if (run.status === 'paid') {
        throw new ConflictError('Paid payroll run is immutable and cannot be modified');
      }
      if (run.status === nextStatus) return run;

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
                and(eq(salaryAdvances.employeeId, item.employeeId), eq(salaryAdvances.status, 'approved')),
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
                and(eq(employeeLoans.employeeId, item.employeeId), eq(employeeLoans.status, 'active')),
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

  async listPayslips(employeeUserIdFilter?: string): Promise<PayslipItem[]> {
    const db = getDb();
    const conds = employeeUserIdFilter ? [eq(employees.userId, employeeUserIdFilter)] : [];
    return db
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
        grossPay: payrollItems.grossPay,
        statutoryDeductions: payrollItems.statutoryDeductions,
        advanceDeduction: payrollItems.advanceDeduction,
        loanEmiDeduction: payrollItems.loanEmiDeduction,
        netPay: payrollItems.netPay,
      })
      .from(payrollItems)
      .innerJoin(payrollRuns, eq(payrollItems.payrollRunId, payrollRuns.id))
      .innerJoin(employees, eq(payrollItems.employeeId, employees.id))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(payrollRuns.payrollMonth), employees.employeeCode);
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
        grossPay: payrollItems.grossPay,
        statutoryDeductions: payrollItems.statutoryDeductions,
        advanceDeduction: payrollItems.advanceDeduction,
        loanEmiDeduction: payrollItems.loanEmiDeduction,
        netPay: payrollItems.netPay,
        userId: employees.userId,
      })
      .from(payrollItems)
      .innerJoin(payrollRuns, eq(payrollItems.payrollRunId, payrollRuns.id))
      .innerJoin(employees, eq(payrollItems.employeeId, employees.id))
      .where(eq(payrollItems.id, id))
      .limit(1);
    return row ?? null;
  },
};
