import {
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
import { leads } from './crm.js';
import { customers, sites } from './customers.js';
import { employees } from './hr.js';
import { users } from './identity.js';

export const commercialDocumentTypeEnum = pgEnum('commercial_document_type', [
  'estimate',
  'contract',
  'invoice',
  'receipt',
  'work_order',
  'service_report',
]);

export const commercialDocumentStatusEnum = pgEnum('commercial_document_status', [
  'draft',
  'pending_approval',
  'approved',
  'issued',
  'sent',
  'viewed',
  'negotiation',
  'accepted',
  'rejected',
  'expired',
  'revised',
  'partially_paid',
  'paid',
  'cancelled',
]);

export const commercialDocuments = pgTable(
  'commercial_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentNumber: varchar('document_number', { length: 32 }).notNull().unique(),
    documentType: commercialDocumentTypeEnum('document_type').notNull(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    siteId: uuid('site_id').references(() => sites.id, { onDelete: 'set null' }),
    leadId: uuid('lead_id').references(() => leads.id, { onDelete: 'set null' }),
    enquiryId: uuid('enquiry_id'),
    opportunityId: uuid('opportunity_id'),
    amcOpportunityId: uuid('amc_opportunity_id'),
    amcContractId: uuid('amc_contract_id'),
    salesEmployeeId: uuid('sales_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    issueDate: date('issue_date').notNull(),
    dueDate: date('due_date'),
    validUntil: date('valid_until'),
    viewedAt: timestamp('viewed_at', { withTimezone: true }),
    revisionOfDocumentId: uuid('revision_of_document_id'),
    subject: varchar('subject', { length: 200 }).notNull(),
    status: commercialDocumentStatusEnum('status').default('draft').notNull(),
    subtotalAmount: numeric('subtotal_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    paidAmount: numeric('paid_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    approvedByUserId: uuid('approved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_commercial_docs_type').on(table.documentType),
    index('idx_commercial_docs_status').on(table.status),
    index('idx_commercial_docs_customer_id').on(table.customerId),
    index('idx_commercial_docs_issue_date').on(table.issueDate),
  ],
);

export const commercialDocumentItems = pgTable(
  'commercial_document_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => commercialDocuments.id, { onDelete: 'cascade' }),
    description: varchar('description', { length: 300 }).notNull(),
    quantity: numeric('quantity', { precision: 10, scale: 2 }).notNull(),
    unitPrice: numeric('unit_price', { precision: 14, scale: 2 }).notNull(),
    taxRatePercent: numeric('tax_rate_percent', { precision: 5, scale: 2 }).default('18').notNull(),
    lineSubtotal: numeric('line_subtotal', { precision: 14, scale: 2 }).notNull(),
    lineTax: numeric('line_tax', { precision: 14, scale: 2 }).notNull(),
    lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull(),
  },
  (table) => [index('idx_commercial_doc_items_doc_id').on(table.documentId)],
);
