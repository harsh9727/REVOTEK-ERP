import {
  boolean,
  date,
  index,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';
import { customers } from './customers.js';
import { commercialDocuments } from './documents.js';
import { departments, employees } from './hr.js';
import { supplierInvoices, suppliers } from './purchases.js';

export const expenseStatusEnum = pgEnum('expense_status', [
  'draft',
  'submitted',
  'pending',
  'pending_approval',
  'approved',
  'rejected',
  'partially_paid',
  'fully_paid',
  'cancelled',
]);

export const paymentModeEnum = pgEnum('payment_mode', [
  'bank_transfer',
  'upi',
  'cheque',
  'cash',
  'card',
  'neft',
  'rtgs',
  'imps',
  'other',
]);

export const expenseCategories = pgTable('expense_categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull().unique(),
  description: text('description'),
  isActive: boolean('is_active').default(true).notNull(),
  ...actorColumns,
  ...auditTimestamps,
});

export const expenses = pgTable(
  'expenses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    expenseNumber: varchar('expense_number', { length: 32 }).notNull().unique(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => expenseCategories.id, { onDelete: 'restrict' }),
    subcategory: varchar('subcategory', { length: 100 }),
    expenseType: varchar('expense_type', { length: 40 }).default('standard').notNull(),
    expenseDate: date('expense_date').notNull(),
    vendorName: varchar('vendor_name', { length: 160 }).notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    taxableAmount: numeric('taxable_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    gstRatePercent: numeric('gst_rate_percent', { precision: 5, scale: 2 }).default('0').notNull(),
    gstAmount: numeric('gst_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    cgstAmount: numeric('cgst_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    sgstAmount: numeric('sgst_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    igstAmount: numeric('igst_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    paidAmount: numeric('paid_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    billNumber: varchar('bill_number', { length: 64 }),
    duplicateFlag: boolean('duplicate_flag').default(false).notNull(),
    paymentMode: paymentModeEnum('payment_mode'),
    accountId: uuid('account_id'),
    employeeId: uuid('employee_id').references(() => employees.id, { onDelete: 'set null' }),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    supplierId: uuid('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
    supplierInvoiceId: uuid('supplier_invoice_id').references(() => supplierInvoices.id, {
      onDelete: 'set null',
    }),
    payrollRunId: uuid('payroll_run_id'),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    siteId: uuid('site_id'),
    projectCode: varchar('project_code', { length: 64 }),
    attachmentMediaId: uuid('attachment_media_id'),
    recurringTemplateId: uuid('recurring_template_id'),
    description: text('description').notNull(),
    status: expenseStatusEnum('status').default('pending').notNull(),
    approvedBy: uuid('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    cancellationReason: text('cancellation_reason'),
    amcContractId: uuid('amc_contract_id'),
    amcVisitId: uuid('amc_visit_id'),
    taskId: uuid('task_id'),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_expenses_status').on(table.status),
    index('idx_expenses_date').on(table.expenseDate),
    index('idx_expenses_department_id').on(table.departmentId),
    index('idx_expenses_employee_id').on(table.employeeId),
    index('idx_expenses_amc_contract_id').on(table.amcContractId),
  ],
);

export const customerPayments = pgTable(
  'customer_payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    receiptNumber: varchar('receipt_number', { length: 32 }).notNull().unique(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    invoiceDocumentId: uuid('invoice_document_id').references(() => commercialDocuments.id, {
      onDelete: 'restrict',
    }),
    paymentDate: date('payment_date').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    allocatedAmount: numeric('allocated_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    unallocatedAmount: numeric('unallocated_amount', { precision: 14, scale: 2 })
      .default('0')
      .notNull(),
    bankCharges: numeric('bank_charges', { precision: 14, scale: 2 }).default('0').notNull(),
    paymentMode: paymentModeEnum('payment_mode').default('bank_transfer').notNull(),
    accountId: uuid('account_id'),
    status: varchar('status', { length: 32 }).default('confirmed').notNull(),
    referenceNo: varchar('reference_no', { length: 80 }),
    proofMediaId: uuid('proof_media_id'),
    verifiedBy: uuid('verified_by'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    reversedBy: uuid('reversed_by'),
    reversedAt: timestamp('reversed_at', { withTimezone: true }),
    reversalReason: text('reversal_reason'),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_cust_pay_customer_id').on(table.customerId),
    index('idx_cust_pay_date').on(table.paymentDate),
  ],
);

export const supplierPayments = pgTable(
  'supplier_payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    voucherNumber: varchar('voucher_number', { length: 32 }).notNull().unique(),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    supplierInvoiceId: uuid('supplier_invoice_id').references(() => supplierInvoices.id, {
      onDelete: 'restrict',
    }),
    paymentDate: date('payment_date').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    allocatedAmount: numeric('allocated_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    unallocatedAmount: numeric('unallocated_amount', { precision: 14, scale: 2 })
      .default('0')
      .notNull(),
    paymentMode: paymentModeEnum('payment_mode').default('bank_transfer').notNull(),
    accountId: uuid('account_id'),
    status: varchar('status', { length: 32 }).default('confirmed').notNull(),
    referenceNo: varchar('reference_no', { length: 80 }),
    proofMediaId: uuid('proof_media_id'),
    reversedBy: uuid('reversed_by'),
    reversedAt: timestamp('reversed_at', { withTimezone: true }),
    reversalReason: text('reversal_reason'),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_sup_pay_supplier_id').on(table.supplierId),
    index('idx_sup_pay_date').on(table.paymentDate),
  ],
);
