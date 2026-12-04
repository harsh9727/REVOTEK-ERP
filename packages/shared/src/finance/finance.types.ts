import type {
  AccountGroupType,
  AccountNature,
  CreditDebitNoteStatus,
  CreditDebitNoteType,
  DashboardPeriodPreset,
  ExpenseStatus,
  ExpenseType,
  FinanceBudgetScope,
  FinanceBudgetStatus,
  IncomeCategory,
  IncomeStatus,
  JournalStatus,
  PaymentMode,
  RecurringDirection,
  RecurringFrequency,
  SalesInvoiceType,
  VoucherType,
} from './finance.enums.js';

export interface ExpenseCategoryItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
}

export interface ExpenseItem {
  id: string;
  expenseNumber: string;
  categoryId: string;
  categoryName: string;
  subcategory?: string | null;
  expenseType?: ExpenseType;
  expenseDate: string;
  vendorName: string;
  amount: string;
  discountAmount?: string;
  gstAmount?: string;
  totalAmount?: string;
  billNumber?: string | null;
  duplicateFlag?: boolean;
  paymentMode?: PaymentMode | null;
  description: string;
  status: ExpenseStatus;
  amcContractId?: string | null;
  amcContractNumber?: string | null;
  amcVisitId?: string | null;
  taskId?: string | null;
  employeeName?: string | null;
  departmentName?: string | null;
  supplierName?: string | null;
  attachmentMediaId?: string | null;
  createdAt: string;
}

export interface FinanceIncomeItem {
  id: string;
  incomeNumber: string;
  category: IncomeCategory;
  subcategory: string | null;
  incomeDate: string;
  customerId: string | null;
  customerName: string | null;
  amcContractNumber: string | null;
  projectCode: string | null;
  invoiceNumber: string | null;
  amount: string;
  discountAmount: string;
  taxableAmount: string;
  gstAmount: string;
  totalAmount: string;
  receivedAmount: string;
  paymentMode: PaymentMode;
  transactionRef: string | null;
  description: string;
  status: IncomeStatus;
  createdAt: string;
}

export interface CustomerPaymentItem {
  id: string;
  receiptNumber: string;
  customerName: string;
  invoiceNumber: string;
  paymentDate: string;
  amount: string;
  allocatedAmount?: string;
  unallocatedAmount?: string;
  paymentMode: PaymentMode;
  status?: string;
  referenceNo: string | null;
}

export interface SupplierPaymentItem {
  id: string;
  voucherNumber: string;
  supplierName: string;
  invoiceNumber: string;
  paymentDate: string;
  amount: string;
  allocatedAmount?: string;
  unallocatedAmount?: string;
  paymentMode: PaymentMode;
  status?: string;
  referenceNo: string | null;
}

export interface OutstandingItem {
  id: string;
  kind: 'receivable' | 'payable';
  documentNumber: string;
  partyName: string;
  dueDate: string;
  totalAmount: string;
  paidAmount: string;
  balanceDue: number;
  status: string;
  daysOverdue?: number;
  ageingBucket?: 'current' | 'days_1_30' | 'days_31_60' | 'days_61_90' | 'days_90_plus';
}

export interface FinanceSettingsItem {
  companyLegalName: string;
  companyGstin: string;
  companyPan: string;
  companyStateCode: string;
  companyStateName: string;
  companyAddress: string;
  financialYear: string;
  financialYearStartMonth: number;
  currencyCode: string;
  roundingPolicy: 'half_up' | 'nearest_rupee' | 'none';
  invoicePrefix: string;
  receiptPrefix: string;
  paymentVoucherPrefix: string;
  journalVoucherPrefix: string;
  creditNotePrefix: string;
  debitNotePrefix: string;
  incomePrefix: string;
  expensePrefix: string;
  defaultGstRatePercent: number;
  defaultPaymentTerms: string;
  defaultCreditPeriodDays: number;
  defaultInvoiceTerms: string;
  defaultReceiptNotes: string;
  allowSelfApproval: boolean;
  level1ApprovalLimit: number;
  level2ApprovalLimit: number;
  requireApprovalForExpenses: boolean;
  requireApprovalForInvoices: boolean;
  requireApprovalForSupplierPayments: boolean;
  enableOverduePaymentAlerts: boolean;
  overdueReminderDaysBefore: number;
  autoPostApprovedJournals: boolean;
}

export interface FinanceDashboardSummary {
  accountingBasis: {
    mode: 'indian_accrual_with_cash_tracking';
    revenueBasisNote: string;
    profitBasisNote: string;
    doubleCountPreventionNote: string;
  };
  range: {
    period: DashboardPeriodPreset;
    fromDate: string;
    toDate: string;
    financialYear: string;
  };
  kpis: {
    totalRevenue: number;
    totalExpenses: number;
    totalIncome: number;
    totalPaymentsReceived: number;
    totalPaymentsMade: number;
    customerOutstanding: number;
    supplierOutstanding: number;
    netProfitLoss: number;
    cashInHand: number;
    totalBankBalance: number;
    overdueReceivables: number;
    overduePayables: number;
    currentMonthRevenue: number;
    currentMonthExpenses: number;
  };
  charts: {
    monthlyRevenueVsExpenses: Array<{ month: string; revenue: number; expenses: number }>;
    incomeVsExpenseTrend: Array<{ month: string; income: number; expense: number }>;
    profitLossSeries: Array<{ month: string; netProfit: number }>;
    cashFlowSeries: Array<{ month: string; inflow: number; outflow: number }>;
    customerOutstandingAnalysis: Array<{ customerName: string; outstanding: number; overdue: number }>;
    supplierOutstandingAnalysis: Array<{ supplierName: string; outstanding: number; overdue: number }>;
    expenseCategoryBreakdown: Array<{ categoryName: string; total: number }>;
    paymentCollectionTrend: Array<{ month: string; collected: number; billed: number }>;
    departmentWiseExpenses: Array<{ departmentName: string; total: number }>;
    amcVsInstallationRevenue: Array<{ segment: string; revenue: number }>;
  };
}

export interface FinanceAccountItem {
  id: string;
  code: string;
  name: string;
  groupType: AccountGroupType;
  accountNature: AccountNature;
  bankName: string | null;
  maskedAccountNumber: string | null;
  accountNumber?: string | null;
  ifscCode: string | null;
  branchName: string | null;
  openingBalance: string;
  openingBalanceType: 'debit' | 'credit';
  currentBalance: number;
  isSystem: boolean;
  isActive: boolean;
}

export interface JournalEntryItem {
  id: string;
  voucherNumber: string;
  voucherType: VoucherType;
  entryDate: string;
  narration: string;
  totalDebit: string;
  totalCredit: string;
  status: JournalStatus;
  sourceModule: string | null;
  sourceEntityType: string | null;
  sourceEntityId: string | null;
  createdAt: string;
}

export interface CreditDebitNoteItem {
  id: string;
  noteNumber: string;
  noteType: CreditDebitNoteType;
  noteDate: string;
  partyName: string;
  originalReference: string | null;
  taxableAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  totalAmount: string;
  status: CreditDebitNoteStatus;
  reason: string;
  createdAt: string;
}

export interface FinanceBudgetItem {
  id: string;
  budgetNumber: string;
  financialYear: string;
  periodMonth: number | null;
  scopeType: FinanceBudgetScope;
  scopeLabel: string;
  allocatedAmount: number;
  committedAmount: number;
  actualAmount: number;
  remainingAmount: number;
  utilizationPercent: number;
  alertLevel: 'ok' | 'warning_75' | 'critical_90' | 'exceeded_100';
  status: FinanceBudgetStatus;
  createdAt: string;
}

export interface RecurringTemplateItem {
  id: string;
  templateCode: string;
  title: string;
  direction: RecurringDirection;
  frequency: RecurringFrequency;
  startDate: string;
  endDate: string | null;
  nextExecutionDate: string;
  amount: string;
  isPaused: boolean;
  lastRunAt: string | null;
  lastRunStatus: string | null;
}

export interface SalesInvoiceSummaryItem {
  id: string;
  documentNumber: string;
  invoiceType: SalesInvoiceType | string;
  financialYear: string | null;
  customerId: string;
  customerName: string;
  issueDate: string;
  dueDate: string | null;
  subtotalAmount: string;
  cgstAmount: string;
  sgstAmount: string;
  igstAmount: string;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  balanceDue: number;
  status: string;
}

export interface FinanceReportDataset {
  reportType: string;
  title: string;
  description: string;
  accountingBasis: string;
  columns: Array<{ key: string; header: string }>;
  rows: Array<Record<string, string | number>>;
  summary: Array<{ label: string; value: string }>;
}
