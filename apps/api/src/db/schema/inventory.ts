import {
  boolean,
  index,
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

export const itemCategories = pgTable('item_categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull().unique(),
  description: text('description'),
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
  location: text('location'),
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
    unitId: uuid('unit_id')
      .notNull()
      .references(() => units.id, { onDelete: 'restrict' }),
    reorderLevel: numeric('reorder_level', { precision: 12, scale: 2 }).default('5').notNull(),
    unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).default('0').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [index('idx_items_category_id').on(table.categoryId)],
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
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_stock_balance_item_wh').on(table.itemId, table.warehouseId)],
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    movementNumber: varchar('movement_number', { length: 32 }).notNull().unique(),
    movementType: stockMovementTypeEnum('movement_type').notNull(),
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
  ],
);
