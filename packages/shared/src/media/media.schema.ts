import { z } from 'zod';

export const MEDIA_CATEGORIES = [
  'employee_profile',
  'employee_document',
  'company_logo',
  'task_photo',
  'service_photo',
  'candidate_resume',
  'training_certificate',
  'leave_supporting_doc',
] as const;

export type MediaCategory = (typeof MEDIA_CATEGORIES)[number];

export const mediaSignatureRequestSchema = z.object({
  category: z.enum(MEDIA_CATEGORIES),
  relatedEntityType: z.string().trim().min(1).max(64),
  relatedEntityId: z.string().trim().min(1).max(100),
  filename: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(120),
  bytes: z.number().int().positive().max(10 * 1024 * 1024),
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

export const confirmMediaUploadSchema = z.object({
  publicId: z.string().trim().min(1).max(255),
  resourceType: z.enum(['image', 'raw', 'video']).default('image'),
  deliveryType: z.enum(['upload', 'private', 'authenticated']).default('upload'),
  secureUrl: z.string().url().optional(),
  format: z.string().trim().max(32).optional(),
  width: z.number().int().nonnegative().optional(),
  height: z.number().int().nonnegative().optional(),
  bytes: z.number().int().positive(),
  originalFilename: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(1).max(120),
  category: z.enum(MEDIA_CATEGORIES),
  relatedEntityType: z.string().trim().min(1).max(64),
  relatedEntityId: z.string().trim().min(1).max(100),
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
