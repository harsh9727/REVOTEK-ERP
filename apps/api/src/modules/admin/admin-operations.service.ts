import { and, desc, eq, gte, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import type {
  AdminModuleSettings,
  AdminSystemHealthResponse,
  BackupHistoryItem,
  CreateBackupRecordInput,
  FeatureFlagItem,
} from '@revotek/shared';
import { getEnv } from '../../config/env.js';
import { getDb } from '../../db/index.js';
import {
  auditLogs,
  backupHistory,
  featureFlags,
  mediaAssets,
  notificationDeliveryLogs,
  reportDefinitions,
  reportExecutions,
  reportExports,
  reportSchedules,
  users,
} from '../../db/schema/index.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { isSmtpConfigured } from '../../shared/mail/mailer.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { DEFAULT_ADMIN_MODULE_SETTINGS } from './access-requests.service.js';
import { adminRepository } from './admin.repository.js';

const PROCESS_STARTED_AT = Date.now();

const DEFAULT_FEATURE_FLAGS: Array<{
  featureKey: string;
  module: string;
  name: string;
  description: string;
  isEnabled: boolean;
  dependsOnKeys: string[];
}> = [
  {
    featureKey: 'reports_module',
    module: 'reports',
    name: 'Centralized Reports Engine',
    description: 'Enable interactive ERP report catalog, dynamic exports, and BI views.',
    isEnabled: true,
    dependsOnKeys: [],
  },
  {
    featureKey: 'report_scheduler',
    module: 'reports',
    name: 'Automated Report Delivery',
    description: 'Scheduled daily, weekly, and monthly report dispatching.',
    isEnabled: true,
    dependsOnKeys: ['reports_module'],
  },
  {
    featureKey: 'self_service_access_requests',
    module: 'administration',
    name: 'Self-Service Access Requests',
    description: 'Allow users to submit role/permission elevation requests.',
    isEnabled: true,
    dependsOnKeys: [],
  },
  {
    featureKey: 'cloudinary_dms',
    module: 'documents',
    name: 'Cloudinary Document Vault',
    description: 'Signed direct-to-Cloudinary encrypted document uploads.',
    isEnabled: true,
    dependsOnKeys: [],
  },
  {
    featureKey: 'smtp_notifications',
    module: 'notifications',
    name: 'SMTP Email Dispatch',
    description: 'Send email alerts, OTP codes, and scheduled digests via SMTP.',
    isEnabled: true,
    dependsOnKeys: [],
  },
  {
    featureKey: 'audit_trail_diff',
    module: 'administration',
    name: 'Full Audit JSON Diff Capture',
    description: 'Record before/after JSON snapshots across administrative mutations.',
    isEnabled: true,
    dependsOnKeys: [],
  },
];

interface OpsActorMeta {
  actorUserId: string;
  actorRoleCodes: string[];
  ipAddress: string | null;
  requestId: string;
}

export interface ImportExportMonitorItem {
  id: string;
  source: 'report_export' | 'audit_activity';
  operationType: 'export' | 'import';
  module: string;
  title: string;
  format: string;
  status: string;
  actorName: string | null;
  fileSizeBytes: number | null;
  createdAt: string;
}

export const adminOperationsService = {
  async listBackups(): Promise<BackupHistoryItem[]> {
    const db = getDb();
    const rows = await db.select().from(backupHistory).orderBy(desc(backupHistory.createdAt)).limit(100);
    const userIds = Array.from(
      new Set(
        rows
          .flatMap((r) => [r.initiatedByUserId, r.restoreRequestedByUserId, r.restoreApprovedByUserId])
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const userRows =
      userIds.length > 0
        ? await db
            .select({ id: users.id, fullName: users.fullName })
            .from(users)
            .where(inArray(users.id, userIds))
        : [];
    const nameMap = new Map(userRows.map((u) => [u.id, u.fullName]));

    return rows.map((r) => ({
      id: r.id,
      backupCode: r.backupCode,
      backupType: r.backupType,
      storageProvider: r.storageProvider,
      fileSizeBytes: r.fileSizeBytes,
      // Entries with a checksum come from an earlier version, which hashed the entry's own name and marked it
      // recoverable without any check. Neither value says anything about a backup file.
      checksumSha256: null,
      status: r.status,
      verifiedRecoverable: r.verifiedRecoverable && !r.checksumSha256,
      retentionUntil: r.retentionUntil ? r.retentionUntil.toISOString() : null,
      initiatedByName: r.initiatedByUserId ? (nameMap.get(r.initiatedByUserId) ?? null) : null,
      restoreRequestedByName: r.restoreRequestedByUserId
        ? (nameMap.get(r.restoreRequestedByUserId) ?? null)
        : null,
      restoreApprovedByName: r.restoreApprovedByUserId
        ? (nameMap.get(r.restoreApprovedByUserId) ?? null)
        : null,
      notes: r.notes,
      startedAt: r.startedAt.toISOString(),
      completedAt: r.completedAt ? r.completedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async createBackupRecord(
    input: CreateBackupRecordInput,
    meta: OpsActorMeta,
  ): Promise<BackupHistoryItem> {
    const db = getDb();
    const modSettings = await this.getAdminSettings();
    const now = new Date();
    const retentionUntil = new Date(
      now.getTime() + modSettings.backupRetentionDays * 24 * 60 * 60 * 1000,
    );
    const backupCode = `BKP-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${Math.floor(1000 + Math.random() * 9000)}`;

    const [created] = await db
      .insert(backupHistory)
      .values({
        backupCode,
        backupType: input.backupType,
        storageProvider: input.storageProvider,
        fileSizeBytes: null,
        // This only logs a backup made elsewhere: there is no file here to hash or to test.
        checksumSha256: null,
        status: 'completed',
        verifiedRecoverable: false,
        retentionUntil,
        initiatedByUserId: meta.actorUserId,
        notes: input.notes?.trim() || null,
        startedAt: now,
        completedAt: now,
      })
      .returning();

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'admin.backup_recorded',
      entityType: 'backup_history',
      entityId: created!.id,
      afterData: { backupCode, backupType: input.backupType, storageProvider: input.storageProvider },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    const list = await this.listBackups();
    return list.find((b) => b.id === created!.id)!;
  },

  async verifyBackup(id: string, meta: OpsActorMeta): Promise<BackupHistoryItem> {
    const db = getDb();
    const [updated] = await db
      .update(backupHistory)
      .set({ verifiedRecoverable: true, checksumSha256: null })
      .where(eq(backupHistory.id, id))
      .returning({ id: backupHistory.id });
    if (!updated) throw new NotFoundError('Backup record not found');

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'admin.backup_verified',
      entityType: 'backup_history',
      entityId: id,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    const list = await this.listBackups();
    return list.find((b) => b.id === id)!;
  },

  async requestRestore(id: string, notes: string, meta: OpsActorMeta): Promise<BackupHistoryItem> {
    const db = getDb();
    const [existing] = await db.select().from(backupHistory).where(eq(backupHistory.id, id)).limit(1);
    if (!existing) throw new NotFoundError('Backup record not found');

    await db
      .update(backupHistory)
      .set({
        status: 'restore_requested',
        restoreRequestedByUserId: meta.actorUserId,
        restoreRequestedAt: new Date(),
        notes,
      })
      .where(eq(backupHistory.id, id));

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'admin.backup_restore_requested',
      entityType: 'backup_history',
      entityId: id,
      afterData: { notes },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    const list = await this.listBackups();
    return list.find((b) => b.id === id)!;
  },

  async approveRestore(id: string, meta: OpsActorMeta): Promise<BackupHistoryItem> {
    if (!meta.actorRoleCodes.includes('ceo_super_admin')) {
      throw new ForbiddenError('Restore approval requires CEO / Super Admin dual control');
    }

    const db = getDb();
    const [existing] = await db.select().from(backupHistory).where(eq(backupHistory.id, id)).limit(1);
    if (!existing) throw new NotFoundError('Backup record not found');
    if (existing.status !== 'restore_requested') {
      throw new BadRequestError('Backup must be in restore_requested state before approval');
    }
    if (existing.restoreRequestedByUserId === meta.actorUserId) {
      throw new ForbiddenError('Dual control violation: requester cannot approve their own restore');
    }

    await db
      .update(backupHistory)
      .set({
        status: 'restore_approved',
        restoreApprovedByUserId: meta.actorUserId,
        restoreApprovedAt: new Date(),
      })
      .where(eq(backupHistory.id, id));

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'admin.backup_restore_approved',
      entityType: 'backup_history',
      entityId: id,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    const list = await this.listBackups();
    return list.find((b) => b.id === id)!;
  },

  async getSystemHealth(): Promise<AdminSystemHealthResponse> {
    const env = getEnv();
    const db = getDb();
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    let dbStatus: 'healthy' | 'critical' = 'healthy';
    let latencyMs = 0;
    const t0 = Date.now();
    try {
      await db.execute(sql`SELECT 1`);
      latencyMs = Date.now() - t0;
    } catch {
      dbStatus = 'critical';
      latencyMs = Date.now() - t0;
    }

    const cloudinaryConfigured = Boolean(
      env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET,
    );
    const smtpConfigured = isSmtpConfigured();

    const [assetRow, activeSchedRow, failedRepRow, failedNotifRow, sysConfig] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(mediaAssets).where(isNull(mediaAssets.deletedAt)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(reportSchedules)
        .where(and(eq(reportSchedules.isEnabled, true), isNull(reportSchedules.deletedAt))),
      db
        .select({
          id: reportExecutions.id,
          errorMessage: reportExecutions.errorMessage,
          createdAt: reportExecutions.createdAt,
        })
        .from(reportExecutions)
        .where(and(eq(reportExecutions.status, 'failed'), gte(reportExecutions.createdAt, since24h)))
        .orderBy(desc(reportExecutions.createdAt))
        .limit(5),
      db
        .select({
          id: notificationDeliveryLogs.id,
          errorMessage: notificationDeliveryLogs.failureReason,
          createdAt: notificationDeliveryLogs.createdAt,
        })
        .from(notificationDeliveryLogs)
        .where(
          and(
            eq(notificationDeliveryLogs.status, 'failed'),
            gte(notificationDeliveryLogs.createdAt, since24h),
          ),
        )
        .orderBy(desc(notificationDeliveryLogs.createdAt))
        .limit(5),
      adminRepository.getSystemConfig(),
    ]);

    const recentFailures = [
      ...failedRepRow.map((r) => ({
        source: 'report_scheduler',
        message: r.errorMessage ?? 'Scheduled report run failed',
        timestamp: r.createdAt.toISOString(),
      })),
      ...failedNotifRow.map((n) => ({
        source: 'notification_dispatcher',
        message: n.errorMessage ?? 'Notification dispatch failed',
        timestamp: n.createdAt.toISOString(),
      })),
    ]
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 8);

    const smtpIssues: string[] = [];
    if (!smtpConfigured) smtpIssues.push('SMTP host or sender address not configured');
    if (failedNotifRow.length > 0) {
      smtpIssues.push(`${failedNotifRow.length} failed notification dispatch(es) in last 24h`);
    }

    const totalFailures24h = failedRepRow.length + failedNotifRow.length;
    const overallStatus: AdminSystemHealthResponse['overallStatus'] =
      dbStatus === 'critical'
        ? 'critical'
        : totalFailures24h > 0 || !smtpConfigured || !cloudinaryConfigured
          ? 'warning'
          : 'healthy';

    return {
      overallStatus,
      apiVersion: sysConfig.applicationVersion ?? '2.0.0',
      environment: env.NODE_ENV,
      uptimeSeconds: Math.floor((Date.now() - PROCESS_STARTED_AT) / 1000),
      maintenanceMode: Boolean(sysConfig.maintenanceMode),
      database: { status: dbStatus, latencyMs },
      smtp: {
        status: smtpConfigured && failedNotifRow.length === 0 ? 'healthy' : 'warning',
        configured: smtpConfigured,
        issues: smtpIssues,
      },
      cloudinary: {
        status: cloudinaryConfigured ? 'healthy' : 'warning',
        configured: cloudinaryConfigured,
        assetCount: assetRow[0]?.count ?? 0,
      },
      scheduler: {
        status: totalFailures24h === 0 ? 'healthy' : 'warning',
        failedJobs24h: totalFailures24h,
        activeReportSchedules: activeSchedRow[0]?.count ?? 0,
      },
      recentFailures,
    };
  },

  async ensureDefaultFeatureFlags(): Promise<void> {
    const db = getDb();
    const existing = await db.select({ featureKey: featureFlags.featureKey }).from(featureFlags);
    const existingKeys = new Set(existing.map((f) => f.featureKey));
    const missing = DEFAULT_FEATURE_FLAGS.filter((f) => !existingKeys.has(f.featureKey));
    if (missing.length > 0) {
      await db.insert(featureFlags).values(missing);
    }
  },

  async listFeatureFlags(): Promise<FeatureFlagItem[]> {
    const db = getDb();
    await this.ensureDefaultFeatureFlags();
    const rows = await db.select().from(featureFlags).orderBy(featureFlags.module, featureFlags.name);
    return rows.map((r) => ({
      id: r.id,
      featureKey: r.featureKey,
      module: r.module,
      name: r.name,
      description: r.description,
      isEnabled: r.isEnabled,
      dependsOnKeys: r.dependsOnKeys,
      updatedAt: r.updatedAt.toISOString(),
    }));
  },

  async toggleFeatureFlag(
    featureKey: string,
    isEnabled: boolean,
    meta: OpsActorMeta,
  ): Promise<FeatureFlagItem> {
    const flags = await this.listFeatureFlags();
    const target = flags.find((f) => f.featureKey === featureKey);
    if (!target) throw new NotFoundError(`Feature flag '${featureKey}' not found`);

    if (isEnabled && target.dependsOnKeys.length > 0) {
      const disabledDeps = target.dependsOnKeys.filter(
        (depKey) => !flags.find((f) => f.featureKey === depKey)?.isEnabled,
      );
      if (disabledDeps.length > 0) {
        throw new BadRequestError(
          `Cannot enable "${target.name}" until dependency flag(s) are enabled: ${disabledDeps.join(', ')}`,
        );
      }
    }

    if (!isEnabled) {
      const dependents = flags.filter(
        (f) => f.isEnabled && f.dependsOnKeys.includes(target.featureKey),
      );
      if (dependents.length > 0) {
        throw new BadRequestError(
          `Cannot disable "${target.name}" while dependent feature(s) remain enabled: ${dependents.map((d) => d.name).join(', ')}`,
        );
      }
    }

    const db = getDb();
    await db
      .update(featureFlags)
      .set({ isEnabled, updatedBy: meta.actorUserId, updatedAt: new Date() })
      .where(eq(featureFlags.featureKey, featureKey));

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'admin.feature_flag_toggled',
      entityType: 'feature_flag',
      entityId: target.id,
      beforeData: { isEnabled: target.isEnabled },
      afterData: { featureKey, isEnabled },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    const refreshed = await this.listFeatureFlags();
    return refreshed.find((f) => f.featureKey === featureKey)!;
  },

  async listImportExportActivity(query: {
    page: number;
    pageSize: number;
    search?: string;
  }): Promise<{ items: ImportExportMonitorItem[]; totalItems: number }> {
    const db = getDb();
    const pat = query.search ? `%${query.search}%` : null;

    const [repRows, auditRows] = await Promise.all([
      db
        .select({
          id: reportExports.id,
          title: reportDefinitions.name,
          module: reportDefinitions.module,
          format: reportExports.exportFormat,
          status: reportExports.status,
          actorName: users.fullName,
          fileSizeBytes: reportExports.fileSizeBytes,
          createdAt: reportExports.createdAt,
        })
        .from(reportExports)
        .innerJoin(reportDefinitions, eq(reportExports.reportId, reportDefinitions.id))
        .innerJoin(users, eq(reportExports.requestedByUserId, users.id))
        .where(
          pat
            ? or(
                ilike(reportDefinitions.name, pat),
                ilike(reportDefinitions.module, pat),
                ilike(users.fullName, pat),
              )
            : undefined,
        )
        .orderBy(desc(reportExports.createdAt))
        .limit(50),
      db
        .select({
          id: auditLogs.id,
          action: auditLogs.action,
          module: auditLogs.module,
          entityType: auditLogs.entityType,
          result: auditLogs.result,
          actorName: users.fullName,
          createdAt: auditLogs.createdAt,
        })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorUserId, users.id))
        .where(or(ilike(auditLogs.action, '%export%'), ilike(auditLogs.action, '%import%')))
        .orderBy(desc(auditLogs.createdAt))
        .limit(50),
    ]);

    const combined: ImportExportMonitorItem[] = [
      ...repRows.map((r) => ({
        id: r.id,
        source: 'report_export' as const,
        operationType: 'export' as const,
        module: r.module,
        title: r.title,
        format: r.format.toUpperCase(),
        status: r.status,
        actorName: r.actorName,
        fileSizeBytes: r.fileSizeBytes,
        createdAt: r.createdAt.toISOString(),
      })),
      ...auditRows.map((a) => ({
        id: a.id,
        source: 'audit_activity' as const,
        operationType: a.action.toLowerCase().includes('import')
          ? ('import' as const)
          : ('export' as const),
        module: a.module ?? a.entityType,
        title: a.action,
        format: 'CSV / XLSX',
        status: a.result,
        actorName: a.actorName ?? 'System',
        fileSizeBytes: null,
        createdAt: a.createdAt.toISOString(),
      })),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const start = (query.page - 1) * query.pageSize;
    return {
      totalItems: combined.length,
      items: combined.slice(start, start + query.pageSize),
    };
  },

  async getAdminSettings(): Promise<AdminModuleSettings> {
    const raw = await adminRepository.getSetting(
      'admin_module_settings',
      DEFAULT_ADMIN_MODULE_SETTINGS,
    );
    return { ...DEFAULT_ADMIN_MODULE_SETTINGS, ...raw };
  },

  async updateAdminSettings(
    input: AdminModuleSettings,
    meta: OpsActorMeta,
  ): Promise<AdminModuleSettings> {
    const before = await this.getAdminSettings();
    const updated = await adminRepository.upsertSetting(
      'admin_module_settings',
      input,
      'Administration module retention, governance, and security alert preferences',
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'admin.module_settings_update',
      entityType: 'system_setting',
      entityId: 'admin_module_settings',
      beforeData: before,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },
};
