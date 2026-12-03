import type {
  ApprovalDecision,
  InvoiceVerificationStatus,
  PurchaseBudgetStatus,
  PurchaseOrderStatus,
  PurchasePriority,
  PurchaseRequestStatus,
  PurchaseRequestType,
  PurchaseReturnReason,
  PurchaseReturnStatus,
  QuotationStatus,
  RfqStatus,
  SupplierInvoiceStatus,
} from './purchases.enums.js';

export interface SupplierItem {
  id: string;
  supplierCode: string;
  name: string;
  companyName?: string | null;
  contactPerson: string | null;
  email: string | null;
  phone: string;
  alternatePhone?: string | null;
  gstin: string | null;
  panNumber?: string | null;
  address: string | null;
  billingAddress?: string | null;
  shippingAddress?: string | null;
  state?: string | null;
  city?: string | null;
  pinCode?: string | null;
  paymentTerms?: string | null;
  creditPeriodDays?: number;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankIfscCode?: string | null;
  bankBranch?: string | null;
  supplierCategory?: string | null;
  suppliedProductsSummary?: string | null;
  rating?: string | null;
  isActive: boolean;
}

export interface PurchaseRequestLineView {
  id: string;
  itemId: string | null;
  itemSku: string | null;
  itemName: string;
  description: string | null;
  unitId: string | null;
  unitCode: string | null;
  requestedQuantity: string;
  approvedQuantity: string;
  orderedQuantity: string;
  remainingQuantity: string;
  estimatedUnitCost: string;
  remarks: string | null;
}

export interface PurchaseRequestItem {
  id: string;
  requestNumber: string;
  requestedDate: string;
  requiredByDate: string;
  departmentId?: string | null;
  departmentName: string | null;
  requestType?: PurchaseRequestType;
  priority?: PurchasePriority;
  projectCode?: string | null;
  projectName?: string | null;
  customerName?: string | null;
  siteName?: string | null;
  elevatorCode?: string | null;
  taskNumber?: string | null;
  amcContractNumber?: string | null;
  estimatedBudget?: string;
  justification?: string | null;
  status: PurchaseRequestStatus;
  notes: string;
  items?: PurchaseRequestLineView[];
  createdAt: string;
}

export interface PurchaseApprovalRecord {
  id: string;
  entityType: string;
  entityId: string;
  referenceNumber: string;
  level: number;
  approverRoleCode: string;
  approverUserName: string | null;
  delegatedToUserName: string | null;
  decision: ApprovalDecision;
  comments: string | null;
  amount: string | null;
  departmentName: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface PurchaseRequestDetail extends PurchaseRequestItem {
  warehouseName: string | null;
  approvals: PurchaseApprovalRecord[];
  rfqs: Array<{ id: string; rfqNumber: string; status: RfqStatus; rfqDate: string }>;
  purchaseOrders: Array<{ id: string; poNumber: string; supplierName: string; totalAmount: string; status: PurchaseOrderStatus }>;
  activityTimeline: Array<{ timestamp: string; actor: string; action: string; details: string }>;
}

export interface PurchaseRfqRecord {
  id: string;
  rfqNumber: string;
  rfqDate: string;
  submissionDeadline: string;
  requiredDeliveryDate: string | null;
  prNumber: string | null;
  deliveryLocation: string | null;
  paymentTerms: string | null;
  warrantyRequirements: string | null;
  status: RfqStatus;
  suppliers: Array<{
    id: string;
    supplierId: string;
    supplierName: string;
    supplierEmail: string | null;
    emailSent: boolean;
    emailStatusMessage: string | null;
    responseStatus: string;
    respondedAt: string | null;
  }>;
  items: Array<{
    id: string;
    itemId: string | null;
    itemName: string;
    specification: string | null;
    quantity: string;
    unitCode: string;
  }>;
  createdAt: string;
}

export interface SupplierQuotationRecord {
  id: string;
  quotationCode: string;
  rfqId: string | null;
  rfqNumber: string | null;
  supplierId: string;
  supplierName: string;
  quotationNumber: string;
  quotationDate: string;
  validUntil: string | null;
  shippingCharges: string;
  additionalCharges: string;
  totalAmount: string;
  deliveryDays: number;
  warrantyTerms: string | null;
  paymentTerms: string | null;
  status: QuotationStatus;
  isSelected: boolean;
  selectionLocked: boolean;
  items: Array<{
    id: string;
    itemId: string | null;
    itemName: string;
    offeredQuantity: string;
    unitPrice: string;
    discountPercent: string;
    taxRate: string;
    lineTotal: string;
  }>;
  createdAt: string;
}

export interface QuotationComparisonRecord {
  id: string;
  comparisonNumber: string;
  title: string;
  rfqNumber: string | null;
  prNumber: string | null;
  status: string;
  selectionNotes: string | null;
  selections: Array<{
    id: string;
    quotationId: string;
    quotationCode: string;
    supplierId: string;
    supplierName: string;
    itemId: string | null;
    itemName: string;
    selectedQuantity: string;
    unitPrice: string;
    lineTotal: string;
    isLowestPrice: boolean;
    selectionReason: string | null;
  }>;
  createdAt: string;
}

export interface PurchaseOrderLineView {
  id: string;
  itemId: string;
  itemSku: string;
  itemName: string;
  description?: string | null;
  hsnCode?: string | null;
  orderedQuantity: string;
  receivedQuantity: string;
  unitCost: string;
  discountPercent?: string;
  taxRate: string;
  lineTotal: string;
}

export interface PurchaseOrderItem {
  id: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  prNumber?: string | null;
  rfqNumber?: string | null;
  warehouseName?: string | null;
  departmentName?: string | null;
  projectCode?: string | null;
  projectName?: string | null;
  orderDate: string;
  expectedDate: string | null;
  status: PurchaseOrderStatus;
  subtotalAmount: string;
  discountAmount?: string;
  taxAmount: string;
  shippingCharges?: string;
  otherCharges?: string;
  totalAmount: string;
  currentRevision?: number;
  notes: string | null;
  items: PurchaseOrderLineView[];
  createdAt: string;
}

export interface PurchaseOrderDetail extends PurchaseOrderItem {
  supplierEmail: string | null;
  supplierPhone: string | null;
  supplierGstin: string | null;
  billingAddress: string | null;
  deliveryAddress: string | null;
  paymentTerms: string | null;
  deliveryTerms: string | null;
  warrantyTerms: string | null;
  sentAt: string | null;
  acknowledgedAt: string | null;
  cancellationReason: string | null;
  approvals: PurchaseApprovalRecord[];
  revisions: Array<{
    revisionNumber: number;
    amendmentReason: string;
    previousTotal: string;
    newTotal: string;
    changedByName: string;
    createdAt: string;
  }>;
  grns: GoodsReceiptItemRecord[];
  invoices: SupplierInvoiceItem[];
  returns: PurchaseReturnItem[];
  activityTimeline: Array<{ timestamp: string; actor: string; action: string; details: string }>;
}

export interface GoodsReceiptItemRecord {
  id: string;
  grnNumber: string;
  purchaseOrderId: string;
  poNumber: string;
  supplierName: string;
  warehouseName: string;
  receivedDate: string;
  challanNumber: string | null;
  status?: string;
  totalQuantity: number;
  acceptedQuantity?: number;
  rejectedQuantity?: number;
  damagedQuantity?: number;
  createdAt: string;
}

export interface SupplierInvoiceItem {
  id: string;
  invoiceNumber: string;
  supplierId: string;
  supplierName: string;
  poNumber: string | null;
  grnNumber?: string | null;
  supplierBillNo: string;
  invoiceDate: string;
  dueDate: string;
  subtotalAmount: string;
  discountAmount?: string;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  status: SupplierInvoiceStatus;
  verificationStatus?: InvoiceVerificationStatus;
  discrepancyNotes?: string | null;
  createdAt: string;
}

export interface PurchaseReturnItem {
  id: string;
  returnNumber: string;
  supplierId?: string;
  supplierName: string;
  warehouseName: string;
  poNumber?: string | null;
  grnNumber?: string | null;
  supplierInvoiceNumber?: string | null;
  itemSku: string;
  itemName: string;
  returnDate: string;
  quantity: string;
  returnAmount: string;
  reasonCode?: PurchaseReturnReason;
  returnCondition?: string | null;
  challanNumber?: string | null;
  creditNoteReference?: string | null;
  reason: string;
  status: PurchaseReturnStatus | string;
  createdAt: string;
}

export interface PurchaseBudgetRecord {
  id: string;
  budgetNumber: string;
  financialYear: string;
  departmentId: string | null;
  departmentName: string | null;
  projectCode: string | null;
  projectName: string | null;
  budgetCategory: string;
  allocatedAmount: number;
  committedAmount: number;
  actualAmount: number;
  remainingAmount: number;
  utilizationPercent: number;
  alertLevel: 'ok' | 'warning_75' | 'critical_90' | 'exceeded_100';
  status: PurchaseBudgetStatus;
  createdAt: string;
}

export interface SupplierPerformanceRecord {
  supplierId: string;
  supplierCode: string;
  supplierName: string;
  supplierCategory: string | null;
  totalOrders: number;
  pendingOrders: number;
  totalPurchaseValue: number;
  outstandingPayables: number;
  onTimeDeliveryPercent: number | null;
  delayedDeliveries: number;
  rejectedMaterialPercent: number | null;
  returnPercent: number | null;
  avgDeliveryDays: number | null;
  manualRating: number | null;
  latestEvaluationDate: string | null;
  evaluationCount: number;
}

export interface PurchaseDashboardSummary {
  kpis: {
    totalPurchaseRequests: number;
    pendingPurchaseRequests: number;
    approvedPurchaseRequests: number;
    rejectedPurchaseRequests: number;
    totalPurchaseOrders: number;
    pendingPurchaseOrders: number;
    ordersInProgress: number;
    partiallyReceivedOrders: number;
    fullyReceivedOrders: number;
    pendingGrnVerification: number;
    totalPurchaseValue: number;
    monthlyPurchaseValue: number;
    pendingSupplierBills: number;
    outstandingSupplierPayments: number;
    totalPurchaseReturns: number;
    cancelledPurchaseOrders: number;
  };
  monthlyPurchaseOverview: Array<{ month: string; value: number; budget: number }>;
  supplierWisePurchase: Array<{ supplierName: string; value: number; orderCount: number }>;
  categoryWisePurchase: Array<{ categoryName: string; value: number }>;
  departmentWisePurchase: Array<{ departmentName: string; value: number; budget: number }>;
  projectWisePurchase: Array<{ projectName: string; value: number }>;
  poStatusDistribution: Array<{ status: string; count: number }>;
  recentActivities: {
    recentRequests: Array<{ id: string; number: string; summary: string; status: string; date: string }>;
    recentOrders: Array<{ id: string; number: string; supplierName: string; totalAmount: string; status: string; date: string }>;
    recentQuotations: Array<{ id: string; number: string; supplierName: string; totalAmount: string; status: string; date: string }>;
    recentReceipts: Array<{ id: string; number: string; poNumber: string; supplierName: string; date: string }>;
    recentReturns: Array<{ id: string; number: string; supplierName: string; amount: string; status: string; date: string }>;
  };
}

export interface PurchaseSettingsItem {
  prPrefix: string;
  rfqPrefix: string;
  poPrefix: string;
  returnPrefix: string;
  financialYear: string;
  defaultPaymentTerms: string;
  defaultDeliveryTerms: string;
  defaultGstRatePercent: number;
  defaultWarehouseId: string | null;
  allowSelfApproval: boolean;
  autoCreateApprovalOnPrSubmit: boolean;
  autoCreateApprovalOnPoCreate: boolean;
  emergencyAutoEscalateRole: string;
  budgetWarningPercent: number;
  budgetCriticalPercent: number;
  enforceBudgetLimit: boolean;
  sendEmailOnRfq: boolean;
  sendEmailOnPoApproval: boolean;
  poEmailTemplateSubject: string;
  rfqEmailTemplateSubject: string;
}

export interface PurchaseReportResult {
  reportType: string;
  title: string;
  description: string;
  columns: Array<{ key: string; header: string }>;
  rows: Array<Record<string, string | number>>;
  summary: Array<{ label: string; value: string }>;
}
