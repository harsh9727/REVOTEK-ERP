import type {
  InventoryAdjustmentReason,
  InventoryAdjustmentStatus,
  InventoryGrnStatus,
  InventoryIssueStatus,
  InventoryIssueType,
  InventoryReservationStatus,
  InventoryReturnCondition,
  InventoryReturnStatus,
  InventorySerialStatus,
  InventoryToolStatus,
  InventoryTrackingType,
  InventoryTransferStatus,
  InventoryValuationMethod,
  InventoryWarehouseType,
  StockMovementType,
} from './inventory.enums.js';

export interface ItemCategoryItem {
  id: string;
  code: string;
  name: string;
  parentId?: string | null;
  parentName?: string | null;
  description: string | null;
  sortOrder?: number;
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
  warehouseType?: InventoryWarehouseType;
  location: string | null;
  contactPerson?: string | null;
  contactNumber?: string | null;
  managerEmployeeId?: string | null;
  managerEmployeeName?: string | null;
  description?: string | null;
  isActive: boolean;
}

export interface InventoryItemRecord {
  id: string;
  sku: string;
  name: string;
  categoryId: string;
  categoryName: string;
  subcategoryId?: string | null;
  subcategoryName?: string | null;
  unitId: string;
  unitCode: string;
  brand?: string | null;
  modelNumber?: string | null;
  hsnCode?: string | null;
  gstRatePercent?: string;
  barcode?: string | null;
  minStock?: string;
  maxStock?: string;
  reorderLevel: string;
  unitCost: string;
  sellingPrice?: string | null;
  preferredSupplierId?: string | null;
  preferredSupplierName?: string | null;
  warrantyMonths?: number;
  trackingType?: InventoryTrackingType;
  totalOnHand: number;
  totalReserved?: number;
  totalAvailable?: number;
  totalDamaged?: number;
  totalValue?: number;
  isLowStock: boolean;
  isOutOfStock?: boolean;
  isActive: boolean;
}

export interface WarehouseStockBalanceItem {
  id: string;
  itemId: string;
  itemSku: string;
  itemName: string;
  categoryName: string;
  unitCode: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  quantityOnHand: number;
  reservedQty: number;
  availableQty: number;
  damagedQty: number;
  inTransitQty: number;
  avgUnitCost: number;
  stockValue: number;
  reorderLevel: number;
  isLowStock: boolean;
  isOutOfStock: boolean;
}

export interface StockLedgerEntry {
  id: string;
  movementNumber: string;
  movementType: StockMovementType;
  subType?: string | null;
  itemSku: string;
  itemName: string;
  warehouseName: string;
  targetWarehouseName?: string | null;
  quantity: string;
  balanceAfter: string;
  unitCost?: string;
  referenceNo: string | null;
  reason: string | null;
  reversalOfMovementId?: string | null;
  createdAt: string;
}

export interface GrnDetailRecord {
  id: string;
  grnNumber: string;
  purchaseOrderId: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  warehouseName: string;
  receivedDate: string;
  challanNumber: string | null;
  invoiceReference: string | null;
  warrantySummary: string | null;
  status: InventoryGrnStatus;
  notes: string | null;
  verifiedAt: string | null;
  items: Array<{
    id: string;
    purchaseOrderItemId: string;
    itemId: string;
    itemSku: string;
    itemName: string;
    unitCode: string;
    orderedQuantity: string;
    receivedQuantity: string;
    acceptedQuantity: string;
    rejectedQuantity: string;
    damagedQuantity: string;
    pendingQuantity: string;
    batchNumber: string | null;
    unitCost: string;
  }>;
  createdAt: string;
}

export interface MaterialIssueRecord {
  id: string;
  issueNumber: string;
  issueType: InventoryIssueType;
  issueDate: string;
  warehouseId: string;
  warehouseName: string;
  employeeId: string | null;
  employeeName: string | null;
  customerId: string | null;
  customerName: string | null;
  siteId: string | null;
  siteName: string | null;
  elevatorId: string | null;
  elevatorCode: string | null;
  taskId: string | null;
  taskNumber: string | null;
  amcContractId: string | null;
  amcContractNumber: string | null;
  purpose: string;
  status: InventoryIssueStatus;
  acknowledgedAt: string | null;
  items: Array<{
    id: string;
    itemId: string;
    itemSku: string;
    itemName: string;
    unitCode: string;
    requestedQuantity: string;
    approvedQuantity: string;
    issuedQuantity: string;
    usedQuantity: string;
    returnedQuantity: string;
    damagedQuantity: string;
    serialNumber: string | null;
  }>;
  createdAt: string;
}

export interface MaterialReturnRecord {
  id: string;
  returnNumber: string;
  materialIssueId: string;
  issueNumber: string;
  returnDate: string;
  warehouseId: string;
  warehouseName: string;
  employeeId: string | null;
  employeeName: string | null;
  reason: string;
  status: InventoryReturnStatus;
  items: Array<{
    id: string;
    issueItemId: string;
    itemId: string;
    itemSku: string;
    itemName: string;
    usedQuantity: string;
    returnQuantity: string;
    condition: InventoryReturnCondition;
  }>;
  createdAt: string;
}

export interface StockTransferRecord {
  id: string;
  transferNumber: string;
  sourceWarehouseId: string;
  sourceWarehouseName: string;
  destinationWarehouseId: string;
  destinationWarehouseName: string;
  transferDate: string;
  transportDetails: string | null;
  status: InventoryTransferStatus;
  items: Array<{
    id: string;
    itemId: string;
    itemSku: string;
    itemName: string;
    transferQuantity: string;
    receivedQuantity: string;
    damagedQuantity: string;
    shortageQuantity: string;
  }>;
  createdAt: string;
}

export interface StockAdjustmentRecord {
  id: string;
  adjustmentNumber: string;
  warehouseId: string;
  warehouseName: string;
  itemId: string;
  itemSku: string;
  itemName: string;
  systemQuantity: string;
  physicalQuantity: string;
  differenceQuantity: string;
  reasonCode: InventoryAdjustmentReason;
  reasonNotes: string;
  status: InventoryAdjustmentStatus;
  createdAt: string;
}

export interface MaterialReservationRecord {
  id: string;
  reservationNumber: string;
  warehouseId: string;
  warehouseName: string;
  taskId: string | null;
  taskNumber: string | null;
  customerId: string | null;
  customerName: string | null;
  siteName: string | null;
  expectedUsageDate: string | null;
  expiryDate: string | null;
  status: InventoryReservationStatus;
  items: Array<{
    id: string;
    itemId: string;
    itemSku: string;
    itemName: string;
    requiredQuantity: string;
    issuedQuantity: string;
    releasedQuantity: string;
  }>;
  createdAt: string;
}

export interface SerialBatchRecord {
  id: string;
  itemId: string;
  itemSku: string;
  itemName: string;
  trackingType: InventoryTrackingType;
  serialNumber: string | null;
  batchNumber: string | null;
  warehouseId: string | null;
  warehouseName: string | null;
  assignedEmployeeName: string | null;
  customerName: string | null;
  siteName: string | null;
  elevatorCode: string | null;
  warrantyEndDate: string | null;
  status: InventorySerialStatus;
  createdAt: string;
}

export interface InventoryToolRecord {
  id: string;
  toolCode: string;
  toolName: string;
  categoryName: string | null;
  serialNumber: string | null;
  purchaseCost: string;
  warehouseId: string;
  warehouseName: string;
  assignedEmployeeId: string | null;
  assignedEmployeeName: string | null;
  expectedReturnDate: string | null;
  condition: string;
  nextMaintenanceDate: string | null;
  status: InventoryToolStatus;
  createdAt: string;
}

export interface InventoryDashboardSummary {
  kpis: {
    totalItems: number;
    totalStockQuantity: number;
    totalInventoryValue: number;
    availableStock: number;
    reservedStock: number;
    lowStockItems: number;
    outOfStockItems: number;
    pendingPurchaseRequests: number;
    pendingGrns: number;
    pendingMaterialIssues: number;
    pendingMaterialReturns: number;
    damagedStock: number;
    toolsAssignedCount: number;
  };
  warehouseStockValue: Array<{ warehouseName: string; value: number; quantity: number }>;
  categoryInventoryValue: Array<{ categoryName: string; value: number; itemCount: number }>;
  monthlyPurchaseVsConsumption: Array<{ month: string; purchasedValue: number; consumedValue: number }>;
  topUsedItems: Array<{ itemSku: string; itemName: string; consumedQty: number }>;
  recentMovements: StockLedgerEntry[];
}

export interface InventorySettingsItem {
  valuationMethod: InventoryValuationMethod;
  allowNegativeStock: boolean;
  autoUpdateUnitCostOnGrn: boolean;
  requireGrnVerificationBeforeStockPost: boolean;
  requireIssueApprovalBeforeDispatch: boolean;
  requireAdjustmentApproval: boolean;
  defaultTaxRatePercent: number;
  lowStockReminderCooldownHours: number;
  reservationExpiryDaysDefault: number;
}

export interface InventoryReportResult {
  reportType: string;
  title: string;
  description: string;
  columns: Array<{ key: string; header: string }>;
  rows: Array<Record<string, string | number>>;
  summary: Array<{ label: string; value: string }>;
}

export interface InventoryItemDetail extends InventoryItemRecord {
  description: string | null;
  warehouseBalances: WarehouseStockBalanceItem[];
  movements: StockLedgerEntry[];
  serialBatches: SerialBatchRecord[];
  purchaseHistory: Array<{
    poNumber: string;
    orderDate: string;
    supplierName: string;
    orderedQuantity: string;
    receivedQuantity: string;
    unitCost: string;
    status: string;
  }>;
}
