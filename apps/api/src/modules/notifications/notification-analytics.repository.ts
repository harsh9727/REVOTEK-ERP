import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import type {
  NotificationDashboardData,
  NotificationReportDataset,
  NotificationReportQueryInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  auditLogs,
  notificationDeliveryLogs,
  notificationReminderLogs,
  notificationSchedules,
  notifications,
  users,
} from '../../db/schema/index.js';

export const notificationAnalyticsRepository = {
  async getDashboard(): Promise<NotificationDashboardData> {
    const db = getDb();
    const [allNotifs, allLogs, allSchedules] = await Promise.all([
      db
        .select({
          id: notifications.id,
          category: notifications.category,
          priority: notifications.priority,
          isRead: notifications.isRead,
          createdAt: notifications.createdAt,
        })
        .from(notifications)
        .where(eq(notifications.isDeleted, false))
        .orderBy(desc(notifications.createdAt))
        .limit(2000),
      db
        .select({
          channel: notificationDeliveryLogs.channel,
          status: notificationDeliveryLogs.status,
          failureReason: notificationDeliveryLogs.failureReason,
        })
        .from(notificationDeliveryLogs)
        .orderBy(desc(notificationDeliveryLogs.createdAt))
        .limit(2000),
      db.select({ id: notificationSchedules.id, isPaused: notificationSchedules.isPaused }).from(notificationSchedules),
    ]);

    const totalNotifications = allNotifs.length;
    const unreadNotifications = allNotifs.filter((n) => !n.isRead).length;
    const readNotifications = totalNotifications - unreadNotifications;
    const criticalNotifications = allNotifs.filter((n) => n.priority === 'critical').length;

    const pendingDeliveries = allLogs.filter((l) =>
      ['pending', 'queued', 'processing', 'retrying'].includes(l.status),
    ).length;
    const sentDeliveries = allLogs.filter((l) => l.status === 'sent').length;
    const deliveredCount = allLogs.filter((l) => l.status === 'delivered' || l.status === 'read').length;
    const failedDeliveries = allLogs.filter((l) => l.status === 'failed').length;
    const scheduledJobs = allSchedules.filter((s) => !s.isPaused).length;

    const dailyMap = new Map<string, { date: string; total: number; critical: number }>();
    const moduleMap = new Map<string, number>();
    const priorityMap = new Map<string, number>();

    for (const n of allNotifs) {
      const day = n.createdAt.toISOString().slice(0, 10);
      const dayEntry = dailyMap.get(day) ?? { date: day, total: 0, critical: 0 };
      dayEntry.total += 1;
      if (n.priority === 'critical') dayEntry.critical += 1;
      dailyMap.set(day, dayEntry);

      moduleMap.set(n.category, (moduleMap.get(n.category) ?? 0) + 1);
      priorityMap.set(n.priority, (priorityMap.get(n.priority) ?? 0) + 1);
    }

    const channelMap = new Map<string, { channel: string; sent: number; delivered: number; failed: number }>();
    const failReasonMap = new Map<string, number>();

    for (const l of allLogs) {
      const entry = channelMap.get(l.channel) ?? { channel: l.channel, sent: 0, delivered: 0, failed: 0 };
      if (l.status === 'sent') entry.sent += 1;
      else if (l.status === 'delivered' || l.status === 'read') entry.delivered += 1;
      else if (l.status === 'failed' || l.status === 'retrying') entry.failed += 1;
      channelMap.set(l.channel, entry);

      if (l.failureReason && (l.status === 'failed' || l.status === 'retrying')) {
        const key = l.failureReason.slice(0, 60);
        failReasonMap.set(key, (failReasonMap.get(key) ?? 0) + 1);
      }
    }

    return {
      kpis: {
        totalNotifications,
        unreadNotifications,
        readNotifications,
        criticalNotifications,
        pendingDeliveries,
        scheduledJobs,
        sentDeliveries,
        deliveredCount,
        failedDeliveries,
      },
      charts: {
        dailyTrend: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)).slice(-14),
        byModule: Array.from(moduleMap.entries()).map(([module, count]) => ({ module, count })),
        byPriority: Array.from(priorityMap.entries()).map(([priority, count]) => ({ priority, count })),
        byChannel: Array.from(channelMap.values()),
        readVsUnread: [
          { name: 'Read', value: readNotifications },
          { name: 'Unread', value: unreadNotifications },
        ],
        failedAnalysis: Array.from(failReasonMap.entries())
          .map(([reason, count]) => ({ reason, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 8),
      },
    };
  },

  async generateReport(query: NotificationReportQueryInput): Promise<NotificationReportDataset> {
    const db = getDb();
    const notifConds = [eq(notifications.isDeleted, false)];
    if (query.module) notifConds.push(eq(notifications.category, query.module));
    if (query.priority) notifConds.push(eq(notifications.priority, query.priority));
    if (query.fromDate) notifConds.push(gte(notifications.createdAt, new Date(`${query.fromDate}T00:00:00.000Z`)));
    if (query.toDate) notifConds.push(lte(notifications.createdAt, new Date(`${query.toDate}T23:59:59.999Z`)));

    switch (query.reportType) {
      case 'channel_delivery':
      case 'failed_notifications':
      case 'pending_notifications': {
        const logConds = [];
        if (query.channel) logConds.push(eq(notificationDeliveryLogs.channel, query.channel));
        if (query.reportType === 'failed_notifications') {
          logConds.push(inArray(notificationDeliveryLogs.status, ['failed', 'retrying']));
        } else if (query.reportType === 'pending_notifications') {
          logConds.push(inArray(notificationDeliveryLogs.status, ['pending', 'queued', 'processing']));
        }

        const logs = await db
          .select({
            id: notificationDeliveryLogs.id,
            title: notifications.title,
            module: notifications.category,
            channel: notificationDeliveryLogs.channel,
            status: notificationDeliveryLogs.status,
            attempts: notificationDeliveryLogs.attempts,
            targetAddress: notificationDeliveryLogs.targetAddress,
            failureReason: notificationDeliveryLogs.failureReason,
            createdAt: notificationDeliveryLogs.createdAt,
          })
          .from(notificationDeliveryLogs)
          .innerJoin(notifications, eq(notificationDeliveryLogs.notificationId, notifications.id))
          .where(logConds.length > 0 ? and(...logConds) : undefined)
          .orderBy(desc(notificationDeliveryLogs.createdAt))
          .limit(300);

        return {
          reportType: query.reportType,
          title:
            query.reportType === 'failed_notifications'
              ? 'Failed Notification Delivery Report'
              : query.reportType === 'pending_notifications'
                ? 'Pending Notification Delivery Report'
                : 'Channel-wise Delivery Report',
          description: 'Independent channel attempt & provider confirmation audit.',
          columns: [
            { key: 'title', header: 'Notification' },
            { key: 'module', header: 'Module' },
            { key: 'channel', header: 'Channel' },
            { key: 'status', header: 'Status' },
            { key: 'attempts', header: 'Attempts' },
            { key: 'targetAddress', header: 'Target' },
            { key: 'failureReason', header: 'Failure Reason' },
            { key: 'createdAt', header: 'Timestamp' },
          ],
          rows: logs.map((l) => ({
            title: l.title,
            module: l.module,
            channel: l.channel,
            status: l.status,
            attempts: l.attempts,
            targetAddress: l.targetAddress ?? '—',
            failureReason: l.failureReason ?? '—',
            createdAt: l.createdAt.toISOString().slice(0, 19),
          })),
          summary: [{ label: 'Records', value: String(logs.length) }],
        };
      }

      case 'scheduled_notifications': {
        const scheds = await db
          .select()
          .from(notificationSchedules)
          .orderBy(desc(notificationSchedules.updatedAt))
          .limit(200);
        return {
          reportType: query.reportType,
          title: 'Scheduled & Recurring Notifications Report',
          description: 'Configured background schedules and next execution times.',
          columns: [
            { key: 'name', header: 'Schedule Name' },
            { key: 'module', header: 'Module' },
            { key: 'scheduleType', header: 'Type' },
            { key: 'priority', header: 'Priority' },
            { key: 'timezone', header: 'Timezone' },
            { key: 'nextRunAt', header: 'Next Run' },
            { key: 'status', header: 'State' },
          ],
          rows: scheds.map((s) => ({
            name: s.name,
            module: s.module,
            scheduleType: s.scheduleType,
            priority: s.priority,
            timezone: s.timezone,
            nextRunAt: s.nextRunAt.toISOString().slice(0, 19),
            status: s.isPaused ? 'Paused' : s.lastStatus ?? 'Active',
          })),
          summary: [{ label: 'Total Schedules', value: String(scheds.length) }],
        };
      }

      case 'reminder_history': {
        const logs = await db
          .select()
          .from(notificationReminderLogs)
          .orderBy(desc(notificationReminderLogs.createdAt))
          .limit(300);
        return {
          reportType: query.reportType,
          title: 'Automated Reminder History',
          description: 'Deduplicated automated reminder trigger log.',
          columns: [
            { key: 'triggerDate', header: 'Trigger Date' },
            { key: 'module', header: 'Module' },
            { key: 'entityType', header: 'Entity Type' },
            { key: 'reminderKey', header: 'Deduplication Key' },
          ],
          rows: logs.map((l) => ({
            triggerDate: l.triggerDate,
            module: l.module,
            entityType: l.entityType,
            reminderKey: l.reminderKey,
          })),
          summary: [{ label: 'Triggers Logged', value: String(logs.length) }],
        };
      }

      case 'activity_log': {
        const logs = await db
          .select({
            id: auditLogs.id,
            action: auditLogs.action,
            entityType: auditLogs.entityType,
            entityId: auditLogs.entityId,
            actorName: users.fullName,
            createdAt: auditLogs.createdAt,
          })
          .from(auditLogs)
          .leftJoin(users, eq(auditLogs.actorUserId, users.id))
          .where(inArray(auditLogs.entityType, ['notifications', 'notification_preferences', 'notification_templates', 'notification_rules', 'notification_settings', 'notification_schedules', 'notification_user_devices']))
          .orderBy(desc(auditLogs.createdAt))
          .limit(200);
        return {
          reportType: query.reportType,
          title: 'Notification Activity & Audit Log',
          description: 'RBAC, template, rule, schedule, and preference audit actions.',
          columns: [
            { key: 'action', header: 'Action' },
            { key: 'entityType', header: 'Entity' },
            { key: 'actorName', header: 'Actor' },
            { key: 'createdAt', header: 'Timestamp' },
          ],
          rows: logs.map((l) => ({
            action: l.action,
            entityType: l.entityType,
            actorName: l.actorName ?? 'System',
            createdAt: l.createdAt.toISOString().slice(0, 19),
          })),
          summary: [{ label: 'Audit Entries', value: String(logs.length) }],
        };
      }

      default: {
        const rows = await db
          .select({
            id: notifications.id,
            title: notifications.title,
            category: notifications.category,
            priority: notifications.priority,
            isRead: notifications.isRead,
            recipientName: users.fullName,
            createdAt: notifications.createdAt,
          })
          .from(notifications)
          .leftJoin(users, eq(notifications.recipientUserId, users.id))
          .where(and(...notifConds))
          .orderBy(desc(notifications.createdAt))
          .limit(500);

        if (query.reportType === 'daily_notifications' || query.reportType === 'monthly_notifications') {
          const isMonthly = query.reportType === 'monthly_notifications';
          const buckets = new Map<string, { period: string; total: number; unread: number; critical: number }>();
          for (const r of rows) {
            const p = r.createdAt.toISOString().slice(0, isMonthly ? 7 : 10);
            const cur = buckets.get(p) ?? { period: p, total: 0, unread: 0, critical: 0 };
            cur.total += 1;
            if (!r.isRead) cur.unread += 1;
            if (r.priority === 'critical') cur.critical += 1;
            buckets.set(p, cur);
          }
          const summaryRows = Array.from(buckets.values()).sort((a, b) => a.period.localeCompare(b.period));
          return {
            reportType: query.reportType,
            title: isMonthly ? 'Monthly Notification Report' : 'Daily Notification Report',
            description: 'Notification volume, unread count, and critical alert trend.',
            columns: [
              { key: 'period', header: isMonthly ? 'Month' : 'Date' },
              { key: 'total', header: 'Total Alerts' },
              { key: 'unread', header: 'Unread' },
              { key: 'critical', header: 'Critical' },
            ],
            rows: summaryRows,
            summary: [{ label: 'Total Notifications', value: String(rows.length) }],
          };
        }

        if (
          query.reportType === 'module_wise' ||
          query.reportType === 'priority_wise' ||
          query.reportType === 'read_vs_unread' ||
          query.reportType === 'employee_wise'
        ) {
          const buckets = new Map<string, { label: string; total: number; unread: number; read: number }>();
          for (const r of rows) {
            const key =
              query.reportType === 'module_wise'
                ? r.category
                : query.reportType === 'priority_wise'
                  ? r.priority
                  : query.reportType === 'read_vs_unread'
                    ? r.isRead
                      ? 'Read'
                      : 'Unread'
                    : r.recipientName ?? 'System Broadcast';
            const cur = buckets.get(key) ?? { label: key, total: 0, unread: 0, read: 0 };
            cur.total += 1;
            if (r.isRead) cur.read += 1;
            else cur.unread += 1;
            buckets.set(key, cur);
          }
          const grpRows = Array.from(buckets.values());
          return {
            reportType: query.reportType,
            title: `${query.reportType.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} Report`,
            description: 'Grouped breakdown of ERP notifications.',
            columns: [
              { key: 'label', header: 'Group' },
              { key: 'total', header: 'Total' },
              { key: 'read', header: 'Read' },
              { key: 'unread', header: 'Unread' },
            ],
            rows: grpRows,
            summary: [{ label: 'Groups', value: String(grpRows.length) }],
          };
        }

        return {
          reportType: query.reportType,
          title: 'Notification Report',
          description: 'Detailed notification activity listing.',
          columns: [
            { key: 'title', header: 'Title' },
            { key: 'category', header: 'Module' },
            { key: 'priority', header: 'Priority' },
            { key: 'recipientName', header: 'Recipient' },
          ],
          rows: rows.map((r) => ({
            title: r.title,
            category: r.category,
            priority: r.priority,
            recipientName: r.recipientName ?? 'Broadcast',
          })),
          summary: [{ label: 'Total', value: String(rows.length) }],
        };
      }
    }
  },
};
