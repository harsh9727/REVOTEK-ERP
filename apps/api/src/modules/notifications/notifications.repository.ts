import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import type {
  NotificationFeedResponse,
  NotificationPreferenceItem,
  UpdateNotificationPreferencesInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  commercialDocuments,
  items,
  notificationPreferences,
  notifications,
  stockBalances,
  tasks,
} from '../../db/schema/index.js';

export const notificationsRepository = {
  async listFeed(userId: string, unreadOnly = false): Promise<NotificationFeedResponse> {
    const db = getDb();
    const scope = or(
      isNull(notifications.recipientUserId),
      eq(notifications.recipientUserId, userId),
    );
    const conds = unreadOnly ? and(scope, eq(notifications.isRead, false)) : scope;

    const rows = await db
      .select()
      .from(notifications)
      .where(conds)
      .orderBy(desc(notifications.createdAt))
      .limit(100);

    const [unreadRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(scope, eq(notifications.isRead, false)));

    return {
      items: rows.map((r) => ({
        id: r.id,
        category: r.category,
        severity: r.severity,
        title: r.title,
        message: r.message,
        actionPath: r.actionPath,
        isRead: r.isRead,
        readAt: r.readAt ? r.readAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      })),
      unreadCount: unreadRow?.count ?? 0,
    };
  },

  async markRead(id: string, userId: string) {
    const db = getDb();
    const [updated] = await db
      .update(notifications)
      .set({ isRead: true, readAt: new Date() })
      .where(
        and(
          eq(notifications.id, id),
          or(isNull(notifications.recipientUserId), eq(notifications.recipientUserId, userId)),
        ),
      )
      .returning();
    return updated ?? null;
  },

  async markAllRead(userId: string) {
    const db = getDb();
    await db
      .update(notifications)
      .set({ isRead: true, readAt: new Date() })
      .where(
        and(
          eq(notifications.isRead, false),
          or(isNull(notifications.recipientUserId), eq(notifications.recipientUserId, userId)),
        ),
      );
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
          overdueTaskAlerts: pref.overdueTaskAlerts,
          lowStockAlerts: pref.lowStockAlerts,
          paymentDueAlerts: pref.paymentDueAlerts,
          emailDigestEnabled: pref.emailDigestEnabled,
        }
      : {
          amcExpiryAlerts: true,
          overdueTaskAlerts: true,
          lowStockAlerts: true,
          paymentDueAlerts: true,
          emailDigestEnabled: false,
        };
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

    if (existing) {
      await db
        .update(notificationPreferences)
        .set({ ...input, updatedAt: new Date() })
        .where(eq(notificationPreferences.id, existing.id));
    } else {
      await db.insert(notificationPreferences).values({ userId, ...input });
    }
    return input;
  },

  async syncSystemReminders(): Promise<{ createdCount: number }> {
    const db = getDb();
    const todayStr = new Date().toISOString().slice(0, 10);
    const in30Days = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

    const existingUnread = await db
      .select({ title: notifications.title })
      .from(notifications)
      .where(eq(notifications.isRead, false));
    const existingTitles = new Set(existingUnread.map((e) => e.title));

    const toInsert: Array<{
      category: 'amc' | 'task' | 'inventory' | 'finance';
      severity: 'info' | 'warning' | 'critical';
      title: string;
      message: string;
      actionPath: string;
    }> = [];

    const expiringAmcs = await db
      .select({ contractNumber: amcContracts.contractNumber, endDate: amcContracts.endDate })
      .from(amcContracts)
      .where(
        and(
          isNull(amcContracts.deletedAt),
          eq(amcContracts.status, 'active'),
          sql`${amcContracts.endDate} >= ${todayStr}`,
          sql`${amcContracts.endDate} <= ${in30Days}`,
        ),
      )
      .limit(10);

    for (const amc of expiringAmcs) {
      const title = `AMC Renewal Due: ${amc.contractNumber}`;
      if (!existingTitles.has(title)) {
        toInsert.push({
          category: 'amc',
          severity: 'warning',
          title,
          message: `Contract ${amc.contractNumber} expires on ${amc.endDate}. Schedule renewal follow-up.`,
          actionPath: '/amc/expiring',
        });
      }
    }

    const overdueTasks = await db
      .select({ taskNumber: tasks.taskNumber, title: tasks.title, dueDate: tasks.dueDate })
      .from(tasks)
      .where(
        and(
          isNull(tasks.deletedAt),
          sql`${tasks.status} NOT IN ('completed', 'cancelled')`,
          sql`${tasks.dueDate} < ${todayStr}`,
        ),
      )
      .limit(10);

    for (const task of overdueTasks) {
      const title = `Overdue Task: ${task.taskNumber}`;
      if (!existingTitles.has(title)) {
        toInsert.push({
          category: 'task',
          severity: 'critical',
          title,
          message: `${task.title} was due on ${task.dueDate}.`,
          actionPath: '/tasks/overdue',
        });
      }
    }

    const openInvoices = await db
      .select({
        documentNumber: commercialDocuments.documentNumber,
        dueDate: commercialDocuments.dueDate,
      })
      .from(commercialDocuments)
      .where(
        and(
          isNull(commercialDocuments.deletedAt),
          eq(commercialDocuments.documentType, 'invoice'),
          sql`${commercialDocuments.status} IN ('issued', 'partially_paid')`,
          sql`${commercialDocuments.dueDate} < ${todayStr}`,
        ),
      )
      .limit(10);

    for (const inv of openInvoices) {
      const title = `Overdue Invoice: ${inv.documentNumber}`;
      if (!existingTitles.has(title)) {
        toInsert.push({
          category: 'finance',
          severity: 'warning',
          title,
          message: `Customer invoice ${inv.documentNumber} passed due date ${inv.dueDate}.`,
          actionPath: '/finance/outstanding',
        });
      }
    }

    const activeItems = await db
      .select({ id: items.id, sku: items.sku, name: items.name, reorderLevel: items.reorderLevel })
      .from(items)
      .where(and(isNull(items.deletedAt), eq(items.isActive, true)));
    const balRows = await db
      .select({
        itemId: stockBalances.itemId,
        qty: sql<string>`COALESCE(SUM(${stockBalances.quantityOnHand}), 0)::text`,
      })
      .from(stockBalances)
      .groupBy(stockBalances.itemId);
    const balMap = new Map(balRows.map((b) => [b.itemId, Number(b.qty)]));

    for (const item of activeItems.slice(0, 20)) {
      const qty = balMap.get(item.id) ?? 0;
      if (qty <= Number(item.reorderLevel)) {
        const title = `Low Stock Alert: ${item.sku}`;
        if (!existingTitles.has(title)) {
          toInsert.push({
            category: 'inventory',
            severity: 'critical',
            title,
            message: `${item.name} is at ${qty} units (reorder threshold: ${item.reorderLevel}).`,
            actionPath: '/inventory/low-stock',
          });
        }
      }
    }

    if (toInsert.length > 0) {
      await db.insert(notifications).values(toInsert);
    }

    return { createdCount: toInsert.length };
  },
};
