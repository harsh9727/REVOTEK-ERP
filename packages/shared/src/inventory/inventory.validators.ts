import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';
import {
  INVENTORY_ADJUSTMENT_REASONS,
  INVENTORY_ADJUSTMENT_STATUSES,
  INVENTORY_ISSUE_STATUSES,
  INVENTORY_ISSUE_TYPES,
  INVENTORY_REPORT_TYPES,
  INVENTORY_RESERVATION_STATUSES,
  INVENTORY_RETURN_CONDITIONS,
  INVENTORY_SERIAL_STATUSES,
  INVENTORY_TOOL_STATUSES,
  INVENTORY_TRACKING_TYPES,
  INVENTORY_TRANSFER_STATUSES,
  INVENTORY_VALUATION_METHODS,
  INVENTORY_WAREHOUSE_TYPES,
  STOCK_MOVEMENT_TYPES,
} from './inventory.enums.js';

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format');
const optionalIsoDateSchema = isoDateSchema.nullable().optional().or(z.literal(''));
const optionalUuidSchema = z.string().uuid().nullable().optional().or(z.literal(''));

export const createItemCategorySchema = z.object({
  code: z.string().trim().min(2).max(32).regex(/^[A-Z0-9_-]+$/),
  name: z.string().trim().min(2).max(120),
  parentId: optionalUuidSchema,
  description: z.string().trim().max(500).optional().or(z.literal('')),
  sortOrder: z.number().int().min(0).max(9999).default(100),
  isActive: z.boolean().default(true),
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
  warehouseType: z.enum(INVENTORY_WAREHOUSE_TYPES).default('main'),
  location: z.string().trim().max(300).optional().or(z.literal('')),
  contactPerson: z.string().trim().max(120).optional().or(z.literal('')),
  contactNumber: z.string().trim().max(30).optional().or(z.literal('')),
  managerEmployeeId: optionalUuidSchema,
  description: z.string().trim().max(500).optional().or(z.literal('')),
  isActive: z.boolean().default(true),
});
export type CreateWarehouseInput = z.infer<typeof createWarehouseSchema>;

export const createInventoryItemSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[A-Z0-9._-]+$/i, 'SKU may contain letters, numbers, -, _, .')
    .optional()
    .or(z.literal('')),
  name: z.string().trim().min(2, 'Item name is required').max(180),
  categoryId: z.string().uuid('Select a category'),
  subcategoryId: optionalUuidSchema,
  unitId: z.string().uuid('Select a unit'),
  brand: z.string().trim().max(100).optional().or(z.literal('')),
  modelNumber: z.string().trim().max(100).optional().or(z.literal('')),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
  hsnCode: z.string().trim().max(24).optional().or(z.literal('')),
  gstRatePercent: z.number().min(0).max(50).default(18),
  barcode: z.string().trim().max(80).optional().or(z.literal('')),
  minStock: z.number().nonnegative().default(0),
  maxStock: z.number().nonnegative().default(0),
  reorderLevel: z.number().nonnegative(),
  openingStock: z.number().nonnegative().default(0),
  openingWarehouseId: optionalUuidSchema,
  unitCost: z.number().nonnegative(),
  sellingPrice: z.number().nonnegative().nullable().optional(),
  preferredSupplierId: optionalUuidSchema,
  imageMediaId: optionalUuidSchema,
  warrantyMonths: z.number().int().min(0).max(240).default(0),
  trackingType: z.enum(INVENTORY_TRACKING_TYPES).default('quantity'),
  isActive: z.boolean().default(true),
});
export type CreateInventoryItemInput = z.infer<typeof createInventoryItemSchema>;

export const stockMovementActionSchema = z.object({
  movementType: z.enum(['stock_in', 'stock_out', 'transfer', 'allocation', 'adjustment', 'reversal']),
  itemId: z.string().uuid('Select an item'),
  warehouseId: z.string().uuid('Select a warehouse'),
  targetWarehouseId: optionalUuidSchema,
  taskId: optionalUuidSchema,
  employeeId: optionalUuidSchema,
  customerId: optionalUuidSchema,
  siteId: optionalUuidSchema,
  elevatorId: optionalUuidSchema,
  amcContractId: optionalUuidSchema,
  reversalOfMovementId: optionalUuidSchema,
  adjustmentDirection: z.enum(['increase', 'decrease']).optional(),
  quantity: z.number().positive('Quantity must be greater than zero'),
  unitCost: z.number().nonnegative().optional(),
  serialNumber: z.string().trim().max(80).optional().or(z.literal('')),
  batchNumber: z.string().trim().max(80).optional().or(z.literal('')),
  referenceNo: z.string().trim().max(100).optional().or(z.literal('')),
  reason: z.string().trim().min(2, 'Reason / notes required').max(500),
  idempotencyKey: z.string().trim().max(120).optional(),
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
  outOfStockOnly: z.coerce.boolean().default(false),
  categoryId: z.string().uuid().optional(),
  warehouseId: z.string().uuid().optional(),
  trackingType: z.enum(['all', ...INVENTORY_TRACKING_TYPES]).default('all'),
  isActive: z.enum(['all', 'true', 'false']).default('all'),
});
export type ListInventoryItemsQuery = z.infer<typeof listInventoryItemsQuerySchema>;

export const listStockLedgerQuerySchema = paginationQuerySchema.extend({
  itemId: optionalUuidSchema,
  warehouseId: optionalUuidSchema,
  movementType: z.enum(['all', ...STOCK_MOVEMENT_TYPES]).default('all'),
  fromDate: optionalIsoDateSchema,
  toDate: optionalIsoDateSchema,
});
export type ListStockLedgerQuery = z.infer<typeof listStockLedgerQuerySchema>;

// -------- GRN (with Verification) --------
export const createGrnDraftOrPostSchema = z.object({
  purchaseOrderId: z.string().uuid('Select Purchase Order'),
  warehouseId: z.string().uuid('Select receiving warehouse'),
  receivedDate: isoDateSchema,
  challanNumber: z.string().trim().max(80).optional().or(z.literal('')),
  invoiceReference: z.string().trim().max(80).optional().or(z.literal('')),
  warrantySummary: z.string().trim().max(300).optional().or(z.literal('')),
  attachmentMediaId: optionalUuidSchema,
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  verifyImmediately: z.boolean().default(false),
  allowOverReceiptException: z.boolean().default(false),
  items: z
    .array(
      z.object({
        purchaseOrderItemId: z.string().uuid(),
        receivedQuantity: z.number().positive(),
        acceptedQuantity: z.number().nonnegative().optional(),
        rejectedQuantity: z.number().nonnegative().default(0),
        damagedQuantity: z.number().nonnegative().default(0),
        batchNumber: z.string().trim().max(80).optional().or(z.literal('')),
        serialNumbers: z.array(z.string().trim().min(1).max(80)).default([]),
        remarks: z.string().trim().max(300).optional().or(z.literal('')),
      }),
    )
    .min(1, 'At least one PO item line is required'),
});
export type CreateGrnDraftOrPostInput = z.infer<typeof createGrnDraftOrPostSchema>;

export const verifyGrnSchema = z.object({
  decision: z.enum(['verify_and_post', 'reject']),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
  items: z
    .array(
      z.object({
        grnItemId: z.string().uuid(),
        acceptedQuantity: z.number().nonnegative(),
        rejectedQuantity: z.number().nonnegative().default(0),
        damagedQuantity: z.number().nonnegative().default(0),
      }),
    )
    .optional(),
});
export type VerifyGrnInput = z.infer<typeof verifyGrnSchema>;

// -------- Material Issues --------
export const createMaterialIssueSchema = z.object({
  issueType: z.enum(INVENTORY_ISSUE_TYPES).default('technician'),
  issueDate: isoDateSchema,
  warehouseId: z.string().uuid('Select warehouse'),
  employeeId: optionalUuidSchema,
  departmentId: optionalUuidSchema,
  customerId: optionalUuidSchema,
  siteId: optionalUuidSchema,
  buildingName: z.string().trim().max(120).optional().or(z.literal('')),
  elevatorId: optionalUuidSchema,
  taskId: optionalUuidSchema,
  amcContractId: optionalUuidSchema,
  complaintId: optionalUuidSchema,
  purpose: z.string().trim().min(3, 'Purpose is required').max(500),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
  attachmentMediaId: optionalUuidSchema,
  autoIssueNow: z.boolean().default(false),
  items: z
    .array(
      z.object({
        itemId: z.string().uuid('Select an item'),
        requestedQuantity: z.number().positive('Quantity must be > 0'),
        serialNumber: z.string().trim().max(80).optional().or(z.literal('')),
        batchNumber: z.string().trim().max(80).optional().or(z.literal('')),
        remarks: z.string().trim().max(300).optional().or(z.literal('')),
      }),
    )
    .min(1, 'Select at least one material line'),
});
export type CreateMaterialIssueInput = z.infer<typeof createMaterialIssueSchema>;

export const decideMaterialIssueSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'issue']),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
  items: z
    .array(
      z.object({
        issueItemId: z.string().uuid(),
        quantity: z.number().nonnegative(),
        serialNumber: z.string().trim().max(80).optional().or(z.literal('')),
      }),
    )
    .optional(),
});
export type DecideMaterialIssueInput = z.infer<typeof decideMaterialIssueSchema>;

export const acknowledgeMaterialIssueSchema = z.object({
  remarks: z.string().trim().max(300).optional().or(z.literal('')),
});

// -------- Material Returns --------
export const createMaterialReturnSchema = z.object({
  materialIssueId: z.string().uuid('Select original Material Issue'),
  returnDate: isoDateSchema,
  warehouseId: z.string().uuid('Select return warehouse'),
  reason: z.string().trim().min(2, 'Return reason is required').max(500),
  photoMediaId: optionalUuidSchema,
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
  verifyImmediately: z.boolean().default(false),
  items: z
    .array(
      z.object({
        issueItemId: z.string().uuid(),
        usedQuantity: z.number().nonnegative().default(0),
        returnQuantity: z.number().nonnegative(),
        condition: z.enum(INVENTORY_RETURN_CONDITIONS).default('good'),
        serialNumber: z.string().trim().max(80).optional().or(z.literal('')),
        remarks: z.string().trim().max(300).optional().or(z.literal('')),
      }),
    )
    .min(1),
});
export type CreateMaterialReturnInput = z.infer<typeof createMaterialReturnSchema>;

export const verifyMaterialReturnSchema = z.object({
  decision: z.enum(['verify', 'reject']),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type VerifyMaterialReturnInput = z.infer<typeof verifyMaterialReturnSchema>;

// -------- Stock Transfers --------
export const createStockTransferSchema = z
  .object({
    sourceWarehouseId: z.string().uuid('Select source warehouse'),
    destinationWarehouseId: z.string().uuid('Select destination warehouse'),
    transferDate: isoDateSchema,
    transportDetails: z.string().trim().max(300).optional().or(z.literal('')),
    remarks: z.string().trim().max(500).optional().or(z.literal('')),
    attachmentMediaId: optionalUuidSchema,
    items: z
      .array(
        z.object({
          itemId: z.string().uuid(),
          transferQuantity: z.number().positive(),
          serialNumber: z.string().trim().max(80).optional().or(z.literal('')),
          batchNumber: z.string().trim().max(80).optional().or(z.literal('')),
        }),
      )
      .min(1),
  })
  .refine((d) => d.sourceWarehouseId !== d.destinationWarehouseId, {
    message: 'Source and destination warehouses must differ',
    path: ['destinationWarehouseId'],
  });
export type CreateStockTransferInput = z.infer<typeof createStockTransferSchema>;

export const receiveStockTransferSchema = z.object({
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
  items: z
    .array(
      z.object({
        transferItemId: z.string().uuid(),
        receivedQuantity: z.number().nonnegative(),
        damagedQuantity: z.number().nonnegative().default(0),
        shortageQuantity: z.number().nonnegative().default(0),
      }),
    )
    .min(1),
});
export type ReceiveStockTransferInput = z.infer<typeof receiveStockTransferSchema>;

// -------- Stock Adjustments --------
export const createStockAdjustmentSchema = z.object({
  warehouseId: z.string().uuid('Select warehouse'),
  itemId: z.string().uuid('Select item'),
  physicalQuantity: z.number().nonnegative('Physical quantity cannot be negative'),
  reasonCode: z.enum(INVENTORY_ADJUSTMENT_REASONS),
  reasonNotes: z.string().trim().min(3, 'Adjustment justification is required').max(500),
  attachmentMediaId: optionalUuidSchema,
  autoApproveNow: z.boolean().default(false),
});
export type CreateStockAdjustmentInput = z.infer<typeof createStockAdjustmentSchema>;

export const decideStockAdjustmentSchema = z.object({
  decision: z.enum(['approve', 'reject', 'reverse']),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type DecideStockAdjustmentInput = z.infer<typeof decideStockAdjustmentSchema>;

// -------- Reservations --------
export const createMaterialReservationSchema = z.object({
  warehouseId: z.string().uuid('Select warehouse'),
  taskId: optionalUuidSchema,
  customerId: optionalUuidSchema,
  siteId: optionalUuidSchema,
  elevatorId: optionalUuidSchema,
  expectedUsageDate: optionalIsoDateSchema,
  expiryDate: optionalIsoDateSchema,
  notes: z.string().trim().max(500).optional().or(z.literal('')),
  items: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        requiredQuantity: z.number().positive(),
      }),
    )
    .min(1),
});
export type CreateMaterialReservationInput = z.infer<typeof createMaterialReservationSchema>;

// -------- Serial / Batch Tracking --------
export const createSerialBatchSchema = z.object({
  itemId: z.string().uuid('Select an item'),
  serialNumber: z.string().trim().max(80).optional().or(z.literal('')),
  batchNumber: z.string().trim().max(80).optional().or(z.literal('')),
  warehouseId: optionalUuidSchema,
  supplierId: optionalUuidSchema,
  manufacturingDate: optionalIsoDateSchema,
  purchaseDate: optionalIsoDateSchema,
  warrantyStartDate: optionalIsoDateSchema,
  warrantyEndDate: optionalIsoDateSchema,
  status: z.enum(INVENTORY_SERIAL_STATUSES).default('in_stock'),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type CreateSerialBatchInput = z.infer<typeof createSerialBatchSchema>;

export const updateSerialBatchStatusSchema = z.object({
  status: z.enum(INVENTORY_SERIAL_STATUSES),
  warehouseId: optionalUuidSchema,
  assignedEmployeeId: optionalUuidSchema,
  customerId: optionalUuidSchema,
  siteId: optionalUuidSchema,
  elevatorId: optionalUuidSchema,
  installationDate: optionalIsoDateSchema,
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type UpdateSerialBatchStatusInput = z.infer<typeof updateSerialBatchStatusSchema>;

// -------- Tools & Equipment --------
export const createInventoryToolSchema = z.object({
  toolCode: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Z0-9_-]+$/),
  toolName: z.string().trim().min(2).max(160),
  categoryName: z.string().trim().max(100).optional().or(z.literal('')),
  serialNumber: z.string().trim().max(80).optional().or(z.literal('')),
  purchaseDate: optionalIsoDateSchema,
  purchaseCost: z.number().nonnegative().default(0),
  warehouseId: z.string().uuid('Select home warehouse'),
  condition: z.string().trim().max(80).default('Good'),
  nextMaintenanceDate: optionalIsoDateSchema,
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type CreateInventoryToolInput = z.infer<typeof createInventoryToolSchema>;

export const assignToolSchema = z.object({
  employeeId: z.string().uuid('Select employee'),
  expectedReturnDate: optionalIsoDateSchema,
  conditionOnIssue: z.string().trim().max(80).default('Good'),
  notes: z.string().trim().max(400).optional().or(z.literal('')),
});
export type AssignToolInput = z.infer<typeof assignToolSchema>;

export const returnToolSchema = z.object({
  warehouseId: z.string().uuid('Select return warehouse'),
  conditionOnReturn: z.string().trim().min(2).max(80),
  status: z.enum(['available', 'under_maintenance', 'damaged', 'lost']).default('available'),
  notes: z.string().trim().max(400).optional().or(z.literal('')),
});
export type ReturnToolInput = z.infer<typeof returnToolSchema>;

// -------- Settings, Calendar, Lists & Reports --------
export const inventorySettingsSchema = z.object({
  valuationMethod: z.enum(INVENTORY_VALUATION_METHODS).default('weighted_average'),
  allowNegativeStock: z.boolean().default(false),
  autoUpdateUnitCostOnGrn: z.boolean().default(true),
  requireGrnVerificationBeforeStockPost: z.boolean().default(true),
  requireIssueApprovalBeforeDispatch: z.boolean().default(true),
  requireAdjustmentApproval: z.boolean().default(true),
  defaultTaxRatePercent: z.number().min(0).max(50).default(18),
  lowStockReminderCooldownHours: z.number().int().min(1).max(720).default(24),
  reservationExpiryDaysDefault: z.number().int().min(1).max(365).default(30),
});
export type InventorySettingsInput = z.infer<typeof inventorySettingsSchema>;

export const inventoryReportQuerySchema = z.object({
  reportType: z.enum(INVENTORY_REPORT_TYPES).default('current_stock'),
  warehouseId: optionalUuidSchema,
  categoryId: optionalUuidSchema,
  itemId: optionalUuidSchema,
  employeeId: optionalUuidSchema,
  customerId: optionalUuidSchema,
  fromDate: optionalIsoDateSchema,
  toDate: optionalIsoDateSchema,
});
export type InventoryReportQuery = z.infer<typeof inventoryReportQuerySchema>;

export const listInventoryOperationsQuerySchema = paginationQuerySchema.extend({
  status: z.string().trim().max(40).default('all'),
  warehouseId: optionalUuidSchema,
  employeeId: optionalUuidSchema,
  itemId: optionalUuidSchema,
  fromDate: optionalIsoDateSchema,
  toDate: optionalIsoDateSchema,
});
export type ListInventoryOperationsQuery = z.infer<typeof listInventoryOperationsQuerySchema>;

export {
  INVENTORY_ADJUSTMENT_STATUSES,
  INVENTORY_ISSUE_STATUSES,
  INVENTORY_RESERVATION_STATUSES,
  INVENTORY_TOOL_STATUSES,
  INVENTORY_TRANSFER_STATUSES,
};
