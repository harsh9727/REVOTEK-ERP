import { z } from 'zod';

export const PAYMENT_MODES = ['bank_transfer', 'upi', 'cheque', 'cash', 'card'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const EXPENSE_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

export const createExpenseCategorySchema = z.object({
  code: z.string().trim().min(2).max(32).regex(/^[A-Z0-9_-]+$/),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).optional().or(z.literal('')),
  isActive: z.boolean(),
});
export type CreateExpenseCategoryInput = z.infer<typeof createExpenseCategorySchema>;

export const createExpenseSchema = z.object({
  categoryId: z.string().uuid('Select an expense category'),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  vendorName: z.string().trim().min(2, 'Vendor / payee required').max(160),
  amount: z.number().positive('Expense amount must be positive'),
  description: z.string().trim().min(3, 'Description is required').max(600),
  amcContractId: z.string().uuid().nullable().optional(),
  amcVisitId: z.string().uuid().nullable().optional(),
  taskId: z.string().uuid().nullable().optional(),
});
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;

export const updateExpenseCategorySchema = createExpenseCategorySchema.partial();
export type UpdateExpenseCategoryInput = z.infer<typeof updateExpenseCategorySchema>;

export const updateExpenseSchema = createExpenseSchema.partial();
export type UpdateExpenseInput = z.infer<typeof updateExpenseSchema>;

export const recordCustomerPaymentSchema = z.object({
  invoiceDocumentId: z.string().uuid('Select an invoice'),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.number().positive('Payment amount must be greater than zero'),
  paymentMode: z.enum(PAYMENT_MODES),
  referenceNo: z.string().trim().max(80).optional().or(z.literal('')),
  notes: z.string().trim().max(400).optional().or(z.literal('')),
});
export type RecordCustomerPaymentInput = z.infer<typeof recordCustomerPaymentSchema>;

export const recordSupplierPaymentSchema = z.object({
  supplierInvoiceId: z.string().uuid('Select a supplier invoice'),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.number().positive('Payment amount must be greater than zero'),
  paymentMode: z.enum(PAYMENT_MODES),
  referenceNo: z.string().trim().max(80).optional().or(z.literal('')),
  notes: z.string().trim().max(400).optional().or(z.literal('')),
});
export type RecordSupplierPaymentInput = z.infer<typeof recordSupplierPaymentSchema>;

export interface ExpenseCategoryItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
}

export interface ExpenseItem {
  id: string;
  expenseNumber: string;
  categoryId: string;
  categoryName: string;
  expenseDate: string;
  vendorName: string;
  amount: string;
  description: string;
  status: ExpenseStatus;
  amcContractId?: string | null;
  amcContractNumber?: string | null;
  amcVisitId?: string | null;
  taskId?: string | null;
  createdAt: string;
}

export interface CustomerPaymentItem {
  id: string;
  receiptNumber: string;
  customerName: string;
  invoiceNumber: string;
  paymentDate: string;
  amount: string;
  paymentMode: PaymentMode;
  referenceNo: string | null;
}

export interface SupplierPaymentItem {
  id: string;
  voucherNumber: string;
  supplierName: string;
  invoiceNumber: string;
  paymentDate: string;
  amount: string;
  paymentMode: PaymentMode;
  referenceNo: string | null;
}

export interface OutstandingItem {
  id: string;
  kind: 'receivable' | 'payable';
  documentNumber: string;
  partyName: string;
  dueDate: string;
  totalAmount: string;
  paidAmount: string;
  balanceDue: number;
  status: string;
}
