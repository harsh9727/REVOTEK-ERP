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

export const INVENTORY_TRACKING_TYPES = ['quantity', 'serial', 'batch'] as const;
export type InventoryTrackingType = (typeof INVENTORY_TRACKING_TYPES)[number];

export const INVENTORY_WAREHOUSE_TYPES = [
  'main',
  'regional',
  'site_store',
  'service_van',
  'quarantine',
] as const;
export type InventoryWarehouseType = (typeof INVENTORY_WAREHOUSE_TYPES)[number];

export const INVENTORY_GRN_STATUSES = [
  'draft',
  'pending_verification',
  'partially_received',
  'fully_received',
  'rejected',
  'completed',
] as const;
export type InventoryGrnStatus = (typeof INVENTORY_GRN_STATUSES)[number];

export const INVENTORY_ISSUE_TYPES = [
  'employee',
  'technician',
  'project',
  'site',
  'amc_service',
  'repair',
  'installation',
  'emergency_breakdown',
] as const;
export type InventoryIssueType = (typeof INVENTORY_ISSUE_TYPES)[number];

export const INVENTORY_ISSUE_STATUSES = [
  'requested',
  'approved',
  'rejected',
  'partially_issued',
  'issued',
  'acknowledged',
  'closed',
  'cancelled',
] as const;
export type InventoryIssueStatus = (typeof INVENTORY_ISSUE_STATUSES)[number];

export const INVENTORY_RETURN_CONDITIONS = [
  'good',
  'damaged',
  'defective',
  'under_inspection',
  'scrap',
] as const;
export type InventoryReturnCondition = (typeof INVENTORY_RETURN_CONDITIONS)[number];

export const INVENTORY_RETURN_STATUSES = [
  'pending_verification',
  'verified',
  'rejected',
] as const;
export type InventoryReturnStatus = (typeof INVENTORY_RETURN_STATUSES)[number];

export const INVENTORY_TRANSFER_STATUSES = [
  'draft',
  'pending_approval',
  'approved',
  'dispatched',
  'partially_received',
  'received',
  'cancelled',
] as const;
export type InventoryTransferStatus = (typeof INVENTORY_TRANSFER_STATUSES)[number];

export const INVENTORY_ADJUSTMENT_REASONS = [
  'physical_stock_difference',
  'data_entry_correction',
  'damaged_material',
  'lost_material',
  'expired_material',
  'opening_stock_correction',
  'other',
] as const;
export type InventoryAdjustmentReason = (typeof INVENTORY_ADJUSTMENT_REASONS)[number];

export const INVENTORY_ADJUSTMENT_STATUSES = [
  'pending_approval',
  'approved',
  'rejected',
  'reversed',
] as const;
export type InventoryAdjustmentStatus = (typeof INVENTORY_ADJUSTMENT_STATUSES)[number];

export const INVENTORY_SERIAL_STATUSES = [
  'in_stock',
  'reserved',
  'issued',
  'installed',
  'under_repair',
  'returned',
  'damaged',
  'scrapped',
] as const;
export type InventorySerialStatus = (typeof INVENTORY_SERIAL_STATUSES)[number];

export const INVENTORY_TOOL_STATUSES = [
  'available',
  'assigned',
  'under_maintenance',
  'damaged',
  'lost',
  'retired',
] as const;
export type InventoryToolStatus = (typeof INVENTORY_TOOL_STATUSES)[number];

export const INVENTORY_RESERVATION_STATUSES = [
  'active',
  'partially_issued',
  'converted',
  'released',
  'expired',
  'cancelled',
] as const;
export type InventoryReservationStatus = (typeof INVENTORY_RESERVATION_STATUSES)[number];

export const INVENTORY_VALUATION_METHODS = ['weighted_average', 'fifo'] as const;
export type InventoryValuationMethod = (typeof INVENTORY_VALUATION_METHODS)[number];

export const INVENTORY_REPORT_TYPES = [
  'current_stock',
  'warehouse_wise_stock',
  'category_wise_stock',
  'item_wise_stock',
  'inventory_valuation',
  'low_stock',
  'out_of_stock',
  'overstock',
  'damaged_stock',
  'stock_adjustment',
  'physical_verification',
  'stock_inward',
  'stock_outward',
  'material_issue',
  'material_return',
  'stock_transfer',
  'purchase_history',
  'material_consumption',
  'employee_wise_material',
  'site_wise_material',
  'elevator_wise_material',
  'project_wise_material',
  'monthly_purchase_value',
  'monthly_consumption_value',
  'fast_moving_items',
  'slow_moving_items',
  'dead_stock',
  'average_purchase_cost',
  'warehouse_inventory_value',
] as const;
export type InventoryReportType = (typeof INVENTORY_REPORT_TYPES)[number];

export const DEFAULT_ELEVATOR_INVENTORY_CATEGORIES = [
  { code: 'CTRL', name: 'Elevator Control Systems' },
  { code: 'DRV', name: 'Elevator Main Drive' },
  { code: 'GEAR', name: 'Gearless Machines' },
  { code: 'MOT', name: 'Elevator Motors' },
  { code: 'DOP', name: 'Auto Door Operators' },
  { code: 'DOOR', name: 'Elevator Door Systems' },
  { code: 'ARD', name: 'ARD Systems' },
  { code: 'SAFE', name: 'Elevator Safety Components' },
  { code: 'SENS', name: 'Sensors' },
  { code: 'ELEC', name: 'Electrical Components' },
  { code: 'MECH', name: 'Mechanical Components' },
  { code: 'CABL', name: 'Elevator Cables & Wires' },
  { code: 'CABN', name: 'Elevator Cabin Materials' },
  { code: 'INST', name: 'Elevator Installation Materials' },
  { code: 'TOOL', name: 'Tools & Equipment' },
  { code: 'LUBR', name: 'Lubricants & Consumables' },
  { code: 'SPAR', name: 'Spare Parts' },
  { code: 'PPE', name: 'Safety Equipment' },
  { code: 'OFFC', name: 'Office Supplies' },
  { code: 'OTHR', name: 'Other Materials' },
] as const;
