import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';
import { amcContracts } from './amc.js';
import { customers, elevators, sites } from './customers.js';
import { departments, employees } from './hr.js';
import { items, warehouses } from './inventory.js';
import { tasks } from './tasks.js';
import { serviceComplaints } from './tasks-field.js';

export const purchaseRequestStatusEnum = pgEnum('purchase_request_status', [
  'draft',
  'submitted',
  'pending_approval',
  'approved',
  'partially_converted',
  'converted',
  'rejected',
  'cancelled',
]);

export const purchaseRequestTypeEnum = pgEnum('purchase_request_type', [
  'general_purchase',
  'inventory_replenishment',
  'project_purchase',
  'elevator_installation',
  'amc_material_purchase',
  'repair_breakdown',
  'office_supplies',
  'tools_equipment',
  'emergency_purchase',
]);

export const purchasePriorityEnum = pgEnum('purchase_priority', [
  'low',
  'medium',
  'high',
  'urgent',
]);

export const purchaseOrderStatusEnum = pgEnum('purchase_order_status', [
  'draft',
  'pending_approval',
  'approved',
  'sent_to_supplier',
  'acknowledged',
  'in_progress',
  'partially_received',
  'received',
  'closed',
  'cancelled',
]);

export const supplierInvoiceStatusEnum = pgEnum('supplier_invoice_status', [
  'pending',
  'partially_paid',
  'paid',
]);

export const invoiceVerificationStatusEnum = pgEnum('invoice_verification_status', [
  'not_received',
  'pending_verification',
  'verified',
  'discrepancy',
  'rejected',
  'sent_to_finance',
]);

export const suppliers = pgTable('suppliers', {
  id: uuid('id').defaultRandom().primaryKey(),
  supplierCode: varchar('supplier_code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 180 }).notNull(),
  companyName: varchar('company_name', { length: 180 }),
  contactPerson: varchar('contact_person', { length: 120 }),
  email: varchar('email', { length: 160 }),
  phone: varchar('phone', { length: 24 }).notNull(),
  alternatePhone: varchar('alternate_phone', { length: 24 }),
  gstin: varchar('gstin', { length: 24 }),
  panNumber: varchar('pan_number', { length: 20 }),
  address: text('address'),
  billingAddress: text('billing_address'),
  shippingAddress: text('shipping_address'),
  state: varchar('state', { length: 80 }),
  city: varchar('city', { length: 80 }),
  pinCode: varchar('pin_code', { length: 16 }),
  paymentTerms: varchar('payment_terms', { length: 160 }),
  creditPeriodDays: integer('credit_period_days').default(30).notNull(),
  bankName: varchar('bank_name', { length: 120 }),
  bankAccountNumber: varchar('bank_account_number', { length: 40 }),
  bankIfscCode: varchar('bank_ifsc_code', { length: 20 }),
  bankBranch: varchar('bank_branch', { length: 120 }),
  supplierCategory: varchar('supplier_category', { length: 120 }),
  suppliedProductsSummary: text('supplied_products_summary'),
  notes: text('notes'),
  rating: numeric('rating', { precision: 4, scale: 2 }),
  isActive: boolean('is_active').default(true).notNull(),
  ...actorColumns,
  ...auditTimestamps,
  ...softDeleteTimestamp,
});

export const purchaseRequests = pgTable('purchase_requests', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestNumber: varchar('request_number', { length: 32 }).notNull().unique(),
  departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
  requestedByEmployeeId: uuid('requested_by_employee_id').references(() => employees.id, {
    onDelete: 'set null',
  }),
  requestType: purchaseRequestTypeEnum('request_type').default('general_purchase').notNull(),
  priority: purchasePriorityEnum('priority').default('medium').notNull(),
  warehouseId: uuid('warehouse_id').references(() => warehouses.id, { onDelete: 'set null' }),
  projectCode: varchar('project_code', { length: 40 }),
  projectName: varchar('project_name', { length: 160 }),
  customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  siteId: uuid('site_id').references(() => sites.id, { onDelete: 'set null' }),
  buildingName: varchar('building_name', { length: 120 }),
  elevatorId: uuid('elevator_id').references(() => elevators.id, { onDelete: 'set null' }),
  taskId: uuid('task_id').references(() => tasks.id, { onDelete: 'set null' }),
  amcContractId: uuid('amc_contract_id').references(() => amcContracts.id, { onDelete: 'set null' }),
  complaintId: uuid('complaint_id').references(() => serviceComplaints.id, { onDelete: 'set null' }),
  requestedDate: date('requested_date').notNull(),
  requiredByDate: date('required_by_date').notNull(),
  estimatedBudget: numeric('estimated_budget', { precision: 14, scale: 2 }).default('0').notNull(),
  justification: text('justification'),
  attachmentMediaId: uuid('attachment_media_id'),
  status: purchaseRequestStatusEnum('status').default('pending_approval').notNull(),
  notes: text('notes').notNull(),
  approvalRemarks: text('approval_remarks'),
  revisionComments: text('revision_comments'),
  approvedBy: uuid('approved_by'),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  ...actorColumns,
  ...auditTimestamps,
  ...softDeleteTimestamp,
});

export const purchaseOrders = pgTable(
  'purchase_orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    poNumber: varchar('po_number', { length: 32 }).notNull().unique(),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    purchaseRequestId: uuid('purchase_request_id').references(() => purchaseRequests.id, {
      onDelete: 'set null',
    }),
    rfqId: uuid('rfq_id'),
    quotationId: uuid('quotation_id'),
    warehouseId: uuid('warehouse_id').references(() => warehouses.id, { onDelete: 'set null' }),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    budgetId: uuid('budget_id'),
    budgetOverrideApprovedBy: uuid('budget_override_approved_by'),
    budgetOverrideReason: text('budget_override_reason'),
    projectCode: varchar('project_code', { length: 40 }),
    projectName: varchar('project_name', { length: 160 }),
    orderDate: date('order_date').notNull(),
    expectedDate: date('expected_date'),
    supplierContact: varchar('supplier_contact', { length: 160 }),
    billingAddress: text('billing_address'),
    deliveryAddress: text('delivery_address'),
    status: purchaseOrderStatusEnum('status').default('pending_approval').notNull(),
    subtotalAmount: numeric('subtotal_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    cgstAmount: numeric('cgst_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    sgstAmount: numeric('sgst_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    igstAmount: numeric('igst_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    shippingCharges: numeric('shipping_charges', { precision: 14, scale: 2 }).default('0').notNull(),
    otherCharges: numeric('other_charges', { precision: 14, scale: 2 }).default('0').notNull(),
    roundOffAmount: numeric('round_off_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    paymentTerms: varchar('payment_terms', { length: 200 }),
    deliveryTerms: varchar('delivery_terms', { length: 200 }),
    warrantyTerms: varchar('warranty_terms', { length: 200 }),
    qualityRequirements: text('quality_requirements'),
    cancellationTerms: text('cancellation_terms'),
    cancellationReason: text('cancellation_reason'),
    currentRevision: integer('current_revision').default(1).notNull(),
    notes: text('notes'),
    approvedBy: uuid('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [index('idx_purchase_orders_supplier').on(table.supplierId)],
);

export const purchaseOrderItems = pgTable(
  'purchase_order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    purchaseOrderId: uuid('purchase_order_id')
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'restrict' }),
    prItemId: uuid('pr_item_id'),
    description: text('description'),
    hsnCode: varchar('hsn_code', { length: 24 }),
    orderedQuantity: numeric('ordered_quantity', { precision: 14, scale: 2 }).notNull(),
    receivedQuantity: numeric('received_quantity', { precision: 14, scale: 2 })
      .default('0')
      .notNull(),
    unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull(),
    discountPercent: numeric('discount_percent', { precision: 5, scale: 2 }).default('0').notNull(),
    discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    taxableAmount: numeric('taxable_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    taxRate: numeric('tax_rate', { precision: 5, scale: 2 }).default('18').notNull(),
    gstAmount: numeric('gst_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    additionalCharges: numeric('additional_charges', { precision: 14, scale: 2 }).default('0').notNull(),
    lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull(),
  },
  (table) => [index('idx_po_items_order_id').on(table.purchaseOrderId)],
);

export const grnStatusEnum = pgEnum('grn_status', [
  'draft',
  'pending_verification',
  'partially_received',
  'fully_received',
  'rejected',
  'completed',
]);

export const goodsReceipts = pgTable('goods_receipts', {
  id: uuid('id').defaultRandom().primaryKey(),
  grnNumber: varchar('grn_number', { length: 32 }).notNull().unique(),
  purchaseOrderId: uuid('purchase_order_id')
    .notNull()
    .references(() => purchaseOrders.id, { onDelete: 'restrict' }),
  supplierId: uuid('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
  warehouseId: uuid('warehouse_id')
    .notNull()
    .references(() => warehouses.id, { onDelete: 'restrict' }),
  receivedDate: date('received_date').notNull(),
  challanNumber: varchar('challan_number', { length: 80 }),
  invoiceReference: varchar('invoice_reference', { length: 80 }),
  warrantySummary: varchar('warranty_summary', { length: 300 }),
  attachmentMediaId: uuid('attachment_media_id'),
  status: grnStatusEnum('status').default('completed').notNull(),
  notes: text('notes'),
  receivedBy: uuid('received_by').notNull(),
  verifiedByUserId: uuid('verified_by_user_id'),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  rejectionReason: text('rejection_reason'),
  ...auditTimestamps,
});

export const goodsReceiptItems = pgTable('goods_receipt_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  goodsReceiptId: uuid('goods_receipt_id')
    .notNull()
    .references(() => goodsReceipts.id, { onDelete: 'cascade' }),
  purchaseOrderItemId: uuid('purchase_order_item_id')
    .notNull()
    .references(() => purchaseOrderItems.id, { onDelete: 'restrict' }),
  itemId: uuid('item_id')
    .notNull()
    .references(() => items.id, { onDelete: 'restrict' }),
  orderedQuantity: numeric('ordered_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
  receivedQuantity: numeric('received_quantity', { precision: 14, scale: 2 }).notNull(),
  acceptedQuantity: numeric('accepted_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
  rejectedQuantity: numeric('rejected_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
  damagedQuantity: numeric('damaged_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
  pendingQuantity: numeric('pending_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
  batchNumber: varchar('batch_number', { length: 80 }),
  serialNumbers: jsonb('serial_numbers').$type<string[]>().default([]).notNull(),
  unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).default('0').notNull(),
  remarks: text('remarks'),
});

export const supplierInvoices = pgTable('supplier_invoices', {
  id: uuid('id').defaultRandom().primaryKey(),
  invoiceNumber: varchar('invoice_number', { length: 32 }).notNull().unique(),
  supplierId: uuid('supplier_id')
    .notNull()
    .references(() => suppliers.id, { onDelete: 'restrict' }),
  purchaseOrderId: uuid('purchase_order_id').references(() => purchaseOrders.id, {
    onDelete: 'set null',
  }),
  grnId: uuid('grn_id').references(() => goodsReceipts.id, { onDelete: 'set null' }),
  supplierBillNo: varchar('supplier_bill_no', { length: 80 }).notNull(),
  invoiceDate: date('invoice_date').notNull(),
  dueDate: date('due_date').notNull(),
  subtotalAmount: numeric('subtotal_amount', { precision: 14, scale: 2 }).notNull(),
  discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).default('0').notNull(),
  taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).notNull(),
  otherCharges: numeric('other_charges', { precision: 14, scale: 2 }).default('0').notNull(),
  totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
  paidAmount: numeric('paid_amount', { precision: 14, scale: 2 }).default('0').notNull(),
  status: supplierInvoiceStatusEnum('status').default('pending').notNull(),
  verificationStatus: invoiceVerificationStatusEnum('verification_status')
    .default('pending_verification')
    .notNull(),
  discrepancyNotes: text('discrepancy_notes'),
  attachmentMediaId: uuid('attachment_media_id'),
  verifiedBy: uuid('verified_by'),
  verifiedAt: timestamp('verified_at', { withTimezone: true }),
  notes: text('notes'),
  ...actorColumns,
  ...auditTimestamps,
  ...softDeleteTimestamp,
});

export const purchaseReturns = pgTable('purchase_returns', {
  id: uuid('id').defaultRandom().primaryKey(),
  returnNumber: varchar('return_number', { length: 32 }).notNull().unique(),
  supplierId: uuid('supplier_id')
    .notNull()
    .references(() => suppliers.id, { onDelete: 'restrict' }),
  warehouseId: uuid('warehouse_id')
    .notNull()
    .references(() => warehouses.id, { onDelete: 'restrict' }),
  purchaseOrderId: uuid('purchase_order_id').references(() => purchaseOrders.id, {
    onDelete: 'set null',
  }),
  grnId: uuid('grn_id').references(() => goodsReceipts.id, { onDelete: 'set null' }),
  supplierInvoiceId: uuid('supplier_invoice_id').references(() => supplierInvoices.id, {
    onDelete: 'set null',
  }),
  returnDate: date('return_date').notNull(),
  itemId: uuid('item_id')
    .notNull()
    .references(() => items.id, { onDelete: 'restrict' }),
  quantity: numeric('quantity', { precision: 14, scale: 2 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull(),
  returnAmount: numeric('return_amount', { precision: 14, scale: 2 }).notNull(),
  reasonCode: varchar('reason_code', { length: 48 }).default('damaged_material').notNull(),
  returnCondition: varchar('return_condition', { length: 120 }),
  challanNumber: varchar('challan_number', { length: 80 }),
  creditNoteReference: varchar('credit_note_reference', { length: 80 }),
  supportingMediaId: uuid('supporting_media_id'),
  stockMovementId: uuid('stock_movement_id'),
  approvedBy: uuid('approved_by'),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  approvalRemarks: text('approval_remarks'),
  reason: text('reason').notNull(),
  status: varchar('status', { length: 32 }).default('recorded').notNull(),
  ...actorColumns,
  ...auditTimestamps,
});
