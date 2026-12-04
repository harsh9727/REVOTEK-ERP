import { and, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import { getDb } from '../../db/index.js';
import {
  notificationDeliveryLogs,
  notificationJobRuns,
  notificationPreferences,
  notificationReminderLogs,
  notificationRules,
  notificationSchedules,
  notifications,
  users,
} from '../../db/schema/index.js';
import { isSmtpConfigured } from '../../shared/mail/mailer.js';
import { dispatchDomainEvent, retryDeliveryLog } from './notification-dispatcher.service.js';
import { dispatchEmailChannel } from './notification-providers.js';
import { getNotificationSettingsRecord } from './notification-seed.helper.js';
import { renderSafeEmailHtmlFromText } from './notification-template.service.js';
import { notificationsRepository } from './notifications.repository.js';

let workerRunning = false;

export const notificationSchedulerService = {
  async runTick(): Promise<{
    schedulesRun: number;
    retriesProcessed: number;
    escalationsSent: number;
  }> {
    if (workerRunning) {
      return { schedulesRun: 0, retriesProcessed: 0, escalationsSent: 0 };
    }
    workerRunning = true;
    const db = getDb();
    const now = new Date();
    let schedulesRun = 0;
    let retriesProcessed = 0;
    let escalationsSent = 0;

    try {
      // 1. Execute due persistent scheduled / recurring notifications
      const dueSchedules = await db
        .select()
        .from(notificationSchedules)
        .where(and(eq(notificationSchedules.isPaused, false), lte(notificationSchedules.nextRunAt, now)))
        .limit(20);

      for (const sched of dueSchedules) {
        const [jobRun] = await db
          .insert(notificationJobRuns)
          .values({
            scheduleId: sched.id,
            jobType: sched.scheduleType,
            status: 'running',
            startedAt: now,
          })
          .returning({ id: notificationJobRuns.id });

        try {
          const result = await dispatchDomainEvent({
            module: sched.module,
            eventType: sched.eventType,
            priority: sched.priority,
            channels: sched.channels as Array<'in_app' | 'email' | 'whatsapp' | 'sms' | 'browser_push' | 'mobile_push'>,
            title: sched.title,
            message: sched.message,
            actionPath: sched.actionPath,
            relatedEntityType: 'notification_schedule',
            relatedEntityId: sched.id,
            idempotencyKey: `sched:${sched.id}:${sched.nextRunAt.toISOString()}`,
            recipients: {
              roleCodes: sched.recipientRoleCodes,
              specificUserIds: sched.recipientUserIds,
            },
          });

          let nextRun: Date = sched.nextRunAt;
          let shouldPause = false;
          if (sched.scheduleType === 'once') {
            shouldPause = true;
          } else if (sched.scheduleType === 'daily_digest') {
            nextRun = new Date(sched.nextRunAt.getTime() + 86_400_000);
          } else if (sched.scheduleType === 'weekly_summary') {
            nextRun = new Date(sched.nextRunAt.getTime() + 7 * 86_400_000);
          } else {
            const mins = Math.max(5, sched.intervalMinutes ?? 60);
            nextRun = new Date(now.getTime() + mins * 60_000);
          }

          await db
            .update(notificationSchedules)
            .set({
              lastRunAt: now,
              lastStatus: 'completed',
              nextRunAt: nextRun,
              isPaused: shouldPause,
              updatedAt: now,
            })
            .where(eq(notificationSchedules.id, sched.id));

          if (jobRun) {
            await db
              .update(notificationJobRuns)
              .set({
                status: 'completed',
                processedCount: 1,
                createdCount: result.createdNotifications,
                completedAt: new Date(),
              })
              .where(eq(notificationJobRuns.id, jobRun.id));
          }
          schedulesRun += 1;
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : 'Schedule execution failed';
          await db
            .update(notificationSchedules)
            .set({ lastRunAt: now, lastStatus: 'failed', updatedAt: now })
            .where(eq(notificationSchedules.id, sched.id));
          if (jobRun) {
            await db
              .update(notificationJobRuns)
              .set({
                status: 'failed',
                failureCount: 1,
                errorSummary: errMsg,
                completedAt: new Date(),
              })
              .where(eq(notificationJobRuns.id, jobRun.id));
          }
        }
      }

      // 2. Process retryable external channel deliveries with exponential backoff
      const retryRows = await db
        .select({
          id: notificationDeliveryLogs.id,
          attempts: notificationDeliveryLogs.attempts,
          maxAttempts: notificationDeliveryLogs.maxAttempts,
        })
        .from(notificationDeliveryLogs)
        .where(
          and(
            eq(notificationDeliveryLogs.status, 'retrying'),
            eq(notificationDeliveryLogs.isPermanentFailure, false),
            lte(notificationDeliveryLogs.nextRetryAt, now),
          ),
        )
        .limit(25);

      for (const r of retryRows) {
        if (r.attempts >= r.maxAttempts) continue;
        await retryDeliveryLog(r.id).catch(() => null);
        retriesProcessed += 1;
      }

      // 3. Process escalation rules for unacknowledged critical/high alerts
      const escalationRules = await db
        .select()
        .from(notificationRules)
        .where(and(eq(notificationRules.isActive, true), eq(notificationRules.escalationEnabled, true)));

      for (const rule of escalationRules) {
        if (!rule.escalateToRoles || rule.escalateToRoles.length === 0) continue;
        const cutoff = new Date(now.getTime() - rule.escalationAfterMinutes * 60_000);
        const unacked = await db
          .select({
            id: notifications.id,
            title: notifications.title,
            actionPath: notifications.actionPath,
            createdAt: notifications.createdAt,
          })
          .from(notifications)
          .where(
            and(
              eq(notifications.category, rule.module),
              eq(notifications.eventType, rule.eventType),
              eq(notifications.isRead, false),
              eq(notifications.isArchived, false),
              eq(notifications.isDeleted, false),
              lte(notifications.createdAt, cutoff),
            ),
          )
          .limit(10);

        for (const n of unacked) {
          const escKey = `esc:${rule.id}:${n.id}`;
          const [logged] = await db
            .insert(notificationReminderLogs)
            .values({
              reminderKey: escKey.slice(0, 200),
              module: rule.module,
              entityType: 'notification_escalation',
              entityId: n.id,
              triggerDate: now.toISOString().slice(0, 10),
            })
            .onConflictDoNothing()
            .returning({ id: notificationReminderLogs.id });
          if (!logged) continue;

          const res = await dispatchDomainEvent({
            module: rule.module,
            eventType: `${rule.eventType}.escalated`,
            priority: 'critical',
            channels: ['in_app', 'email'],
            title: `[ESCALATION] Unacknowledged: ${n.title}`,
            message: `Alert raised on ${n.createdAt.toISOString().slice(0, 16)} exceeded the ${rule.escalationAfterMinutes}m SLA and was escalated.`,
            actionPath: n.actionPath,
            relatedEntityType: 'notification',
            relatedEntityId: n.id,
            idempotencyKey: escKey,
            recipients: { roleCodes: rule.escalateToRoles },
          });
          escalationsSent += res.createdNotifications;
        }
      }

      // 4. Automated daily sync + daily digest (deduplicated via notificationReminderLogs)
      const todayStr = now.toISOString().slice(0, 10);
      const syncKey = `sys_daily_sync:${todayStr}`;
      const [shouldDailySync] = await db
        .insert(notificationReminderLogs)
        .values({
          reminderKey: syncKey,
          module: 'system',
          entityType: 'daily_sync',
          entityId: todayStr,
          triggerDate: todayStr,
        })
        .onConflictDoNothing()
        .returning({ id: notificationReminderLogs.id });

      if (shouldDailySync) {
        const [runRow] = await db
          .insert(notificationJobRuns)
          .values({ jobType: 'daily_reminder_sync', status: 'running', startedAt: now })
          .returning({ id: notificationJobRuns.id });

        try {
          const syncRes = await notificationsRepository.syncSystemReminders();
          await this.runDailyDigests().catch(() => 0);
          if (runRow) {
            await db
              .update(notificationJobRuns)
              .set({
                status: 'completed',
                processedCount: 1,
                createdCount: syncRes.createdCount,
                completedAt: new Date(),
              })
              .where(eq(notificationJobRuns.id, runRow.id));
          }
        } catch (err) {
          if (runRow) {
            await db
              .update(notificationJobRuns)
              .set({
                status: 'failed',
                failureCount: 1,
                errorSummary: err instanceof Error ? err.message : 'Daily sync error',
                completedAt: new Date(),
              })
              .where(eq(notificationJobRuns.id, runRow.id));
          }
        }
      }

      return { schedulesRun, retriesProcessed, escalationsSent };
    } finally {
      workerRunning = false;
    }
  },

  async runDailyDigests(): Promise<number> {
    if (!isSmtpConfigured()) return 0;
    const settings = await getNotificationSettingsRecord();
    if (!settings.globalEnabled || !settings.emailEnabled) return 0;

    const db = getDb();
    const todayStr = new Date().toISOString().slice(0, 10);
    const digestUsers = await db
      .select({
        userId: users.id,
        fullName: users.fullName,
        email: users.email,
      })
      .from(notificationPreferences)
      .innerJoin(users, eq(notificationPreferences.userId, users.id))
      .where(
        and(
          eq(notificationPreferences.emailDigestEnabled, true),
          eq(users.status, 'active'),
        ),
      );

    let sent = 0;
    for (const u of digestUsers) {
      const digestKey = `daily_digest:${u.userId}:${todayStr}`;
      const [logged] = await db
        .insert(notificationReminderLogs)
        .values({
          reminderKey: digestKey,
          module: 'system',
          entityType: 'daily_digest',
          entityId: u.userId,
          triggerDate: todayStr,
        })
        .onConflictDoNothing()
        .returning({ id: notificationReminderLogs.id });
      if (!logged) continue;

      const unread = await db
        .select({ title: notifications.title, priority: notifications.priority })
        .from(notifications)
        .where(
          and(
            eq(notifications.recipientUserId, u.userId),
            eq(notifications.isRead, false),
            eq(notifications.isArchived, false),
            eq(notifications.isDeleted, false),
          ),
        )
        .orderBy(desc(notifications.createdAt))
        .limit(15);

      if (unread.length === 0) continue;

      const lines = unread.map((n, i) => `${i + 1}. [${n.priority.toUpperCase()}] ${n.title}`).join('\n');
      const subject = `Revotek ERP Daily Digest — ${unread.length} Unread Notifications`;
      const body = `Hello ${u.fullName},\n\nHere is your summary of unread alerts in Revotek ERP:\n\n${lines}\n\nOpen Notification Center to review.`;
      const res = await dispatchEmailChannel({
        toEmail: u.email,
        subject,
        text: body,
        html: renderSafeEmailHtmlFromText(subject, body),
      });
      if (res.ok) sent += 1;
    }

    return sent;
  },

  async runScheduleNow(scheduleId: string) {
    const db = getDb();
    const [sched] = await db
      .select()
      .from(notificationSchedules)
      .where(eq(notificationSchedules.id, scheduleId))
      .limit(1);
    if (!sched) throw new Error('Schedule not found');

    const now = new Date();
    const result = await dispatchDomainEvent({
      module: sched.module,
      eventType: sched.eventType,
      priority: sched.priority,
      channels: sched.channels as Array<'in_app' | 'email' | 'whatsapp' | 'sms' | 'browser_push' | 'mobile_push'>,
      title: sched.title,
      message: sched.message,
      actionPath: sched.actionPath,
      relatedEntityType: 'notification_schedule',
      relatedEntityId: sched.id,
      recipients: {
        roleCodes: sched.recipientRoleCodes,
        specificUserIds: sched.recipientUserIds,
      },
    });

    await db.insert(notificationJobRuns).values({
      scheduleId: sched.id,
      jobType: 'manual_trigger',
      status: 'completed',
      processedCount: 1,
      createdCount: result.createdNotifications,
      startedAt: now,
      completedAt: new Date(),
    });

    await db
      .update(notificationSchedules)
      .set({ lastRunAt: now, lastStatus: 'completed', updatedAt: now })
      .where(eq(notificationSchedules.id, sched.id));

    return result;
  },

  async listJobRuns(limit = 50) {
    const db = getDb();
    const rows = await db
      .select()
      .from(notificationJobRuns)
      .orderBy(desc(notificationJobRuns.startedAt))
      .limit(Math.min(100, Math.max(1, limit)));

    return rows.map((r) => ({
      id: r.id,
      scheduleId: r.scheduleId,
      jobType: r.jobType,
      status: r.status,
      processedCount: r.processedCount,
      createdCount: r.createdCount,
      failureCount: r.failureCount,
      errorSummary: r.errorSummary,
      startedAt: r.startedAt.toISOString(),
      completedAt: r.completedAt ? r.completedAt.toISOString() : null,
    }));
  },

  async cleanupExpiredByRetentionPolicy(): Promise<number> {
    const settings = await getNotificationSettingsRecord();
    const cutoff = new Date(Date.now() - settings.retentionDays * 86_400_000);
    const db = getDb();
    const updated = await db
      .update(notifications)
      .set({ isDeleted: true })
      .where(
        and(
          eq(notifications.isArchived, true),
          eq(notifications.isDeleted, false),
          inArray(notifications.priority, ['low', 'normal']),
          sql`${notifications.createdAt} < ${cutoff}`,
        ),
      )
      .returning({ id: notifications.id });
    return updated.length;
  },
};
