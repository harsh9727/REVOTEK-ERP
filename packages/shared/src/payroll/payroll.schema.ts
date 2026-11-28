import { z } from 'zod';

export const PAYROLL_RUN_STATUSES = ['draft', 'approved', 'paid'] as const;
export type PayrollRunStatus = (typeof PAYROLL_RUN_STATUSES)[number];

export const upsertSalaryStructureSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  basicPay: z.number().positive('Basic pay must be greater than zero'),
  hra: z.number().nonnegative(),
  allowances: z.number().nonnegative(),
  pfDeduction: z.number().nonnegative(),
  esiDeduction: z.number().nonnegative(),
  professionalTax: z.number().nonnegative(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isActive: z.boolean(),
});
export type UpsertSalaryStructureInput = z.infer<typeof upsertSalaryStructureSchema>;

export const createSalaryAdvanceSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  advanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.number().positive('Advance amount must be positive'),
  reason: z.string().trim().min(3, 'Reason is required').max(400),
});
export type CreateSalaryAdvanceInput = z.infer<typeof createSalaryAdvanceSchema>;

export const createEmployeeLoanSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  disbursedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  principalAmount: z.number().positive('Loan amount must be positive'),
  monthlyEmi: z.number().positive('Monthly EMI must be positive'),
  reason: z.string().trim().min(3, 'Reason is required').max(400),
});
export type CreateEmployeeLoanInput = z.infer<typeof createEmployeeLoanSchema>;

export const runMonthlyPayrollSchema = z.object({
  payrollMonth: z.string().regex(/^\d{4}-\d{2}$/, 'Use YYYY-MM format'),
});
export type RunMonthlyPayrollInput = z.infer<typeof runMonthlyPayrollSchema>;

export interface SalaryStructureItem {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  basicPay: string;
  hra: string;
  allowances: string;
  pfDeduction: string;
  esiDeduction: string;
  professionalTax: string;
  netMonthlyEstimate: number;
  effectiveFrom: string;
  isActive: boolean;
}

export interface SalaryAdvanceItem {
  id: string;
  advanceNumber: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  advanceDate: string;
  amount: string;
  recoveredAmount: string;
  reason: string;
  status: string;
}

export interface EmployeeLoanItem {
  id: string;
  loanNumber: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  disbursedDate: string;
  principalAmount: string;
  monthlyEmi: string;
  remainingBalance: string;
  reason: string;
  status: string;
}

export interface PayrollRunItem {
  id: string;
  runNumber: string;
  payrollMonth: string;
  totalEmployees: number;
  totalGross: string;
  totalDeductions: string;
  totalNetPay: string;
  status: PayrollRunStatus;
  createdAt: string;
}

export interface PayslipItem {
  id: string;
  payslipNumber: string;
  payrollRunId: string;
  payrollMonth: string;
  runStatus: PayrollRunStatus;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  payableDays: number;
  grossPay: string;
  statutoryDeductions: string;
  advanceDeduction: string;
  loanEmiDeduction: string;
  netPay: string;
}
