import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';
import {
  INVOICE_VERIFICATION_STATUSES,
  PO_STATUSES,
  PR_STATUSES,
  PURCHASE_BUDGET_STATUSES,
  PURCHASE_PRIORITIES,
  PURCHASE_REPORT_TYPES,
  PURCHASE_REQUEST_TYPES,
  PURCHASE_RETURN_REASONS,
  PURCHASE_RETURN_STATUSES,
  QUOTATION_STATUSES,
  RFQ_STATUSES,
  SUPPLIER_INVOICE_STATUSES,
} from './purchases.enums.js';

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format');
const optionalIsoDateSchema = isoDateSchema.nullable().optional().or(z.literal(''));
const optionalUuidSchema = z.string().uuid().nullable().optional().or(z.literal(''));

// ---------------- SUPPLIERS ----------------
export const createSupplierSchema = z.object({
  name: z.string().trim().min(2, 'Supplier name is required').max(180),
  companyName: z.string().trim().max(180).optional().or(z.literal('')),
  contactPerson: z.string().trim().max(120).optional().or(z.literal('')),
  email: z.string().trim().email('Valid email required').optional().or(z.literal('')),
  phone: z.string().trim().min(7, 'Valid phone required').max(20),
  alternatePhone: z.string().trim().max(24).optional().or(z.literal('')),
  gstin: z.string().trim().max(24).optional().or(z.literal('')),
  panNumber: z.string().trim().max(20).optional().or(z.literal('')),
  address: z.string().trim().max(400).optional().or(z.literal('')),
  billingAddress: z.string().trim().max(500).optional().or(z.literal('')),
  shippingAddress: z.string().trim().max(500).optional().or(z.literal('')),
  state: z.string().trim().max(80).optional().or(z.literal('')),
  city: z.string().trim().max(80).optional().or(z.literal('')),
  pinCode: z.string().trim().max(16).optional().or(z.literal('')),
  paymentTerms: z.string().trim().max(160).optional().or(z.literal('')),
  creditPeriodDays: z.number().int().min(0).max(365).default(30),
  bankName: z.string().trim().max(120).optional().or(z.literal('')),
  bankAccountNumber: z.string().trim().max(40).optional().or(z.literal('')),
  bankIfscCode: z.string().trim().max(20).optional().or(z.literal('')),
  bankBranch: z.string().trim().max(120).optional().or(z.literal('')),
  supplierCategory: z.string().trim().max(120).optional().or(z.literal('')),
  suppliedProductsSummary: z.string().trim().max(500).optional().or(z.literal('')),
  notes: z.string().trim().max(600).optional().or(z.literal('')),
  isActive: z.boolean().default(true),
});
export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;

export const updateSupplierSchema = createSupplierSchema.partial();
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;

// ---------------- PURCHASE REQUESTS ----------------
export const prLineItemSchema = z.object({
  itemId: optionalUuidSchema,
  itemName: z.string().trim().min(2, 'Item name is required').max(180),
  description: z.string().trim().max(400).optional().or(z.literal('')),
  unitId: optionalUuidSchema,
  requestedQuantity: z.number().positive('Quantity must be > 0'),
  estimatedUnitCost: z.number().nonnegative().default(0),
  remarks: z.string().trim().max(300).optional().or(z.literal('')),
});
export type PrLineItemInput = z.infer<typeof prLineItemSchema>;

export const createPurchaseRequestSchema = z.object({
  requestedDate: isoDateSchema,
  requiredByDate: isoDateSchema,
  departmentId: optionalUuidSchema,
  requestType: z.enum(PURCHASE_REQUEST_TYPES).default('general_purchase'),
  priority: z.enum(PURCHASE_PRIORITIES).default('medium'),
  warehouseId: optionalUuidSchema,
  projectCode: z.string().trim().max(40).optional().or(z.literal('')),
  projectName: z.string().trim().max(160).optional().or(z.literal('')),
  customerId: optionalUuidSchema,
  siteId: optionalUuidSchema,
  buildingName: z.string().trim().max(120).optional().or(z.literal('')),
  elevatorId: optionalUuidSchema,
  taskId: optionalUuidSchema,
  amcContractId: optionalUuidSchema,
  complaintId: optionalUuidSchema,
  estimatedBudget: z.number().nonnegative().default(0),
  justification: z.string().trim().max(600).optional().or(z.literal('')),
  attachmentMediaId: optionalUuidSchema,
  notes: z.string().trim().min(3, 'Requirement notes are required').max(800),
  saveAsDraft: z.boolean().default(false),
  items: z.array(prLineItemSchema).default([]),
});
export type CreatePurchaseRequestInput = z.infer<typeof createPurchaseRequestSchema>;

export const updatePurchaseRequestSchema = createPurchaseRequestSchema.partial();
export type UpdatePurchaseRequestInput = z.infer<typeof updatePurchaseRequestSchema>;

export const decidePurchaseApprovalSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'sent_back']),
  comments: z.string().trim().max(500).optional().or(z.literal('')),
  approvedItems: z
    .array(
      z.object({
        prItemId: z.string().uuid(),
        approvedQuantity: z.number().nonnegative(),
      }),
    )
    .optional(),
});
export type DecidePurchaseApprovalInput = z.infer<typeof decidePurchaseApprovalSchema>;

export const delegateApprovalSchema = z.object({
  delegatedToUserId: z.string().uuid('Select delegate user'),
  comments: z.string().trim().max(300).optional().or(z.literal('')),
});

// ---------------- RFQ MANAGEMENT ----------------
export const createRfqSchema = z.object({
  rfqDate: isoDateSchema,
  submissionDeadline: isoDateSchema,
  requiredDeliveryDate: optionalIsoDateSchema,
  purchaseRequestId: optionalUuidSchema,
  warehouseId: optionalUuidSchema,
  deliveryLocation: z.string().trim().max(300).optional().or(z.literal('')),
  paymentTerms: z.string().trim().max(200).optional().or(z.literal('')),
  warrantyRequirements: z.string().trim().max(300).optional().or(z.literal('')),
  specifications: z.string().trim().max(800).optional().or(z.literal('')),
  termsAndConditions: z.string().trim().max(1000).optional().or(z.literal('')),
  attachmentMediaId: optionalUuidSchema,
  sendNow: z.boolean().default(false),
  supplierIds: z.array(z.string().uuid()).min(1, 'Select at least one supplier'),
  items: z
    .array(
      z.object({
        itemId: optionalUuidSchema,
        itemName: z.string().trim().min(2).max(180),
        specification: z.string().trim().max(400).optional().or(z.literal('')),
        quantity: z.number().positive(),
        unitCode: z.string().trim().max(16).default('NOS'),
      }),
    )
    .min(1, 'Add at least one RFQ item'),
});
export type CreateRfqInput = z.infer<typeof createRfqSchema>;

// ---------------- SUPPLIER QUOTATIONS ----------------
export const createQuotationSchema = z.object({
  rfqId: optionalUuidSchema,
  supplierId: z.string().uuid('Select a supplier'),
  quotationNumber: z.string().trim().min(1).max(60),
  quotationDate: isoDateSchema,
  validUntil: optionalIsoDateSchema,
  shippingCharges: z.number().nonnegative().default(0),
  additionalCharges: z.number().nonnegative().default(0),
  deliveryDays: z.number().int().min(0).max(365).default(7),
  warrantyTerms: z.string().trim().max(300).optional().or(z.literal('')),
  paymentTerms: z.string().trim().max(200).optional().or(z.literal('')),
  supplierRemarks: z.string().trim().max(500).optional().or(z.literal('')),
  negotiationNotes: z.string().trim().max(500).optional().or(z.literal('')),
  attachmentMediaId: optionalUuidSchema,
  submitNow: z.boolean().default(true),
  items: z
    .array(
      z.object({
        itemId: optionalUuidSchema,
        itemName: z.string().trim().min(2).max(180),
        offeredQuantity: z.number().positive(),
        unitPrice: z.number().nonnegative(),
        discountPercent: z.number().min(0).max(100).default(0),
        taxRate: z.number().min(0).max(50).default(18),
        remarks: z.string().trim().max(300).optional().or(z.literal('')),
      }),
    )
    .min(1, 'Add at least one quoted item'),
});
export type CreateQuotationInput = z.infer<typeof createQuotationSchema>;

// ---------------- QUOTATION COMPARISON ----------------
export const createQuotationComparisonSchema = z.object({
  rfqId: optionalUuidSchema,
  purchaseRequestId: optionalUuidSchema,
  title: z.string().trim().min(3).max(180),
  selectionNotes: z.string().trim().max(600).optional().or(z.literal('')),
  selections: z
    .array(
      z.object({
        quotationId: z.string().uuid(),
        quotationItemId: z.string().uuid(),
        supplierId: z.string().uuid(),
        itemId: optionalUuidSchema,
        itemName: z.string().trim().min(1).max(180),
        selectedQuantity: z.number().positive(),
        unitPrice: z.number().nonnegative(),
        lineTotal: z.number().nonnegative(),
        isLowestPrice: z.boolean().default(true),
        selectionReason: z.string().trim().max(400).optional().or(z.literal('')),
      }),
    )
    .min(1, 'Select at least one winning quotation line'),
});
export type CreateQuotationComparisonInput = z.infer<typeof createQuotationComparisonSchema>;

// ---------------- PURCHASE ORDERS ----------------
export const poLineItemSchema = z.object({
  itemId: z.string().uuid('Select an item'),
  prItemId: optionalUuidSchema,
  description: z.string().trim().max(300).optional().or(z.literal('')),
  hsnCode: z.string().trim().max(24).optional().or(z.literal('')),
  orderedQuantity: z.number().positive('Quantity must be greater than zero'),
  unitCost: z.number().nonnegative(),
  discountPercent: z.number().min(0).max(100).default(0),
  taxRate: z.number().min(0).max(100),
  additionalCharges: z.number().nonnegative().default(0),
});
export type PoLineItemInput = z.infer<typeof poLineItemSchema>;

export const createPurchaseOrderSchema = z.object({
  supplierId: z.string().uuid('Select a supplier'),
  purchaseRequestId: optionalUuidSchema,
  rfqId: optionalUuidSchema,
  quotationId: optionalUuidSchema,
  warehouseId: optionalUuidSchema,
  departmentId: optionalUuidSchema,
  budgetId: optionalUuidSchema,
  budgetOverrideReason: z.string().trim().max(400).optional().or(z.literal('')),
  projectCode: z.string().trim().max(40).optional().or(z.literal('')),
  projectName: z.string().trim().max(160).optional().or(z.literal('')),
  orderDate: isoDateSchema,
  expectedDate: optionalIsoDateSchema,
  supplierContact: z.string().trim().max(160).optional().or(z.literal('')),
  billingAddress: z.string().trim().max(400).optional().or(z.literal('')),
  deliveryAddress: z.string().trim().max(400).optional().or(z.literal('')),
  shippingCharges: z.number().nonnegative().default(0),
  otherCharges: z.number().nonnegative().default(0),
  isInterstateTax: z.boolean().default(false),
  paymentTerms: z.string().trim().max(200).optional().or(z.literal('')),
  deliveryTerms: z.string().trim().max(200).optional().or(z.literal('')),
  warrantyTerms: z.string().trim().max(200).optional().or(z.literal('')),
  qualityRequirements: z.string().trim().max(300).optional().or(z.literal('')),
  cancellationTerms: z.string().trim().max(300).optional().or(z.literal('')),
  notes: z.string().trim().max(600).optional().or(z.literal('')),
  saveAsDraft: z.boolean().default(false),
  items: z.array(poLineItemSchema).min(1, 'At least one purchase item is required'),
});
export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;

export const updatePurchaseOrderSchema = z.object({
  expectedDate: optionalIsoDateSchema,
  notes: z.string().trim().max(600).optional().or(z.literal('')),
  deliveryAddress: z.string().trim().max(400).optional().or(z.literal('')),
  paymentTerms: z.string().trim().max(200).optional().or(z.literal('')),
});
export type UpdatePurchaseOrderInput = z.infer<typeof updatePurchaseOrderSchema>;

export const amendPurchaseOrderSchema = z.object({
  expectedDate: optionalIsoDateSchema,
  shippingCharges: z.number().nonnegative().optional(),
  otherCharges: z.number().nonnegative().optional(),
  notes: z.string().trim().max(600).optional().or(z.literal('')),
  amendmentReason: z.string().trim().min(5, 'Amendment justification is required').max(400),
  items: z.array(poLineItemSchema).min(1).optional(),
});
export type AmendPurchaseOrderInput = z.infer<typeof amendPurchaseOrderSchema>;

export const cancelPurchaseOrderSchema = z.object({
  reason: z.string().trim().min(5, 'Cancellation reason is required').max(400),
});

// ---------------- GRN (Compatible with existing purchases.test.ts) ----------------
export const goodsReceiptItemInputSchema = z.object({
  purchaseOrderItemId: z.string().uuid(),
  receivedQuantity: z.number().positive(),
});

export const createGoodsReceiptSchema = z.object({
  purchaseOrderId: z.string().uuid('Select an approved purchase order'),
  warehouseId: z.string().uuid('Select receiving warehouse'),
  receivedDate: isoDateSchema,
  challanNumber: z.string().trim().max(80).optional().or(z.literal('')),
  notes: z.string().trim().max(400).optional().or(z.literal('')),
  items: z.array(goodsReceiptItemInputSchema).min(1, 'At least one received item is required'),
});
export type CreateGoodsReceiptInput = z.infer<typeof createGoodsReceiptSchema>;

// ---------------- SUPPLIER INVOICES ----------------
export const createSupplierInvoiceSchema = z.object({
  supplierId: z.string().uuid('Select a supplier'),
  purchaseOrderId: optionalUuidSchema,
  grnId: optionalUuidSchema,
  supplierBillNo: z.string().trim().min(1, 'Supplier bill number is required').max(80),
  invoiceDate: isoDateSchema,
  dueDate: isoDateSchema,
  subtotalAmount: z.number().positive(),
  discountAmount: z.number().nonnegative().default(0),
  taxAmount: z.number().nonnegative(),
  otherCharges: z.number().nonnegative().default(0),
  attachmentMediaId: optionalUuidSchema,
  notes: z.string().trim().max(400).optional().or(z.literal('')),
});
export type CreateSupplierInvoiceInput = z.infer<typeof createSupplierInvoiceSchema>;

export const verifySupplierInvoiceSchema = z.object({
  verificationStatus: z.enum(INVOICE_VERIFICATION_STATUSES),
  discrepancyNotes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type VerifySupplierInvoiceInput = z.infer<typeof verifySupplierInvoiceSchema>;

// ---------------- PURCHASE RETURNS ----------------
export const createPurchaseReturnSchema = z.object({
  supplierId: z.string().uuid('Select a supplier'),
  warehouseId: z.string().uuid('Select warehouse'),
  purchaseOrderId: optionalUuidSchema,
  grnId: optionalUuidSchema,
  supplierInvoiceId: optionalUuidSchema,
  returnDate: isoDateSchema,
  itemId: z.string().uuid('Select an item'),
  quantity: z.number().positive('Return quantity must be positive'),
  unitCost: z.number().nonnegative(),
  reasonCode: z.enum(PURCHASE_RETURN_REASONS).default('damaged_material'),
  returnCondition: z.string().trim().max(120).optional().or(z.literal('')),
  challanNumber: z.string().trim().max(80).optional().or(z.literal('')),
  creditNoteReference: z.string().trim().max(80).optional().or(z.literal('')),
  supportingMediaId: optionalUuidSchema,
  reason: z.string().trim().min(3, 'Return reason is required').max(400),
  submitForApproval: z.boolean().default(false),
});
export type CreatePurchaseReturnInput = z.infer<typeof createPurchaseReturnSchema>;

export const transitionPurchaseReturnSchema = z.object({
  nextStatus: z.enum(PURCHASE_RETURN_STATUSES),
  creditNoteReference: z.string().trim().max(80).optional().or(z.literal('')),
  challanNumber: z.string().trim().max(80).optional().or(z.literal('')),
  remarks: z.string().trim().max(400).optional().or(z.literal('')),
});
export type TransitionPurchaseReturnInput = z.infer<typeof transitionPurchaseReturnSchema>;

// ---------------- PURCHASE BUDGETS ----------------
export const createPurchaseBudgetSchema = z.object({
  financialYear: z.string().trim().min(4).max(16),
  departmentId: optionalUuidSchema,
  projectCode: z.string().trim().max(40).optional().or(z.literal('')),
  projectName: z.string().trim().max(160).optional().or(z.literal('')),
  budgetCategory: z.string().trim().min(2).max(120),
  allocatedAmount: z.number().positive('Budget allocation must be positive'),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type CreatePurchaseBudgetInput = z.infer<typeof createPurchaseBudgetSchema>;

export const decidePurchaseBudgetSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'revise']),
  revisedAmount: z.number().positive().optional(),
  remarks: z.string().trim().max(400).optional().or(z.literal('')),
});

// ---------------- SUPPLIER EVALUATIONS ----------------
export const createSupplierEvaluationSchema = z.object({
  supplierId: z.string().uuid(),
  evaluationDate: isoDateSchema,
  qualityScore: z.number().int().min(1).max(5),
  deliveryScore: z.number().int().min(1).max(5),
  pricingScore: z.number().int().min(1).max(5),
  communicationScore: z.number().int().min(1).max(5),
  supportScore: z.number().int().min(1).max(5),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type CreateSupplierEvaluationInput = z.infer<typeof createSupplierEvaluationSchema>;

// ---------------- PURCHASE SETTINGS ----------------
export const purchaseSettingsSchema = z.object({
  prPrefix: z.string().trim().min(2).max(12).default('PR'),
  rfqPrefix: z.string().trim().min(2).max(12).default('RFQ'),
  poPrefix: z.string().trim().min(2).max(12).default('PO'),
  returnPrefix: z.string().trim().min(2).max(12).default('PRET'),
  financialYear: z.string().trim().min(4).max(16).default('2026-27'),
  defaultPaymentTerms: z.string().trim().max(160).default('30 Days Net'),
  defaultDeliveryTerms: z.string().trim().max(160).default('Door Delivery at Warehouse / Site'),
  defaultGstRatePercent: z.number().min(0).max(50).default(18),
  defaultWarehouseId: optionalUuidSchema,
  allowSelfApproval: z.boolean().default(false),
  autoCreateApprovalOnPrSubmit: z.boolean().default(true),
  autoCreateApprovalOnPoCreate: z.boolean().default(true),
  emergencyAutoEscalateRole: z.string().trim().max(64).default('ceo_super_admin'),
  budgetWarningPercent: z.number().min(10).max(100).default(75),
  budgetCriticalPercent: z.number().min(20).max(100).default(90),
  enforceBudgetLimit: z.boolean().default(true),
  sendEmailOnRfq: z.boolean().default(true),
  sendEmailOnPoApproval: z.boolean().default(true),
  poEmailTemplateSubject: z.string().trim().max(180).default('Purchase Order {{poNumber}} — Revotek Elevators'),
  rfqEmailTemplateSubject: z.string().trim().max(180).default('Request for Quotation {{rfqNumber}} — Revotek Elevators'),
});
export type PurchaseSettingsInput = z.infer<typeof purchaseSettingsSchema>;

// ---------------- QUERIES ----------------
export const listPurchaseOrdersQuerySchema = paginationQuerySchema
  .extend({
    status: z.enum(PO_STATUSES).optional(),
    supplierId: z.string().uuid().optional(),
    departmentId: z.string().uuid().optional(),
    orderFrom: optionalIsoDateSchema,
    orderTo: optionalIsoDateSchema,
  })
  .refine((data) => !data.orderFrom || !data.orderTo || data.orderFrom <= data.orderTo, {
    message: 'Order from date cannot be after order to date',
    path: ['orderFrom'],
  });
export type ListPurchaseOrdersQuery = z.infer<typeof listPurchaseOrdersQuerySchema>;

export const listPurchaseRequestsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['all', ...PR_STATUSES]).default('all'),
  requestType: z.enum(['all', ...PURCHASE_REQUEST_TYPES]).default('all'),
  departmentId: optionalUuidSchema,
  fromDate: optionalIsoDateSchema,
  toDate: optionalIsoDateSchema,
});
export type ListPurchaseRequestsQuery = z.infer<typeof listPurchaseRequestsQuerySchema>;

export const listPurchaseOperationsQuerySchema = paginationQuerySchema.extend({
  status: z.string().trim().max(40).default('all'),
  supplierId: optionalUuidSchema,
  departmentId: optionalUuidSchema,
  fromDate: optionalIsoDateSchema,
  toDate: optionalIsoDateSchema,
});
export type ListPurchaseOperationsQuery = z.infer<typeof listPurchaseOperationsQuerySchema>;

export const purchaseReportQuerySchema = z.object({
  reportType: z.enum(PURCHASE_REPORT_TYPES).default('purchase_summary'),
  supplierId: optionalUuidSchema,
  departmentId: optionalUuidSchema,
  status: z.string().trim().max(40).optional(),
  fromDate: optionalIsoDateSchema,
  toDate: optionalIsoDateSchema,
});
export type PurchaseReportQuery = z.infer<typeof purchaseReportQuerySchema>;

export {
  INVOICE_VERIFICATION_STATUSES,
  PO_STATUSES,
  PR_STATUSES,
  PURCHASE_BUDGET_STATUSES,
  PURCHASE_REPORT_TYPES,
  PURCHASE_RETURN_STATUSES,
  QUOTATION_STATUSES,
  RFQ_STATUSES,
  SUPPLIER_INVOICE_STATUSES,
};
