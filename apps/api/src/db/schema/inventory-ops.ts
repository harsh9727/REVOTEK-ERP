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
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { amcContracts } from './amc.js';
import { actorColumns, auditTimestamps } from './base.js';
import { customers, elevators, sites } from './customers.js';
import { departments, employees } from './hr.js';
import { items, stockMovements, warehouses } from './inventory.js';
import { suppliers } from './purchases.js';
import { tasks } from './tasks.js';
import { serviceComplaints } from './tasks-field.js';

export const invIssueTypeEnum = pgEnum('inv_issue_type', [
  'employee',
  'technician',
  'project',
  'site',
  'amc_service',
  'repair',
  'installation',
  'emergency_breakdown',
]);

export const invIssueStatusEnum = pgEnum('inv_issue_status', [
  'requested',
  'approved',
  'rejected',
  'partially_issued',
  'issued',
  'acknowledged',
  'closed',
  'cancelled',
]);

export const invReturnConditionEnum = pgEnum('inv_return_condition', [
  'good',
  'damaged',
  'defective',
  'under_inspection',
  'scrap',
]);

export const invReturnStatusEnum = pgEnum('inv_return_status', [
  'pending_verification',
  'verified',
  'rejected',
]);

export const invTransferStatusEnum = pgEnum('inv_transfer_status', [
  'draft',
  'pending_approval',
  'approved',
  'dispatched',
  'partially_received',
  'received',
  'cancelled',
]);

export const invAdjustmentReasonEnum = pgEnum('inv_adjustment_reason', [
  'physical_stock_difference',
  'data_entry_correction',
  'damaged_material',
  'lost_material',
  'expired_material',
  'opening_stock_correction',
  'other',
]);

export const invAdjustmentStatusEnum = pgEnum('inv_adjustment_status', [
  'pending_approval',
  'approved',
  'rejected',
  'reversed',
]);

export const invSerialStatusEnum = pgEnum('inv_serial_status', [
  'in_stock',
  'reserved',
  'issued',
  'installed',
  'under_repair',
  'returned',
  'damaged',
  'scrapped',
]);

export const invToolStatusEnum = pgEnum('inv_tool_status', [
  'available',
  'assigned',
  'under_maintenance',
  'damaged',
  'lost',
  'retired',
]);

export const invReservationStatusEnum = pgEnum('inv_reservation_status', [
  'active',
  'partially_issued',
  'converted',
  'released',
  'expired',
  'cancelled',
]);

export const inventoryMaterialIssues = pgTable(
  'inventory_material_issues',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    issueNumber: varchar('issue_number', { length: 32 }).notNull().unique(),
    issueType: invIssueTypeEnum('issue_type').default('technician').notNull(),
    issueDate: date('issue_date').notNull(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'restrict' }),
    employeeId: uuid('employee_id').references(() => employees.id, { onDelete: 'set null' }),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    siteId: uuid('site_id').references(() => sites.id, { onDelete: 'set null' }),
    buildingName: varchar('building_name', { length: 120 }),
    elevatorId: uuid('elevator_id').references(() => elevators.id, { onDelete: 'set null' }),
    taskId: uuid('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    amcContractId: uuid('amc_contract_id').references(() => amcContracts.id, {
      onDelete: 'set null',
    }),
    complaintId: uuid('complaint_id').references(() => serviceComplaints.id, {
      onDelete: 'set null',
    }),
    purpose: text('purpose').notNull(),
    remarks: text('remarks'),
    attachmentMediaId: uuid('attachment_media_id'),
    status: invIssueStatusEnum('status').default('requested').notNull(),
    approvedByUserId: uuid('approved_by_user_id'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    issuedByUserId: uuid('issued_by_user_id'),
    issuedAt: timestamp('issued_at', { withTimezone: true }),
    acknowledgedByEmployeeId: uuid('acknowledged_by_employee_id'),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    acknowledgementRemarks: text('acknowledgement_remarks'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_inv_issues_status').on(table.status),
    index('idx_inv_issues_emp').on(table.employeeId),
    index('idx_inv_issues_wh').on(table.warehouseId),
  ],
);

export const inventoryMaterialIssueItems = pgTable(
  'inventory_material_issue_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    materialIssueId: uuid('material_issue_id')
      .notNull()
      .references(() => inventoryMaterialIssues.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'restrict' }),
    requestedQuantity: numeric('requested_quantity', { precision: 14, scale: 2 }).notNull(),
    approvedQuantity: numeric('approved_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
    issuedQuantity: numeric('issued_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
    usedQuantity: numeric('used_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
    returnedQuantity: numeric('returned_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
    damagedQuantity: numeric('damaged_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
    unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).default('0').notNull(),
    serialNumber: varchar('serial_number', { length: 80 }),
    batchNumber: varchar('batch_number', { length: 80 }),
    movementId: uuid('movement_id').references(() => stockMovements.id, { onDelete: 'set null' }),
    remarks: text('remarks'),
  },
  (table) => [index('idx_inv_issue_items_issue').on(table.materialIssueId)],
);

export const inventoryMaterialReturns = pgTable(
  'inventory_material_returns',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    returnNumber: varchar('return_number', { length: 32 }).notNull().unique(),
    materialIssueId: uuid('material_issue_id')
      .notNull()
      .references(() => inventoryMaterialIssues.id, { onDelete: 'restrict' }),
    returnDate: date('return_date').notNull(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'restrict' }),
    employeeId: uuid('employee_id').references(() => employees.id, { onDelete: 'set null' }),
    reason: text('reason').notNull(),
    photoMediaId: uuid('photo_media_id'),
    remarks: text('remarks'),
    status: invReturnStatusEnum('status').default('pending_verification').notNull(),
    verifiedByUserId: uuid('verified_by_user_id'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    verificationRemarks: text('verification_remarks'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_inv_returns_issue').on(table.materialIssueId)],
);

export const inventoryMaterialReturnItems = pgTable('inventory_material_return_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  materialReturnId: uuid('material_return_id')
    .notNull()
    .references(() => inventoryMaterialReturns.id, { onDelete: 'cascade' }),
  issueItemId: uuid('issue_item_id')
    .notNull()
    .references(() => inventoryMaterialIssueItems.id, { onDelete: 'restrict' }),
  itemId: uuid('item_id')
    .notNull()
    .references(() => items.id, { onDelete: 'restrict' }),
  usedQuantity: numeric('used_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
  returnQuantity: numeric('return_quantity', { precision: 14, scale: 2 }).notNull(),
  condition: invReturnConditionEnum('condition').default('good').notNull(),
  serialNumber: varchar('serial_number', { length: 80 }),
  movementId: uuid('movement_id').references(() => stockMovements.id, { onDelete: 'set null' }),
  remarks: text('remarks'),
});

export const inventoryStockTransfers = pgTable(
  'inventory_stock_transfers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    transferNumber: varchar('transfer_number', { length: 32 }).notNull().unique(),
    sourceWarehouseId: uuid('source_warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'restrict' }),
    destinationWarehouseId: uuid('destination_warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'restrict' }),
    transferDate: date('transfer_date').notNull(),
    transportDetails: varchar('transport_details', { length: 300 }),
    remarks: text('remarks'),
    attachmentMediaId: uuid('attachment_media_id'),
    status: invTransferStatusEnum('status').default('pending_approval').notNull(),
    approvedByUserId: uuid('approved_by_user_id'),
    dispatchedByUserId: uuid('dispatched_by_user_id'),
    dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
    receivedByUserId: uuid('received_by_user_id'),
    receivedAt: timestamp('received_at', { withTimezone: true }),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_inv_transfers_status').on(table.status)],
);

export const inventoryStockTransferItems = pgTable('inventory_stock_transfer_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  transferId: uuid('transfer_id')
    .notNull()
    .references(() => inventoryStockTransfers.id, { onDelete: 'cascade' }),
  itemId: uuid('item_id')
    .notNull()
    .references(() => items.id, { onDelete: 'restrict' }),
  transferQuantity: numeric('transfer_quantity', { precision: 14, scale: 2 }).notNull(),
  receivedQuantity: numeric('received_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
  damagedQuantity: numeric('damaged_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
  shortageQuantity: numeric('shortage_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
  serialNumber: varchar('serial_number', { length: 80 }),
  batchNumber: varchar('batch_number', { length: 80 }),
  outMovementId: uuid('out_movement_id'),
  inMovementId: uuid('in_movement_id'),
});

export const inventoryStockAdjustments = pgTable(
  'inventory_stock_adjustments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    adjustmentNumber: varchar('adjustment_number', { length: 32 }).notNull().unique(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'restrict' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'restrict' }),
    systemQuantity: numeric('system_quantity', { precision: 14, scale: 2 }).notNull(),
    physicalQuantity: numeric('physical_quantity', { precision: 14, scale: 2 }).notNull(),
    differenceQuantity: numeric('difference_quantity', { precision: 14, scale: 2 }).notNull(),
    reasonCode: invAdjustmentReasonEnum('reason_code').notNull(),
    reasonNotes: text('reason_notes').notNull(),
    attachmentMediaId: uuid('attachment_media_id'),
    status: invAdjustmentStatusEnum('status').default('pending_approval').notNull(),
    movementId: uuid('movement_id').references(() => stockMovements.id, { onDelete: 'set null' }),
    reversalMovementId: uuid('reversal_movement_id'),
    approvedByUserId: uuid('approved_by_user_id'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    decisionRemarks: text('decision_remarks'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_inv_adjustments_status').on(table.status)],
);

export const inventoryReservations = pgTable(
  'inventory_reservations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reservationNumber: varchar('reservation_number', { length: 32 }).notNull().unique(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'restrict' }),
    taskId: uuid('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    siteId: uuid('site_id').references(() => sites.id, { onDelete: 'set null' }),
    elevatorId: uuid('elevator_id').references(() => elevators.id, { onDelete: 'set null' }),
    expectedUsageDate: date('expected_usage_date'),
    expiryDate: date('expiry_date'),
    status: invReservationStatusEnum('status').default('active').notNull(),
    notes: text('notes'),
    approvedByUserId: uuid('approved_by_user_id'),
    convertedIssueId: uuid('converted_issue_id'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_inv_reservations_status').on(table.status)],
);

export const inventoryReservationItems = pgTable('inventory_reservation_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  reservationId: uuid('reservation_id')
    .notNull()
    .references(() => inventoryReservations.id, { onDelete: 'cascade' }),
  itemId: uuid('item_id')
    .notNull()
    .references(() => items.id, { onDelete: 'restrict' }),
  requiredQuantity: numeric('required_quantity', { precision: 14, scale: 2 }).notNull(),
  issuedQuantity: numeric('issued_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
  releasedQuantity: numeric('released_quantity', { precision: 14, scale: 2 }).default('0').notNull(),
});

export const inventorySerialBatches = pgTable(
  'inventory_serial_batches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'restrict' }),
    serialNumber: varchar('serial_number', { length: 80 }),
    batchNumber: varchar('batch_number', { length: 80 }),
    warehouseId: uuid('warehouse_id').references(() => warehouses.id, { onDelete: 'set null' }),
    supplierId: uuid('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
    assignedEmployeeId: uuid('assigned_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    siteId: uuid('site_id').references(() => sites.id, { onDelete: 'set null' }),
    elevatorId: uuid('elevator_id').references(() => elevators.id, { onDelete: 'set null' }),
    manufacturingDate: date('manufacturing_date'),
    purchaseDate: date('purchase_date'),
    installationDate: date('installation_date'),
    warrantyStartDate: date('warranty_start_date'),
    warrantyEndDate: date('warranty_end_date'),
    status: invSerialStatusEnum('status').default('in_stock').notNull(),
    lifecycleHistory: jsonb('lifecycle_history')
      .$type<Array<{ date: string; event: string; actor: string; notes?: string }>>()
      .default([])
      .notNull(),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    uniqueIndex('uq_inv_item_serial_number').on(table.itemId, table.serialNumber),
    index('idx_inv_serial_status').on(table.status),
  ],
);

export const inventoryTools = pgTable(
  'inventory_tools',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    toolCode: varchar('tool_code', { length: 32 }).notNull().unique(),
    toolName: varchar('tool_name', { length: 160 }).notNull(),
    categoryName: varchar('category_name', { length: 100 }),
    serialNumber: varchar('serial_number', { length: 80 }),
    purchaseDate: date('purchase_date'),
    purchaseCost: numeric('purchase_cost', { precision: 14, scale: 2 }).default('0').notNull(),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'restrict' }),
    assignedEmployeeId: uuid('assigned_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    issueDate: date('issue_date'),
    expectedReturnDate: date('expected_return_date'),
    actualReturnDate: date('actual_return_date'),
    condition: varchar('condition', { length: 80 }).default('Good').notNull(),
    nextMaintenanceDate: date('next_maintenance_date'),
    repairNotes: text('repair_notes'),
    status: invToolStatusEnum('status').default('available').notNull(),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_inv_tools_status').on(table.status),
    index('idx_inv_tools_emp').on(table.assignedEmployeeId),
  ],
);

export const inventoryToolAssignments = pgTable(
  'inventory_tool_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    toolId: uuid('tool_id')
      .notNull()
      .references(() => inventoryTools.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'restrict' }),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'restrict' }),
    issuedDate: date('issued_date').notNull(),
    expectedReturnDate: date('expected_return_date'),
    actualReturnDate: date('actual_return_date'),
    conditionOnIssue: varchar('condition_on_issue', { length: 80 }).default('Good').notNull(),
    conditionOnReturn: varchar('condition_on_return', { length: 80 }),
    isReturned: boolean('is_returned').default(false).notNull(),
    notes: text('notes'),
    createdBy: uuid('created_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_inv_tool_assign_tool').on(table.toolId)],
);

export const inventoryReminderLogs = pgTable(
  'inventory_reminder_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reminderKey: varchar('reminder_key', { length: 160 }).notNull().unique(),
    entityType: varchar('entity_type', { length: 48 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    triggerDate: date('trigger_date').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_inv_reminder_entity').on(table.entityType, table.entityId)],
);
