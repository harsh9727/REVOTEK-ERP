import {
  boolean,
  date,
  index,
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
import { departments } from './hr.js';
import { items, warehouses } from './inventory.js';

export const purchaseRequestStatusEnum = pgEnum('purchase_request_status', [
  'draft',
  'pending_approval',
  'approved',
  'rejected',
  'converted',
]);

export const purchaseOrderStatusEnum = pgEnum('purchase_order_status', [
  'draft',
  'pending_approval',
  'approved',
  'partially_received',
  'received',
  'cancelled',
]);

export const supplierInvoiceStatusEnum = pgEnum('supplier_invoice_status', [
  'pending',
  'partially_paid',
  'paid',
]);

export const suppliers = pgTable('suppliers', {
  id: uuid('id').defaultRandom().primaryKey(),
  supplierCode: varchar('supplier_code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 180 }).notNull(),
  contactPerson: varchar('contact_person', { length: 120 }),
  email: varchar('email', { length: 160 }),
  phone: varchar('phone', { length: 24 }).notNull(),
  gstin: varchar('gstin', { length: 24 }),
  address: text('address'),
  isActive: boolean('is_active').default(true).notNull(),
  ...actorColumns,
  ...auditTimestamps,
  ...softDeleteTimestamp,
});

export const purchaseRequests = pgTable('purchase_requests', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestNumber: varchar('request_number', { length: 32 }).notNull().unique(),
  departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
  requestedDate: date('requested_date').notNull(),
  requiredByDate: date('required_by_date').notNull(),
  status: purchaseRequestStatusEnum('status').default('pending_approval').notNull(),
  notes: text('notes').notNull(),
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
    orderDate: date('order_date').notNull(),
    expectedDate: date('expected_date'),
    status: purchaseOrderStatusEnum('status').default('pending_approval').notNull(),
    subtotalAmount: numeric('subtotal_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    notes: text('notes'),
    approvedBy: uuid('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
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
    orderedQuantity: numeric('ordered_quantity', { precision: 14, scale: 2 }).notNull(),
    receivedQuantity: numeric('received_quantity', { precision: 14, scale: 2 })
      .default('0')
      .notNull(),
    unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull(),
    taxRate: numeric('tax_rate', { precision: 5, scale: 2 }).default('18').notNull(),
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
  supplierBillNo: varchar('supplier_bill_no', { length: 80 }).notNull(),
  invoiceDate: date('invoice_date').notNull(),
  dueDate: date('due_date').notNull(),
  subtotalAmount: numeric('subtotal_amount', { precision: 14, scale: 2 }).notNull(),
  taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).notNull(),
  totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
  paidAmount: numeric('paid_amount', { precision: 14, scale: 2 }).default('0').notNull(),
  status: supplierInvoiceStatusEnum('status').default('pending').notNull(),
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
  returnDate: date('return_date').notNull(),
  itemId: uuid('item_id')
    .notNull()
    .references(() => items.id, { onDelete: 'restrict' }),
  quantity: numeric('quantity', { precision: 14, scale: 2 }).notNull(),
  unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull(),
  returnAmount: numeric('return_amount', { precision: 14, scale: 2 }).notNull(),
  reason: text('reason').notNull(),
  status: varchar('status', { length: 24 }).default('recorded').notNull(),
  ...actorColumns,
  ...auditTimestamps,
});
