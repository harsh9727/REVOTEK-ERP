export const PURCHASE_REQUEST_TYPES = [
  'general_purchase',
  'inventory_replenishment',
  'project_purchase',
  'elevator_installation',
  'amc_material_purchase',
  'repair_breakdown',
  'office_supplies',
  'tools_equipment',
  'emergency_purchase',
] as const;
export type PurchaseRequestType = (typeof PURCHASE_REQUEST_TYPES)[number];

export const PURCHASE_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type PurchasePriority = (typeof PURCHASE_PRIORITIES)[number];

export const PR_STATUSES = [
  'draft',
  'submitted',
  'pending_approval',
  'approved',
  'partially_converted',
  'converted',
  'rejected',
  'cancelled',
] as const;
export type PurchaseRequestStatus = (typeof PR_STATUSES)[number];

export const PO_STATUSES = [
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
] as const;
export type PurchaseOrderStatus = (typeof PO_STATUSES)[number];

export const SUPPLIER_INVOICE_STATUSES = ['pending', 'partially_paid', 'paid'] as const;
export type SupplierInvoiceStatus = (typeof SUPPLIER_INVOICE_STATUSES)[number];

export const INVOICE_VERIFICATION_STATUSES = [
  'not_received',
  'pending_verification',
  'verified',
  'discrepancy',
  'rejected',
  'sent_to_finance',
] as const;
export type InvoiceVerificationStatus = (typeof INVOICE_VERIFICATION_STATUSES)[number];

export const RFQ_STATUSES = [
  'draft',
  'sent',
  'awaiting_response',
  'partially_responded',
  'fully_responded',
  'closed',
  'cancelled',
] as const;
export type RfqStatus = (typeof RFQ_STATUSES)[number];

export const QUOTATION_STATUSES = [
  'draft',
  'submitted',
  'selected',
  'partially_selected',
  'not_selected',
  'expired',
] as const;
export type QuotationStatus = (typeof QUOTATION_STATUSES)[number];

export const PURCHASE_RETURN_REASONS = [
  'damaged_material',
  'defective_product',
  'wrong_item_delivered',
  'incorrect_quantity',
  'quality_issue',
  'expired_material',
  'other',
] as const;
export type PurchaseReturnReason = (typeof PURCHASE_RETURN_REASONS)[number];

export const PURCHASE_RETURN_STATUSES = [
  'draft',
  'pending_approval',
  'approved',
  'dispatched',
  'supplier_received',
  'credit_note_pending',
  'completed',
  'rejected',
  'cancelled',
  'recorded',
] as const;
export type PurchaseReturnStatus = (typeof PURCHASE_RETURN_STATUSES)[number];

export const PURCHASE_BUDGET_STATUSES = [
  'draft',
  'pending_approval',
  'approved',
  'rejected',
  'revised',
] as const;
export type PurchaseBudgetStatus = (typeof PURCHASE_BUDGET_STATUSES)[number];

export const APPROVAL_DECISIONS = ['pending', 'approved', 'rejected', 'sent_back'] as const;
export type ApprovalDecision = (typeof APPROVAL_DECISIONS)[number];

export const PURCHASE_REPORT_TYPES = [
  'purchase_summary',
  'purchase_request',
  'pending_pr',
  'purchase_order',
  'pending_po',
  'supplier_wise_purchase',
  'item_wise_purchase',
  'category_wise_purchase',
  'department_wise_purchase',
  'project_wise_purchase',
  'monthly_purchase',
  'yearly_purchase',
  'purchase_return',
  'grn_receipt_status',
  'supplier_invoice_status',
  'purchase_budget_utilization',
  'supplier_performance',
  'purchase_price_history',
  'quotation_comparison',
  'emergency_purchase',
] as const;
export type PurchaseReportType = (typeof PURCHASE_REPORT_TYPES)[number];
