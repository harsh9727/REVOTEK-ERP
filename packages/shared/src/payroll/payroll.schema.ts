import { z } from 'zod';

export const PAYROLL_RUN_STATUSES = ['draft', 'approved', 'paid'] as const;
export type PayrollRunStatus = (typeof PAYROLL_RUN_STATUSES)[number];

export const PAYROLL_PRORATION_BASIS = ['calendar_days', 'fixed_30'] as const;
export type PayrollProrationBasis = (typeof PAYROLL_PRORATION_BASIS)[number];

export const payrollPolicySchema = z.object({
  weeklyOffDays: z.array(z.number().int().min(0).max(6)).min(0).max(7),
  halfDayWeight: z.number().min(0).max(1),
  absentDeductionFactor: z.number().min(0).max(3),
  lateGraceCountForHalfDay: z.number().int().min(0).max(31),
  treatMissingDaysAsAbsent: z.boolean(),
  prorationBasis: z.enum(PAYROLL_PRORATION_BASIS),
  requireApprovedAttendance: z.boolean(),
  enableAutoStatutoryCalculation: z.boolean().default(false),
  pfEmployeeRatePercent: z.number().min(0).max(25).default(12),
  pfBasicWageCap: z.number().min(0).max(100000).default(15000),
  esiEmployeeRatePercent: z.number().min(0).max(10).default(0.75),
  esiGrossWageCeiling: z.number().min(0).max(100000).default(21000),
  defaultProfessionalTax: z.number().min(0).max(5000).default(200),
  overtimeRequiresApproval: z.boolean().default(true),
  defaultOvertimeRateMultiplier: z.number().min(1).max(4).default(1.5),
  allowInstallmentAdvanceRecovery: z.boolean().default(true),
});
export type PayrollPolicy = z.infer<typeof payrollPolicySchema>;

export const upsertSalaryStructureSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  basicPay: z.number().positive('Basic pay must be greater than zero'),
  hra: z.number().nonnegative(),
  allowances: z.number().nonnegative(),
  pfDeduction: z.number().nonnegative(),
  esiDeduction: z.number().nonnegative(),
  professionalTax: z.number().nonnegative(),
  bankName: z.string().trim().max(120).optional().or(z.literal('')),
  bankAccountNumber: z.string().trim().max(64).optional().or(z.literal('')),
  ifscCode: z.string().trim().max(24).optional().or(z.literal('')),
  uanNumber: z.string().trim().max(32).optional().or(z.literal('')),
  esicNumber: z.string().trim().max(32).optional().or(z.literal('')),
  pfApplicable: z.boolean().optional().default(false),
  esiApplicable: z.boolean().optional().default(false),
  ptApplicable: z.boolean().optional().default(false),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isActive: z.boolean(),
});
export type UpsertSalaryStructureInput = z.infer<typeof upsertSalaryStructureSchema>;

export const createSalaryAdvanceSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  advanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.number().positive('Advance amount must be positive'),
  recoveryInstallmentAmount: z.number().positive().nullable().optional(),
  reason: z.string().trim().min(3, 'Reason is required').max(400),
});
export type CreateSalaryAdvanceInput = z.infer<typeof createSalaryAdvanceSchema>;

export const recalculatePayrollRunSchema = z.object({
  reason: z.string().trim().min(5, 'Audit reason is required for recalculation').max(500),
});
export type RecalculatePayrollRunInput = z.infer<typeof recalculatePayrollRunSchema>;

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

export const upsertAttendanceReviewSchema = z.object({
  payrollMonth: z.string().regex(/^\d{4}-\d{2}$/, 'Use YYYY-MM format'),
  employeeId: z.string().uuid('Select an employee'),
  presentDays: z.number().min(0).max(31),
  absentDays: z.number().min(0).max(31),
  halfDays: z.number().min(0).max(31),
  paidLeaves: z.number().min(0).max(31),
  unpaidLeaves: z.number().min(0).max(31),
  weeklyOffs: z.number().min(0).max(31),
  publicHolidays: z.number().min(0).max(31),
  adjustmentReason: z.string().trim().min(3, 'Provide an adjustment or approval remark').max(500),
});
export type UpsertAttendanceReviewInput = z.infer<typeof upsertAttendanceReviewSchema>;

export const approveMonthAttendanceSchema = z.object({
  payrollMonth: z.string().regex(/^\d{4}-\d{2}$/, 'Use YYYY-MM format'),
});
export type ApproveMonthAttendanceInput = z.infer<typeof approveMonthAttendanceSchema>;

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
  bankName: string | null;
  bankAccountNumber: string | null;
  ifscCode: string | null;
  uanNumber: string | null;
  esicNumber: string | null;
  pfApplicable: boolean;
  esiApplicable: boolean;
  ptApplicable: boolean;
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
  recoveryInstallmentAmount: string | null;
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

export interface AttendancePayrollPreviewItem {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  payrollMonth: string;
  calendarDays: number;
  presentDays: number;
  absentDays: number;
  halfDays: number;
  paidLeaves: number;
  unpaidLeaves: number;
  weeklyOffs: number;
  publicHolidays: number;
  payableDays: number;
  baseGrossPay: number;
  attendanceDeduction: number;
  earnedGrossPay: number;
  estimatedNetPay: number;
  approvalStatus: 'pending' | 'approved';
  adjustmentReason: string | null;
  alreadyProcessed: boolean;
}

export interface PayrollAttendancePreviewResponse {
  payrollMonth: string;
  calendarDays: number;
  policy: PayrollPolicy;
  alreadyProcessed: boolean;
  items: AttendancePayrollPreviewItem[];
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
  calendarDays: number;
  presentDays: string;
  absentDays: string;
  halfDays: string;
  paidLeaves: string;
  unpaidLeaves: string;
  weeklyOffs: string;
  publicHolidays: string;
  payableDays: string;
  baseGrossPay: string;
  attendanceDeduction: string;
  overtimeMinutes: number;
  overtimePay: string;
  grossPay: string;
  statutoryDeductions: string;
  tdsDeduction: string;
  advanceDeduction: string;
  loanEmiDeduction: string;
  netPay: string;
  calculationBreakdown?: Record<string, unknown> | null;
}
