import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';

export const COMMERCIAL_DOCUMENT_TYPES = [
  'estimate',
  'contract',
  'invoice',
  'receipt',
  'work_order',
  'service_report',
] as const;
export type CommercialDocumentType = (typeof COMMERCIAL_DOCUMENT_TYPES)[number];

export const COMMERCIAL_DOCUMENT_STATUSES = [
  'draft',
  'pending_approval',
  'approved',
  'issued',
  'sent',
  'viewed',
  'negotiation',
  'accepted',
  'rejected',
  'expired',
  'revised',
  'partially_paid',
  'paid',
  'cancelled',
] as const;
export type CommercialDocumentStatus = (typeof COMMERCIAL_DOCUMENT_STATUSES)[number];

export const ALLOWED_DOCUMENT_STATUS_TRANSITIONS: Record<
  CommercialDocumentStatus,
  readonly CommercialDocumentStatus[]
> = {
  draft: ['pending_approval', 'approved', 'issued', 'sent', 'cancelled'],
  pending_approval: ['approved', 'rejected', 'draft', 'cancelled'],
  approved: ['issued', 'sent', 'negotiation', 'accepted', 'rejected', 'revised', 'cancelled'],
  issued: ['sent', 'viewed', 'negotiation', 'accepted', 'rejected', 'partially_paid', 'paid', 'expired', 'revised', 'cancelled'],
  sent: ['viewed', 'negotiation', 'accepted', 'rejected', 'expired', 'revised', 'cancelled'],
  viewed: ['negotiation', 'accepted', 'rejected', 'expired', 'revised', 'cancelled'],
  negotiation: ['accepted', 'rejected', 'revised', 'expired', 'cancelled'],
  accepted: ['issued', 'partially_paid', 'paid', 'cancelled'],
  rejected: ['revised', 'draft', 'cancelled'],
  expired: ['revised', 'draft'],
  revised: ['draft', 'pending_approval', 'sent', 'cancelled'],
  partially_paid: ['paid'],
  paid: [],
  cancelled: [],
};

export const documentLineItemInputSchema = z.object({
  description: z.string().trim().min(2, 'Item description is required').max(300),
  quantity: z.number().positive('Quantity must be > 0'),
  unitPrice: z.number().nonnegative('Unit price cannot be negative'),
  taxRatePercent: z.number().min(0).max(50),
});
export type DocumentLineItemInput = z.infer<typeof documentLineItemInputSchema>;

export const createCommercialDocumentSchema = z.object({
  documentType: z.enum(COMMERCIAL_DOCUMENT_TYPES),
  customerId: z.string().uuid('Select a customer'),
  siteId: z.string().uuid().nullable().optional(),
  leadId: z.string().uuid().nullable().optional(),
  enquiryId: z.string().uuid().nullable().optional(),
  opportunityId: z.string().uuid().nullable().optional(),
  amcOpportunityId: z.string().uuid().nullable().optional(),
  amcContractId: z.string().uuid().nullable().optional(),
  salesEmployeeId: z.string().uuid().nullable().optional(),
  issueDate: z.string().trim().min(1, 'Issue date is required'),
  dueDate: z.string().trim().optional().or(z.literal('')),
  validUntil: z.string().trim().optional().or(z.literal('')),
  subject: z.string().trim().min(2, 'Subject / Title is required').max(200),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
  items: z.array(documentLineItemInputSchema).min(1, 'Add at least one line item'),
});
export type CreateCommercialDocumentInput = z.infer<typeof createCommercialDocumentSchema>;

export const updateCommercialDocumentSchema = createCommercialDocumentSchema
  .omit({ documentType: true })
  .partial();
export type UpdateCommercialDocumentInput = z.infer<typeof updateCommercialDocumentSchema>;

export const updateCommercialDocumentStatusSchema = z.object({
  status: z.enum(COMMERCIAL_DOCUMENT_STATUSES),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type UpdateCommercialDocumentStatusInput = z.infer<
  typeof updateCommercialDocumentStatusSchema
>;

const optionalDocDateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format')
  .optional()
  .or(z.literal(''));

export const listCommercialDocumentsQuerySchema = paginationQuerySchema
  .extend({
    documentType: z.enum(['all', ...COMMERCIAL_DOCUMENT_TYPES]).default('all'),
    status: z.enum(['all', ...COMMERCIAL_DOCUMENT_STATUSES]).default('all'),
    customerId: z.string().uuid().optional(),
    issueFrom: optionalDocDateSchema,
    issueTo: optionalDocDateSchema,
  })
  .refine((data) => !data.issueFrom || !data.issueTo || data.issueFrom <= data.issueTo, {
    message: 'Issue from date cannot be after issue to date',
    path: ['issueFrom'],
  });
export type ListCommercialDocumentsQuery = z.infer<typeof listCommercialDocumentsQuerySchema>;

export interface CommercialDocumentLineItem {
  id: string;
  description: string;
  quantity: string;
  unitPrice: string;
  taxRatePercent: string;
  lineSubtotal: string;
  lineTax: string;
  lineTotal: string;
}

export interface CommercialDocumentItem {
  id: string;
  documentNumber: string;
  documentType: CommercialDocumentType;
  customerId: string;
  customerName: string;
  siteId: string | null;
  siteName: string | null;
  leadId?: string | null;
  enquiryId?: string | null;
  opportunityId?: string | null;
  amcOpportunityId?: string | null;
  amcContractId?: string | null;
  issueDate: string;
  dueDate: string | null;
  validUntil?: string | null;
  subject: string;
  status: CommercialDocumentStatus;
  subtotalAmount: string;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  notes: string | null;
  items: CommercialDocumentLineItem[];
  createdAt: string;
}
