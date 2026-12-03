import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';
import {
  DMS_DOCUMENT_STATUSES,
  DMS_GRANTEE_TYPES,
  DMS_QUICK_VIEWS,
  DMS_RELATED_MODULES,
  DMS_REPORT_TYPES,
} from './dms.enums.js';

const optionalUuid = z.string().uuid().nullable().optional().or(z.literal(''));
const optionalDateStr = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format')
  .optional()
  .or(z.literal(''));

export const createDmsCategorySchema = z.object({
  code: z.string().trim().min(2).max(24).toUpperCase(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  icon: z.string().trim().max(48).default('FileText'),
  parentId: optionalUuid,
  approvalRequired: z.boolean().default(false),
  approvalLevels: z.number().int().min(1).max(3).default(1),
  expiryTrackingEnabled: z.boolean().default(false),
  reminderDays: z.array(z.number().int().min(0).max(365)).default([30, 15, 7, 1, 0]),
  retentionDays: z.number().int().min(30).max(36500).default(2555),
  defaultPermissionRoles: z.array(z.string().trim().max(64)).default([]),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(1000).default(100),
});
export type CreateDmsCategoryInput = z.infer<typeof createDmsCategorySchema>;
export const updateDmsCategorySchema = createDmsCategorySchema.partial();
export type UpdateDmsCategoryInput = z.infer<typeof updateDmsCategorySchema>;

export const createDmsFolderSchema = z.object({
  name: z.string().trim().min(1, 'Folder name is required').max(140),
  parentId: optionalUuid,
  categoryId: optionalUuid,
  moduleScope: z.enum(DMS_RELATED_MODULES).optional(),
  departmentId: optionalUuid,
  permissionRoles: z.array(z.string().trim().max(64)).default([]),
});
export type CreateDmsFolderInput = z.infer<typeof createDmsFolderSchema>;

export const updateDmsFolderSchema = z.object({
  name: z.string().trim().min(1).max(140).optional(),
  parentId: optionalUuid,
  categoryId: optionalUuid,
  departmentId: optionalUuid,
  permissionRoles: z.array(z.string().trim().max(64)).optional(),
});
export type UpdateDmsFolderInput = z.infer<typeof updateDmsFolderSchema>;

export const createDmsDocumentSchema = z.object({
  title: z.string().trim().min(2, 'Document title is required').max(200),
  description: z.string().trim().max(2000).optional().or(z.literal('')),
  categoryId: z.string().uuid('Select a category'),
  subcategoryId: optionalUuid,
  folderId: optionalUuid,
  documentType: z.string().trim().min(2, 'Document type is required').max(100),
  relatedModule: z.enum(DMS_RELATED_MODULES).default('company'),
  relatedRecordId: optionalUuid,
  customerId: optionalUuid,
  employeeId: optionalUuid,
  siteId: optionalUuid,
  elevatorId: optionalUuid,
  amcContractId: optionalUuid,
  commercialDocumentId: optionalUuid,
  departmentId: optionalUuid,
  mediaAssetId: z.string().uuid('Upload a file first'),
  sha256Hash: z.string().trim().max(64).optional().or(z.literal('')),
  documentDate: optionalDateStr,
  expiryDate: optionalDateStr,
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
  isConfidential: z.boolean().default(false),
  submitForApproval: z.boolean().default(false),
  assignedApproverUserId: optionalUuid,
  ignoreDuplicateWarning: z.boolean().default(false),
});
export type CreateDmsDocumentInput = z.infer<typeof createDmsDocumentSchema>;

export const updateDmsDocumentSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  description: z.string().trim().max(2000).optional().or(z.literal('')),
  categoryId: z.string().uuid().optional(),
  subcategoryId: optionalUuid,
  folderId: optionalUuid,
  documentType: z.string().trim().min(2).max(100).optional(),
  relatedModule: z.enum(DMS_RELATED_MODULES).optional(),
  relatedRecordId: optionalUuid,
  customerId: optionalUuid,
  employeeId: optionalUuid,
  siteId: optionalUuid,
  elevatorId: optionalUuid,
  amcContractId: optionalUuid,
  commercialDocumentId: optionalUuid,
  departmentId: optionalUuid,
  documentDate: optionalDateStr,
  expiryDate: optionalDateStr,
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
  isConfidential: z.boolean().optional(),
});
export type UpdateDmsDocumentInput = z.infer<typeof updateDmsDocumentSchema>;

export const uploadDmsVersionSchema = z.object({
  mediaAssetId: z.string().uuid('Upload a file first'),
  sha256Hash: z.string().trim().max(64).optional().or(z.literal('')),
  changeDescription: z.string().trim().min(2, 'Change summary is required').max(500),
  expiryDate: optionalDateStr,
  resubmitApproval: z.boolean().default(false),
});
export type UploadDmsVersionInput = z.infer<typeof uploadDmsVersionSchema>;

export const dmsApprovalActionSchema = z.object({
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
  assignedApproverUserId: optionalUuid,
});
export type DmsApprovalActionInput = z.infer<typeof dmsApprovalActionSchema>;

export const dmsRejectActionSchema = z.object({
  remarks: z.string().trim().min(3, 'Remarks are required when rejecting or requesting changes').max(1000),
});
export type DmsRejectActionInput = z.infer<typeof dmsRejectActionSchema>;

export const dmsArchiveSchema = z.object({
  reason: z.string().trim().min(3, 'Provide a reason').max(500).optional().or(z.literal('')),
});
export type DmsArchiveInput = z.infer<typeof dmsArchiveSchema>;

export const dmsLegalHoldSchema = z.object({
  legalHold: z.boolean(),
  reason: z.string().trim().min(3, 'Provide a reason for legal hold change').max(500),
});
export type DmsLegalHoldInput = z.infer<typeof dmsLegalHoldSchema>;

export const dmsMoveDocumentSchema = z.object({
  folderId: optionalUuid,
});
export type DmsMoveDocumentInput = z.infer<typeof dmsMoveDocumentSchema>;

export const upsertDmsPermissionSchema = z.object({
  granteeType: z.enum(DMS_GRANTEE_TYPES),
  granteeId: optionalUuid,
  granteeCode: z.string().trim().max(80).optional().or(z.literal('')),
  canView: z.boolean().default(true),
  canDownload: z.boolean().default(true),
  canEditMetadata: z.boolean().default(false),
  canUploadVersion: z.boolean().default(false),
  canApprove: z.boolean().default(false),
  canArchive: z.boolean().default(false),
  canShare: z.boolean().default(false),
  expiresAt: z.string().datetime().nullable().optional().or(z.literal('')),
});
export type UpsertDmsPermissionInput = z.infer<typeof upsertDmsPermissionSchema>;

export const createDmsShareSchema = z.object({
  shareType: z.enum(['internal', 'external_link']).default('internal'),
  recipientUserId: optionalUuid,
  recipientDepartmentId: optionalUuid,
  recipientRoleCode: z.string().trim().max(64).optional().or(z.literal('')),
  canDownload: z.boolean().default(true),
  canPrint: z.boolean().default(true),
  canEditMetadata: z.boolean().default(false),
  expiresAt: z.string().datetime().nullable().optional().or(z.literal('')),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type CreateDmsShareInput = z.infer<typeof createDmsShareSchema>;

export const dmsBulkZipSchema = z.object({
  documentIds: z.array(z.string().uuid()).min(1, 'Select at least one document').max(25),
});
export type DmsBulkZipInput = z.infer<typeof dmsBulkZipSchema>;

export const listDmsDocumentsQuerySchema = paginationQuerySchema.extend({
  quickView: z.enum(DMS_QUICK_VIEWS).default('all'),
  categoryId: optionalUuid,
  subcategoryId: optionalUuid,
  folderId: optionalUuid,
  relatedModule: z.enum(['all', ...DMS_RELATED_MODULES]).default('all'),
  customerId: optionalUuid,
  employeeId: optionalUuid,
  departmentId: optionalUuid,
  siteId: optionalUuid,
  elevatorId: optionalUuid,
  amcContractId: optionalUuid,
  uploadedByUserId: optionalUuid,
  documentType: z.string().trim().max(100).optional(),
  status: z.enum(['all', ...DMS_DOCUMENT_STATUSES]).default('all'),
  archived: z.enum(['false', 'true', 'all']).default('false'),
  expiryStatus: z.enum(['all', 'expiring_soon', 'expired', 'no_expiry']).default('all'),
  uploadFrom: optionalDateStr,
  uploadTo: optionalDateStr,
  expiryFrom: optionalDateStr,
  expiryTo: optionalDateStr,
  tag: z.string().trim().max(40).optional(),
});
export type ListDmsDocumentsQuery = z.infer<typeof listDmsDocumentsQuerySchema>;

export const dmsReportQuerySchema = z.object({
  reportType: z.enum(DMS_REPORT_TYPES).default('document_register'),
  categoryId: optionalUuid,
  employeeId: optionalUuid,
  customerId: optionalUuid,
  status: z.enum(['all', ...DMS_DOCUMENT_STATUSES]).default('all'),
  fromDate: optionalDateStr,
  toDate: optionalDateStr,
});
export type DmsReportQuery = z.infer<typeof dmsReportQuerySchema>;

export const dmsSettingsSchema = z.object({
  documentNumberPrefix: z.string().trim().min(2).max(12).default('DOC'),
  maxDocumentSizeMb: z.number().int().min(1).max(25).default(10),
  maxImageSizeKb: z.number().int().min(100).max(500).default(500),
  allowedFormats: z
    .array(z.string().trim().min(2).max(16))
    .default(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'jpg', 'jpeg', 'png', 'webp']),
  expiryReminderIntervals: z.array(z.number().int().min(0).max(365)).default([30, 15, 7, 1, 0]),
  enableExternalSharing: z.boolean().default(false),
  externalLinkMaxHours: z.number().int().min(1).max(720).default(72),
  storageWarningQuotaMb: z.number().int().min(100).max(102400).default(5120),
  defaultRetentionDays: z.number().int().min(30).max(36500).default(2555),
  notifyOnUpload: z.boolean().default(true),
  notifyOnApproval: z.boolean().default(true),
  notifyOnExpiry: z.boolean().default(true),
  notifyOnShare: z.boolean().default(true),
});
export type DmsSettingsInput = z.infer<typeof dmsSettingsSchema>;
