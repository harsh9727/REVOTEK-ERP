import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';

export const EMPLOYEE_REQUEST_CATEGORIES = [
  'profile_correction',
  'document_request',
  'salary_query',
  'leave_query',
  'general_hr',
] as const;
export type EmployeeRequestCategory = (typeof EMPLOYEE_REQUEST_CATEGORIES)[number];

export const EMPLOYEE_REQUEST_STATUSES = [
  'pending',
  'in_review',
  'approved',
  'rejected',
  'resolved',
  'cancelled',
] as const;
export type EmployeeRequestStatus = (typeof EMPLOYEE_REQUEST_STATUSES)[number];

export const createEmployeeRequestSchema = z.object({
  category: z.enum(EMPLOYEE_REQUEST_CATEGORIES),
  subject: z.string().trim().min(3, 'Enter a concise subject (min 3 characters)').max(200),
  description: z.string().trim().min(5, 'Describe your request in detail').max(2000),
  requestedDataJson: z.record(z.unknown()).nullable().optional(),
  attachmentMediaId: z.string().uuid().nullable().optional(),
});
export type CreateEmployeeRequestInput = z.infer<typeof createEmployeeRequestSchema>;

export const addEmployeeRequestCommentSchema = z.object({
  message: z.string().trim().min(1, 'Comment cannot be empty').max(1500),
  attachmentMediaId: z.string().uuid().nullable().optional(),
});
export type AddEmployeeRequestCommentInput = z.infer<typeof addEmployeeRequestCommentSchema>;

export const reviewEmployeeRequestSchema = z.object({
  status: z.enum(['in_review', 'approved', 'rejected', 'resolved']),
  hrRemarks: z.string().trim().max(1000).nullable().optional(),
});
export type ReviewEmployeeRequestInput = z.infer<typeof reviewEmployeeRequestSchema>;

export const listEmployeeRequestsQuerySchema = paginationQuerySchema.extend({
  scope: z.enum(['my', 'all']).default('my'),
  category: z.enum(['all', ...EMPLOYEE_REQUEST_CATEGORIES]).default('all'),
  status: z.enum(['all', ...EMPLOYEE_REQUEST_STATUSES]).default('all'),
});
export type ListEmployeeRequestsQuery = z.infer<typeof listEmployeeRequestsQuerySchema>;

export interface EmployeeRequestItem {
  id: string;
  requestNumber: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  userId: string;
  category: EmployeeRequestCategory;
  subject: string;
  description: string;
  requestedDataJson: Record<string, unknown> | null;
  attachmentMediaId: string | null;
  status: EmployeeRequestStatus;
  reviewedByUserId: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  hrRemarks: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeRequestCommentItem {
  id: string;
  requestId: string;
  authorUserId: string;
  authorName: string;
  message: string;
  attachmentMediaId: string | null;
  createdAt: string;
}

export interface EmployeeRequestDetailBundle {
  request: EmployeeRequestItem;
  comments: EmployeeRequestCommentItem[];
}

export const ANNOUNCEMENT_CATEGORIES = [
  'announcement',
  'hr_notice',
  'holiday_notice',
  'policy_update',
  'safety_notice',
] as const;
export type AnnouncementCategory = (typeof ANNOUNCEMENT_CATEGORIES)[number];

export const ANNOUNCEMENT_PRIORITIES = ['normal', 'important', 'urgent'] as const;
export type AnnouncementPriority = (typeof ANNOUNCEMENT_PRIORITIES)[number];

export const ANNOUNCEMENT_STATUSES = ['draft', 'published', 'archived'] as const;
export type AnnouncementStatus = (typeof ANNOUNCEMENT_STATUSES)[number];

export const createAnnouncementSchema = z.object({
  title: z.string().trim().min(3, 'Title is required').max(200),
  body: z.string().trim().min(5, 'Announcement body is required').max(5000),
  category: z.enum(ANNOUNCEMENT_CATEGORIES).default('announcement'),
  priority: z.enum(ANNOUNCEMENT_PRIORITIES).default('normal'),
  isPinned: z.boolean().optional().default(false),
  targetDepartmentId: z.string().uuid().nullable().optional(),
  targetRoleCode: z.string().trim().max(64).nullable().optional(),
  attachmentMediaId: z.string().uuid().nullable().optional(),
  publishNow: z.boolean().optional().default(false),
  expiresAt: z.string().datetime({ offset: true }).nullable().optional(),
});
export type CreateAnnouncementInput = z.infer<typeof createAnnouncementSchema>;

export const updateAnnouncementSchema = createAnnouncementSchema
  .omit({ publishNow: true })
  .partial();
export type UpdateAnnouncementInput = z.infer<typeof updateAnnouncementSchema>;

export const listAnnouncementsQuerySchema = paginationQuerySchema.extend({
  scope: z.enum(['feed', 'manage']).default('feed'),
  category: z.enum(['all', ...ANNOUNCEMENT_CATEGORIES]).default('all'),
  status: z.enum(['all', ...ANNOUNCEMENT_STATUSES]).default('all'),
  unreadOnly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((v) => v === true || v === 'true'),
});
export type ListAnnouncementsQuery = z.infer<typeof listAnnouncementsQuerySchema>;

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  category: AnnouncementCategory;
  priority: AnnouncementPriority;
  isPinned: boolean;
  targetDepartmentId: string | null;
  targetDepartmentName: string | null;
  targetRoleCode: string | null;
  attachmentMediaId: string | null;
  status: AnnouncementStatus;
  publishedAt: string | null;
  expiresAt: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  isRead: boolean;
  readAt: string | null;
}
