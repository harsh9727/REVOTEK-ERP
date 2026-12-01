import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';

export const PR_STATUSES = [
  'draft',
  'pending_approval',
  'approved',
  'rejected',
  'converted',
] as const;
export type PurchaseRequestStatus = (typeof PR_STATUSES)[number];

export const PO_STATUSES = [
  'draft',
  'pending_approval',
  'approved',
  'partially_received',
  'received',
  'cancelled',
] as const;
export type PurchaseOrderStatus = (typeof PO_STATUSES)[number];

export const SUPPLIER_INVOICE_STATUSES = ['pending', 'partially_paid', 'paid'] as const;
export type SupplierInvoiceStatus = (typeof SUPPLIER_INVOICE_STATUSES)[number];

export const createSupplierSchema = z.object({
  name: z.string().trim().min(2, 'Supplier name is required').max(180),
  contactPerson: z.string().trim().max(120).optional().or(z.literal('')),
  email: z.string().trim().email('Valid email required').optional().or(z.literal('')),
  phone: z.string().trim().min(7, 'Valid phone required').max(20),
  gstin: z.string().trim().max(20).optional().or(z.literal('')),
  address: z.string().trim().max(400).optional().or(z.literal('')),
  isActive: z.boolean(),
});
export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;

export const createPurchaseRequestSchema = z.object({
  requestedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  requiredByDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  departmentId: z.string().uuid().nullable().optional(),
  notes: z.string().trim().min(3, 'Requirement notes are required').max(800),
});
export type CreatePurchaseRequestInput = z.infer<typeof createPurchaseRequestSchema>;

export const poLineItemSchema = z.object({
  itemId: z.string().uuid('Select an item'),
  orderedQuantity: z.number().positive('Quantity must be greater than zero'),
  unitCost: z.number().nonnegative(),
  taxRate: z.number().min(0).max(100),
});
export type PoLineItemInput = z.infer<typeof poLineItemSchema>;

export const createPurchaseOrderSchema = z.object({
  supplierId: z.string().uuid('Select a supplier'),
  purchaseRequestId: z.string().uuid().nullable().optional(),
  orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expectedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  notes: z.string().trim().max(600).optional().or(z.literal('')),
  items: z.array(poLineItemSchema).min(1, 'At least one purchase item is required'),
});
export type CreatePurchaseOrderInput = z.infer<typeof createPurchaseOrderSchema>;

export const updateSupplierSchema = createSupplierSchema.partial();
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;

export const updatePurchaseRequestSchema = createPurchaseRequestSchema.partial();
export type UpdatePurchaseRequestInput = z.infer<typeof updatePurchaseRequestSchema>;

export const updatePurchaseOrderSchema = z.object({
  expectedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  notes: z.string().trim().max(600).optional().or(z.literal('')),
});
export type UpdatePurchaseOrderInput = z.infer<typeof updatePurchaseOrderSchema>;

export const goodsReceiptItemInputSchema = z.object({
  purchaseOrderItemId: z.string().uuid(),
  receivedQuantity: z.number().positive(),
});

export const createGoodsReceiptSchema = z.object({
  purchaseOrderId: z.string().uuid('Select an approved purchase order'),
  warehouseId: z.string().uuid('Select receiving warehouse'),
  receivedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  challanNumber: z.string().trim().max(80).optional().or(z.literal('')),
  notes: z.string().trim().max(400).optional().or(z.literal('')),
  items: z.array(goodsReceiptItemInputSchema).min(1, 'At least one received item is required'),
});
export type CreateGoodsReceiptInput = z.infer<typeof createGoodsReceiptSchema>;

export const createSupplierInvoiceSchema = z.object({
  supplierId: z.string().uuid('Select a supplier'),
  purchaseOrderId: z.string().uuid().nullable().optional(),
  supplierBillNo: z.string().trim().min(1, 'Supplier bill number is required').max(80),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  subtotalAmount: z.number().positive(),
  taxAmount: z.number().nonnegative(),
  notes: z.string().trim().max(400).optional().or(z.literal('')),
});
export type CreateSupplierInvoiceInput = z.infer<typeof createSupplierInvoiceSchema>;

export const createPurchaseReturnSchema = z.object({
  supplierId: z.string().uuid('Select a supplier'),
  warehouseId: z.string().uuid('Select warehouse'),
  purchaseOrderId: z.string().uuid().nullable().optional(),
  returnDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  itemId: z.string().uuid('Select an item'),
  quantity: z.number().positive('Return quantity must be positive'),
  unitCost: z.number().nonnegative(),
  reason: z.string().trim().min(3, 'Return reason is required').max(400),
});
export type CreatePurchaseReturnInput = z.infer<typeof createPurchaseReturnSchema>;

const optionalPoDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format')
  .optional()
  .or(z.literal(''));

export const listPurchaseOrdersQuerySchema = paginationQuerySchema
  .extend({
    status: z.enum(PO_STATUSES).optional(),
    supplierId: z.string().uuid().optional(),
    orderFrom: optionalPoDateSchema,
    orderTo: optionalPoDateSchema,
  })
  .refine((data) => !data.orderFrom || !data.orderTo || data.orderFrom <= data.orderTo, {
    message: 'Order from date cannot be after order to date',
    path: ['orderFrom'],
  });
export type ListPurchaseOrdersQuery = z.infer<typeof listPurchaseOrdersQuerySchema>;

export interface SupplierItem {
  id: string;
  supplierCode: string;
  name: string;
  contactPerson: string | null;
  email: string | null;
  phone: string;
  gstin: string | null;
  address: string | null;
  isActive: boolean;
}

export interface PurchaseRequestItem {
  id: string;
  requestNumber: string;
  requestedDate: string;
  requiredByDate: string;
  departmentName: string | null;
  status: PurchaseRequestStatus;
  notes: string;
  createdAt: string;
}

export interface PurchaseOrderLineView {
  id: string;
  itemId: string;
  itemSku: string;
  itemName: string;
  orderedQuantity: string;
  receivedQuantity: string;
  unitCost: string;
  taxRate: string;
  lineTotal: string;
}

export interface PurchaseOrderItem {
  id: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  orderDate: string;
  expectedDate: string | null;
  status: PurchaseOrderStatus;
  subtotalAmount: string;
  taxAmount: string;
  totalAmount: string;
  notes: string | null;
  items: PurchaseOrderLineView[];
  createdAt: string;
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
  totalQuantity: number;
  createdAt: string;
}

export interface SupplierInvoiceItem {
  id: string;
  invoiceNumber: string;
  supplierId: string;
  supplierName: string;
  poNumber: string | null;
  supplierBillNo: string;
  invoiceDate: string;
  dueDate: string;
  subtotalAmount: string;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  status: SupplierInvoiceStatus;
  createdAt: string;
}

export interface PurchaseReturnItem {
  id: string;
  returnNumber: string;
  supplierName: string;
  warehouseName: string;
  itemSku: string;
  itemName: string;
  returnDate: string;
  quantity: string;
  returnAmount: string;
  reason: string;
  status: string;
  createdAt: string;
}
