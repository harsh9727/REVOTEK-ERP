import {
  boolean,
  date,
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
import { supplierInvoices, suppliers } from './purchases.js';

export const expenseStatusEnum = pgEnum('expense_status', ['pending', 'approved', 'rejected']);

export const paymentModeEnum = pgEnum('payment_mode', [
  'bank_transfer',
  'upi',
  'cheque',
  'cash',
  'card',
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

export const expenses = pgTable('expenses', {
  id: uuid('id').defaultRandom().primaryKey(),
  expenseNumber: varchar('expense_number', { length: 32 }).notNull().unique(),
  categoryId: uuid('category_id')
    .notNull()
    .references(() => expenseCategories.id, { onDelete: 'restrict' }),
  expenseDate: date('expense_date').notNull(),
  vendorName: varchar('vendor_name', { length: 160 }).notNull(),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  description: text('description').notNull(),
  status: expenseStatusEnum('status').default('pending').notNull(),
  approvedBy: uuid('approved_by'),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  amcContractId: uuid('amc_contract_id'),
  amcVisitId: uuid('amc_visit_id'),
  taskId: uuid('task_id'),
  ...actorColumns,
  ...auditTimestamps,
  ...softDeleteTimestamp,
});

export const customerPayments = pgTable('customer_payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  receiptNumber: varchar('receipt_number', { length: 32 }).notNull().unique(),
  customerId: uuid('customer_id')
    .notNull()
    .references(() => customers.id, { onDelete: 'restrict' }),
  invoiceDocumentId: uuid('invoice_document_id')
    .notNull()
    .references(() => commercialDocuments.id, { onDelete: 'restrict' }),
  paymentDate: date('payment_date').notNull(),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  paymentMode: paymentModeEnum('payment_mode').default('bank_transfer').notNull(),
  referenceNo: varchar('reference_no', { length: 80 }),
  notes: text('notes'),
  ...actorColumns,
  ...auditTimestamps,
});

export const supplierPayments = pgTable('supplier_payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  voucherNumber: varchar('voucher_number', { length: 32 }).notNull().unique(),
  supplierId: uuid('supplier_id')
    .notNull()
    .references(() => suppliers.id, { onDelete: 'restrict' }),
  supplierInvoiceId: uuid('supplier_invoice_id')
    .notNull()
    .references(() => supplierInvoices.id, { onDelete: 'restrict' }),
  paymentDate: date('payment_date').notNull(),
  amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
  paymentMode: paymentModeEnum('payment_mode').default('bank_transfer').notNull(),
  referenceNo: varchar('reference_no', { length: 80 }),
  notes: text('notes'),
  ...actorColumns,
  ...auditTimestamps,
});
