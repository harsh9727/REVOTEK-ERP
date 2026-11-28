import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';

export const createWorkflowSchema = z.object({
  workflowCode: z.string().trim().min(2).max(32).regex(/^[A-Z0-9_-]+$/),
  moduleName: z.string().trim().min(2).max(80),
  workflowName: z.string().trim().min(3).max(150),
  approverRoleCode: z.string().trim().min(2).max(64),
  minAmountThreshold: z.number().nonnegative(),
  description: z.string().trim().max(400).optional().or(z.literal('')),
  isActive: z.boolean(),
});
export type CreateWorkflowInput = z.infer<typeof createWorkflowSchema>;

export const companySettingsSchema = z.object({
  companyName: z.string().trim().min(2).max(180),
  legalName: z.string().trim().min(2).max(200),
  gstin: z.string().trim().max(24).optional().or(z.literal('')),
  pan: z.string().trim().max(20).optional().or(z.literal('')),
  email: z.string().trim().email(),
  phone: z.string().trim().min(7).max(30),
  address: z.string().trim().min(4).max(400),
  currencyCode: z.string().trim().min(3).max(8),
  financialYearStartMonth: z.number().int().min(1).max(12),
});
export type CompanySettingsInput = z.infer<typeof companySettingsSchema>;

export const systemSettingsConfigSchema = z.object({
  sessionTimeoutMinutes: z.number().int().min(15).max(1440),
  enforceStrongPasswords: z.boolean(),
  enableAuditTrail: z.boolean(),
  defaultPageSize: z.number().int().min(10).max(100),
  amcReminderLeadDays: z.number().int().min(7).max(90),
  maintenanceBanner: z.string().trim().max(240).optional().or(z.literal('')),
});
export type SystemSettingsConfigInput = z.infer<typeof systemSettingsConfigSchema>;

export const listAuditLogsQuerySchema = paginationQuerySchema.extend({
  entityType: z.string().trim().max(80).optional(),
});
export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;

export interface ApprovalWorkflowItem {
  id: string;
  workflowCode: string;
  moduleName: string;
  workflowName: string;
  approverRoleCode: string;
  minAmountThreshold: string;
  description: string | null;
  isActive: boolean;
}

export interface AuditLogItem {
  id: string;
  actorName: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  ipAddress: string | null;
  requestId: string | null;
  createdAt: string;
}
