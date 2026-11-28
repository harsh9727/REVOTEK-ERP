import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type {
  CreateEmployeeLoanInput,
  CreateSalaryAdvanceInput,
  EmployeeLoanItem,
  PayrollRunItem,
  PayslipItem,
  RunMonthlyPayrollInput,
  SalaryAdvanceItem,
  SalaryStructureItem,
  UpsertSalaryStructureInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  employeeLoans,
  employees,
  payrollItems,
  payrollRuns,
  salaryAdvances,
  salaryStructures,
} from '../../db/schema/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export const payrollRepository = {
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
        netMonthlyEstimate: Math.max(0, round2(gross - ded)),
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
    const rows = await db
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

    return rows.map((r) => ({
      id: r.id,
      advanceNumber: r.advanceNumber,
      employeeId: r.employeeId,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      advanceDate: r.advanceDate,
      amount: r.amount,
      recoveredAmount: r.recoveredAmount,
      reason: r.reason,
      status: r.status,
    }));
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
    const rows = await db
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

    return rows.map((r) => ({
      id: r.id,
      loanNumber: r.loanNumber,
      employeeId: r.employeeId,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      disbursedDate: r.disbursedDate,
      principalAmount: r.principalAmount,
      monthlyEmi: r.monthlyEmi,
      remainingBalance: r.remainingBalance,
      reason: r.reason,
      status: r.status,
    }));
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

  async listPayrollRuns(): Promise<PayrollRunItem[]> {
    const db = getDb();
    const rows = await db.select().from(payrollRuns).orderBy(desc(payrollRuns.payrollMonth));
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },

  async runMonthlyPayroll(input: RunMonthlyPayrollInput, actorUserId: string) {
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

      if (activeStructs.length === 0) {
        throw new BadRequestError('Configure active employee salary structures before running payroll');
      }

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

      const computedItems = activeStructs.map(({ structure, employeeCode }) => {
        const gross = round2(
          Number(structure.basicPay) + Number(structure.hra) + Number(structure.allowances),
        );
        const statutory = round2(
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

        const advanceDed = round2(Math.min(advPending, Math.max(0, gross - statutory)));
        const loanDed = round2(Math.min(emiDue, Math.max(0, gross - statutory - advanceDed)));
        const net = round2(Math.max(0, gross - statutory - advanceDed - loanDed));

        totalGross += gross;
        totalDeductions += round2(statutory + advanceDed + loanDed);
        totalNet += net;

        return {
          employeeId: structure.employeeId,
          salaryStructureId: structure.id,
          payableDays: 30,
          grossPay: gross.toFixed(2),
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
          totalGross: round2(totalGross).toFixed(2),
          totalDeductions: round2(totalDeductions).toFixed(2),
          totalNetPay: round2(totalNet).toFixed(2),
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
              const nextRec = round2(Number(adv.recoveredAmount) + take);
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
              const nextBal = Math.max(0, round2(Number(loan.remainingBalance) - take));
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
        payableDays: payrollItems.payableDays,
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
        payableDays: payrollItems.payableDays,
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
