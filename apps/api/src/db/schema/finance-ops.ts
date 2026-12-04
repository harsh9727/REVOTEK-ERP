import {
  boolean,
  date,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';
import { customers, sites } from './customers.js';
import { commercialDocuments } from './documents.js';
import { customerPayments, paymentModeEnum, supplierPayments } from './finance.js';
import { departments } from './hr.js';
import { users } from './identity.js';
import { supplierInvoices, suppliers } from './purchases.js';

export const financeSettings = pgTable('finance_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  configKey: varchar('config_key', { length: 40 }).default('default').notNull().unique(),
  companyLegalName: varchar('company_legal_name', { length: 180 }).notNull(),
  companyGstin: varchar('company_gstin', { length: 24 }).default('').notNull(),
  companyPan: varchar('company_pan', { length: 20 }).default('').notNull(),
  companyStateCode: varchar('company_state_code', { length: 4 }).default('24').notNull(),
  companyStateName: varchar('company_state_name', { length: 80 }).default('Gujarat').notNull(),
  companyAddress: text('company_address').default('').notNull(),
  financialYear: varchar('financial_year', { length: 16 }).default('FY2026-27').notNull(),
  financialYearStartMonth: integer('financial_year_start_month').default(4).notNull(),
  currencyCode: varchar('currency_code', { length: 6 }).default('INR').notNull(),
  roundingPolicy: varchar('rounding_policy', { length: 24 }).default('half_up').notNull(),
  invoicePrefix: varchar('invoice_prefix', { length: 16 }).default('INV-').notNull(),
  receiptPrefix: varchar('receipt_prefix', { length: 16 }).default('RCPT-').notNull(),
  paymentVoucherPrefix: varchar('payment_voucher_prefix', { length: 16 }).default('SPAY-').notNull(),
  journalVoucherPrefix: varchar('journal_voucher_prefix', { length: 16 }).default('JV-').notNull(),
  creditNotePrefix: varchar('credit_note_prefix', { length: 16 }).default('CN-').notNull(),
  debitNotePrefix: varchar('debit_note_prefix', { length: 16 }).default('DN-').notNull(),
  incomePrefix: varchar('income_prefix', { length: 16 }).default('INC-').notNull(),
  expensePrefix: varchar('expense_prefix', { length: 16 }).default('EXP-').notNull(),
  defaultGstRatePercent: numeric('default_gst_rate_percent', { precision: 5, scale: 2 })
    .default('18.00')
    .notNull(),
  defaultPaymentTerms: varchar('default_payment_terms', { length: 160 })
    .default('Net 30 Days')
    .notNull(),
  defaultCreditPeriodDays: integer('default_credit_period_days').default(30).notNull(),
  defaultInvoiceTerms: text('default_invoice_terms').default('').notNull(),
  defaultReceiptNotes: text('default_receipt_notes').default('').notNull(),
  allowSelfApproval: boolean('allow_self_approval').default(false).notNull(),
  level1ApprovalLimit: numeric('level1_approval_limit', { precision: 14, scale: 2 })
    .default('25000.00')
    .notNull(),
  level2ApprovalLimit: numeric('level2_approval_limit', { precision: 14, scale: 2 })
    .default('100000.00')
    .notNull(),
  requireApprovalForExpenses: boolean('require_approval_for_expenses').default(true).notNull(),
  requireApprovalForInvoices: boolean('require_approval_for_invoices').default(false).notNull(),
  requireApprovalForSupplierPayments: boolean('require_approval_for_supplier_payments')
    .default(false)
    .notNull(),
  enableOverduePaymentAlerts: boolean('enable_overdue_payment_alerts').default(true).notNull(),
  overdueReminderDaysBefore: integer('overdue_reminder_days_before').default(3).notNull(),
  autoPostApprovedJournals: boolean('auto_post_approved_journals').default(true).notNull(),
  ...actorColumns,
  ...auditTimestamps,
});

export const financeAccountGroups = pgTable('finance_account_groups', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull().unique(),
  groupType: varchar('group_type', { length: 32 }).notNull(),
  normalBalance: varchar('normal_balance', { length: 12 }).notNull(),
  isSystem: boolean('is_system').default(true).notNull(),
  ...auditTimestamps,
});

export const financeAccounts = pgTable(
  'finance_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: varchar('code', { length: 32 }).notNull().unique(),
    name: varchar('name', { length: 160 }).notNull(),
    groupId: uuid('group_id').references(() => financeAccountGroups.id, { onDelete: 'restrict' }),
    groupType: varchar('group_type', { length: 32 }).notNull(),
    accountNature: varchar('account_nature', { length: 24 }).default('ledger').notNull(),
    bankName: varchar('bank_name', { length: 120 }),
    accountNumber: varchar('account_number', { length: 40 }),
    ifscCode: varchar('ifsc_code', { length: 20 }),
    branchName: varchar('branch_name', { length: 120 }),
    openingBalance: numeric('opening_balance', { precision: 14, scale: 2 }).default('0').notNull(),
    openingBalanceType: varchar('opening_balance_type', { length: 10 })
      .default('debit')
      .notNull(),
    isSystem: boolean('is_system').default(false).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_fin_accounts_group').on(table.groupType),
    index('idx_fin_accounts_nature').on(table.accountNature),
  ],
);

export const financeIncomes = pgTable(
  'finance_incomes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    incomeNumber: varchar('income_number', { length: 32 }).notNull().unique(),
    category: varchar('category', { length: 64 }).notNull(),
    subcategory: varchar('subcategory', { length: 100 }),
    incomeDate: date('income_date').notNull(),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    siteId: uuid('site_id').references(() => sites.id, { onDelete: 'set null' }),
    elevatorId: uuid('elevator_id'),
    amcContractId: uuid('amc_contract_id'),
    projectCode: varchar('project_code', { length: 64 }),
    serviceComplaintId: uuid('service_complaint_id'),
    invoiceDocumentId: uuid('invoice_document_id').references(() => commercialDocuments.id, {
      onDelete: 'set null',
    }),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    taxableAmount: numeric('taxable_amount', { precision: 14, scale: 2 }).notNull(),
    gstRatePercent: numeric('gst_rate_percent', { precision: 5, scale: 2 }).default('0').notNull(),
    cgstAmount: numeric('cgst_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    sgstAmount: numeric('sgst_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    igstAmount: numeric('igst_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
    receivedAmount: numeric('received_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    paymentMode: paymentModeEnum('payment_mode').default('bank_transfer').notNull(),
    accountId: uuid('account_id').references(() => financeAccounts.id, { onDelete: 'set null' }),
    transactionRef: varchar('transaction_ref', { length: 100 }),
    description: text('description').notNull(),
    attachmentMediaId: uuid('attachment_media_id'),
    status: varchar('status', { length: 32 }).default('draft').notNull(),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    cancellationReason: text('cancellation_reason'),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_fin_incomes_status').on(table.status),
    index('idx_fin_incomes_date').on(table.incomeDate),
    index('idx_fin_incomes_customer').on(table.customerId),
  ],
);

export const financePaymentAllocations = pgTable(
  'finance_payment_allocations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    paymentId: uuid('payment_id')
      .notNull()
      .references(() => customerPayments.id, { onDelete: 'cascade' }),
    invoiceDocumentId: uuid('invoice_document_id')
      .notNull()
      .references(() => commercialDocuments.id, { onDelete: 'restrict' }),
    allocatedAmount: numeric('allocated_amount', { precision: 14, scale: 2 }).notNull(),
    allocationDate: date('allocation_date').notNull(),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_fin_pay_alloc_payment').on(table.paymentId),
    index('idx_fin_pay_alloc_invoice').on(table.invoiceDocumentId),
  ],
);

export const financeSupplierPaymentAllocations = pgTable(
  'finance_supplier_payment_allocations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    paymentId: uuid('payment_id')
      .notNull()
      .references(() => supplierPayments.id, { onDelete: 'cascade' }),
    supplierInvoiceId: uuid('supplier_invoice_id')
      .notNull()
      .references(() => supplierInvoices.id, { onDelete: 'restrict' }),
    allocatedAmount: numeric('allocated_amount', { precision: 14, scale: 2 }).notNull(),
    allocationDate: date('allocation_date').notNull(),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_fin_sup_alloc_payment').on(table.paymentId),
    index('idx_fin_sup_alloc_invoice').on(table.supplierInvoiceId),
  ],
);

export const financeFollowUps = pgTable(
  'finance_follow_ups',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    partyType: varchar('party_type', { length: 20 }).notNull(),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'cascade' }),
    supplierId: uuid('supplier_id').references(() => suppliers.id, { onDelete: 'cascade' }),
    invoiceDocumentId: uuid('invoice_document_id'),
    supplierInvoiceId: uuid('supplier_invoice_id'),
    followUpDate: date('follow_up_date').notNull(),
    nextFollowUpDate: date('next_follow_up_date'),
    priority: varchar('priority', { length: 20 }).default('normal').notNull(),
    remarks: text('remarks').notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_fin_follow_ups_party').on(table.partyType, table.followUpDate)],
);

export const financeJournalEntries = pgTable(
  'finance_journal_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    voucherNumber: varchar('voucher_number', { length: 32 }).notNull().unique(),
    voucherType: varchar('voucher_type', { length: 24 }).notNull(),
    entryDate: date('entry_date').notNull(),
    financialYear: varchar('financial_year', { length: 16 }).notNull(),
    narration: text('narration').notNull(),
    totalDebit: numeric('total_debit', { precision: 14, scale: 2 }).notNull(),
    totalCredit: numeric('total_credit', { precision: 14, scale: 2 }).notNull(),
    status: varchar('status', { length: 24 }).default('draft').notNull(),
    sourceModule: varchar('source_module', { length: 40 }),
    sourceEntityType: varchar('source_entity_type', { length: 64 }),
    sourceEntityId: uuid('source_entity_id'),
    idempotencyKey: varchar('idempotency_key', { length: 120 }),
    reversedOfJournalId: uuid('reversed_of_journal_id'),
    reversalReason: text('reversal_reason'),
    postedBy: uuid('posted_by').references(() => users.id, { onDelete: 'set null' }),
    postedAt: timestamp('posted_at', { withTimezone: true }),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    uniqueIndex('uq_fin_journal_idempotency').on(table.idempotencyKey),
    index('idx_fin_journal_date').on(table.entryDate),
    index('idx_fin_journal_status').on(table.status),
  ],
);

export const financeJournalLines = pgTable(
  'finance_journal_lines',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    journalEntryId: uuid('journal_entry_id')
      .notNull()
      .references(() => financeJournalEntries.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => financeAccounts.id, { onDelete: 'restrict' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    supplierId: uuid('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
    debitAmount: numeric('debit_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    creditAmount: numeric('credit_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    description: varchar('description', { length: 240 }),
  },
  (table) => [
    index('idx_fin_jlines_entry').on(table.journalEntryId),
    index('idx_fin_jlines_account').on(table.accountId),
  ],
);

export const financeBankReconciliations = pgTable('finance_bank_reconciliations', {
  id: uuid('id').defaultRandom().primaryKey(),
  reconciliationNumber: varchar('reconciliation_number', { length: 32 }).notNull().unique(),
  accountId: uuid('account_id')
    .notNull()
    .references(() => financeAccounts.id, { onDelete: 'restrict' }),
  statementFromDate: date('statement_from_date').notNull(),
  statementToDate: date('statement_to_date').notNull(),
  statementClosingBalance: numeric('statement_closing_balance', {
    precision: 14,
    scale: 2,
  }).notNull(),
  status: varchar('status', { length: 24 }).default('in_progress').notNull(),
  reconciledBy: uuid('reconciled_by').references(() => users.id, { onDelete: 'set null' }),
  reconciledAt: timestamp('reconciled_at', { withTimezone: true }),
  notes: text('notes'),
  ...actorColumns,
  ...auditTimestamps,
});

export const financeBankReconciliationLines = pgTable(
  'finance_bank_reconciliation_lines',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reconciliationId: uuid('reconciliation_id')
      .notNull()
      .references(() => financeBankReconciliations.id, { onDelete: 'cascade' }),
    txnDate: date('txn_date').notNull(),
    referenceNo: varchar('reference_no', { length: 100 }),
    description: varchar('description', { length: 300 }).notNull(),
    debitAmount: numeric('debit_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    creditAmount: numeric('credit_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    isMatched: boolean('is_matched').default(false).notNull(),
    matchedJournalEntryId: uuid('matched_journal_entry_id').references(
      () => financeJournalEntries.id,
      { onDelete: 'set null' },
    ),
    duplicateSignature: varchar('duplicate_signature', { length: 120 }),
  },
  (table) => [index('idx_fin_recon_lines_parent').on(table.reconciliationId)],
);

export const financeTaxRates = pgTable('finance_tax_rates', {
  id: uuid('id').defaultRandom().primaryKey(),
  hsnSacCode: varchar('hsn_sac_code', { length: 20 }).notNull(),
  description: varchar('description', { length: 200 }).notNull(),
  gstRatePercent: numeric('gst_rate_percent', { precision: 5, scale: 2 }).notNull(),
  cgstPercent: numeric('cgst_percent', { precision: 5, scale: 2 }).notNull(),
  sgstPercent: numeric('sgst_percent', { precision: 5, scale: 2 }).notNull(),
  igstPercent: numeric('igst_percent', { precision: 5, scale: 2 }).notNull(),
  effectiveFrom: date('effective_from').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  ...actorColumns,
  ...auditTimestamps,
});

export const financeCreditDebitNotes = pgTable(
  'finance_credit_debit_notes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    noteNumber: varchar('note_number', { length: 32 }).notNull().unique(),
    noteType: varchar('note_type', { length: 32 }).notNull(),
    noteDate: date('note_date').notNull(),
    financialYear: varchar('financial_year', { length: 16 }).notNull(),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    supplierId: uuid('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
    originalInvoiceDocumentId: uuid('original_invoice_document_id').references(
      () => commercialDocuments.id,
      { onDelete: 'set null' },
    ),
    originalSupplierInvoiceId: uuid('original_supplier_invoice_id').references(
      () => supplierInvoices.id,
      { onDelete: 'set null' },
    ),
    taxableAmount: numeric('taxable_amount', { precision: 14, scale: 2 }).notNull(),
    gstRatePercent: numeric('gst_rate_percent', { precision: 5, scale: 2 }).default('18').notNull(),
    cgstAmount: numeric('cgst_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    sgstAmount: numeric('sgst_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    igstAmount: numeric('igst_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
    isInterstate: boolean('is_interstate').default(false).notNull(),
    reason: text('reason').notNull(),
    refundReference: varchar('refund_reference', { length: 80 }),
    status: varchar('status', { length: 24 }).default('draft').notNull(),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_fin_cdn_type').on(table.noteType),
    index('idx_fin_cdn_status').on(table.status),
  ],
);

export const financeBudgets = pgTable(
  'finance_budgets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    budgetNumber: varchar('budget_number', { length: 32 }).notNull().unique(),
    financialYear: varchar('financial_year', { length: 16 }).notNull(),
    periodMonth: integer('period_month'),
    scopeType: varchar('scope_type', { length: 32 }).notNull(),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    expenseCategoryId: uuid('expense_category_id'),
    amcContractId: uuid('amc_contract_id'),
    projectCode: varchar('project_code', { length: 64 }),
    allocatedAmount: numeric('allocated_amount', { precision: 14, scale: 2 }).notNull(),
    status: varchar('status', { length: 24 }).default('pending_approval').notNull(),
    notes: text('notes'),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_fin_budgets_fy').on(table.financialYear, table.scopeType)],
);

export const financeBudgetRevisions = pgTable('finance_budget_revisions', {
  id: uuid('id').defaultRandom().primaryKey(),
  budgetId: uuid('budget_id')
    .notNull()
    .references(() => financeBudgets.id, { onDelete: 'cascade' }),
  previousAmount: numeric('previous_amount', { precision: 14, scale: 2 }).notNull(),
  newAmount: numeric('new_amount', { precision: 14, scale: 2 }).notNull(),
  reason: text('reason').notNull(),
  isOverride: boolean('is_override').default(false).notNull(),
  approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const financeRecurringTemplates = pgTable('finance_recurring_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  templateCode: varchar('template_code', { length: 32 }).notNull().unique(),
  title: varchar('title', { length: 180 }).notNull(),
  direction: varchar('direction', { length: 24 }).notNull(),
  frequency: varchar('frequency', { length: 24 }).notNull(),
  startDate: date('start_date').notNull(),
  endDate: date('end_date'),
  nextExecutionDate: date('next_execution_date').notNull(),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  gstRatePercent: numeric('gst_rate_percent', { precision: 5, scale: 2 }).default('0').notNull(),
  customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  supplierId: uuid('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
  expenseCategoryId: uuid('expense_category_id'),
  incomeCategory: varchar('income_category', { length: 64 }),
  autoApprove: boolean('auto_approve').default(false).notNull(),
  isPaused: boolean('is_paused').default(false).notNull(),
  description: text('description'),
  ...actorColumns,
  ...auditTimestamps,
});

export const financeRecurringLogs = pgTable(
  'finance_recurring_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    templateId: uuid('template_id')
      .notNull()
      .references(() => financeRecurringTemplates.id, { onDelete: 'cascade' }),
    executionDate: date('execution_date').notNull(),
    status: varchar('status', { length: 24 }).notNull(),
    generatedEntityType: varchar('generated_entity_type', { length: 40 }),
    generatedEntityId: uuid('generated_entity_id'),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_fin_rec_template_exec_date').on(table.templateId, table.executionDate)],
);

export const financeApprovalRequests = pgTable(
  'finance_approval_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    entityType: varchar('entity_type', { length: 40 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    referenceNumber: varchar('reference_number', { length: 40 }).notNull(),
    stageLevel: integer('stage_level').default(1).notNull(),
    approverRoleCode: varchar('approver_role_code', { length: 64 }).notNull(),
    assignedUserId: uuid('assigned_user_id').references(() => users.id, { onDelete: 'set null' }),
    delegatedToUserId: uuid('delegated_to_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    amount: numeric('amount', { precision: 14, scale: 2 }).default('0').notNull(),
    decision: varchar('decision', { length: 24 }).default('pending').notNull(),
    isEmergency: boolean('is_emergency').default(false).notNull(),
    comments: text('comments'),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_fin_approvals_entity').on(table.entityType, table.entityId, table.decision)],
);

export const financeReminderLogs = pgTable(
  'finance_reminder_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reminderKey: varchar('reminder_key', { length: 160 }).notNull().unique(),
    sentAt: timestamp('sent_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_fin_reminder_logs_sent').on(table.sentAt)],
);
