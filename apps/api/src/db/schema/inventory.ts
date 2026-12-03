import {
  boolean,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';
import { tasks } from './tasks.js';

export const stockMovementTypeEnum = pgEnum('stock_movement_type', [
  'stock_in',
  'stock_out',
  'transfer_out',
  'transfer_in',
  'allocation',
  'adjustment',
  'reversal',
]);

export const inventoryTrackingTypeEnum = pgEnum('inventory_tracking_type', [
  'quantity',
  'serial',
  'batch',
]);

export const inventoryWarehouseTypeEnum = pgEnum('inventory_warehouse_type', [
  'main',
  'regional',
  'site_store',
  'service_van',
  'quarantine',
]);

export const itemCategories = pgTable('item_categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull().unique(),
  parentId: uuid('parent_id'),
  description: text('description'),
  sortOrder: integer('sort_order').default(100).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  ...actorColumns,
  ...auditTimestamps,
});

export const units = pgTable('units', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 16 }).notNull().unique(),
  name: varchar('name', { length: 64 }).notNull().unique(),
  ...actorColumns,
  ...auditTimestamps,
});

export const warehouses = pgTable('warehouses', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull().unique(),
  warehouseType: inventoryWarehouseTypeEnum('warehouse_type').default('main').notNull(),
  location: text('location'),
  contactPerson: varchar('contact_person', { length: 120 }),
  contactNumber: varchar('contact_number', { length: 30 }),
  managerEmployeeId: uuid('manager_employee_id'),
  description: text('description'),
  isActive: boolean('is_active').default(true).notNull(),
  ...actorColumns,
  ...auditTimestamps,
});

export const items = pgTable(
  'items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sku: varchar('sku', { length: 40 }).notNull().unique(),
    name: varchar('name', { length: 180 }).notNull(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => itemCategories.id, { onDelete: 'restrict' }),
    subcategoryId: uuid('subcategory_id'),
    unitId: uuid('unit_id')
      .notNull()
      .references(() => units.id, { onDelete: 'restrict' }),
    brand: varchar('brand', { length: 100 }),
    modelNumber: varchar('model_number', { length: 100 }),
    description: text('description'),
    hsnCode: varchar('hsn_code', { length: 24 }),
    gstRatePercent: numeric('gst_rate_percent', { precision: 5, scale: 2 }).default('18').notNull(),
    barcode: varchar('barcode', { length: 80 }),
    minStock: numeric('min_stock', { precision: 12, scale: 2 }).default('0').notNull(),
    maxStock: numeric('max_stock', { precision: 12, scale: 2 }).default('0').notNull(),
    reorderLevel: numeric('reorder_level', { precision: 12, scale: 2 }).default('5').notNull(),
    unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).default('0').notNull(),
    sellingPrice: numeric('selling_price', { precision: 14, scale: 2 }),
    preferredSupplierId: uuid('preferred_supplier_id'),
    imageMediaId: uuid('image_media_id'),
    warrantyMonths: integer('warranty_months').default(0).notNull(),
    trackingType: inventoryTrackingTypeEnum('tracking_type').default('quantity').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_items_category_id').on(table.categoryId),
    index('idx_items_barcode').on(table.barcode),
  ],
);

export const stockBalances = pgTable(
  'stock_balances',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'cascade' }),
    quantityOnHand: numeric('quantity_on_hand', { precision: 14, scale: 2 }).default('0').notNull(),
    reservedQty: numeric('reserved_qty', { precision: 14, scale: 2 }).default('0').notNull(),
    damagedQty: numeric('damaged_qty', { precision: 14, scale: 2 }).default('0').notNull(),
    inTransitQty: numeric('in_transit_qty', { precision: 14, scale: 2 }).default('0').notNull(),
    avgUnitCost: numeric('avg_unit_cost', { precision: 14, scale: 2 }).default('0').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_stock_balance_item_wh').on(table.itemId, table.warehouseId)],
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    movementNumber: varchar('movement_number', { length: 32 }).notNull().unique(),
    idempotencyKey: varchar('idempotency_key', { length: 120 }).unique(),
    movementType: stockMovementTypeEnum('movement_type').notNull(),
    subType: varchar('sub_type', { length: 48 }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'restrict' }),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'restrict' }),
    targetWarehouseId: uuid('target_warehouse_id').references(() => warehouses.id, {
      onDelete: 'set null',
    }),
    taskId: uuid('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    employeeId: uuid('employee_id'),
    customerId: uuid('customer_id'),
    siteId: uuid('site_id'),
    elevatorId: uuid('elevator_id'),
    amcContractId: uuid('amc_contract_id'),
    entityType: varchar('entity_type', { length: 48 }),
    entityId: uuid('entity_id'),
    serialNumber: varchar('serial_number', { length: 80 }),
    batchNumber: varchar('batch_number', { length: 80 }),
    quantity: numeric('quantity', { precision: 14, scale: 2 }).notNull(),
    balanceAfter: numeric('balance_after', { precision: 14, scale: 2 }).notNull(),
    unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).default('0').notNull(),
    referenceNo: varchar('reference_no', { length: 100 }),
    reason: text('reason'),
    reversalOfMovementId: uuid('reversal_of_movement_id'),
    createdBy: uuid('created_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_stock_movements_item_wh').on(table.itemId, table.warehouseId),
    index('idx_stock_movements_created_at').on(table.createdAt),
    index('idx_stock_movements_entity').on(table.entityType, table.entityId),
  ],
);
