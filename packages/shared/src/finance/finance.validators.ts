import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';
import {
  ACCOUNT_GROUPS,
  ACCOUNT_NATURES,
  CREDIT_DEBIT_NOTE_TYPES,
  DASHBOARD_PERIOD_PRESETS,
  EXPENSE_STATUSES,
  EXPENSE_TYPES,
  FINANCE_BUDGET_SCOPES,
  FINANCE_REPORT_TYPES,
  INCOME_CATEGORIES,
  PAYMENT_MODES,
  RECURRING_DIRECTIONS,
  RECURRING_FREQUENCIES,
  SALES_INVOICE_TYPES,
  VOUCHER_TYPES,
} from './finance.enums.js';

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const optionalGstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((v) => v === '' || GSTIN_REGEX.test(v), 'Invalid Indian GSTIN format (15 characters)')
  .optional()
  .or(z.literal(''));

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

export const financeDashboardQuerySchema = z.object({
  period: z.enum(DASHBOARD_PERIOD_PRESETS).default('this_fy'),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
});
export type FinanceDashboardQuery = z.infer<typeof financeDashboardQuerySchema>;

export const financeListQuerySchema = paginationQuerySchema.extend({
  status: z.string().trim().max(40).optional(),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
  minAmount: z.coerce.number().min(0).optional(),
  maxAmount: z.coerce.number().min(0).optional(),
  categoryId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  supplierId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  accountId: z.string().uuid().optional(),
});
export type FinanceListQuery = z.infer<typeof financeListQuerySchema>;

export const updateFinanceSettingsSchema = z.object({
  companyLegalName: z.string().trim().min(2).max(180),
  companyGstin: optionalGstinSchema,
  companyPan: z.string().trim().toUpperCase().max(20).optional().or(z.literal('')),
  companyStateCode: z.string().trim().min(2).max(4).default('24'),
  companyStateName: z.string().trim().min(2).max(80).default('Gujarat'),
  companyAddress: z.string().trim().max(400).optional().or(z.literal('')),
  financialYear: z.string().trim().min(4).max(16).default('FY2026-27'),
  financialYearStartMonth: z.coerce.number().int().min(1).max(12).default(4),
  currencyCode: z.string().trim().min(3).max(6).default('INR'),
  roundingPolicy: z.enum(['half_up', 'nearest_rupee', 'none']).default('half_up'),
  invoicePrefix: z.string().trim().min(2).max(16).default('INV-'),
  receiptPrefix: z.string().trim().min(2).max(16).default('RCPT-'),
  paymentVoucherPrefix: z.string().trim().min(2).max(16).default('SPAY-'),
  journalVoucherPrefix: z.string().trim().min(2).max(16).default('JV-'),
  creditNotePrefix: z.string().trim().min(2).max(16).default('CN-'),
  debitNotePrefix: z.string().trim().min(2).max(16).default('DN-'),
  incomePrefix: z.string().trim().min(2).max(16).default('INC-'),
  expensePrefix: z.string().trim().min(2).max(16).default('EXP-'),
  defaultGstRatePercent: z.coerce.number().min(0).max(28).default(18),
  defaultPaymentTerms: z.string().trim().max(160).default('Net 30 Days'),
  defaultCreditPeriodDays: z.coerce.number().int().min(0).max(365).default(30),
  defaultInvoiceTerms: z.string().trim().max(1500).optional().or(z.literal('')),
  defaultReceiptNotes: z.string().trim().max(500).optional().or(z.literal('')),
  allowSelfApproval: z.boolean().default(false),
  level1ApprovalLimit: z.coerce.number().min(0).default(25000),
  level2ApprovalLimit: z.coerce.number().min(0).default(100000),
  requireApprovalForExpenses: z.boolean().default(true),
  requireApprovalForInvoices: z.boolean().default(false),
  requireApprovalForSupplierPayments: z.boolean().default(false),
  enableOverduePaymentAlerts: z.boolean().default(true),
  overdueReminderDaysBefore: z.coerce.number().int().min(0).max(60).default(3),
  autoPostApprovedJournals: z.boolean().default(true),
});
export type UpdateFinanceSettingsInput = z.infer<typeof updateFinanceSettingsSchema>;

export const createExpenseCategorySchema = z.object({
  code: z.string().trim().min(2).max(32).regex(/^[A-Z0-9_-]+$/),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).optional().or(z.literal('')),
  isActive: z.boolean(),
});
export type CreateExpenseCategoryInput = z.infer<typeof createExpenseCategorySchema>;

export const updateExpenseCategorySchema = createExpenseCategorySchema.partial();
export type UpdateExpenseCategoryInput = z.infer<typeof updateExpenseCategorySchema>;

export const createExpenseSchema = z.object({
  categoryId: z.string().uuid('Select an expense category'),
  subcategory: z.string().trim().max(100).optional().or(z.literal('')),
  expenseType: z.enum(EXPENSE_TYPES).optional(),
  expenseDate: isoDateSchema,
  vendorName: z.string().trim().min(2, 'Vendor / payee required').max(160),
  amount: z.number().positive('Expense amount must be positive'),
  discountAmount: z.number().min(0).optional(),
  gstRatePercent: z.number().min(0).max(28).optional(),
  billNumber: z.string().trim().max(64).optional().or(z.literal('')),
  paymentMode: z.enum(PAYMENT_MODES).optional(),
  accountId: z.string().uuid().nullable().optional(),
  employeeId: z.string().uuid().nullable().optional(),
  departmentId: z.string().uuid().nullable().optional(),
  supplierId: z.string().uuid().nullable().optional(),
  customerId: z.string().uuid().nullable().optional(),
  siteId: z.string().uuid().nullable().optional(),
  projectCode: z.string().trim().max(64).optional().or(z.literal('')),
  description: z.string().trim().min(3, 'Description is required').max(600),
  attachmentMediaId: z.string().uuid().nullable().optional(),
  amcContractId: z.string().uuid().nullable().optional(),
  amcVisitId: z.string().uuid().nullable().optional(),
  taskId: z.string().uuid().nullable().optional(),
  submitForApproval: z.boolean().optional(),
});
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;

export const updateExpenseSchema = createExpenseSchema.partial();
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;

export const createIncomeSchema = z.object({
  category: z.enum(INCOME_CATEGORIES),
  subcategory: z.string().trim().max(100).optional().or(z.literal('')),
  incomeDate: isoDateSchema,
  customerId: z.string().uuid().nullable().optional(),
  siteId: z.string().uuid().nullable().optional(),
  elevatorId: z.string().uuid().nullable().optional(),
  amcContractId: z.string().uuid().nullable().optional(),
  projectCode: z.string().trim().max(64).optional().or(z.literal('')),
  serviceComplaintId: z.string().uuid().nullable().optional(),
  invoiceDocumentId: z.string().uuid().nullable().optional(),
  amount: z.number().positive('Income amount must be positive'),
  discountAmount: z.number().min(0).default(0),
  gstRatePercent: z.number().min(0).max(28).default(0),
  isInterstate: z.boolean().default(false),
  paymentMode: z.enum(PAYMENT_MODES).default('bank_transfer'),
  accountId: z.string().uuid().nullable().optional(),
  transactionRef: z.string().trim().max(100).optional().or(z.literal('')),
  description: z.string().trim().min(3).max(600),
  attachmentMediaId: z.string().uuid().nullable().optional(),
  submitForApproval: z.boolean().default(false),
});
export type CreateIncomeInput = z.infer<typeof createIncomeSchema>;

export const recordCustomerPaymentSchema = z.object({
  invoiceDocumentId: z.string().uuid('Select an invoice'),
  paymentDate: isoDateSchema,
  amount: z.number().positive('Payment amount must be greater than zero'),
  paymentMode: z.enum(PAYMENT_MODES),
  accountId: z.string().uuid().nullable().optional(),
  bankCharges: z.number().min(0).default(0).optional(),
  referenceNo: z.string().trim().max(80).optional().or(z.literal('')),
  notes: z.string().trim().max(400).optional().or(z.literal('')),
  proofMediaId: z.string().uuid().nullable().optional(),
});
export type RecordCustomerPaymentInput = z.infer<typeof recordCustomerPaymentSchema>;

export const recordSupplierPaymentSchema = z.object({
  supplierInvoiceId: z.string().uuid('Select a supplier invoice'),
  paymentDate: isoDateSchema,
  amount: z.number().positive('Payment amount must be greater than zero'),
  paymentMode: z.enum(PAYMENT_MODES),
  accountId: z.string().uuid().nullable().optional(),
  referenceNo: z.string().trim().max(80).optional().or(z.literal('')),
  notes: z.string().trim().max(400).optional().or(z.literal('')),
  proofMediaId: z.string().uuid().nullable().optional(),
});
export type RecordSupplierPaymentInput = z.infer<typeof recordSupplierPaymentSchema>;

export const createFinanceAccountSchema = z.object({
  code: z.string().trim().min(2).max(24).regex(/^[A-Z0-9-]+$/),
  name: z.string().trim().min(2).max(160),
  groupType: z.enum(ACCOUNT_GROUPS),
  accountNature: z.enum(ACCOUNT_NATURES).default('ledger'),
  bankName: z.string().trim().max(120).optional().or(z.literal('')),
  accountNumber: z.string().trim().max(40).optional().or(z.literal('')),
  ifscCode: z.string().trim().toUpperCase().max(20).optional().or(z.literal('')),
  branchName: z.string().trim().max(120).optional().or(z.literal('')),
  openingBalance: z.number().default(0),
  openingBalanceType: z.enum(['debit', 'credit']).default('debit'),
  isActive: z.boolean().default(true),
});
export type CreateFinanceAccountInput = z.infer<typeof createFinanceAccountSchema>;

export const createAccountTransferSchema = z.object({
  fromAccountId: z.string().uuid(),
  toAccountId: z.string().uuid(),
  transferDate: isoDateSchema,
  amount: z.number().positive(),
  bankCharges: z.number().min(0).default(0),
  referenceNo: z.string().trim().max(80).optional().or(z.literal('')),
  notes: z.string().trim().max(400).optional().or(z.literal('')),
});
export type CreateAccountTransferInput = z.infer<typeof createAccountTransferSchema>;

export const createJournalEntrySchema = z.object({
  voucherType: z.enum(VOUCHER_TYPES).default('journal'),
  entryDate: isoDateSchema,
  narration: z.string().trim().min(3).max(500),
  postImmediately: z.boolean().default(false),
  lines: z
    .array(
      z.object({
        accountId: z.string().uuid(),
        debitAmount: z.number().min(0).default(0),
        creditAmount: z.number().min(0).default(0),
        description: z.string().trim().max(240).optional().or(z.literal('')),
      }),
    )
    .min(2),
});
export type CreateJournalEntryInput = z.infer<typeof createJournalEntrySchema>;

export const createSalesInvoiceSchema = z.object({
  customerId: z.string().uuid(),
  siteId: z.string().uuid().nullable().optional(),
  amcContractId: z.string().uuid().nullable().optional(),
  projectCode: z.string().trim().max(64).optional().or(z.literal('')),
  invoiceType: z.enum(SALES_INVOICE_TYPES).default('amc'),
  issueDate: isoDateSchema,
  dueDate: isoDateSchema.optional(),
  subject: z.string().trim().min(3).max(200),
  placeOfSupply: z.string().trim().max(80).optional().or(z.literal('')),
  isInterstate: z.boolean().default(false),
  paymentTerms: z.string().trim().max(160).optional().or(z.literal('')),
  termsAndConditions: z.string().trim().max(1500).optional().or(z.literal('')),
  notes: z.string().trim().max(600).optional().or(z.literal('')),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(2).max(300),
        hsnSacCode: z.string().trim().max(20).optional().or(z.literal('')),
        unitCode: z.string().trim().max(20).default('NOS'),
        quantity: z.number().positive(),
        unitPrice: z.number().min(0),
        discountPercent: z.number().min(0).max(100).default(0),
        taxRatePercent: z.number().min(0).max(28).default(18),
      }),
    )
    .min(1),
});
export type CreateSalesInvoiceInput = z.infer<typeof createSalesInvoiceSchema>;

export const createCreditDebitNoteSchema = z.object({
  noteType: z.enum(CREDIT_DEBIT_NOTE_TYPES),
  noteDate: isoDateSchema,
  customerId: z.string().uuid().nullable().optional(),
  supplierId: z.string().uuid().nullable().optional(),
  originalInvoiceDocumentId: z.string().uuid().nullable().optional(),
  originalSupplierInvoiceId: z.string().uuid().nullable().optional(),
  taxableAmount: z.number().positive(),
  gstRatePercent: z.number().min(0).max(28).default(18),
  isInterstate: z.boolean().default(false),
  reason: z.string().trim().min(3).max(500),
  refundReference: z.string().trim().max(80).optional().or(z.literal('')),
});
export type CreateCreditDebitNoteInput = z.infer<typeof createCreditDebitNoteSchema>;

export const createFinanceBudgetSchema = z.object({
  financialYear: z.string().trim().min(4).max(16),
  periodMonth: z.number().int().min(1).max(12).nullable().optional(),
  scopeType: z.enum(FINANCE_BUDGET_SCOPES),
  departmentId: z.string().uuid().nullable().optional(),
  expenseCategoryId: z.string().uuid().nullable().optional(),
  amcContractId: z.string().uuid().nullable().optional(),
  projectCode: z.string().trim().max(64).optional().or(z.literal('')),
  allocatedAmount: z.number().positive(),
  notes: z.string().trim().max(400).optional().or(z.literal('')),
});
export type CreateFinanceBudgetInput = z.infer<typeof createFinanceBudgetSchema>;

export const createRecurringTemplateSchema = z.object({
  title: z.string().trim().min(3).max(180),
  direction: z.enum(RECURRING_DIRECTIONS),
  frequency: z.enum(RECURRING_FREQUENCIES),
  startDate: isoDateSchema,
  endDate: isoDateSchema.nullable().optional(),
  nextExecutionDate: isoDateSchema,
  amount: z.number().positive(),
  gstRatePercent: z.number().min(0).max(28).default(0),
  customerId: z.string().uuid().nullable().optional(),
  supplierId: z.string().uuid().nullable().optional(),
  expenseCategoryId: z.string().uuid().nullable().optional(),
  incomeCategory: z.enum(INCOME_CATEGORIES).nullable().optional(),
  autoApprove: z.boolean().default(false),
  description: z.string().trim().max(400).optional().or(z.literal('')),
});
export type CreateRecurringTemplateInput = z.infer<typeof createRecurringTemplateSchema>;

export const financeReportQuerySchema = z.object({
  reportType: z.enum(FINANCE_REPORT_TYPES).default('profit_loss'),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
  financialYear: z.string().trim().max(16).optional(),
  customerId: z.string().uuid().optional(),
  supplierId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  amcContractId: z.string().uuid().optional(),
  projectCode: z.string().trim().max(64).optional(),
  viewMode: z.enum(['summary', 'detailed']).default('summary'),
});
export type FinanceReportQuery = z.infer<typeof financeReportQuerySchema>;

export const EXPENSE_STATUS_VALUES = EXPENSE_STATUSES;
