import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import type {
  BulkNotificationActionInput,
  ListNotificationsQueryInput,
  NotificationCategory,
  NotificationFeedResponse,
  NotificationItem,
  NotificationPreferenceItem,
  NotificationPriority,
  NotificationSeverity,
  NotificationUnreadCountResponse,
  UpdateNotificationPreferencesInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  amcReminderLogs,
  amcVisits,
  attendanceCorrectionRequests,
  candidateInterviews,
  commercialDocuments,
  crmAmcOpportunities,
  customerDocuments,
  customers,
  employeeDocuments,
  employees,
  financeReminderLogs,
  financeSettings,
  goodsReceipts,
  inventoryMaterialIssues,
  inventoryMaterialReturns,
  inventoryReminderLogs,
  inventoryReservations,
  inventorySerialBatches,
  inventoryStockAdjustments,
  inventoryTools,
  items,
  leadFollowUps,
  leads,
  leaveRequests,
  notificationPreferences,
  notificationRecipients,
  notificationReminderLogs,
  notifications,
  payrollRuns,
  purchaseOrders,
  purchaseReminderLogs,
  purchaseRequests,
  roles,
  stockBalances,
  supplierInvoices,
  systemSettings,
  taskAssignments,
  tasks,
  trainingEnrollments,
  userRoles,
  users,
} from '../../db/schema/index.js';
import { getAmcSettings } from '../amc/amc-seed.helper.js';
import { getInventorySettings } from '../inventory/inventory-seed.helper.js';
import { purchasesOpsRepository } from '../purchases/purchases-ops.repository.js';
import { notificationStreamHub } from './notification-stream.hub.js';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  canAccessNotificationTarget,
  getAllowedNotificationCategories,
  normalizePriorityAndSeverity,
  resolveAmcLeadBucket,
  resolveCooldownBucketKey,
} from './notifications.utils.js';

export type LegacyAlertPreferenceKey =
  | 'amcExpiryAlerts'
  | 'amcVisitAlerts'
  | 'overdueTaskAlerts'
  | 'lowStockAlerts'
  | 'inventoryWorkflowAlerts'
  | 'purchaseWorkflowAlerts'
  | 'paymentDueAlerts'
  | 'hrLeaveAlerts'
  | 'hrExpiryAlerts'
  | 'payrollAlerts'
  | 'documentAlerts';

export interface EmitUsersNotificationParams {
  userIds: string[];
  category: NotificationCategory;
  module?: string;
  eventType?: string;
  severity?: NotificationSeverity;
  priority?: NotificationPriority;
  title: string;
  message: string;
  actionPath?: string | null;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  requiredPermission?: string | null;
  idempotencyKey?: string | null;
  metadata?: Record<string, unknown> | null;
  createdByUserId?: string | null;
  respectPreferenceKey?: LegacyAlertPreferenceKey | null;
}

const DEFAULT_PREF_BY_CATEGORY: Partial<Record<NotificationCategory, LegacyAlertPreferenceKey>> = {
  documents: 'documentAlerts',
  inventory: 'inventoryWorkflowAlerts',
  purchases: 'purchaseWorkflowAlerts',
  payroll: 'payrollAlerts',
};

function mapNotificationRow(
  row: {
    id: string;
    recipientUserId: string | null;
    category: NotificationCategory;
    module: string | null;
    eventType: string | null;
    severity: NotificationSeverity;
    priority: NotificationPriority;
    title: string;
    message: string;
    actionPath: string | null;
    relatedEntityType: string | null;
    relatedEntityId: string | null;
    requiredPermission: string | null;
    metadataJson: Record<string, unknown> | null;
    createdAt: Date;
  },
  state: {
    isRead: boolean;
    readAt: Date | null;
    isArchived: boolean;
    archivedAt: Date | null;
  },
  authMeta?: { permissions: string[]; roleCodes: string[] },
): NotificationItem {
  const normalized = normalizePriorityAndSeverity({
    priority: row.priority,
    severity: row.severity,
  });

  const canOpen = authMeta
    ? canAccessNotificationTarget({
        actionPath: row.actionPath,
        requiredPermission: row.requiredPermission,
        permissions: authMeta.permissions,
        roleCodes: authMeta.roleCodes,
      })
    : Boolean(row.actionPath);

  return {
    id: row.id,
    recipientUserId: row.recipientUserId,
    category: row.category,
    module: row.module ?? row.category,
    eventType: row.eventType ?? null,
    severity: normalized.severity,
    priority: normalized.priority,
    title: row.title,
    message: row.message,
    actionPath: row.actionPath,
    relatedEntityType: row.relatedEntityType ?? null,
    relatedEntityId: row.relatedEntityId ?? null,
    isRead: state.isRead,
    readAt: state.readAt ? state.readAt.toISOString() : null,
    isArchived: state.isArchived,
    archivedAt: state.archivedAt ? state.archivedAt.toISOString() : null,
    canOpenRelatedRecord: canOpen,
    metadata: row.metadataJson ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export const notificationsRepository = {
  async listFeed(
    userId: string,
    optionsOrUnread?: boolean | (Partial<ListNotificationsQueryInput> & {
      allowedCategories?: Set<NotificationCategory>;
      permissions?: string[];
      roleCodes?: string[];
      canViewAll?: boolean;
    }),
    legacyAllowedCategories?: Set<string>,
  ): Promise<NotificationFeedResponse> {
    const db = getDb();

    const opts =
      typeof optionsOrUnread === 'boolean'
        ? { unreadOnly: optionsOrUnread }
        : optionsOrUnread ?? {};

    const permissions = opts.permissions ?? [];
    const roleCodes = opts.roleCodes ?? [];
    const allowedCategories =
      opts.allowedCategories ??
      (legacyAllowedCategories as Set<NotificationCategory> | undefined) ??
      (permissions.length > 0 || roleCodes.length > 0
        ? getAllowedNotificationCategories(permissions, roleCodes)
        : undefined);

    const scopeMode = opts.scope ?? 'all';
    const page = Math.max(1, opts.page ?? 1);
    const pageSize = Math.max(1, Math.min(100, opts.pageSize ?? 50));

    // Fetch direct user notifications OR legacy null-recipient broadcasts OR notifications where user has recipient row
    const baseWhere =
      scopeMode === 'my'
        ? eq(notifications.recipientUserId, userId)
        : opts.canViewAll
          ? or(eq(notifications.recipientUserId, userId), isNull(notifications.recipientUserId))
          : or(eq(notifications.recipientUserId, userId), isNull(notifications.recipientUserId));

    const filterConds = [baseWhere, eq(notifications.isDeleted, false)];
    if (opts.category) {
      filterConds.push(eq(notifications.category, opts.category));
    }
    if (opts.priority) {
      filterConds.push(eq(notifications.priority, opts.priority));
    }
    if (opts.severity) {
      filterConds.push(eq(notifications.severity, opts.severity));
    }
    if (opts.fromDate) {
      filterConds.push(gte(notifications.createdAt, new Date(`${opts.fromDate}T00:00:00.000Z`)));
    }
    if (opts.toDate) {
      filterConds.push(lte(notifications.createdAt, new Date(`${opts.toDate}T23:59:59.999Z`)));
    }
    if (opts.updatedAfter) {
      const cutoff = new Date(opts.updatedAfter);
      filterConds.push(
        or(
          gte(notifications.createdAt, cutoff),
          gte(notificationRecipients.updatedAt, cutoff),
        )!,
      );
    }
    if (opts.search) {
      const q = `%${opts.search.trim()}%`;
      filterConds.push(or(sql`${notifications.title} ILIKE ${q}`, sql`${notifications.message} ILIKE ${q}`)!);
    }

    const sortDir = opts.sortOrder === 'asc' ? asc : desc;
    const orderClause =
      opts.sortBy === 'priority'
        ? sortDir(notifications.priority)
        : opts.sortBy === 'category'
          ? sortDir(notifications.category)
          : opts.sortBy === 'isRead'
            ? sortDir(notifications.isRead)
            : sortDir(notifications.createdAt);

    const rows = await db
      .select({
        notif: notifications,
        rec: notificationRecipients,
      })
      .from(notifications)
      .leftJoin(
        notificationRecipients,
        and(
          eq(notificationRecipients.notificationId, notifications.id),
          eq(notificationRecipients.userId, userId),
        ),
      )
      .where(and(...filterConds))
      .orderBy(orderClause, desc(notifications.createdAt))
      .limit(500);

    // Filter out user-soft-deleted items & unauthorized categories, resolve per-user state cleanly
    const mappedAll: NotificationItem[] = [];
    let unreadCount = 0;

    for (const row of rows) {
      const n = row.notif;
      const r = row.rec;

      // Ownership / visibility guard for null-recipient legacy broadcasts
      if (n.recipientUserId !== userId) {
        if (allowedCategories && !allowedCategories.has(n.category)) continue;
      }

      const effectiveDeleted = r ? r.isDeleted : n.isDeleted;
      if (effectiveDeleted) continue;

      const effectiveRead = n.recipientUserId === userId ? (r ? r.isRead : n.isRead) : (r ? r.isRead : false);
      const effectiveReadAt =
        n.recipientUserId === userId ? (r ? r.readAt : n.readAt) : (r ? r.readAt : null);
      const effectiveArchived =
        n.recipientUserId === userId ? (r ? r.isArchived : n.isArchived) : (r ? r.isArchived : false);
      const effectiveArchivedAt =
        n.recipientUserId === userId ? (r ? r.archivedAt : n.archivedAt) : (r ? r.archivedAt : null);

      if (!effectiveRead && !effectiveArchived) {
        unreadCount += 1;
      }

      const wantArchived = scopeMode === 'archived' ? true : opts.isArchived;
      if (wantArchived !== undefined) {
        if (effectiveArchived !== wantArchived) continue;
      } else if (scopeMode !== 'archived') {
        // Default feed excludes archived notifications unless explicitly requested
        if (effectiveArchived) continue;
      }

      if (opts.unreadOnly && effectiveRead) continue;
      if (opts.isRead !== undefined && effectiveRead !== opts.isRead) continue;

      mappedAll.push(
        mapNotificationRow(
          n,
          {
            isRead: effectiveRead,
            readAt: effectiveReadAt,
            isArchived: effectiveArchived,
            archivedAt: effectiveArchivedAt,
          },
          permissions.length > 0 || roleCodes.length > 0 ? { permissions, roleCodes } : undefined,
        ),
      );
    }

    const totalItems = mappedAll.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const offset = (page - 1) * pageSize;
    const pagedItems = mappedAll.slice(offset, offset + pageSize);

    return {
      items: pagedItems,
      unreadCount,
      totalItems,
      pagination: {
        page,
        pageSize,
        totalItems,
        totalPages,
      },
    };
  },

  async getUnreadCount(
    userId: string,
    permissions: string[],
    roleCodes: string[],
  ): Promise<NotificationUnreadCountResponse> {
    const feed = await this.listFeed(userId, {
      page: 1,
      pageSize: 100,
      unreadOnly: true,
      permissions,
      roleCodes,
    });
    const criticalUnreadCount = feed.items.filter(
      (i) => i.priority === 'critical' || i.severity === 'critical',
    ).length;
    return {
      unreadCount: feed.unreadCount,
      criticalUnreadCount,
    };
  },

  async getById(
    id: string,
    userId: string,
    permissions: string[],
    roleCodes: string[],
    canManage = false,
  ): Promise<NotificationItem | null> {
    const db = getDb();
    const [row] = await db
      .select({
        notif: notifications,
        rec: notificationRecipients,
      })
      .from(notifications)
      .leftJoin(
        notificationRecipients,
        and(
          eq(notificationRecipients.notificationId, notifications.id),
          eq(notificationRecipients.userId, userId),
        ),
      )
      .where(and(eq(notifications.id, id), eq(notifications.isDeleted, false)))
      .limit(1);

    if (!row) return null;
    const { notif: n, rec: r } = row;
    if (r?.isDeleted) return null;

    const allowedCategories = getAllowedNotificationCategories(permissions, roleCodes);
    const isOwner = n.recipientUserId === userId;
    const isAccessibleShared = n.recipientUserId === null && allowedCategories.has(n.category);

    if (!isOwner && !isAccessibleShared && !canManage) {
      return null;
    }

    const effectiveRead = isOwner ? (r ? r.isRead : n.isRead) : (r ? r.isRead : false);
    const effectiveReadAt = isOwner ? (r ? r.readAt : n.readAt) : (r ? r.readAt : null);
    const effectiveArchived = isOwner ? (r ? r.isArchived : n.isArchived) : (r ? r.isArchived : false);
    const effectiveArchivedAt = isOwner
      ? r
        ? r.archivedAt
        : n.archivedAt
      : r
        ? r.archivedAt
        : null;

    return mapNotificationRow(
      n,
      {
        isRead: effectiveRead,
        readAt: effectiveReadAt,
        isArchived: effectiveArchived,
        archivedAt: effectiveArchivedAt,
      },
      { permissions, roleCodes },
    );
  },

  async setReadState(
    id: string,
    userId: string,
    isRead: boolean,
    allowedCategories?: Set<NotificationCategory>,
  ) {
    const db = getDb();
    const [n] = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.id, id), eq(notifications.isDeleted, false)))
      .limit(1);
    if (!n) return null;

    const isOwner = n.recipientUserId === userId;
    const isSharedVisible =
      n.recipientUserId === null && (!allowedCategories || allowedCategories.has(n.category));
    if (!isOwner && !isSharedVisible) {
      return null;
    }

    const now = new Date();
    const readAt = isRead ? now : null;

    // Never mutate `notifications` row globally for shared (recipientUserId IS NULL) alerts
    if (isOwner) {
      await db
        .update(notifications)
        .set({ isRead, readAt })
        .where(and(eq(notifications.id, id), eq(notifications.recipientUserId, userId)));
    }

    await db
      .insert(notificationRecipients)
      .values({
        notificationId: id,
        userId,
        isRead,
        readAt,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [notificationRecipients.notificationId, notificationRecipients.userId],
        set: { isRead, readAt, updatedAt: now },
      });

    notificationStreamHub.pushSyncToUser(userId, isRead ? 'read' : 'unread');
    return { id, isRead, readAt: readAt ? readAt.toISOString() : null };
  },

  async markRead(id: string, userId: string, allowedCategories?: Set<NotificationCategory>) {
    return this.setReadState(id, userId, true, allowedCategories);
  },

  async markUnread(id: string, userId: string, allowedCategories?: Set<NotificationCategory>) {
    return this.setReadState(id, userId, false, allowedCategories);
  },

  async setArchiveState(
    id: string,
    userId: string,
    archived: boolean,
    allowedCategories?: Set<NotificationCategory>,
  ) {
    const db = getDb();
    const [n] = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.id, id), eq(notifications.isDeleted, false)))
      .limit(1);
    if (!n) return null;

    const isOwner = n.recipientUserId === userId;
    const isSharedVisible =
      n.recipientUserId === null && (!allowedCategories || allowedCategories.has(n.category));
    if (!isOwner && !isSharedVisible) {
      return null;
    }

    const now = new Date();
    const archivedAt = archived ? now : null;

    if (isOwner) {
      await db
        .update(notifications)
        .set({ isArchived: archived, archivedAt })
        .where(and(eq(notifications.id, id), eq(notifications.recipientUserId, userId)));
    }

    await db
      .insert(notificationRecipients)
      .values({
        notificationId: id,
        userId,
        isArchived: archived,
        archivedAt,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [notificationRecipients.notificationId, notificationRecipients.userId],
        set: { isArchived: archived, archivedAt, updatedAt: now },
      });

    notificationStreamHub.pushSyncToUser(userId, archived ? 'archived' : 'unarchived');
    return { id, isArchived: archived, archivedAt: archivedAt ? archivedAt.toISOString() : null };
  },

  async markAllRead(userId: string, allowedCategories?: Set<NotificationCategory>) {
    const db = getDb();
    const now = new Date();

    await db
      .update(notifications)
      .set({ isRead: true, readAt: now })
      .where(
        and(
          eq(notifications.recipientUserId, userId),
          eq(notifications.isRead, false),
          eq(notifications.isDeleted, false),
        ),
      );

    // Ensure per-user recipient rows also mirror read=true for existing shared legacy rows
    const sharedRows = await db
      .select({ id: notifications.id, category: notifications.category })
      .from(notifications)
      .where(and(isNull(notifications.recipientUserId), eq(notifications.isDeleted, false)))
      .limit(200);

    const accessibleSharedIds = sharedRows
      .filter((r) => !allowedCategories || allowedCategories.has(r.category))
      .map((r) => r.id);

    for (const notifId of accessibleSharedIds) {
      await db
        .insert(notificationRecipients)
        .values({
          notificationId: notifId,
          userId,
          isRead: true,
          readAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [notificationRecipients.notificationId, notificationRecipients.userId],
          set: { isRead: true, readAt: now, updatedAt: now },
        });
    }
    notificationStreamHub.pushSyncToUser(userId, 'read_all');
  },

  async bulkAction(
    userId: string,
    input: BulkNotificationActionInput,
    allowedCategories?: Set<NotificationCategory>,
  ): Promise<{ updatedCount: number }> {
    let updatedCount = 0;
    for (const id of input.ids) {
      let res: unknown = null;
      if (input.action === 'mark_read') {
        res = await this.markRead(id, userId, allowedCategories);
      } else if (input.action === 'mark_unread') {
        res = await this.markUnread(id, userId, allowedCategories);
      } else if (input.action === 'archive') {
        res = await this.setArchiveState(id, userId, true, allowedCategories);
      } else if (input.action === 'unarchive') {
        res = await this.setArchiveState(id, userId, false, allowedCategories);
      }
      if (res) updatedCount += 1;
    }
    return { updatedCount };
  },

  async softDeleteNotification(
    id: string,
    userId: string,
    canManage: boolean,
    allowedCategories?: Set<NotificationCategory>,
  ) {
    const db = getDb();
    const [n] = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.id, id), eq(notifications.isDeleted, false)))
      .limit(1);
    if (!n) return null;

    const isOwner = n.recipientUserId === userId;
    const isSharedVisible =
      n.recipientUserId === null && (!allowedCategories || allowedCategories.has(n.category));

    if (!isOwner && !canManage && !isSharedVisible) {
      return null;
    }

    const now = new Date();
    if (isOwner || (canManage && n.recipientUserId !== null)) {
      await db
        .update(notifications)
        .set({ isDeleted: true })
        .where(eq(notifications.id, id));
    }

    await db
      .insert(notificationRecipients)
      .values({
        notificationId: id,
        userId,
        isDeleted: true,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [notificationRecipients.notificationId, notificationRecipients.userId],
        set: { isDeleted: true, updatedAt: now },
      });

    return { id, deleted: true };
  },

  async getPreferences(userId: string): Promise<NotificationPreferenceItem> {
    const db = getDb();
    const [pref] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1);

    return pref
      ? {
          amcExpiryAlerts: pref.amcExpiryAlerts,
          amcVisitAlerts: pref.amcVisitAlerts,
          overdueTaskAlerts: pref.overdueTaskAlerts,
          lowStockAlerts: pref.lowStockAlerts,
          inventoryWorkflowAlerts: pref.inventoryWorkflowAlerts,
          purchaseWorkflowAlerts: pref.purchaseWorkflowAlerts,
          paymentDueAlerts: pref.paymentDueAlerts,
          hrLeaveAlerts: pref.hrLeaveAlerts,
          hrExpiryAlerts: pref.hrExpiryAlerts,
          payrollAlerts: pref.payrollAlerts,
          documentAlerts: pref.documentAlerts,
          emailDigestEnabled: pref.emailDigestEnabled,
          inAppEnabled: pref.inAppEnabled,
          emailEnabled: pref.emailEnabled,
          whatsappEnabled: pref.whatsappEnabled,
          smsEnabled: pref.smsEnabled,
          pushEnabled: pref.pushEnabled,
          weeklySummaryEnabled: pref.weeklySummaryEnabled,
          reminderAlertsEnabled: pref.reminderAlertsEnabled,
          soundEnabled: pref.soundEnabled,
          quietHoursEnabled: pref.quietHoursEnabled,
          quietHoursStart: pref.quietHoursStart,
          quietHoursEnd: pref.quietHoursEnd,
          dndUntil: pref.dndUntil ? pref.dndUntil.toISOString() : null,
          modulePreferences: pref.modulePreferences ?? {},
          eventPreferences: pref.eventPreferences ?? {},
          priorityPreferences: pref.priorityPreferences ?? {},
        }
      : { ...DEFAULT_NOTIFICATION_PREFERENCES };
  },

  async upsertPreferences(
    userId: string,
    input: UpdateNotificationPreferencesInput,
  ): Promise<NotificationPreferenceItem> {
    const db = getDb();
    const [existing] = await db
      .select({ id: notificationPreferences.id })
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1);

    const dbPayload = {
      ...input,
      dndUntil: input.dndUntil ? new Date(input.dndUntil) : null,
    };

    if (existing) {
      await db
        .update(notificationPreferences)
        .set({ ...dbPayload, updatedAt: new Date() })
        .where(eq(notificationPreferences.id, existing.id));
    } else {
      await db.insert(notificationPreferences).values({ userId, ...dbPayload });
    }
    return {
      ...input,
      dndUntil: input.dndUntil ?? null,
    };
  },

  async emitForUsers(params: EmitUsersNotificationParams): Promise<{ insertedCount: number }> {
    const uniqueUserIds = Array.from(new Set(params.userIds.filter(Boolean)));
    if (uniqueUserIds.length === 0) return { insertedCount: 0 };

    const db = getDb();
    const prefKey =
      params.respectPreferenceKey !== undefined
        ? params.respectPreferenceKey
        : DEFAULT_PREF_BY_CATEGORY[params.category] ?? null;

    let allowedUsers = uniqueUserIds;
    if (prefKey) {
      const prefRows = await db
        .select()
        .from(notificationPreferences)
        .where(inArray(notificationPreferences.userId, uniqueUserIds));
      const prefByUser = new Map(prefRows.map((p) => [p.userId, p]));
      allowedUsers = uniqueUserIds.filter((uid) => {
        const pref = prefByUser.get(uid);
        return pref ? Boolean(pref[prefKey]) : true;
      });
    }

    if (allowedUsers.length === 0) return { insertedCount: 0 };

    const normalized = normalizePriorityAndSeverity({
      priority: params.priority,
      severity: params.severity,
    });

    const rowsToInsert = allowedUsers.map((recipientUserId) => ({
      recipientUserId,
      category: params.category,
      module: (params.module ?? params.category).slice(0, 48),
      eventType: params.eventType ? params.eventType.slice(0, 96) : null,
      severity: normalized.severity,
      priority: normalized.priority,
      title: params.title.slice(0, 180),
      message: params.message,
      actionPath: params.actionPath ? params.actionPath.slice(0, 180) : null,
      relatedEntityType: params.relatedEntityType ? params.relatedEntityType.slice(0, 64) : null,
      relatedEntityId: params.relatedEntityId ? params.relatedEntityId.slice(0, 64) : null,
      requiredPermission: params.requiredPermission ? params.requiredPermission.slice(0, 100) : null,
      idempotencyKey: params.idempotencyKey
        ? `${params.idempotencyKey}:${recipientUserId}`.slice(0, 200)
        : null,
      metadataJson: params.metadata ?? null,
      createdByUserId: params.createdByUserId ?? null,
    }));

    const inserted = params.idempotencyKey
      ? await db
          .insert(notifications)
          .values(rowsToInsert)
          .onConflictDoNothing()
          .returning({ id: notifications.id, recipientUserId: notifications.recipientUserId })
      : await db
          .insert(notifications)
          .values(rowsToInsert)
          .returning({ id: notifications.id, recipientUserId: notifications.recipientUserId });

    if (inserted.length > 0) {
      await db
        .insert(notificationRecipients)
        .values(
          inserted
            .filter((row): row is { id: string; recipientUserId: string } => Boolean(row.recipientUserId))
            .map((row) => ({
              notificationId: row.id,
              userId: row.recipientUserId,
            })),
        )
        .onConflictDoNothing();

      for (const row of inserted) {
        if (!row.recipientUserId) continue;
        notificationStreamHub.pushNotificationToUsers([row.recipientUserId], {
          id: row.id,
          category: params.category,
          module: params.module ?? params.category,
          priority: normalized.priority,
          severity: normalized.severity,
          title: params.title.slice(0, 180),
          message: params.message,
          actionPath: params.actionPath ?? null,
          createdAt: new Date().toISOString(),
        });
      }
    }

    return { insertedCount: inserted.length };
  },

  async syncSystemReminders(): Promise<{ createdCount: number }> {
    const db = getDb();
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const todayMonthDay = todayStr.slice(5, 10);
    const addDaysStr = (days: number) => new Date(now.getTime() + days * 86_400_000).toISOString().slice(0, 10);
    const in14Days = addDaysStr(14);

    // Load active user roles, preferences, and module settings in parallel
    const [activeUserRoles, prefsRows, modSettingsRows, finSettingsRows, amcSettings, invSettings] =
      await Promise.all([
        db
          .select({ userId: users.id, roleCode: roles.code })
          .from(users)
          .innerJoin(userRoles, eq(users.id, userRoles.userId))
          .innerJoin(roles, eq(userRoles.roleId, roles.id))
          .where(and(eq(users.status, 'active'), isNull(users.deletedAt))),
        db.select().from(notificationPreferences),
        db
          .select({ key: systemSettings.key, value: systemSettings.value })
          .from(systemSettings)
          .where(inArray(systemSettings.key, ['hr_settings', 'crm_settings', 'customer_settings'])),
        db.select().from(financeSettings).where(eq(financeSettings.configKey, 'default')).limit(1),
        getAmcSettings(),
        getInventorySettings(),
      ]);

    const rolesByUser = new Map<string, Set<string>>();
    for (const row of activeUserRoles) {
      const set = rolesByUser.get(row.userId) ?? new Set();
      set.add(row.roleCode);
      rolesByUser.set(row.userId, set);
    }

    const prefByUser = new Map(prefsRows.map((p) => [p.userId, p]));
    const sysSettingMap = new Map(modSettingsRows.map((s) => [s.key, s.value as Record<string, unknown>]));

    const hrSettingVal = sysSettingMap.get('hr_settings') ?? {};
    const hrDocExpiryDays = Number(hrSettingVal.documentExpiryReminderDays ?? 30) || 30;
    const hrCertExpiryDays = Number(hrSettingVal.certificationExpiryReminderDays ?? 45) || 45;
    const hrBirthdayEnabled = hrSettingVal.birthdayAlertsEnabled !== false;
    const hrAnniversaryEnabled = hrSettingVal.anniversaryAlertsEnabled !== false;

    const crmSettingVal = sysSettingMap.get('crm_settings') ?? {};
    const crmAutoOverdueFollowUp = crmSettingVal.autoAlertOverdueFollowUps !== false;

    const custSettingVal = sysSettingMap.get('customer_settings') ?? {};
    const custExpiryAlertDays = Number(custSettingVal.autoAlertAmcExpiryDays ?? 30) || 30;

    const finConfig = finSettingsRows[0];
    const finOverdueEnabled = finConfig ? finConfig.enableOverduePaymentAlerts : true;
    const finReminderDaysBefore = finConfig ? Math.max(0, finConfig.overdueReminderDaysBefore) : 3;

    // Resolve active employees' linked user IDs for technician / employee notifications
    const empUserRows = await db
      .select({ employeeId: employees.id, userId: employees.userId })
      .from(employees)
      .where(and(isNull(employees.deletedAt), sql`${employees.userId} IS NOT NULL`));
    const userByEmpId = new Map(
      empUserRows
        .filter((e): e is { employeeId: string; userId: string } => Boolean(e.userId))
        .map((e) => [e.employeeId, e.userId]),
    );

    const recipientsForRoles = (
      targetRoles: string[],
      prefCheck?: (pref: typeof notificationPreferences.$inferSelect) => boolean,
    ): string[] => {
      const targetSet = new Set(targetRoles);
      const result: string[] = [];
      for (const [uid, rSet] of rolesByUser.entries()) {
        if (!Array.from(rSet).some((r) => targetSet.has(r))) continue;
        const pref = prefByUser.get(uid);
        if (pref && prefCheck && !prefCheck(pref)) continue;
        result.push(uid);
      }
      return result;
    };

    const filterUserIdsByPref = (
      userIds: string[],
      prefCheck?: (pref: typeof notificationPreferences.$inferSelect) => boolean,
    ): string[] => {
      const unique = Array.from(new Set(userIds.filter(Boolean)));
      if (!prefCheck) return unique;
      return unique.filter((uid) => {
        const pref = prefByUser.get(uid);
        return pref ? prefCheck(pref) : true;
      });
    };

    const logGenericReminder = async (
      reminderKey: string,
      module: string,
      entityType: string,
      entityId: string,
    ): Promise<boolean> => {
      const [inserted] = await db
        .insert(notificationReminderLogs)
        .values({
          reminderKey: reminderKey.slice(0, 200),
          module,
          entityType,
          entityId: entityId.slice(0, 64),
          triggerDate: todayStr,
        })
        .onConflictDoNothing()
        .returning({ id: notificationReminderLogs.id });
      return Boolean(inserted);
    };

    let createdCount = 0;

    // 1. AMC Expiries & PM Visits (respects amcSettings.reminderLeadDays including 60d + assigned technician)
    const amcLeadDays = amcSettings.reminderLeadDays?.length
      ? amcSettings.reminderLeadDays
      : [60, 30, 15, 7, 1];
    const maxLeadDays = Math.max(30, ...amcLeadDays);
    const amcHorizon = addDaysStr(maxLeadDays);

    const opsUsersAmc = recipientsForRoles(
      ['ceo_super_admin', 'system_admin', 'service_manager', 'sales_manager'],
      (p) => p.amcExpiryAlerts,
    );
    const expiringAmcs = await db
      .select({
        id: amcContracts.id,
        contractNumber: amcContracts.contractNumber,
        endDate: amcContracts.endDate,
      })
      .from(amcContracts)
      .where(
        and(
          isNull(amcContracts.deletedAt),
          eq(amcContracts.status, 'active'),
          sql`${amcContracts.endDate} >= ${todayStr}`,
          sql`${amcContracts.endDate} <= ${amcHorizon}`,
        ),
      )
      .limit(100);

    for (const amc of expiringAmcs) {
      const daysLeft = Math.ceil((Date.parse(amc.endDate) - Date.parse(todayStr)) / 86_400_000);
      const bucket = resolveAmcLeadBucket(daysLeft, amcLeadDays);
      if (bucket === null) continue;

      const reminderKey = `amc_expiry:${amc.id}:${bucket}:${todayStr.slice(0, 7)}`;
      const insertedLog = await db
        .insert(amcReminderLogs)
        .values({
          reminderKey,
          entityType: 'amc_contract',
          entityId: amc.id,
          triggerDate: todayStr,
          leadDays: daysLeft,
        })
        .onConflictDoNothing()
        .returning({ id: amcReminderLogs.id });
      if (insertedLog.length === 0) continue;

      const res = await this.emitForUsers({
        userIds: opsUsersAmc,
        category: 'amc',
        module: 'amc',
        eventType: 'amc.expiring',
        priority: daysLeft <= 7 ? 'critical' : 'medium',
        severity: daysLeft <= 7 ? 'critical' : 'warning',
        title: `AMC Renewal Due (${daysLeft}d): ${amc.contractNumber}`,
        message: `Contract ${amc.contractNumber} expires on ${amc.endDate}. Schedule renewal follow-up.`,
        actionPath: '/amc/renewals',
        relatedEntityType: 'amc_contract',
        relatedEntityId: amc.id,
        requiredPermission: 'amc.read',
        idempotencyKey: reminderKey,
      });
      createdCount += res.insertedCount;
    }

    const visitAlertManagers = recipientsForRoles(
      ['ceo_super_admin', 'system_admin', 'service_manager', 'service_coordinator'],
      (p) => p.amcVisitAlerts,
    );
    const dueAmcVisits = await db
      .select({
        id: amcVisits.id,
        visitNumber: amcVisits.visitNumber,
        scheduledDate: amcVisits.scheduledDate,
        assignedEmployeeId: amcVisits.assignedEmployeeId,
        contractNumber: amcContracts.contractNumber,
      })
      .from(amcVisits)
      .innerJoin(amcContracts, eq(amcVisits.amcContractId, amcContracts.id))
      .where(
        and(
          isNull(amcContracts.deletedAt),
          eq(amcContracts.status, 'active'),
          inArray(amcVisits.status, ['scheduled', 'assigned', 'rescheduled']),
          lte(amcVisits.scheduledDate, in14Days),
        ),
      )
      .limit(50);

    for (const v of dueAmcVisits) {
      const isOverdue = v.scheduledDate < todayStr;
      if (!isOverdue && v.scheduledDate > todayStr) continue;
      const reminderKey = `amc_visit:${v.id}:${isOverdue ? 'overdue' : 'due'}:${todayStr}`;
      const insertedLog = await db
        .insert(amcReminderLogs)
        .values({
          reminderKey,
          entityType: 'amc_visit',
          entityId: v.id,
          triggerDate: todayStr,
          leadDays: 0,
        })
        .onConflictDoNothing()
        .returning({ id: amcReminderLogs.id });
      if (insertedLog.length === 0) continue;

      const techUid = v.assignedEmployeeId ? userByEmpId.get(v.assignedEmployeeId) : undefined;
      const visitTargets = filterUserIdsByPref(
        [...visitAlertManagers, ...(techUid ? [techUid] : [])],
        (p) => p.amcVisitAlerts,
      );

      const res = await this.emitForUsers({
        userIds: visitTargets,
        category: 'amc',
        module: 'amc',
        eventType: isOverdue ? 'amc.visit_overdue' : 'amc.visit_due',
        priority: isOverdue ? 'high' : 'normal',
        severity: isOverdue ? 'critical' : 'info',
        title: `${isOverdue ? 'Overdue' : 'Due Today'} AMC Visit: ${v.visitNumber ?? v.contractNumber}`,
        message: `Preventive service visit for ${v.contractNumber} scheduled on ${v.scheduledDate}.`,
        actionPath: '/amc/visits',
        relatedEntityType: 'amc_visit',
        relatedEntityId: v.id,
        requiredPermission: 'amc.read',
        idempotencyKey: reminderKey,
      });
      createdCount += res.insertedCount;
    }

    // 2. Overdue Tasks (persistent deduplication + notify assigned technician + service managers)
    const taskManagerUsers = recipientsForRoles(
      ['ceo_super_admin', 'system_admin', 'service_manager', 'service_coordinator'],
      (p) => p.overdueTaskAlerts,
    );
    const overdueTasks = await db
      .select({
        id: tasks.id,
        taskNumber: tasks.taskNumber,
        title: tasks.title,
        dueDate: tasks.dueDate,
        teamLeaderEmployeeId: tasks.teamLeaderEmployeeId,
      })
      .from(tasks)
      .where(
        and(
          isNull(tasks.deletedAt),
          sql`${tasks.status} NOT IN ('completed', 'submitted_for_review', 'approved', 'verified', 'cancelled')`,
          sql`${tasks.dueDate} < ${todayStr}`,
        ),
      )
      .limit(20);

    if (overdueTasks.length > 0) {
      const overdueTaskIds = overdueTasks.map((t) => t.id);
      const assignRows = await db
        .select({ taskId: taskAssignments.taskId, employeeId: taskAssignments.employeeId })
        .from(taskAssignments)
        .where(inArray(taskAssignments.taskId, overdueTaskIds));
      const empByTask = new Map<string, string[]>();
      for (const a of assignRows) {
        const list = empByTask.get(a.taskId) ?? [];
        const uid = userByEmpId.get(a.employeeId);
        if (uid) list.push(uid);
        empByTask.set(a.taskId, list);
      }

      for (const task of overdueTasks) {
        const remKey = `task_overdue:${task.id}:${todayStr}`;
        if (!(await logGenericReminder(remKey, 'task', 'task', task.id))) continue;

        const leadUid = task.teamLeaderEmployeeId ? userByEmpId.get(task.teamLeaderEmployeeId) : undefined;
        const targets = filterUserIdsByPref(
          [...taskManagerUsers, ...(empByTask.get(task.id) ?? []), ...(leadUid ? [leadUid] : [])],
          (p) => p.overdueTaskAlerts,
        );
        const res = await this.emitForUsers({
          userIds: targets,
          category: 'task',
          module: 'task',
          eventType: 'task.overdue',
          priority: 'high',
          severity: 'critical',
          title: `Overdue Task: ${task.taskNumber}`,
          message: `${task.title} was due on ${task.dueDate}.`,
          actionPath: '/tasks/overdue',
          relatedEntityType: 'task',
          relatedEntityId: task.id,
          requiredPermission: 'tasks.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }
    }

    // 3. Finance Alerts (Sales Invoices overdue & due-soon + unified Overdue Supplier Bills without duplicating Purchases)
    const finUsers = recipientsForRoles(
      ['ceo_super_admin', 'system_admin', 'finance_manager', 'accountant'],
      (p) => p.paymentDueAlerts,
    );
    const finDueHorizon = addDaysStr(finReminderDaysBefore);

    if (finOverdueEnabled) {
      const openInvoices = await db
        .select({
          id: commercialDocuments.id,
          documentNumber: commercialDocuments.documentNumber,
          dueDate: commercialDocuments.dueDate,
        })
        .from(commercialDocuments)
        .where(
          and(
            isNull(commercialDocuments.deletedAt),
            eq(commercialDocuments.documentType, 'invoice'),
            sql`${commercialDocuments.status} IN ('issued', 'sent', 'viewed', 'partially_paid')`,
            sql`${commercialDocuments.dueDate} <= ${finDueHorizon}`,
          ),
        )
        .limit(20);

      for (const inv of openInvoices) {
        if (!inv.dueDate) continue;
        const isOverdue = inv.dueDate < todayStr;
        const remKey = `fin:inv-${isOverdue ? 'overdue' : 'due'}:${inv.documentNumber}:${todayStr}`;
        const inserted = await db
          .insert(financeReminderLogs)
          .values({ reminderKey: remKey })
          .onConflictDoNothing()
          .returning({ id: financeReminderLogs.id });
        if (inserted.length === 0) continue;

        const res = await this.emitForUsers({
          userIds: finUsers,
          category: 'finance',
          module: 'finance',
          eventType: isOverdue ? 'invoice.overdue' : 'invoice.due_soon',
          priority: isOverdue ? 'high' : 'medium',
          severity: 'warning',
          title: `${isOverdue ? 'Overdue' : 'Due Soon'} Invoice: ${inv.documentNumber}`,
          message: `Customer invoice ${inv.documentNumber} ${isOverdue ? 'passed' : 'approaches'} due date ${inv.dueDate}.`,
          actionPath: '/finance/receivables',
          relatedEntityType: 'commercial_document',
          relatedEntityId: inv.id,
          requiredPermission: 'finance.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }

      // Single unified source for Overdue Supplier Bills (eliminates Finance + Purchases duplicate alert)
      const purchasePayUsers = recipientsForRoles(
        ['purchase_manager', 'purchase_executive'],
        (p) => p.purchaseWorkflowAlerts,
      );
      const overdueBillRecipients = Array.from(new Set([...finUsers, ...purchasePayUsers]));

      const overdueBills = await db
        .select({
          id: supplierInvoices.id,
          invoiceNumber: supplierInvoices.invoiceNumber,
          dueDate: supplierInvoices.dueDate,
        })
        .from(supplierInvoices)
        .where(
          and(
            isNull(supplierInvoices.deletedAt),
            sql`${supplierInvoices.status} IN ('pending', 'partially_paid')`,
            sql`${supplierInvoices.dueDate} < ${todayStr}`,
          ),
        )
        .limit(20);

      for (const bill of overdueBills) {
        const remKey = `fin:bill-overdue:${bill.invoiceNumber}:${todayStr}`;
        const inserted = await db
          .insert(financeReminderLogs)
          .values({ reminderKey: remKey })
          .onConflictDoNothing()
          .returning({ id: financeReminderLogs.id });
        if (inserted.length === 0) continue;

        const res = await this.emitForUsers({
          userIds: overdueBillRecipients,
          category: 'finance',
          module: 'finance',
          eventType: 'supplier_bill.overdue',
          priority: 'high',
          severity: 'critical',
          title: `Overdue Supplier Bill: ${bill.invoiceNumber}`,
          message: `Supplier bill ${bill.invoiceNumber} passed due date ${bill.dueDate}.`,
          actionPath: '/finance/payables',
          relatedEntityType: 'supplier_invoice',
          relatedEntityId: bill.id,
          requiredPermission: 'finance.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }
    }

    // 4. Inventory Alerts (respects inventorySettings.lowStockReminderCooldownHours)
    const invUsers = recipientsForRoles(
      ['ceo_super_admin', 'system_admin', 'store_manager', 'inventory_manager', 'service_manager'],
      (p) => p.lowStockAlerts,
    );
    const invWorkflowUsers = recipientsForRoles(
      [
        'ceo_super_admin',
        'system_admin',
        'store_manager',
        'inventory_manager',
        'service_manager',
        'accountant',
      ],
      (p) => p.inventoryWorkflowAlerts,
    );
    const invCooldownKey = resolveCooldownBucketKey(now, invSettings.lowStockReminderCooldownHours);

    const logInvReminder = async (
      reminderKey: string,
      entityType: string,
      entityId: string,
    ): Promise<boolean> => {
      const inserted = await db
        .insert(inventoryReminderLogs)
        .values({ reminderKey, entityType, entityId, triggerDate: todayStr })
        .onConflictDoNothing()
        .returning({ id: inventoryReminderLogs.id });
      return inserted.length > 0;
    };

    const [
      activeItems,
      balRows,
      pendingGrns,
      pendingIssues,
      pendingReturns,
      pendingAdj,
      overdueTools,
      expiringReservations,
      expiringWarranties,
    ] = await Promise.all([
      db
        .select({ id: items.id, sku: items.sku, name: items.name, reorderLevel: items.reorderLevel })
        .from(items)
        .where(and(isNull(items.deletedAt), eq(items.isActive, true))),
      db
        .select({
          itemId: stockBalances.itemId,
          qty: sql<string>`COALESCE(SUM(${stockBalances.quantityOnHand}), 0)::text`,
          reserved: sql<string>`COALESCE(SUM(${stockBalances.reservedQty}), 0)::text`,
        })
        .from(stockBalances)
        .groupBy(stockBalances.itemId),
      db
        .select({ id: goodsReceipts.id, grnNumber: goodsReceipts.grnNumber })
        .from(goodsReceipts)
        .where(eq(goodsReceipts.status, 'pending_verification'))
        .limit(30),
      db
        .select({
          id: inventoryMaterialIssues.id,
          issueNumber: inventoryMaterialIssues.issueNumber,
          status: inventoryMaterialIssues.status,
        })
        .from(inventoryMaterialIssues)
        .where(inArray(inventoryMaterialIssues.status, ['requested', 'approved']))
        .limit(30),
      db
        .select({ id: inventoryMaterialReturns.id, returnNumber: inventoryMaterialReturns.returnNumber })
        .from(inventoryMaterialReturns)
        .where(eq(inventoryMaterialReturns.status, 'pending_verification'))
        .limit(30),
      db
        .select({
          id: inventoryStockAdjustments.id,
          adjustmentNumber: inventoryStockAdjustments.adjustmentNumber,
        })
        .from(inventoryStockAdjustments)
        .where(eq(inventoryStockAdjustments.status, 'pending_approval'))
        .limit(30),
      db
        .select({
          id: inventoryTools.id,
          toolCode: inventoryTools.toolCode,
          toolName: inventoryTools.toolName,
          expectedReturnDate: inventoryTools.expectedReturnDate,
        })
        .from(inventoryTools)
        .where(
          and(
            eq(inventoryTools.status, 'assigned'),
            sql`${inventoryTools.expectedReturnDate} IS NOT NULL`,
            sql`${inventoryTools.expectedReturnDate} < ${todayStr}`,
          ),
        )
        .limit(30),
      db
        .select({
          id: inventoryReservations.id,
          reservationNumber: inventoryReservations.reservationNumber,
          expiryDate: inventoryReservations.expiryDate,
        })
        .from(inventoryReservations)
        .where(
          and(
            inArray(inventoryReservations.status, ['active', 'partially_issued']),
            sql`${inventoryReservations.expiryDate} IS NOT NULL`,
            sql`${inventoryReservations.expiryDate} <= ${in14Days}`,
          ),
        )
        .limit(30),
      db
        .select({
          id: inventorySerialBatches.id,
          serialNumber: inventorySerialBatches.serialNumber,
          warrantyEndDate: inventorySerialBatches.warrantyEndDate,
        })
        .from(inventorySerialBatches)
        .where(
          and(
            sql`${inventorySerialBatches.warrantyEndDate} IS NOT NULL`,
            sql`${inventorySerialBatches.warrantyEndDate} >= ${todayStr}`,
            sql`${inventorySerialBatches.warrantyEndDate} <= ${addDaysStr(30)}`,
          ),
        )
        .limit(30),
    ]);

    const balMap = new Map(
      balRows.map((b) => [
        b.itemId,
        { onHand: Number(b.qty), available: Math.max(0, Number(b.qty) - Number(b.reserved)) },
      ]),
    );

    for (const item of activeItems) {
      const stats = balMap.get(item.id) ?? { onHand: 0, available: 0 };
      if (stats.onHand <= 0) {
        const remKey = `inv_out:${item.id}:${invCooldownKey}`;
        if (await logInvReminder(remKey, 'item', item.id)) {
          const res = await this.emitForUsers({
            userIds: invUsers,
            category: 'inventory',
            module: 'inventory',
            eventType: 'inventory.out_of_stock',
            priority: 'critical',
            severity: 'critical',
            title: `Out of Stock: ${item.sku}`,
            message: `${item.name} has zero stock on hand across warehouses.`,
            actionPath: '/inventory/low-stock',
            relatedEntityType: 'item',
            relatedEntityId: item.id,
            requiredPermission: 'inventory.read',
            idempotencyKey: remKey,
          });
          createdCount += res.insertedCount;
        }
      } else if (stats.available <= Number(item.reorderLevel)) {
        const remKey = `inv_low:${item.id}:${invCooldownKey}`;
        if (await logInvReminder(remKey, 'item', item.id)) {
          const res = await this.emitForUsers({
            userIds: invUsers,
            category: 'inventory',
            module: 'inventory',
            eventType: 'inventory.low_stock',
            priority: 'high',
            severity: 'warning',
            title: `Low Stock Alert: ${item.sku}`,
            message: `${item.name} has ${stats.available} available units (on-hand ${stats.onHand}, reorder level ${item.reorderLevel}).`,
            actionPath: '/inventory/low-stock',
            relatedEntityType: 'item',
            relatedEntityId: item.id,
            requiredPermission: 'inventory.read',
            idempotencyKey: remKey,
          });
          createdCount += res.insertedCount;
        }
      }
    }

    for (const grn of pendingGrns) {
      const remKey = `inv_grn:${grn.id}:${todayStr}`;
      if (await logInvReminder(remKey, 'goods_receipt', grn.id)) {
        const res = await this.emitForUsers({
          userIds: invWorkflowUsers,
          category: 'inventory',
          module: 'inventory',
          eventType: 'inventory.grn_pending',
          priority: 'medium',
          severity: 'warning',
          title: `GRN Verification Pending: ${grn.grnNumber}`,
          message: `Goods receipt ${grn.grnNumber} awaits QA inspection and stock verification.`,
          actionPath: '/inventory/grn',
          relatedEntityType: 'goods_receipt',
          relatedEntityId: grn.id,
          requiredPermission: 'inventory.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }
    }

    for (const iss of pendingIssues) {
      const remKey = `inv_issue:${iss.id}:${iss.status}:${todayStr}`;
      if (await logInvReminder(remKey, 'material_issue', iss.id)) {
        const res = await this.emitForUsers({
          userIds: invWorkflowUsers,
          category: 'inventory',
          module: 'inventory',
          eventType: 'inventory.issue_pending',
          priority: 'normal',
          severity: 'info',
          title: `Material Issue ${iss.status === 'requested' ? 'Approval' : 'Dispatch'} Pending: ${iss.issueNumber}`,
          message: `Material issue ${iss.issueNumber} requires action.`,
          actionPath: '/inventory/material-issues',
          relatedEntityType: 'material_issue',
          relatedEntityId: iss.id,
          requiredPermission: 'inventory.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }
    }

    for (const ret of pendingReturns) {
      const remKey = `inv_return:${ret.id}:${todayStr}`;
      if (await logInvReminder(remKey, 'material_return', ret.id)) {
        const res = await this.emitForUsers({
          userIds: invWorkflowUsers,
          category: 'inventory',
          module: 'inventory',
          eventType: 'inventory.return_pending',
          priority: 'normal',
          severity: 'info',
          title: `Material Return Verification: ${ret.returnNumber}`,
          message: `Material return ${ret.returnNumber} awaits storekeeper condition inspection.`,
          actionPath: '/inventory/material-returns',
          relatedEntityType: 'material_return',
          relatedEntityId: ret.id,
          requiredPermission: 'inventory.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }
    }

    for (const adj of pendingAdj) {
      const remKey = `inv_adj:${adj.id}:${todayStr}`;
      if (await logInvReminder(remKey, 'stock_adjustment', adj.id)) {
        const res = await this.emitForUsers({
          userIds: invWorkflowUsers,
          category: 'inventory',
          module: 'inventory',
          eventType: 'inventory.adjustment_pending',
          priority: 'medium',
          severity: 'warning',
          title: `Stock Adjustment Approval Pending: ${adj.adjustmentNumber}`,
          message: `Adjustment ${adj.adjustmentNumber} requires manager approval.`,
          actionPath: '/inventory/adjustments',
          relatedEntityType: 'stock_adjustment',
          relatedEntityId: adj.id,
          requiredPermission: 'inventory.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }
    }

    for (const tool of overdueTools) {
      const remKey = `inv_tool:${tool.id}:${todayStr}`;
      if (await logInvReminder(remKey, 'inventory_tool', tool.id)) {
        const res = await this.emitForUsers({
          userIds: invWorkflowUsers,
          category: 'inventory',
          module: 'inventory',
          eventType: 'inventory.tool_overdue',
          priority: 'medium',
          severity: 'warning',
          title: `Overdue Tool Return: ${tool.toolCode}`,
          message: `${tool.toolName} was due back on ${tool.expectedReturnDate}.`,
          actionPath: '/inventory/tools',
          relatedEntityType: 'inventory_tool',
          relatedEntityId: tool.id,
          requiredPermission: 'inventory.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }
    }

    for (const resv of expiringReservations) {
      const remKey = `inv_res:${resv.id}:${todayStr}`;
      if (await logInvReminder(remKey, 'inventory_reservation', resv.id)) {
        const res = await this.emitForUsers({
          userIds: invWorkflowUsers,
          category: 'inventory',
          module: 'inventory',
          eventType: 'inventory.reservation_expiring',
          priority: 'normal',
          severity: 'info',
          title: `Stock Reservation Expiring: ${resv.reservationNumber}`,
          message: `Reservation ${resv.reservationNumber} expires on ${resv.expiryDate}.`,
          actionPath: '/inventory/reservations',
          relatedEntityType: 'inventory_reservation',
          relatedEntityId: resv.id,
          requiredPermission: 'inventory.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }
    }

    for (const ser of expiringWarranties) {
      const remKey = `inv_warr:${ser.id}:${todayStr.slice(0, 7)}`;
      if (await logInvReminder(remKey, 'inventory_serial', ser.id)) {
        const res = await this.emitForUsers({
          userIds: invWorkflowUsers,
          category: 'inventory',
          module: 'inventory',
          eventType: 'inventory.warranty_expiring',
          priority: 'normal',
          severity: 'info',
          title: `Component Warranty Expiring: ${ser.serialNumber ?? ser.id.slice(0, 8)}`,
          message: `Tracked part warranty ends on ${ser.warrantyEndDate}.`,
          actionPath: '/inventory/serials',
          relatedEntityType: 'inventory_serial',
          relatedEntityId: ser.id,
          requiredPermission: 'inventory.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }
    }

    // 5. HR & Payroll Alerts (uses real RBAC role codes + hr_settings thresholds + persistent dedup + birthday/anniversary)
    const hrLeaveUsers = recipientsForRoles(
      ['ceo_super_admin', 'system_admin', 'hr_manager', 'department_manager'],
      (p) => p.hrLeaveAlerts,
    );
    const hrExpiryUsers = recipientsForRoles(
      ['ceo_super_admin', 'system_admin', 'hr_manager', 'hr_executive'],
      (p) => p.hrExpiryAlerts,
    );
    const payrollAlertUsers = recipientsForRoles(
      ['ceo_super_admin', 'system_admin', 'hr_manager', 'finance_manager', 'accountant'],
      (p) => p.payrollAlerts,
    );

    const hrDocHorizon = addDaysStr(hrDocExpiryDays);
    const hrCertHorizon = addDaysStr(hrCertExpiryDays);

    const [
      pendingLeavesRow,
      pendingCorrRow,
      expiringDocs,
      expiringCerts,
      probationEmps,
      draftPayrollRuns,
      upcomingInterviews,
      celebrationEmployees,
    ] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(leaveRequests)
        .where(eq(leaveRequests.status, 'pending')),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(attendanceCorrectionRequests)
        .where(eq(attendanceCorrectionRequests.status, 'pending')),
      db
        .select({
          id: employeeDocuments.id,
          title: employeeDocuments.title,
          expiryDate: employeeDocuments.expiryDate,
          employeeName: employees.fullName,
        })
        .from(employeeDocuments)
        .innerJoin(employees, eq(employeeDocuments.employeeId, employees.id))
        .where(
          and(
            isNull(employeeDocuments.deletedAt),
            gte(employeeDocuments.expiryDate, todayStr),
            lte(employeeDocuments.expiryDate, hrDocHorizon),
          ),
        )
        .limit(20),
      db
        .select({
          id: trainingEnrollments.id,
          employeeName: employees.fullName,
          expiryDate: trainingEnrollments.certificateExpiryDate,
        })
        .from(trainingEnrollments)
        .innerJoin(employees, eq(trainingEnrollments.employeeId, employees.id))
        .where(
          and(
            gte(trainingEnrollments.certificateExpiryDate, todayStr),
            lte(trainingEnrollments.certificateExpiryDate, hrCertHorizon),
          ),
        )
        .limit(20),
      db
        .select({
          id: employees.id,
          employeeCode: employees.employeeCode,
          fullName: employees.fullName,
          probationEndDate: employees.probationEndDate,
        })
        .from(employees)
        .where(
          and(
            isNull(employees.deletedAt),
            eq(employees.status, 'probation'),
            gte(employees.probationEndDate, todayStr),
            lte(employees.probationEndDate, in14Days),
          ),
        )
        .limit(20),
      db
        .select({ id: payrollRuns.id, runNumber: payrollRuns.runNumber, payrollMonth: payrollRuns.payrollMonth })
        .from(payrollRuns)
        .where(eq(payrollRuns.status, 'draft'))
        .limit(5),
      db
        .select({ id: candidateInterviews.id, scheduledAt: candidateInterviews.scheduledAt })
        .from(candidateInterviews)
        .where(
          and(
            eq(candidateInterviews.status, 'scheduled'),
            gte(candidateInterviews.scheduledAt, now),
          ),
        )
        .limit(5),
      hrBirthdayEnabled || hrAnniversaryEnabled
        ? db
            .select({
              id: employees.id,
              fullName: employees.fullName,
              dateOfBirth: employees.dateOfBirth,
              joiningDate: employees.joiningDate,
            })
            .from(employees)
            .where(and(isNull(employees.deletedAt), eq(employees.status, 'active')))
        : Promise.resolve([]),
    ]);

    if ((pendingLeavesRow[0]?.count ?? 0) > 0) {
      const leaveCount = pendingLeavesRow[0]?.count ?? 0;
      const remKey = `hr_pending_leaves:${todayStr}`;
      if (await logGenericReminder(remKey, 'hr', 'leave_requests', todayStr)) {
        const res = await this.emitForUsers({
          userIds: hrLeaveUsers,
          category: 'hr',
          module: 'hr',
          eventType: 'leave.pending_summary',
          priority: 'high',
          severity: 'warning',
          title: `Pending Leave Approvals (${leaveCount})`,
          message: `${leaveCount} employee leave request(s) await review.`,
          actionPath: '/hr/leave',
          requiredPermission: 'leave.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }
    }

    if ((pendingCorrRow[0]?.count ?? 0) > 0) {
      const corrCount = pendingCorrRow[0]?.count ?? 0;
      const remKey = `hr_pending_corr:${todayStr}`;
      if (await logGenericReminder(remKey, 'hr', 'attendance_corrections', todayStr)) {
        const res = await this.emitForUsers({
          userIds: hrLeaveUsers,
          category: 'hr',
          module: 'hr',
          eventType: 'attendance.correction_pending',
          priority: 'high',
          severity: 'warning',
          title: `Pending Attendance Corrections (${corrCount})`,
          message: `${corrCount} attendance regularization request(s) need approval.`,
          actionPath: '/hr/attendance',
          requiredPermission: 'attendance.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }
    }

    for (const doc of expiringDocs) {
      const remKey = `hr_doc_exp:${doc.id}:${todayStr.slice(0, 7)}`;
      if (!(await logGenericReminder(remKey, 'hr', 'employee_document', doc.id))) continue;
      const res = await this.emitForUsers({
        userIds: hrExpiryUsers,
        category: 'hr',
        module: 'hr',
        eventType: 'hr.document_expiring',
        priority: 'medium',
        severity: 'warning',
        title: `Expiring Document: ${doc.employeeName}`,
        message: `${doc.title} for ${doc.employeeName} expires on ${doc.expiryDate}.`,
        actionPath: '/hr/documents',
        relatedEntityType: 'employee_document',
        relatedEntityId: doc.id,
        requiredPermission: 'employee_documents.read',
        idempotencyKey: remKey,
      });
      createdCount += res.insertedCount;
    }

    for (const cert of expiringCerts) {
      const remKey = `hr_cert_exp:${cert.id}:${todayStr.slice(0, 7)}`;
      if (!(await logGenericReminder(remKey, 'hr', 'training_enrollment', cert.id))) continue;
      const res = await this.emitForUsers({
        userIds: hrExpiryUsers,
        category: 'hr',
        module: 'hr',
        eventType: 'hr.certification_expiring',
        priority: 'medium',
        severity: 'warning',
        title: `Certification Expiring: ${cert.employeeName}`,
        message: `Training certification for ${cert.employeeName} expires on ${cert.expiryDate}.`,
        actionPath: '/hr/training',
        relatedEntityType: 'training_enrollment',
        relatedEntityId: cert.id,
        requiredPermission: 'training.read',
        idempotencyKey: remKey,
      });
      createdCount += res.insertedCount;
    }

    for (const emp of probationEmps) {
      const remKey = `hr_probation:${emp.id}:${todayStr.slice(0, 7)}`;
      if (!(await logGenericReminder(remKey, 'hr', 'employee', emp.id))) continue;
      const res = await this.emitForUsers({
        userIds: hrExpiryUsers,
        category: 'hr',
        module: 'hr',
        eventType: 'hr.probation_ending',
        priority: 'normal',
        severity: 'info',
        title: `Probation Review Due: ${emp.employeeCode}`,
        message: `${emp.fullName}'s probation period ends on ${emp.probationEndDate}.`,
        actionPath: '/hr/employees',
        relatedEntityType: 'employee',
        relatedEntityId: emp.id,
        requiredPermission: 'employees.read',
        idempotencyKey: remKey,
      });
      createdCount += res.insertedCount;
    }

    if (upcomingInterviews.length > 0) {
      const remKey = `hr_interviews:${todayStr}`;
      if (await logGenericReminder(remKey, 'hr', 'candidate_interviews', todayStr)) {
        const res = await this.emitForUsers({
          userIds: hrExpiryUsers,
          category: 'hr',
          module: 'hr',
          eventType: 'hr.interviews_scheduled',
          priority: 'normal',
          severity: 'info',
          title: `Scheduled Candidate Interviews (${upcomingInterviews.length})`,
          message: `${upcomingInterviews.length} recruitment interview(s) are scheduled.`,
          actionPath: '/hr/recruitment',
          requiredPermission: 'recruitment.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }
    }

    for (const ce of celebrationEmployees) {
      if (hrBirthdayEnabled && ce.dateOfBirth && ce.dateOfBirth.slice(5, 10) === todayMonthDay) {
        const remKey = `hr_bday:${ce.id}:${todayStr}`;
        if (await logGenericReminder(remKey, 'hr', 'employee', ce.id)) {
          const res = await this.emitForUsers({
            userIds: hrLeaveUsers,
            category: 'hr',
            module: 'hr',
            eventType: 'hr.employee_birthday',
            priority: 'low',
            severity: 'info',
            title: `Employee Birthday Today: ${ce.fullName}`,
            message: `Today is ${ce.fullName}'s birthday.`,
            actionPath: '/hr/employees',
            relatedEntityType: 'employee',
            relatedEntityId: ce.id,
            requiredPermission: 'employees.read',
            idempotencyKey: remKey,
          });
          createdCount += res.insertedCount;
        }
      }
      if (
        hrAnniversaryEnabled &&
        ce.joiningDate &&
        ce.joiningDate.slice(0, 4) < todayStr.slice(0, 4) &&
        ce.joiningDate.slice(5, 10) === todayMonthDay
      ) {
        const years = Number(todayStr.slice(0, 4)) - Number(ce.joiningDate.slice(0, 4));
        const remKey = `hr_anniv:${ce.id}:${todayStr}`;
        if (await logGenericReminder(remKey, 'hr', 'employee', ce.id)) {
          const res = await this.emitForUsers({
            userIds: hrLeaveUsers,
            category: 'hr',
            module: 'hr',
            eventType: 'hr.work_anniversary',
            priority: 'low',
            severity: 'info',
            title: `Work Anniversary (${years}y): ${ce.fullName}`,
            message: `${ce.fullName} completes ${years} year(s) with Revotek Elevators today.`,
            actionPath: '/hr/employees',
            relatedEntityType: 'employee',
            relatedEntityId: ce.id,
            requiredPermission: 'employees.read',
            idempotencyKey: remKey,
          });
          createdCount += res.insertedCount;
        }
      }
    }

    for (const run of draftPayrollRuns) {
      const remKey = `payroll_draft:${run.id}:${todayStr}`;
      if (!(await logGenericReminder(remKey, 'payroll', 'payroll_run', run.id))) continue;
      const res = await this.emitForUsers({
        userIds: payrollAlertUsers,
        category: 'payroll',
        module: 'payroll',
        eventType: 'payroll.approval_pending',
        priority: 'high',
        severity: 'warning',
        title: `Payroll Draft Pending Approval: ${run.runNumber}`,
        message: `Payroll run ${run.runNumber} for ${run.payrollMonth} requires approval.`,
        actionPath: '/payroll/monthly',
        relatedEntityType: 'payroll_run',
        relatedEntityId: run.id,
        requiredPermission: 'payroll.read',
        idempotencyKey: remKey,
      });
      createdCount += res.insertedCount;
    }

    // 6. CRM Alerts (respects crmSettings.autoAlertOverdueFollowUps + real category 'crm' & real role codes)
    const crmSalesUsers = recipientsForRoles([
      'ceo_super_admin',
      'system_admin',
      'sales_manager',
      'sales_executive',
    ]);
    const crmRenewalUsers = recipientsForRoles(
      ['ceo_super_admin', 'system_admin', 'sales_manager', 'service_manager'],
      (p) => p.amcExpiryAlerts,
    );

    const crmHorizon = addDaysStr(custExpiryAlertDays);
    const [overdueFollowUps, expiringAmcOpps] = await Promise.all([
      crmAutoOverdueFollowUp
        ? db
            .select({
              id: leadFollowUps.id,
              leadNumber: leads.leadNumber,
              contactName: leads.contactName,
              scheduledAt: leadFollowUps.scheduledAt,
            })
            .from(leadFollowUps)
            .leftJoin(leads, eq(leadFollowUps.leadId, leads.id))
            .where(
              and(
                sql`${leadFollowUps.status} IN ('scheduled', 'pending')`,
                sql`${leadFollowUps.scheduledAt} < NOW()`,
              ),
            )
            .limit(15)
        : Promise.resolve([]),
      db
        .select({
          id: crmAmcOpportunities.id,
          opportunityNumber: crmAmcOpportunities.opportunityNumber,
          customerName: customers.companyName,
          currentExpiryDate: crmAmcOpportunities.currentExpiryDate,
        })
        .from(crmAmcOpportunities)
        .innerJoin(customers, eq(crmAmcOpportunities.customerId, customers.id))
        .where(
          and(
            sql`${crmAmcOpportunities.status} NOT IN ('renewed', 'lost')`,
            sql`${crmAmcOpportunities.currentExpiryDate} IS NOT NULL`,
            sql`${crmAmcOpportunities.currentExpiryDate} <= ${crmHorizon}`,
          ),
        )
        .limit(15),
    ]);

    for (const fu of overdueFollowUps) {
      const remKey = `crm_followup:${fu.id}:${todayStr}`;
      if (!(await logGenericReminder(remKey, 'crm', 'lead_follow_up', fu.id))) continue;
      const res = await this.emitForUsers({
        userIds: crmSalesUsers,
        category: 'crm',
        module: 'crm',
        eventType: 'crm.followup_overdue',
        priority: 'medium',
        severity: 'warning',
        title: `Overdue CRM Follow-Up: ${fu.leadNumber ?? fu.contactName ?? 'Lead'}`,
        message: `Follow-up scheduled for ${fu.scheduledAt.toISOString().slice(0, 10)} requires action.`,
        actionPath: '/crm/follow-ups',
        relatedEntityType: 'lead_follow_up',
        relatedEntityId: fu.id,
        requiredPermission: 'leads.read',
        idempotencyKey: remKey,
      });
      createdCount += res.insertedCount;
    }

    for (const opp of expiringAmcOpps) {
      const remKey = `crm_amc_opp:${opp.id}:${todayStr.slice(0, 7)}`;
      if (!(await logGenericReminder(remKey, 'amc', 'crm_amc_opportunity', opp.id))) continue;
      const res = await this.emitForUsers({
        userIds: crmRenewalUsers,
        category: 'amc',
        module: 'crm',
        eventType: 'crm.amc_renewal_opportunity',
        priority: 'medium',
        severity: 'warning',
        title: `AMC Renewal Opportunity: ${opp.opportunityNumber}`,
        message: `${opp.customerName} AMC expires on ${opp.currentExpiryDate ?? todayStr}.`,
        actionPath: '/crm/amc-renewals',
        relatedEntityType: 'crm_amc_opportunity',
        relatedEntityId: opp.id,
        requiredPermission: 'crm.read',
        idempotencyKey: remKey,
      });
      createdCount += res.insertedCount;
    }

    // 7. Customer Alerts (respects customerSettings.autoAlertAmcExpiryDays + persistent dedup)
    const customerNotifyUsers = recipientsForRoles([
      'ceo_super_admin',
      'system_admin',
      'sales_manager',
      'customer_care',
    ]);
    const expiringCustDocs = await db
      .select({
        id: customerDocuments.id,
        documentCode: customerDocuments.documentCode,
        documentName: customerDocuments.documentName,
        expiryDate: customerDocuments.expiryDate,
        customerName: customers.companyName,
      })
      .from(customerDocuments)
      .innerJoin(customers, eq(customerDocuments.customerId, customers.id))
      .where(
        and(
          eq(customerDocuments.status, 'active'),
          sql`${customerDocuments.expiryDate} IS NOT NULL`,
          sql`${customerDocuments.expiryDate} <= ${addDaysStr(custExpiryAlertDays)}`,
        ),
      )
      .limit(15);

    for (const cdoc of expiringCustDocs) {
      const remKey = `cust_doc_exp:${cdoc.id}:${todayStr.slice(0, 7)}`;
      if (!(await logGenericReminder(remKey, 'customer', 'customer_document', cdoc.id))) continue;
      const res = await this.emitForUsers({
        userIds: customerNotifyUsers,
        category: 'customer',
        module: 'customer',
        eventType: 'customer.document_expiring',
        priority: 'medium',
        severity: 'warning',
        title: `Customer Document Expiring: ${cdoc.documentCode}`,
        message: `${cdoc.customerName} — ${cdoc.documentName} expires on ${cdoc.expiryDate ?? todayStr}.`,
        actionPath: '/customers/documents',
        relatedEntityType: 'customer_document',
        relatedEntityId: cdoc.id,
        requiredPermission: 'customers.read',
        idempotencyKey: remKey,
      });
      createdCount += res.insertedCount;
    }

    // 8. Purchase Workflow Alerts (real role codes + non-overdue supplier bills only so overdue bills never duplicate Finance)
    const purchaseUsers = recipientsForRoles(
      [
        'ceo_super_admin',
        'system_admin',
        'purchase_manager',
        'purchase_executive',
        'accountant',
        'department_manager',
      ],
      (p) => p.purchaseWorkflowAlerts,
    );
    const logPurReminder = async (
      reminderKey: string,
      entityType: string,
      entityId: string,
    ): Promise<boolean> => {
      const inserted = await db
        .insert(purchaseReminderLogs)
        .values({ reminderKey, entityType, entityId, triggerDate: todayStr })
        .onConflictDoNothing()
        .returning({ id: purchaseReminderLogs.id });
      return inserted.length > 0;
    };

    const [pendingPrs, pendingPos, overduePos, upcomingSupInvoices, budgets] = await Promise.all([
      db
        .select({ id: purchaseRequests.id, requestNumber: purchaseRequests.requestNumber })
        .from(purchaseRequests)
        .where(
          and(
            isNull(purchaseRequests.deletedAt),
            inArray(purchaseRequests.status, ['pending_approval', 'submitted']),
          ),
        )
        .limit(30),
      db
        .select({ id: purchaseOrders.id, poNumber: purchaseOrders.poNumber })
        .from(purchaseOrders)
        .where(and(isNull(purchaseOrders.deletedAt), eq(purchaseOrders.status, 'pending_approval')))
        .limit(30),
      db
        .select({
          id: purchaseOrders.id,
          poNumber: purchaseOrders.poNumber,
          expectedDate: purchaseOrders.expectedDate,
        })
        .from(purchaseOrders)
        .where(
          and(
            isNull(purchaseOrders.deletedAt),
            inArray(purchaseOrders.status, [
              'approved',
              'sent_to_supplier',
              'acknowledged',
              'in_progress',
              'partially_received',
            ]),
            sql`${purchaseOrders.expectedDate} IS NOT NULL`,
            sql`${purchaseOrders.expectedDate} < ${todayStr}`,
          ),
        )
        .limit(30),
      db
        .select({
          id: supplierInvoices.id,
          invoiceNumber: supplierInvoices.invoiceNumber,
          dueDate: supplierInvoices.dueDate,
        })
        .from(supplierInvoices)
        .where(
          and(
            isNull(supplierInvoices.deletedAt),
            inArray(supplierInvoices.status, ['pending', 'partially_paid']),
            gte(supplierInvoices.dueDate, todayStr),
            lte(supplierInvoices.dueDate, in14Days),
          ),
        )
        .limit(30),
      purchasesOpsRepository.listBudgets().catch(() => []),
    ]);

    for (const pr of pendingPrs) {
      const remKey = `pur_pr:${pr.id}:${todayStr}`;
      if (await logPurReminder(remKey, 'purchase_request', pr.id)) {
        const res = await this.emitForUsers({
          userIds: purchaseUsers,
          category: 'purchases',
          module: 'purchases',
          eventType: 'purchases.pr_approval_pending',
          priority: 'high',
          severity: 'info',
          title: `Purchase Request Approval Pending: ${pr.requestNumber}`,
          message: `Requisition ${pr.requestNumber} awaits manager approval.`,
          actionPath: '/purchases/approvals',
          relatedEntityType: 'purchase_request',
          relatedEntityId: pr.id,
          requiredPermission: 'purchases.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }
    }

    for (const po of pendingPos) {
      const remKey = `pur_po_app:${po.id}:${todayStr}`;
      if (await logPurReminder(remKey, 'purchase_order', po.id)) {
        const res = await this.emitForUsers({
          userIds: purchaseUsers,
          category: 'purchases',
          module: 'purchases',
          eventType: 'purchases.po_approval_pending',
          priority: 'high',
          severity: 'warning',
          title: `Purchase Order Approval Pending: ${po.poNumber}`,
          message: `PO ${po.poNumber} requires authorization before issuing to supplier.`,
          actionPath: '/purchases/approvals',
          relatedEntityType: 'purchase_order',
          relatedEntityId: po.id,
          requiredPermission: 'purchases.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }
    }

    for (const po of overduePos) {
      const remKey = `pur_po_late:${po.id}:${todayStr}`;
      if (await logPurReminder(remKey, 'purchase_order', po.id)) {
        const res = await this.emitForUsers({
          userIds: purchaseUsers,
          category: 'purchases',
          module: 'purchases',
          eventType: 'purchases.po_overdue',
          priority: 'high',
          severity: 'warning',
          title: `Overdue PO Delivery: ${po.poNumber}`,
          message: `PO ${po.poNumber} expected delivery (${po.expectedDate}) is overdue.`,
          actionPath: '/purchases/orders',
          relatedEntityType: 'purchase_order',
          relatedEntityId: po.id,
          requiredPermission: 'purchases.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }
    }

    for (const bill of upcomingSupInvoices) {
      const remKey = `pur_bill:${bill.id}:due:${todayStr}`;
      if (await logPurReminder(remKey, 'supplier_invoice', bill.id)) {
        const res = await this.emitForUsers({
          userIds: purchaseUsers,
          category: 'purchases',
          module: 'purchases',
          eventType: 'purchases.supplier_bill_due_soon',
          priority: 'medium',
          severity: 'warning',
          title: `Due Soon Supplier Bill: ${bill.invoiceNumber}`,
          message: `Supplier bill ${bill.invoiceNumber} is due on ${bill.dueDate}.`,
          actionPath: '/purchases/invoices',
          relatedEntityType: 'supplier_invoice',
          relatedEntityId: bill.id,
          requiredPermission: 'purchases.read',
          idempotencyKey: remKey,
        });
        createdCount += res.insertedCount;
      }
    }

    for (const b of budgets) {
      if (b.alertLevel !== 'ok') {
        const remKey = `pur_bud:${b.id}:${b.alertLevel}:${todayStr}`;
        if (await logPurReminder(remKey, 'purchase_budget', b.id)) {
          const res = await this.emitForUsers({
            userIds: purchaseUsers,
            category: 'purchases',
            module: 'purchases',
            eventType: 'purchases.budget_threshold',
            priority: b.alertLevel === 'exceeded_100' ? 'critical' : 'high',
            severity: b.alertLevel === 'exceeded_100' ? 'critical' : 'warning',
            title: `Purchase Budget Threshold (${b.utilizationPercent}%): ${b.budgetNumber}`,
            message: `${b.budgetCategory} (${b.departmentName || b.projectName || 'General'}) reached ${b.utilizationPercent}% utilization.`,
            actionPath: '/purchases/budgets',
            relatedEntityType: 'purchase_budget',
            relatedEntityId: b.id,
            requiredPermission: 'purchase.budget.view',
            idempotencyKey: remKey,
          });
          createdCount += res.insertedCount;
        }
      }
    }

    // 9. DMS Expiry Alerts routed via central service (honors documentAlerts preference)
    const { dmsOpsRepository } = await import('../dms/dms-ops.repository.js');
    const dmsSync = await dmsOpsRepository.syncDmsExpiryReminders();

    return { createdCount: createdCount + dmsSync.createdReminders };
  },
};
