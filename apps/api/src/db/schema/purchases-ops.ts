import {
  boolean,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps } from './base.js';
import { departments } from './hr.js';
import { items, units, warehouses } from './inventory.js';
import { purchaseOrders, purchaseRequests, suppliers } from './purchases.js';

export const rfqStatusEnum = pgEnum('purchase_rfq_status', [
  'draft',
  'sent',
  'awaiting_response',
  'partially_responded',
  'fully_responded',
  'closed',
  'cancelled',
]);

export const quotationStatusEnum = pgEnum('purchase_quotation_status', [
  'draft',
  'submitted',
  'selected',
  'partially_selected',
  'not_selected',
  'expired',
]);

export const purchaseBudgetStatusEnum = pgEnum('purchase_budget_status', [
  'draft',
  'pending_approval',
  'approved',
  'rejected',
  'revised',
]);

export const purchaseApprovalDecisionEnum = pgEnum('purchase_approval_decision', [
  'pending',
  'approved',
  'rejected',
  'sent_back',
]);

export const purchaseRequestItems = pgTable(
  'purchase_request_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    purchaseRequestId: uuid('purchase_request_id')
      .notNull()
      .references(() => purchaseRequests.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id').references(() => items.id, { onDelete: 'set null' }),
    itemName: varchar('item_name', { length: 180 }).notNull(),
    description: text('description'),
    unitId: uuid('unit_id').references(() => units.id, { onDelete: 'set null' }),
    requestedQuantity: numeric('requested_quantity', { precision: 14, scale: 2 }).notNull(),
    approvedQuantity: numeric('approved_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
    orderedQuantity: numeric('ordered_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
    estimatedUnitCost: numeric('estimated_unit_cost', { precision: 14, scale: 2 }).default('0').notNull(),
    remarks: text('remarks'),
  },
  (table) => [index('idx_pr_items_pr').on(table.purchaseRequestId)],
);

export const purchaseApprovals = pgTable(
  'purchase_approvals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    entityType: varchar('entity_type', { length: 48 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    referenceNumber: varchar('reference_number', { length: 48 }).notNull(),
    level: integer('level').default(1).notNull(),
    approverRoleCode: varchar('approver_role_code', { length: 64 }).notNull(),
    approverUserId: uuid('approver_user_id'),
    delegatedToUserId: uuid('delegated_to_user_id'),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    amount: numeric('amount', { precision: 14, scale: 2 }),
    decision: purchaseApprovalDecisionEnum('decision').default('pending').notNull(),
    comments: text('comments'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_purchase_approvals_entity').on(table.entityType, table.entityId),
    index('idx_purchase_approvals_decision').on(table.decision),
  ],
);

export const purchaseRfqs = pgTable(
  'purchase_rfqs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    rfqNumber: varchar('rfq_number', { length: 32 }).notNull().unique(),
    rfqDate: date('rfq_date').notNull(),
    submissionDeadline: date('submission_deadline').notNull(),
    requiredDeliveryDate: date('required_delivery_date'),
    purchaseRequestId: uuid('purchase_request_id').references(() => purchaseRequests.id, {
      onDelete: 'set null',
    }),
    warehouseId: uuid('warehouse_id').references(() => warehouses.id, { onDelete: 'set null' }),
    deliveryLocation: text('delivery_location'),
    paymentTerms: varchar('payment_terms', { length: 200 }),
    warrantyRequirements: text('warranty_requirements'),
    specifications: text('specifications'),
    termsAndConditions: text('terms_and_conditions'),
    attachmentMediaId: uuid('attachment_media_id'),
    status: rfqStatusEnum('status').default('draft').notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_rfq_status').on(table.status)],
);

export const purchaseRfqItems = pgTable('purchase_rfq_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  rfqId: uuid('rfq_id')
    .notNull()
    .references(() => purchaseRfqs.id, { onDelete: 'cascade' }),
  itemId: uuid('item_id').references(() => items.id, { onDelete: 'set null' }),
  itemName: varchar('item_name', { length: 180 }).notNull(),
  specification: text('specification'),
  quantity: numeric('quantity', { precision: 14, scale: 2 }).notNull(),
  unitCode: varchar('unit_code', { length: 16 }).default('NOS').notNull(),
});

export const purchaseRfqSuppliers = pgTable('purchase_rfq_suppliers', {
  id: uuid('id').defaultRandom().primaryKey(),
  rfqId: uuid('rfq_id')
    .notNull()
    .references(() => purchaseRfqs.id, { onDelete: 'cascade' }),
  supplierId: uuid('supplier_id')
    .notNull()
    .references(() => suppliers.id, { onDelete: 'restrict' }),
  emailSent: boolean('email_sent').default(false).notNull(),
  emailSentAt: timestamp('email_sent_at', { withTimezone: true }),
  emailStatusMessage: text('email_status_message'),
  responseStatus: varchar('response_status', { length: 32 }).default('pending').notNull(),
  negotiationRemarks: text('negotiation_remarks'),
  respondedAt: timestamp('responded_at', { withTimezone: true }),
});

export const supplierQuotations = pgTable(
  'supplier_quotations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    quotationCode: varchar('quotation_code', { length: 32 }).notNull().unique(),
    rfqId: uuid('rfq_id').references(() => purchaseRfqs.id, { onDelete: 'set null' }),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    quotationNumber: varchar('quotation_number', { length: 64 }).notNull(),
    quotationDate: date('quotation_date').notNull(),
    validUntil: date('valid_until'),
    shippingCharges: numeric('shipping_charges', { precision: 14, scale: 2 }).default('0').notNull(),
    additionalCharges: numeric('additional_charges', { precision: 14, scale: 2 }).default('0').notNull(),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    deliveryDays: integer('delivery_days').default(7).notNull(),
    warrantyTerms: text('warranty_terms'),
    paymentTerms: varchar('payment_terms', { length: 200 }),
    supplierRemarks: text('supplier_remarks'),
    negotiationNotes: text('negotiation_notes'),
    attachmentMediaId: uuid('attachment_media_id'),
    status: quotationStatusEnum('status').default('submitted').notNull(),
    isSelected: boolean('is_selected').default(false).notNull(),
    selectionLocked: boolean('selection_locked').default(false).notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_sup_quote_supplier').on(table.supplierId),
    index('idx_sup_quote_rfq').on(table.rfqId),
  ],
);

export const supplierQuotationItems = pgTable('supplier_quotation_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  quotationId: uuid('quotation_id')
    .notNull()
    .references(() => supplierQuotations.id, { onDelete: 'cascade' }),
  itemId: uuid('item_id').references(() => items.id, { onDelete: 'set null' }),
  itemName: varchar('item_name', { length: 180 }).notNull(),
  offeredQuantity: numeric('offered_quantity', { precision: 14, scale: 2 }).notNull(),
  unitPrice: numeric('unit_price', { precision: 14, scale: 2 }).notNull(),
  discountPercent: numeric('discount_percent', { precision: 5, scale: 2 }).default('0').notNull(),
  taxRate: numeric('tax_rate', { precision: 5, scale: 2 }).default('18').notNull(),
  taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).default('0').notNull(),
  lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull(),
  remarks: text('remarks'),
});

export const quotationComparisons = pgTable('quotation_comparisons', {
  id: uuid('id').defaultRandom().primaryKey(),
  comparisonNumber: varchar('comparison_number', { length: 32 }).notNull().unique(),
  rfqId: uuid('rfq_id').references(() => purchaseRfqs.id, { onDelete: 'set null' }),
  purchaseRequestId: uuid('purchase_request_id').references(() => purchaseRequests.id, {
    onDelete: 'set null',
  }),
  title: varchar('title', { length: 180 }).notNull(),
  selectionNotes: text('selection_notes'),
  status: varchar('status', { length: 32 }).default('pending_approval').notNull(),
  approvedBy: uuid('approved_by'),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  ...actorColumns,
  ...auditTimestamps,
});

export const quotationComparisonItems = pgTable('quotation_comparison_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  comparisonId: uuid('comparison_id')
    .notNull()
    .references(() => quotationComparisons.id, { onDelete: 'cascade' }),
  quotationId: uuid('quotation_id')
    .notNull()
    .references(() => supplierQuotations.id, { onDelete: 'cascade' }),
  quotationItemId: uuid('quotation_item_id')
    .notNull()
    .references(() => supplierQuotationItems.id, { onDelete: 'cascade' }),
  supplierId: uuid('supplier_id')
    .notNull()
    .references(() => suppliers.id, { onDelete: 'restrict' }),
  itemId: uuid('item_id').references(() => items.id, { onDelete: 'set null' }),
  itemName: varchar('item_name', { length: 180 }).notNull(),
  selectedQuantity: numeric('selected_quantity', { precision: 14, scale: 2 }).notNull(),
  unitPrice: numeric('unit_price', { precision: 14, scale: 2 }).notNull(),
  lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull(),
  isLowestPrice: boolean('is_lowest_price').default(true).notNull(),
  selectionReason: text('selection_reason'),
});

export const purchaseOrderRevisions = pgTable(
  'purchase_order_revisions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    purchaseOrderId: uuid('purchase_order_id')
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: 'cascade' }),
    revisionNumber: integer('revision_number').notNull(),
    amendmentReason: text('amendment_reason').notNull(),
    previousTotal: numeric('previous_total', { precision: 14, scale: 2 }).notNull(),
    newTotal: numeric('new_total', { precision: 14, scale: 2 }).notNull(),
    snapshotJson: text('snapshot_json'),
    changedBy: uuid('changed_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_po_revisions_po').on(table.purchaseOrderId)],
);

export const purchaseBudgets = pgTable(
  'purchase_budgets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    budgetNumber: varchar('budget_number', { length: 32 }).notNull().unique(),
    financialYear: varchar('financial_year', { length: 16 }).notNull(),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    projectCode: varchar('project_code', { length: 40 }),
    projectName: varchar('project_name', { length: 160 }),
    budgetCategory: varchar('budget_category', { length: 120 }).notNull(),
    allocatedAmount: numeric('allocated_amount', { precision: 14, scale: 2 }).notNull(),
    notes: text('notes'),
    status: purchaseBudgetStatusEnum('status').default('pending_approval').notNull(),
    approvedBy: uuid('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_purchase_budgets_fy').on(table.financialYear)],
);

export const purchaseBudgetRevisions = pgTable('purchase_budget_revisions', {
  id: uuid('id').defaultRandom().primaryKey(),
  budgetId: uuid('budget_id')
    .notNull()
    .references(() => purchaseBudgets.id, { onDelete: 'cascade' }),
  previousAmount: numeric('previous_amount', { precision: 14, scale: 2 }).notNull(),
  newAmount: numeric('new_amount', { precision: 14, scale: 2 }).notNull(),
  remarks: text('remarks'),
  changedBy: uuid('changed_by').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const supplierEvaluations = pgTable(
  'supplier_evaluations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'cascade' }),
    evaluationDate: date('evaluation_date').notNull(),
    qualityScore: integer('quality_score').notNull(),
    deliveryScore: integer('delivery_score').notNull(),
    pricingScore: integer('pricing_score').notNull(),
    communicationScore: integer('communication_score').notNull(),
    supportScore: integer('support_score').notNull(),
    overallScore: numeric('overall_score', { precision: 4, scale: 2 }).notNull(),
    remarks: text('remarks'),
    evaluatorUserId: uuid('evaluator_user_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_supplier_evals_supplier').on(table.supplierId)],
);

export const purchaseReminderLogs = pgTable(
  'purchase_reminder_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reminderKey: varchar('reminder_key', { length: 160 }).notNull().unique(),
    entityType: varchar('entity_type', { length: 48 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    triggerDate: date('trigger_date').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_purchase_reminder_entity').on(table.entityType, table.entityId)],
);
