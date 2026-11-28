import { and, desc, eq, ilike, sql } from 'drizzle-orm';
import type {
  ApprovalWorkflowItem,
  AuditLogItem,
  CompanySettingsInput,
  CreateWorkflowInput,
  ListAuditLogsQuery,
  SystemSettingsConfigInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import { approvalWorkflows, auditLogs, systemSettings, users } from '../../db/schema/index.js';
import { ConflictError, NotFoundError } from '../../shared/errors/app-error.js';

const DEFAULT_COMPANY_SETTINGS: CompanySettingsInput = {
  companyName: 'Revotek Elevators',
  legalName: 'Revotek Elevators Pvt. Ltd.',
  gstin: '29AABCR1234M1Z5',
  pan: 'AABCR1234M',
  email: 'info@revotek.in',
  phone: '+91 80 4123 4567',
  address: 'Plot 42, Peenya Industrial Area Phase II, Bengaluru, Karnataka 560058',
  currencyCode: 'INR',
  financialYearStartMonth: 4,
};

const DEFAULT_SYSTEM_CONFIG: SystemSettingsConfigInput = {
  sessionTimeoutMinutes: 480,
  enforceStrongPasswords: true,
  enableAuditTrail: true,
  defaultPageSize: 25,
  amcReminderLeadDays: 30,
  maintenanceBanner: '',
};

export const adminRepository = {
  async listWorkflows(): Promise<ApprovalWorkflowItem[]> {
    const db = getDb();
    return db
      .select({
        id: approvalWorkflows.id,
        workflowCode: approvalWorkflows.workflowCode,
        moduleName: approvalWorkflows.moduleName,
        workflowName: approvalWorkflows.workflowName,
        approverRoleCode: approvalWorkflows.approverRoleCode,
        minAmountThreshold: approvalWorkflows.minAmountThreshold,
        description: approvalWorkflows.description,
        isActive: approvalWorkflows.isActive,
      })
      .from(approvalWorkflows)
      .orderBy(approvalWorkflows.workflowCode);
  },

  async createWorkflow(input: CreateWorkflowInput, actorUserId: string) {
    const db = getDb();
    const [dup] = await db
      .select({ id: approvalWorkflows.id })
      .from(approvalWorkflows)
      .where(eq(approvalWorkflows.workflowCode, input.workflowCode))
      .limit(1);
    if (dup) throw new ConflictError(`Workflow code '${input.workflowCode}' already exists`);

    const [created] = await db
      .insert(approvalWorkflows)
      .values({
        workflowCode: input.workflowCode,
        moduleName: input.moduleName,
        workflowName: input.workflowName,
        approverRoleCode: input.approverRoleCode,
        minAmountThreshold: input.minAmountThreshold.toFixed(2),
        description: input.description || null,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async toggleWorkflow(id: string, isActive: boolean, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(approvalWorkflows)
      .set({ isActive, updatedBy: actorUserId, updatedAt: new Date() })
      .where(eq(approvalWorkflows.id, id))
      .returning();
    if (!updated) throw new NotFoundError('Approval workflow not found');
    return updated;
  },

  async listAuditLogs(
    query: ListAuditLogsQuery,
  ): Promise<{ items: AuditLogItem[]; totalItems: number }> {
    const db = getDb();
    const conds = [];
    if (query.entityType) {
      conds.push(eq(auditLogs.entityType, query.entityType));
    }
    if (query.search) {
      const pat = `%${query.search}%`;
      conds.push(
        sql`(${ilike(auditLogs.action, pat)} OR ${ilike(auditLogs.entityType, pat)} OR ${ilike(users.email, pat)})`,
      );
    }

    const whereClause = conds.length > 0 ? and(...conds) : undefined;
    const rows = await db
      .select({
        id: auditLogs.id,
        actorName: users.fullName,
        actorEmail: users.email,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        ipAddress: auditLogs.ipAddress,
        requestId: auditLogs.requestId,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .where(whereClause)
      .orderBy(desc(auditLogs.createdAt))
      .limit(200);

    const totalItems = rows.length;
    const start = (query.page - 1) * query.pageSize;
    return {
      totalItems,
      items: rows
        .slice(start, start + query.pageSize)
        .map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    };
  },

  async getSetting<T>(key: string, fallback: T): Promise<T> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, key))
      .limit(1);
    return row ? (row.value as T) : fallback;
  },

  async upsertSetting<T>(key: string, value: T, description: string, actorUserId: string): Promise<T> {
    const db = getDb();
    const [existing] = await db
      .select({ id: systemSettings.id })
      .from(systemSettings)
      .where(eq(systemSettings.key, key))
      .limit(1);

    if (existing) {
      await db
        .update(systemSettings)
        .set({ value, updatedBy: actorUserId, updatedAt: new Date() })
        .where(eq(systemSettings.id, existing.id));
    } else {
      await db.insert(systemSettings).values({
        key,
        value,
        description,
        isPublic: false,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      });
    }
    return value;
  },

  getCompanySettings() {
    return this.getSetting('company_profile', DEFAULT_COMPANY_SETTINGS);
  },

  updateCompanySettings(input: CompanySettingsInput, actorUserId: string) {
    return this.upsertSetting('company_profile', input, 'Revotek company legal and tax profile', actorUserId);
  },

  getSystemConfig() {
    return this.getSetting('system_config', DEFAULT_SYSTEM_CONFIG);
  },

  updateSystemConfig(input: SystemSettingsConfigInput, actorUserId: string) {
    return this.upsertSetting('system_config', input, 'ERP security and behavioral settings', actorUserId);
  },
};
