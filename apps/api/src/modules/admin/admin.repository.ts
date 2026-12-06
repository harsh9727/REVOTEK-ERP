import { and, desc, eq, gte, ilike, isNull, lte, or, sql } from 'drizzle-orm';
import type {
  ApprovalWorkflowItem,
  AuditLogItem,
  CompanySettingsInput,
  CreateWorkflowInput,
  ListAuditLogsQuery,
  SystemSettingsConfigInput,
  UpdateWorkflowInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import { approvalWorkflows, auditLogs, roles, systemSettings, users } from '../../db/schema/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';

const DEFAULT_COMPANY_SETTINGS: CompanySettingsInput = {
  companyName: 'Revotek Elevators',
  legalName: 'Revotek Elevators Pvt. Ltd.',
  gstin: '29AABCR1234M1Z5',
  pan: 'AABCR1234M',
  cin: '',
  email: 'revotekservices@gmail.com',
  phone: '+91 92659 99898',
  alternatePhone: '+91 98981 82761',
  website: 'https://www.revotekelevators.com',
  address: 'Plot 42, Peenya Industrial Area Phase II, Bengaluru, Karnataka 560058',
  registeredAddress: 'Plot 42, Peenya Industrial Area Phase II, Bengaluru, Karnataka 560058',
  currencyCode: 'INR',
  financialYearStartMonth: 4,
  timezone: 'Asia/Kolkata',
  dateFormat: 'DD MMM YYYY',
  timeFormat: '12h',
  defaultLanguage: 'en-IN',
  workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  officeHoursStart: '09:30',
  officeHoursEnd: '18:30',
  logoMediaId: null,
  logoUrl: null,
};

const DEFAULT_SYSTEM_CONFIG: SystemSettingsConfigInput = {
  applicationName: 'Revotek Elevators ERP',
  applicationVersion: '2.0.0',
  sessionTimeoutMinutes: 480,
  enforceStrongPasswords: true,
  enableAuditTrail: true,
  defaultPageSize: 25,
  amcReminderLeadDays: 30,
  maintenanceBanner: '',
  maintenanceMode: false,
  maxUploadSizeMb: 10,
  allowedFileExtensions: 'pdf,jpg,jpeg,png,webp,xlsx,csv,docx',
  defaultCurrencySymbol: '₹',
  defaultTimezone: 'Asia/Kolkata',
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
        maxAmountThreshold: approvalWorkflows.maxAmountThreshold,
        stepOrder: approvalWorkflows.stepOrder,
        departmentId: approvalWorkflows.departmentId,
        description: approvalWorkflows.description,
        isActive: approvalWorkflows.isActive,
      })
      .from(approvalWorkflows)
      .orderBy(approvalWorkflows.moduleName, approvalWorkflows.stepOrder, approvalWorkflows.workflowCode);
  },

  async assertValidApproverRole(roleCode: string): Promise<void> {
    const db = getDb();
    const [role] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.code, roleCode), eq(roles.isActive, true), isNull(roles.deletedAt)))
      .limit(1);
    if (!role) {
      throw new BadRequestError(`Approver role '${roleCode}' does not exist or is inactive`);
    }
  },

  async createWorkflow(input: CreateWorkflowInput, actorUserId: string) {
    const db = getDb();
    const [dup] = await db
      .select({ id: approvalWorkflows.id })
      .from(approvalWorkflows)
      .where(eq(approvalWorkflows.workflowCode, input.workflowCode))
      .limit(1);
    if (dup) throw new ConflictError(`Workflow code '${input.workflowCode}' already exists`);

    await this.assertValidApproverRole(input.approverRoleCode);

    const [created] = await db
      .insert(approvalWorkflows)
      .values({
        workflowCode: input.workflowCode,
        moduleName: input.moduleName,
        workflowName: input.workflowName,
        approverRoleCode: input.approverRoleCode,
        minAmountThreshold: input.minAmountThreshold.toFixed(2),
        maxAmountThreshold:
          input.maxAmountThreshold !== null && input.maxAmountThreshold !== undefined
            ? input.maxAmountThreshold.toFixed(2)
            : null,
        stepOrder: input.stepOrder ?? 1,
        departmentId: input.departmentId ?? null,
        description: input.description || null,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async updateWorkflow(id: string, input: UpdateWorkflowInput, actorUserId: string) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(approvalWorkflows)
      .where(eq(approvalWorkflows.id, id))
      .limit(1);
    if (!existing) throw new NotFoundError('Approval workflow not found');

    if (input.approverRoleCode !== undefined) {
      await this.assertValidApproverRole(input.approverRoleCode);
    }

    const [updated] = await db
      .update(approvalWorkflows)
      .set({
        ...(input.moduleName !== undefined ? { moduleName: input.moduleName } : {}),
        ...(input.workflowName !== undefined ? { workflowName: input.workflowName } : {}),
        ...(input.approverRoleCode !== undefined
          ? { approverRoleCode: input.approverRoleCode }
          : {}),
        ...(input.minAmountThreshold !== undefined
          ? { minAmountThreshold: input.minAmountThreshold.toFixed(2) }
          : {}),
        ...(input.maxAmountThreshold !== undefined
          ? {
              maxAmountThreshold:
                input.maxAmountThreshold === null ? null : input.maxAmountThreshold.toFixed(2),
            }
          : {}),
        ...(input.stepOrder !== undefined ? { stepOrder: input.stepOrder } : {}),
        ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(approvalWorkflows.id, id))
      .returning();
    return updated;
  },

  async toggleWorkflow(id: string, isActive: boolean, actorUserId: string) {
    return this.updateWorkflow(id, { isActive }, actorUserId);
  },

  async deleteWorkflow(id: string) {
    const db = getDb();
    const [deleted] = await db
      .delete(approvalWorkflows)
      .where(eq(approvalWorkflows.id, id))
      .returning();
    if (!deleted) throw new NotFoundError('Approval workflow not found');
    return deleted;
  },

  async listAuditLogs(
    query: ListAuditLogsQuery,
  ): Promise<{ items: AuditLogItem[]; totalItems: number }> {
    const db = getDb();
    const conds = [];
    if (query.entityType) {
      conds.push(eq(auditLogs.entityType, query.entityType));
    }
    if (query.actorUserId) {
      conds.push(eq(auditLogs.actorUserId, query.actorUserId));
    }
    if (query.module) {
      conds.push(eq(auditLogs.module, query.module));
    }
    if (query.action) {
      conds.push(ilike(auditLogs.action, `%${query.action}%`));
    }
    if (query.requestId) {
      conds.push(eq(auditLogs.requestId, query.requestId));
    }
    if (query.dateFrom) {
      conds.push(gte(auditLogs.createdAt, new Date(query.dateFrom)));
    }
    if (query.dateTo) {
      const end = new Date(query.dateTo);
      end.setUTCHours(23, 59, 59, 999);
      conds.push(lte(auditLogs.createdAt, end));
    }
    if (query.search) {
      const pat = `%${query.search}%`;
      conds.push(
        or(
          ilike(auditLogs.action, pat),
          ilike(auditLogs.entityType, pat),
          ilike(auditLogs.entityId, pat),
          ilike(users.email, pat),
          ilike(users.fullName, pat),
          ilike(auditLogs.requestId, pat),
        ),
      );
    }

    const whereClause = conds.length > 0 ? and(...conds) : undefined;
    const [countRow, rows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorUserId, users.id))
        .where(whereClause),
      db
        .select({
          id: auditLogs.id,
          actorUserId: auditLogs.actorUserId,
          actorName: users.fullName,
          actorEmail: users.email,
          module: auditLogs.module,
          action: auditLogs.action,
          entityType: auditLogs.entityType,
          entityId: auditLogs.entityId,
          beforeData: auditLogs.beforeData,
          afterData: auditLogs.afterData,
          ipAddress: auditLogs.ipAddress,
          userAgent: auditLogs.userAgent,
          result: auditLogs.result,
          remarks: auditLogs.remarks,
          requestId: auditLogs.requestId,
          createdAt: auditLogs.createdAt,
        })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorUserId, users.id))
        .where(whereClause)
        .orderBy(desc(auditLogs.createdAt))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
    ]);

    return {
      totalItems: countRow[0]?.count ?? 0,
      items: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    };
  },

  async getAuditLogById(id: string): Promise<AuditLogItem> {
    const db = getDb();
    const [r] = await db
      .select({
        id: auditLogs.id,
        actorUserId: auditLogs.actorUserId,
        actorName: users.fullName,
        actorEmail: users.email,
        module: auditLogs.module,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        beforeData: auditLogs.beforeData,
        afterData: auditLogs.afterData,
        ipAddress: auditLogs.ipAddress,
        userAgent: auditLogs.userAgent,
        result: auditLogs.result,
        remarks: auditLogs.remarks,
        requestId: auditLogs.requestId,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .where(eq(auditLogs.id, id))
      .limit(1);
    if (!r) throw new NotFoundError('Audit log record not found');
    return { ...r, createdAt: r.createdAt.toISOString() };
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

  async getCompanySettings() {
    const raw = await this.getSetting('company_profile', DEFAULT_COMPANY_SETTINGS);
    return { ...DEFAULT_COMPANY_SETTINGS, ...raw };
  },

  updateCompanySettings(input: CompanySettingsInput, actorUserId: string) {
    return this.upsertSetting('company_profile', input, 'Revotek company legal and tax profile', actorUserId);
  },

  async getSystemConfig() {
    const raw = await this.getSetting('system_config', DEFAULT_SYSTEM_CONFIG);
    return { ...DEFAULT_SYSTEM_CONFIG, ...raw };
  },

  async updateSystemConfig(input: SystemSettingsConfigInput, actorUserId: string) {
    return this.upsertSetting('system_config', input, 'ERP security and behavioral settings', actorUserId);
  },

  async getPublicConfig() {
    const [company, system] = await Promise.all([
      this.getCompanySettings(),
      this.getSystemConfig(),
    ]);
    return {
      companyName: company.companyName,
      legalName: company.legalName,
      logoUrl: company.logoUrl ?? null,
      logoMediaId: company.logoMediaId ?? null,
      website: company.website ?? '',
      email: company.email,
      phone: company.phone,
      currencyCode: company.currencyCode,
      timezone: company.timezone ?? system.defaultTimezone ?? 'Asia/Kolkata',
      dateFormat: company.dateFormat ?? 'DD MMM YYYY',
      timeFormat: company.timeFormat ?? '12h',
      applicationName: system.applicationName ?? 'Revotek Elevators ERP',
      applicationVersion: system.applicationVersion ?? '2.0.0',
      maintenanceBanner: system.maintenanceBanner ?? '',
      maintenanceMode: Boolean(system.maintenanceMode),
      defaultCurrencySymbol: system.defaultCurrencySymbol ?? '₹',
      defaultPageSize: system.defaultPageSize,
    };
  },
};
