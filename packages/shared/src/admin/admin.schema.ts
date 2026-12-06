import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';

export const createWorkflowSchema = z.object({
  workflowCode: z.string().trim().min(2).max(32).regex(/^[A-Z0-9_-]+$/),
  moduleName: z.string().trim().min(2).max(80),
  workflowName: z.string().trim().min(3).max(150),
  approverRoleCode: z.string().trim().min(2).max(64),
  minAmountThreshold: z.number().nonnegative(),
  maxAmountThreshold: z.number().nonnegative().nullable().optional(),
  stepOrder: z.number().int().min(1).max(20).optional().default(1),
  departmentId: z.string().uuid().nullable().optional(),
  description: z.string().trim().max(400).optional().or(z.literal('')),
  isActive: z.boolean(),
});
export type CreateWorkflowInput = z.infer<typeof createWorkflowSchema>;

export const updateWorkflowSchema = createWorkflowSchema.omit({ workflowCode: true }).partial();
export type UpdateWorkflowInput = z.infer<typeof updateWorkflowSchema>;

export const companySettingsSchema = z.object({
  companyName: z.string().trim().min(2).max(180),
  legalName: z.string().trim().min(2).max(200),
  gstin: z.string().trim().max(24).optional().or(z.literal('')),
  pan: z.string().trim().max(20).optional().or(z.literal('')),
  cin: z.string().trim().max(32).optional().or(z.literal('')),
  email: z.string().trim().email(),
  phone: z.string().trim().min(7).max(30),
  alternatePhone: z.string().trim().max(30).optional().or(z.literal('')),
  website: z.string().trim().max(200).optional().or(z.literal('')),
  address: z.string().trim().min(4).max(400),
  registeredAddress: z.string().trim().max(400).optional().or(z.literal('')),
  currencyCode: z.string().trim().min(3).max(8),
  financialYearStartMonth: z.number().int().min(1).max(12),
  timezone: z.string().trim().max(64).optional().default('Asia/Kolkata'),
  dateFormat: z.enum(['DD/MM/YYYY', 'YYYY-MM-DD', 'DD MMM YYYY']).optional().default('DD MMM YYYY'),
  timeFormat: z.enum(['12h', '24h']).optional().default('12h'),
  defaultLanguage: z.string().trim().max(16).optional().default('en-IN'),
  workingDays: z.array(z.string()).optional().default(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']),
  officeHoursStart: z.string().trim().max(8).optional().default('09:30'),
  officeHoursEnd: z.string().trim().max(8).optional().default('18:30'),
  logoMediaId: z.string().uuid().nullable().optional(),
  logoUrl: z.string().nullable().optional(),
});
export type CompanySettingsInput = z.infer<typeof companySettingsSchema>;

export const systemSettingsConfigSchema = z.object({
  applicationName: z.string().trim().max(120).optional().default('Revotek Elevators ERP'),
  applicationVersion: z.string().trim().max(32).optional().default('2.0.0'),
  sessionTimeoutMinutes: z.number().int().min(15).max(1440),
  enforceStrongPasswords: z.boolean(),
  enableAuditTrail: z.boolean(),
  defaultPageSize: z.number().int().min(10).max(100),
  amcReminderLeadDays: z.number().int().min(7).max(90),
  maintenanceBanner: z.string().trim().max(240).optional().or(z.literal('')),
  maintenanceMode: z.boolean().optional().default(false),
  maxUploadSizeMb: z.number().int().min(1).max(50).optional().default(10),
  allowedFileExtensions: z.string().trim().max(240).optional().default('pdf,jpg,jpeg,png,webp,xlsx,csv,docx'),
  defaultCurrencySymbol: z.string().trim().max(8).optional().default('₹'),
  defaultTimezone: z.string().trim().max(64).optional().default('Asia/Kolkata'),
});
export type SystemSettingsConfigInput = z.infer<typeof systemSettingsConfigSchema>;

export const adminSecurityPolicySchema = z.object({
  minPasswordLength: z.number().int().min(8).max(32).default(8),
  requireSpecialChar: z.boolean().default(true),
  passwordExpiryDays: z.number().int().min(0).max(365).default(90),
  maxFailedLoginAttempts: z.number().int().min(3).max(15).default(5),
  lockoutDurationMinutes: z.number().int().min(5).max(1440).default(30),
  sessionTimeoutMinutes: z.number().int().min(15).max(1440).default(480),
  enforceMustChangePassword: z.boolean().default(true),
  otpExpiryMinutes: z.number().int().min(5).max(60).default(10),
  sendLoginAlertEmail: z.boolean().default(false),
  mfaReadinessEnabled: z.boolean().default(true),
});
export type AdminSecurityPolicy = z.infer<typeof adminSecurityPolicySchema>;

export const adminModuleSettingsSchema = z.object({
  auditRetentionDays: z.number().int().min(30).max(3650).default(365),
  loginHistoryRetentionDays: z.number().int().min(30).max(3650).default(180),
  accessRequestRequireCeoForSensitive: z.boolean().default(true),
  allowSelfServiceAccessRequests: z.boolean().default(true),
  defaultTemporaryAccessHours: z.number().int().min(1).max(720).default(48),
  enableSecurityAlertEmails: z.boolean().default(true),
  backupRetentionDays: z.number().int().min(7).max(3650).default(90),
});
export type AdminModuleSettings = z.infer<typeof adminModuleSettingsSchema>;

export const listAuditLogsQuerySchema = paginationQuerySchema.extend({
  entityType: z.string().trim().max(80).optional(),
  actorUserId: z.string().uuid().optional(),
  module: z.string().trim().max(64).optional(),
  action: z.string().trim().max(100).optional(),
  dateFrom: z.string().trim().max(32).optional(),
  dateTo: z.string().trim().max(32).optional(),
  requestId: z.string().trim().max(64).optional(),
});
export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;

export const ACCESS_REQUEST_TYPES = [
  'new_module_access',
  'additional_permission',
  'temporary_access',
  'role_change',
  'department_access',
  'restricted_report_access',
] as const;
export type AccessRequestType = (typeof ACCESS_REQUEST_TYPES)[number];

export const ACCESS_REQUEST_STATUSES = [
  'draft',
  'submitted',
  'pending_manager',
  'pending_admin',
  'pending_ceo',
  'approved',
  'rejected',
  'expired',
  'cancelled',
] as const;
export type AccessRequestStatus = (typeof ACCESS_REQUEST_STATUSES)[number];

export const createAccessRequestSchema = z.object({
  requestType: z.enum(ACCESS_REQUEST_TYPES),
  targetModule: z.string().trim().min(2).max(64),
  targetPermissionCode: z.string().trim().max(100).optional().or(z.literal('')),
  targetRoleId: z.string().uuid().nullable().optional(),
  targetDepartmentId: z.string().uuid().nullable().optional(),
  reason: z.string().trim().min(5).max(1000),
  durationDays: z.number().int().min(1).max(365).nullable().optional(),
});
export type CreateAccessRequestInput = z.infer<typeof createAccessRequestSchema>;

export const decideAccessRequestSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  comments: z.string().trim().max(500).optional().or(z.literal('')),
});
export type DecideAccessRequestInput = z.infer<typeof decideAccessRequestSchema>;

export const createBackupRecordSchema = z.object({
  backupType: z.enum(['automated', 'manual', 'pre_migration']).default('manual'),
  storageProvider: z.enum(['postgresql_pg_dump', 'neon_snapshot', 'local_archive']).default('postgresql_pg_dump'),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type CreateBackupRecordInput = z.infer<typeof createBackupRecordSchema>;

export const requestRestoreSchema = z.object({
  notes: z.string().trim().min(5).max(500),
});
export type RequestRestoreInput = z.infer<typeof requestRestoreSchema>;

export interface ApprovalWorkflowItem {
  id: string;
  workflowCode: string;
  moduleName: string;
  workflowName: string;
  approverRoleCode: string;
  minAmountThreshold: string;
  maxAmountThreshold?: string | null;
  stepOrder?: number;
  departmentId?: string | null;
  description: string | null;
  isActive: boolean;
}

export interface AuditLogItem {
  id: string;
  actorUserId?: string | null;
  actorName: string | null;
  actorEmail: string | null;
  module?: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeData?: unknown;
  afterData?: unknown;
  ipAddress: string | null;
  userAgent?: string | null;
  result?: string;
  remarks?: string | null;
  requestId: string | null;
  createdAt: string;
}

export interface AdminDashboardSummary {
  kpis: {
    totalUsers: number;
    activeUsers: number;
    inactiveUsers: number;
    lockedOrSuspendedUsers: number;
    pendingInvitations: number;
    totalRoles: number;
    totalDepartments: number;
    activeSessions: number;
    failedLogins24h: number;
    pendingAccessRequests: number;
    securityAlertsOpen: number;
  };
  monthlyUserGrowth: Array<{ month: string; newUsers: number; totalUsers: number }>;
  departmentDistribution: Array<{ departmentName: string; userCount: number }>;
  roleDistribution: Array<{ roleName: string; userCount: number }>;
  loginTrends: Array<{ date: string; success: number; failed: number }>;
  recentAdminActivities: AuditLogItem[];
  recentSecurityEvents: Array<{
    id: string;
    eventType: string;
    severity: string;
    description: string;
    ipAddress: string | null;
    isResolved: boolean;
    createdAt: string;
  }>;
  healthSummary: {
    apiStatus: 'healthy' | 'warning' | 'critical';
    databaseStatus: 'healthy' | 'critical';
    smtpConfigured: boolean;
    cloudinaryConfigured: boolean;
    maintenanceMode: boolean;
  };
}

export interface UserSessionItem {
  id: string;
  userId: string;
  userName?: string | null;
  userEmail?: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  deviceType: string;
  deviceLabel: string | null;
  expiresAt: string;
  revokedAt: string | null;
  revokeReason: string | null;
  lastSeenAt: string;
  createdAt: string;
  isCurrent?: boolean;
}

export interface LoginEventItem {
  id: string;
  userId: string | null;
  userName: string | null;
  email: string;
  eventType: 'login_success' | 'login_failed' | 'logout' | 'session_revoked';
  ipAddress: string | null;
  userAgent: string | null;
  failureReason: string | null;
  requestId: string | null;
  createdAt: string;
}

export interface SecurityEventItem {
  id: string;
  eventType: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  userId: string | null;
  userEmail: string | null;
  ipAddress: string | null;
  description: string;
  isResolved: boolean;
  resolvedAt: string | null;
  createdAt: string;
}

export interface AccessRequestItem {
  id: string;
  requestNumber: string;
  requesterUserId: string;
  requesterName: string | null;
  requesterEmail: string | null;
  requestType: AccessRequestType;
  targetModule: string;
  targetPermissionCode: string | null;
  targetRoleId: string | null;
  targetRoleName: string | null;
  targetDepartmentId: string | null;
  targetDepartmentName: string | null;
  reason: string;
  durationDays: number | null;
  expiresAt: string | null;
  status: AccessRequestStatus;
  requiresCeoApproval: boolean;
  managerComments: string | null;
  adminComments: string | null;
  ceoComments: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BackupHistoryItem {
  id: string;
  backupCode: string;
  backupType: string;
  storageProvider: string;
  fileSizeBytes: number | null;
  checksumSha256: string | null;
  status: string;
  verifiedRecoverable: boolean;
  retentionUntil: string | null;
  initiatedByName: string | null;
  restoreRequestedByName: string | null;
  restoreApprovedByName: string | null;
  notes: string | null;
  startedAt: string;
  completedAt: string | null;
  createdAt: string;
}

export interface FeatureFlagItem {
  id: string;
  featureKey: string;
  module: string;
  name: string;
  description: string | null;
  isEnabled: boolean;
  dependsOnKeys: string[];
  updatedAt: string;
}

export interface AdminSystemHealthResponse {
  overallStatus: 'healthy' | 'warning' | 'critical';
  apiVersion: string;
  environment: string;
  uptimeSeconds: number;
  maintenanceMode: boolean;
  database: { status: 'healthy' | 'critical'; latencyMs: number };
  smtp: { status: 'healthy' | 'warning'; configured: boolean; issues: string[] };
  cloudinary: { status: 'healthy' | 'warning'; configured: boolean; assetCount: number };
  scheduler: { status: 'healthy' | 'warning'; failedJobs24h: number; activeReportSchedules: number };
  recentFailures: Array<{ source: string; message: string; timestamp: string }>;
}
