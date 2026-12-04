export const PAYMENT_MODES = [
  'bank_transfer',
  'upi',
  'cheque',
  'cash',
  'card',
  'neft',
  'rtgs',
  'imps',
  'other',
] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const EXPENSE_STATUSES = [
  'draft',
  'submitted',
  'pending',
  'pending_approval',
  'approved',
  'rejected',
  'partially_paid',
  'fully_paid',
  'cancelled',
] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

export const EXPENSE_TYPES = [
  'standard',
  'employee_claim',
  'travel_claim',
  'petrol_claim',
  'reimbursement',
  'employee_advance',
  'recurring',
  'payroll',
  'supplier_bill',
] as const;
export type ExpenseType = (typeof EXPENSE_TYPES)[number];

export const INCOME_CATEGORIES = [
  'amc_contract_income',
  'new_elevator_installation',
  'elevator_repair',
  'elevator_maintenance',
  'elevator_modernization',
  'spare_parts_sales',
  'service_charges',
  'emergency_breakdown_charges',
  'other_income',
] as const;
export type IncomeCategory = (typeof INCOME_CATEGORIES)[number];

export const INCOME_STATUSES = [
  'draft',
  'pending_approval',
  'approved',
  'partially_received',
  'fully_received',
  'cancelled',
] as const;
export type IncomeStatus = (typeof INCOME_STATUSES)[number];

export const SALES_INVOICE_TYPES = [
  'amc',
  'new_installation',
  'repair',
  'maintenance',
  'modernization',
  'spare_parts',
  'service',
  'advance',
  'proforma',
] as const;
export type SalesInvoiceType = (typeof SALES_INVOICE_TYPES)[number];

export const CUSTOMER_PAYMENT_STATUSES = [
  'pending_verification',
  'confirmed',
  'partially_allocated',
  'fully_allocated',
  'reversed',
] as const;
export type CustomerPaymentStatus = (typeof CUSTOMER_PAYMENT_STATUSES)[number];

export const SUPPLIER_PAYMENT_STATUSES = [
  'unpaid',
  'partially_paid',
  'paid',
  'overdue',
  'on_hold',
  'cancelled',
] as const;
export type SupplierBillStatus = (typeof SUPPLIER_PAYMENT_STATUSES)[number];

export const ACCOUNT_GROUPS = [
  'assets',
  'liabilities',
  'capital_equity',
  'income',
  'direct_expenses',
  'indirect_expenses',
] as const;
export type AccountGroupType = (typeof ACCOUNT_GROUPS)[number];

export const ACCOUNT_NATURES = [
  'ledger',
  'cash',
  'bank',
  'receivable',
  'payable',
  'tax',
  'income',
  'expense',
] as const;
export type AccountNature = (typeof ACCOUNT_NATURES)[number];

export const VOUCHER_TYPES = [
  'receipt',
  'payment',
  'contra',
  'journal',
  'sales',
  'purchase',
] as const;
export type VoucherType = (typeof VOUCHER_TYPES)[number];

export const JOURNAL_STATUSES = ['draft', 'posted', 'reversed'] as const;
export type JournalStatus = (typeof JOURNAL_STATUSES)[number];

export const CREDIT_DEBIT_NOTE_TYPES = [
  'customer_credit_note',
  'supplier_credit_note',
  'customer_debit_note',
  'supplier_debit_note',
] as const;
export type CreditDebitNoteType = (typeof CREDIT_DEBIT_NOTE_TYPES)[number];

export const CREDIT_DEBIT_NOTE_STATUSES = [
  'draft',
  'pending_approval',
  'approved',
  'applied',
  'cancelled',
] as const;
export type CreditDebitNoteStatus = (typeof CREDIT_DEBIT_NOTE_STATUSES)[number];

export const FINANCE_BUDGET_SCOPES = [
  'annual',
  'monthly',
  'department',
  'project',
  'expense_category',
  'amc',
  'installation',
] as const;
export type FinanceBudgetScope = (typeof FINANCE_BUDGET_SCOPES)[number];

export const FINANCE_BUDGET_STATUSES = [
  'draft',
  'pending_approval',
  'active',
  'rejected',
  'closed',
] as const;
export type FinanceBudgetStatus = (typeof FINANCE_BUDGET_STATUSES)[number];

export const RECURRING_FREQUENCIES = [
  'weekly',
  'monthly',
  'quarterly',
  'half_yearly',
  'yearly',
] as const;
export type RecurringFrequency = (typeof RECURRING_FREQUENCIES)[number];

export const RECURRING_DIRECTIONS = ['expense', 'income', 'sales_invoice'] as const;
export type RecurringDirection = (typeof RECURRING_DIRECTIONS)[number];

export const FINANCE_APPROVAL_DECISIONS = [
  'pending',
  'approved',
  'rejected',
  'sent_back',
] as const;
export type FinanceApprovalDecision = (typeof FINANCE_APPROVAL_DECISIONS)[number];

export const DASHBOARD_PERIOD_PRESETS = [
  'today',
  'this_week',
  'this_month',
  'last_month',
  'this_quarter',
  'this_fy',
  'custom',
] as const;
export type DashboardPeriodPreset = (typeof DASHBOARD_PERIOD_PRESETS)[number];

export const AGEING_BUCKETS = [
  'current',
  'days_1_30',
  'days_31_60',
  'days_61_90',
  'days_90_plus',
] as const;
export type AgeingBucket = (typeof AGEING_BUCKETS)[number];

export const FINANCE_REPORT_TYPES = [
  'profit_loss',
  'balance_sheet',
  'cash_flow',
  'trial_balance',
  'general_ledger',
  'customer_ledger',
  'supplier_ledger',
  'sales_report',
  'purchase_report',
  'expense_report',
  'income_report',
  'accounts_receivable',
  'accounts_payable',
  'gst_summary',
  'bank_book',
  'cash_book',
  'payroll_expense_summary',
  'budget_vs_actual',
  'amc_profitability',
  'project_profitability',
  'department_wise_expense',
  'payment_collection',
  'outstanding_ageing',
  'credit_debit_notes',
  'tax_liability',
] as const;
export type FinanceReportType = (typeof FINANCE_REPORT_TYPES)[number];
