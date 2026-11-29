import {
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps } from './base.js';
import { employees } from './hr.js';

export const payrollRunStatusEnum = pgEnum('payroll_run_status', ['draft', 'approved', 'paid']);

export const salaryStructures = pgTable('salary_structures', {
  id: uuid('id').defaultRandom().primaryKey(),
  employeeId: uuid('employee_id')
    .notNull()
    .unique()
    .references(() => employees.id, { onDelete: 'cascade' }),
  basicPay: numeric('basic_pay', { precision: 12, scale: 2 }).notNull(),
  hra: numeric('hra', { precision: 12, scale: 2 }).default('0').notNull(),
  allowances: numeric('allowances', { precision: 12, scale: 2 }).default('0').notNull(),
  pfDeduction: numeric('pf_deduction', { precision: 12, scale: 2 }).default('0').notNull(),
  esiDeduction: numeric('esi_deduction', { precision: 12, scale: 2 }).default('0').notNull(),
  professionalTax: numeric('professional_tax', { precision: 12, scale: 2 }).default('0').notNull(),
  bankName: varchar('bank_name', { length: 120 }),
  bankAccountNumber: varchar('bank_account_number', { length: 64 }),
  ifscCode: varchar('ifsc_code', { length: 24 }),
  uanNumber: varchar('uan_number', { length: 32 }),
  esicNumber: varchar('esic_number', { length: 32 }),
  pfApplicable: boolean('pf_applicable').default(false).notNull(),
  esiApplicable: boolean('esi_applicable').default(false).notNull(),
  ptApplicable: boolean('pt_applicable').default(false).notNull(),
  effectiveFrom: date('effective_from').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  ...actorColumns,
  ...auditTimestamps,
});

export const salaryAdvances = pgTable('salary_advances', {
  id: uuid('id').defaultRandom().primaryKey(),
  advanceNumber: varchar('advance_number', { length: 32 }).notNull().unique(),
  employeeId: uuid('employee_id')
    .notNull()
    .references(() => employees.id, { onDelete: 'cascade' }),
  advanceDate: date('advance_date').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  recoveredAmount: numeric('recovered_amount', { precision: 12, scale: 2 }).default('0').notNull(),
  recoveryInstallmentAmount: numeric('recovery_installment_amount', { precision: 12, scale: 2 }),
  reason: text('reason').notNull(),
  status: varchar('status', { length: 24 }).default('approved').notNull(),
  ...actorColumns,
  ...auditTimestamps,
});

export const employeeLoans = pgTable('employee_loans', {
  id: uuid('id').defaultRandom().primaryKey(),
  loanNumber: varchar('loan_number', { length: 32 }).notNull().unique(),
  employeeId: uuid('employee_id')
    .notNull()
    .references(() => employees.id, { onDelete: 'cascade' }),
  disbursedDate: date('disbursed_date').notNull(),
  principalAmount: numeric('principal_amount', { precision: 12, scale: 2 }).notNull(),
  monthlyEmi: numeric('monthly_emi', { precision: 12, scale: 2 }).notNull(),
  remainingBalance: numeric('remaining_balance', { precision: 12, scale: 2 }).notNull(),
  reason: text('reason').notNull(),
  status: varchar('status', { length: 24 }).default('active').notNull(),
  ...actorColumns,
  ...auditTimestamps,
});

export const payrollRuns = pgTable('payroll_runs', {
  id: uuid('id').defaultRandom().primaryKey(),
  runNumber: varchar('run_number', { length: 32 }).notNull().unique(),
  payrollMonth: varchar('payroll_month', { length: 7 }).notNull().unique(),
  totalEmployees: integer('total_employees').default(0).notNull(),
  totalGross: numeric('total_gross', { precision: 14, scale: 2 }).default('0').notNull(),
  totalDeductions: numeric('total_deductions', { precision: 14, scale: 2 }).default('0').notNull(),
  totalNetPay: numeric('total_net_pay', { precision: 14, scale: 2 }).default('0').notNull(),
  status: payrollRunStatusEnum('status').default('draft').notNull(),
  approvedBy: uuid('approved_by'),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  ...actorColumns,
  ...auditTimestamps,
});

export const payrollAttendanceReviews = pgTable(
  'payroll_attendance_reviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    payrollMonth: varchar('payroll_month', { length: 7 }).notNull(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    presentDays: numeric('present_days', { precision: 5, scale: 1 }).default('0').notNull(),
    absentDays: numeric('absent_days', { precision: 5, scale: 1 }).default('0').notNull(),
    halfDays: numeric('half_days', { precision: 5, scale: 1 }).default('0').notNull(),
    paidLeaves: numeric('paid_leaves', { precision: 5, scale: 1 }).default('0').notNull(),
    unpaidLeaves: numeric('unpaid_leaves', { precision: 5, scale: 1 }).default('0').notNull(),
    weeklyOffs: numeric('weekly_offs', { precision: 5, scale: 1 }).default('0').notNull(),
    publicHolidays: numeric('public_holidays', { precision: 5, scale: 1 }).default('0').notNull(),
    adjustmentReason: text('adjustment_reason').notNull(),
    status: varchar('status', { length: 24 }).default('approved').notNull(),
    approvedBy: uuid('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    uniqueIndex('uq_payroll_att_review_month_emp').on(table.payrollMonth, table.employeeId),
  ],
);

export const payrollItems = pgTable(
  'payroll_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    payrollRunId: uuid('payroll_run_id')
      .notNull()
      .references(() => payrollRuns.id, { onDelete: 'cascade' }),
    payrollMonth: varchar('payroll_month', { length: 7 }).notNull(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'restrict' }),
    salaryStructureId: uuid('salary_structure_id')
      .notNull()
      .references(() => salaryStructures.id, { onDelete: 'restrict' }),
    calendarDays: integer('calendar_days').default(30).notNull(),
    presentDays: numeric('present_days', { precision: 5, scale: 1 }).default('0').notNull(),
    absentDays: numeric('absent_days', { precision: 5, scale: 1 }).default('0').notNull(),
    halfDays: numeric('half_days', { precision: 5, scale: 1 }).default('0').notNull(),
    paidLeaves: numeric('paid_leaves', { precision: 5, scale: 1 }).default('0').notNull(),
    unpaidLeaves: numeric('unpaid_leaves', { precision: 5, scale: 1 }).default('0').notNull(),
    weeklyOffs: numeric('weekly_offs', { precision: 5, scale: 1 }).default('0').notNull(),
    publicHolidays: numeric('public_holidays', { precision: 5, scale: 1 }).default('0').notNull(),
    payableDays: numeric('payable_days', { precision: 5, scale: 1 }).default('0').notNull(),
    baseGrossPay: numeric('base_gross_pay', { precision: 12, scale: 2 }).default('0').notNull(),
    attendanceDeduction: numeric('attendance_deduction', { precision: 12, scale: 2 })
      .default('0')
      .notNull(),
    overtimeMinutes: integer('overtime_minutes').default(0).notNull(),
    overtimePay: numeric('overtime_pay', { precision: 12, scale: 2 }).default('0').notNull(),
    grossPay: numeric('gross_pay', { precision: 12, scale: 2 }).notNull(),
    statutoryDeductions: numeric('statutory_deductions', { precision: 12, scale: 2 }).notNull(),
    tdsDeduction: numeric('tds_deduction', { precision: 12, scale: 2 }).default('0').notNull(),
    advanceDeduction: numeric('advance_deduction', { precision: 12, scale: 2 }).default('0').notNull(),
    loanEmiDeduction: numeric('loan_emi_deduction', { precision: 12, scale: 2 }).default('0').notNull(),
    netPay: numeric('net_pay', { precision: 12, scale: 2 }).notNull(),
    calculationBreakdown: jsonb('calculation_breakdown'),
    payslipNumber: varchar('payslip_number', { length: 40 }).notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_payroll_item_emp_month').on(table.employeeId, table.payrollMonth),
  ],
);
