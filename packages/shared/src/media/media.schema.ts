import { z } from 'zod';

export const MEDIA_CATEGORIES = [
  'employee_profile',
  'employee_document',
  'company_logo',
  'task_photo',
  'service_photo',
  'task_document',
  'customer_signature',
  'customer_document',
  'site_photo',
  'site_document',
  'elevator_document',
  'service_report_pdf',
  'candidate_resume',
  'training_certificate',
  'leave_supporting_doc',
  'hr_policy_document',
  'amc_document',
  'sales_document',
  'finance_document',
  'purchase_document',
  'inventory_document',
  'legal_document',
  'company_document',
  'general_document',
] as const;

export type MediaCategory = (typeof MEDIA_CATEGORIES)[number];

export const MAX_IMAGE_UPLOAD_BYTES = 500 * 1024;
export const MAX_DOCUMENT_UPLOAD_BYTES = 10 * 1024 * 1024;
export const IMAGE_UPLOAD_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const DOCUMENT_ALLOWED_EXTENSION_LIST = [
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.csv',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
] as const;
export const DOCUMENT_UPLOAD_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'application/csv',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

const IMAGE_FILE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.avif',
  '.heic',
  '.heif',
]);

export function isImageUpload(mimeType: string, filename?: string): boolean {
  const normalizedMime = mimeType.trim().toLowerCase();
  if (normalizedMime.startsWith('image/')) {
    return true;
  }
  if (!filename) return false;
  const lowerName = filename.trim().toLowerCase();
  const dotIdx = lowerName.lastIndexOf('.');
  if (dotIdx === -1) return false;
  return IMAGE_FILE_EXTENSIONS.has(lowerName.slice(dotIdx));
}

export const mediaSignatureRequestSchema = z
  .object({
    category: z.enum(MEDIA_CATEGORIES),
    relatedEntityType: z.string().trim().min(1).max(64),
    relatedEntityId: z.string().trim().min(1).max(100),
    filename: z.string().trim().min(1).max(255),
    mimeType: z.string().trim().min(1).max(120),
    bytes: z.number().int().positive().max(MAX_DOCUMENT_UPLOAD_BYTES),
  })
  .superRefine((data, ctx) => {
    if (isImageUpload(data.mimeType, data.filename) && data.bytes >= MAX_IMAGE_UPLOAD_BYTES) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['bytes'],
        message: 'Image size must be less than 500 KB.',
      });
    }
  });

export type MediaSignatureRequest = z.infer<typeof mediaSignatureRequestSchema>;

export interface MediaSignatureResponse {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  deliveryType: 'upload' | 'authenticated';
  uploadUrl: string;
}

export const confirmMediaUploadSchema = z
  .object({
    publicId: z.string().trim().min(1).max(255),
    resourceType: z.enum(['image', 'raw', 'video']).default('image'),
    deliveryType: z.enum(['upload', 'private', 'authenticated']).default('upload'),
    secureUrl: z.string().url().optional(),
    format: z.string().trim().max(32).optional(),
    width: z.number().int().nonnegative().optional(),
    height: z.number().int().nonnegative().optional(),
    bytes: z.number().int().positive().max(MAX_DOCUMENT_UPLOAD_BYTES),
    originalFilename: z.string().trim().min(1).max(255),
    mimeType: z.string().trim().min(1).max(120),
    category: z.enum(MEDIA_CATEGORIES),
    relatedEntityType: z.string().trim().min(1).max(64),
    relatedEntityId: z.string().trim().min(1).max(100),
  })
  .superRefine((data, ctx) => {
    if (
      isImageUpload(data.mimeType, data.originalFilename) &&
      data.bytes >= MAX_IMAGE_UPLOAD_BYTES
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['bytes'],
        message: 'Image size must be less than 500 KB.',
      });
    }
  });

export type ConfirmMediaUploadInput = z.infer<typeof confirmMediaUploadSchema>;

export interface MediaAssetItem {
  id: string;
  provider: string;
  publicId: string;
  resourceType: string;
  deliveryType: string;
  secureUrl: string | null;
  format: string | null;
  bytes: number;
  originalFilename: string;
  mimeType: string;
  category: string;
  createdAt: string;
}

export interface MediaSignedUrlResponse {
  mediaId: string;
  signedUrl: string;
  expiresAt: string;
}
