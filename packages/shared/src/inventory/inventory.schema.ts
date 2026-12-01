import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';

export const STOCK_MOVEMENT_TYPES = [
  'stock_in',
  'stock_out',
  'transfer_out',
  'transfer_in',
  'allocation',
  'adjustment',
  'reversal',
] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export const createItemCategorySchema = z.object({
  code: z.string().trim().min(2).max(32).regex(/^[A-Z0-9_-]+$/),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  isActive: z.boolean(),
});
export type CreateItemCategoryInput = z.infer<typeof createItemCategorySchema>;

export const createUnitSchema = z.object({
  code: z.string().trim().min(1).max(16).regex(/^[A-Z0-9_-]+$/),
  name: z.string().trim().min(1).max(64),
});
export type CreateUnitInput = z.infer<typeof createUnitSchema>;

export const createWarehouseSchema = z.object({
  code: z.string().trim().min(2).max(32).regex(/^[A-Z0-9_-]+$/),
  name: z.string().trim().min(2).max(120),
  location: z.string().trim().max(300).optional().or(z.literal('')),
  isActive: z.boolean(),
});
export type CreateWarehouseInput = z.infer<typeof createWarehouseSchema>;

export const createInventoryItemSchema = z.object({
  name: z.string().trim().min(2, 'Item name is required').max(180),
  categoryId: z.string().uuid('Select a category'),
  unitId: z.string().uuid('Select a unit'),
  reorderLevel: z.number().nonnegative(),
  unitCost: z.number().nonnegative(),
  isActive: z.boolean(),
});
export type CreateInventoryItemInput = z.infer<typeof createInventoryItemSchema>;

export const stockMovementActionSchema = z.object({
  movementType: z.enum(['stock_in', 'stock_out', 'transfer', 'allocation']),
  itemId: z.string().uuid('Select an item'),
  warehouseId: z.string().uuid('Select a warehouse'),
  targetWarehouseId: z.string().uuid().nullable().optional(),
  taskId: z.string().uuid().nullable().optional(),
  quantity: z.number().positive('Quantity must be greater than zero'),
  unitCost: z.number().nonnegative().optional(),
  referenceNo: z.string().trim().max(100).optional().or(z.literal('')),
  reason: z.string().trim().min(2, 'Reason / notes required').max(500),
});
export type StockMovementActionInput = z.infer<typeof stockMovementActionSchema>;

export const updateItemCategorySchema = createItemCategorySchema.partial();
export type UpdateItemCategoryInput = z.infer<typeof updateItemCategorySchema>;

export const updateUnitSchema = createUnitSchema.partial();
export type UpdateUnitInput = z.infer<typeof updateUnitSchema>;

export const updateWarehouseSchema = createWarehouseSchema.partial();
export type UpdateWarehouseInput = z.infer<typeof updateWarehouseSchema>;

export const updateInventoryItemSchema = createInventoryItemSchema.partial();
export type UpdateInventoryItemInput = z.infer<typeof updateInventoryItemSchema>;

export const listInventoryItemsQuerySchema = paginationQuerySchema.extend({
  lowStockOnly: z.coerce.boolean().default(false),
  categoryId: z.string().uuid().optional(),
  isActive: z.enum(['all', 'true', 'false']).default('all'),
});
export type ListInventoryItemsQuery = z.infer<typeof listInventoryItemsQuerySchema>;

export interface ItemCategoryItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
}

export interface UnitItem {
  id: string;
  code: string;
  name: string;
}

export interface WarehouseItem {
  id: string;
  code: string;
  name: string;
  location: string | null;
  isActive: boolean;
}

export interface InventoryItemRecord {
  id: string;
  sku: string;
  name: string;
  categoryId: string;
  categoryName: string;
  unitId: string;
  unitCode: string;
  reorderLevel: string;
  unitCost: string;
  totalOnHand: number;
  isLowStock: boolean;
  isActive: boolean;
}

export interface StockLedgerEntry {
  id: string;
  movementNumber: string;
  movementType: StockMovementType;
  itemSku: string;
  itemName: string;
  warehouseName: string;
  quantity: string;
  balanceAfter: string;
  referenceNo: string | null;
  reason: string | null;
  createdAt: string;
}
