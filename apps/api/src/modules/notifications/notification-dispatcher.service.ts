import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  priorityToSeverity,
  type NotificationCategory,
  type NotificationChannel,
  type NotificationPriority,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  notificationDeliveryLogs,
  notificationRecipients,
  notificationRules,
  notificationTemplates,
  notificationUserDevices,
  notifications,
  users,
} from '../../db/schema/index.js';
import {
  dispatchEmailChannel,
  dispatchPushRelayChannel,
  dispatchSmsChannel,
  dispatchWhatsAppChannel,
  type ChannelDispatchOutcome,
} from './notification-providers.js';
import {
  resolveDynamicRecipients,
  type RecipientResolutionContext,
} from './notification-recipient.resolver.js';
import { getNotificationSettingsRecord } from './notification-seed.helper.js';
import { notificationStreamHub } from './notification-stream.hub.js';
import {
  renderSafeEmailHtmlFromText,
  renderSafeTemplateText,
} from './notification-template.service.js';

export interface DispatchDomainEventInput {
  module: NotificationCategory;
  eventType: string;
  priority?: NotificationPriority;
  channels?: NotificationChannel[];
  title: string;
  message: string;
  actionPath?: string | null;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  requiredPermission?: string | null;
  idempotencyKey?: string | null;
  variables?: Record<string, string | number | boolean | null | undefined>;
  metadata?: Record<string, unknown> | null;
  createdByUserId?: string | null;
  recipients?: RecipientResolutionContext;
}

export async function dispatchDomainEvent(input: DispatchDomainEventInput): Promise<{
  createdNotifications: number;
  deliveryLogIds: string[];
}> {
  const db = getDb();
  const settings = await getNotificationSettingsRecord();

  if (!settings.globalEnabled) {
    return { createdNotifications: 0, deliveryLogIds: [] };
  }
  if (settings.enabledModules && settings.enabledModules[input.module] === false) {
    return { createdNotifications: 0, deliveryLogIds: [] };
  }

  // Load matching rule if configured
  const [rule] = await db
    .select()
    .from(notificationRules)
    .where(
      and(
        eq(notificationRules.module, input.module),
        eq(notificationRules.eventType, input.eventType),
        eq(notificationRules.isActive, true),
      ),
    )
    .limit(1);

  const effectivePriority: NotificationPriority =
    input.priority ?? rule?.defaultPriority ?? settings.defaultPriority ?? 'normal';
  const severity = priorityToSeverity(effectivePriority);

  const requestedChannels = (
    input.channels ??
    (rule?.channels as NotificationChannel[] | undefined) ??
    ['in_app']
  ).filter((ch) => {
    if (ch === 'in_app') return settings.inAppEnabled;
    if (ch === 'email') return settings.emailEnabled;
    if (ch === 'whatsapp') return settings.whatsappEnabled;
    if (ch === 'sms') return settings.smsEnabled;
    if (ch === 'browser_push') return settings.browserPushEnabled;
    if (ch === 'mobile_push') return settings.mobilePushEnabled;
    return false;
  });

  if (requestedChannels.length === 0) {
    return { createdNotifications: 0, deliveryLogIds: [] };
  }

  const mergedContext: RecipientResolutionContext = {
    recipientTypes: [
      ...(input.recipients?.recipientTypes ?? []),
      ...((rule?.recipientTypes as RecipientResolutionContext['recipientTypes']) ?? []),
    ],
    roleCodes: [...(input.recipients?.roleCodes ?? []), ...(rule?.roleCodes ?? [])],
    departmentIds: [...(input.recipients?.departmentIds ?? []), ...(rule?.departmentIds ?? [])],
    specificUserIds: [...(input.recipients?.specificUserIds ?? []), ...(rule?.specificUserIds ?? [])],
    specificEmployeeIds: input.recipients?.specificEmployeeIds,
    assignedEmployeeIds: input.recipients?.assignedEmployeeIds,
    excludeUserIds: input.recipients?.excludeUserIds,
  };

  const resolvedTargets = await resolveDynamicRecipients({
    context: mergedContext,
    module: input.module,
    eventType: input.eventType,
    priority: effectivePriority,
    requestedChannels,
    enforceCriticalBypass: settings.enforceCriticalSecurityAlerts,
  });

  if (resolvedTargets.length === 0) {
    return { createdNotifications: 0, deliveryLogIds: [] };
  }

  // Load matching active templates for rendering
  const matchingTemplates = await db
    .select()
    .from(notificationTemplates)
    .where(
      and(
        eq(notificationTemplates.module, input.module),
        eq(notificationTemplates.eventType, input.eventType),
        eq(notificationTemplates.isActive, true),
      ),
    );

  const tplByChannel = new Map(
    matchingTemplates.filter((t) => t.language === 'en').map((t) => [t.channel, t]),
  );

  const deliveryLogIds: string[] = [];
  let createdNotifications = 0;

  for (const target of resolvedTargets) {
    const vars = {
      employee_name: target.fullName,
      priority: effectivePriority.toUpperCase(),
      action_url: input.actionPath ?? '/notifications',
      ...(input.variables ?? {}),
    };

    const inAppTpl = tplByChannel.get('in_app');
    const renderedTitle = (
      inAppTpl ? renderSafeTemplateText(inAppTpl.subject || input.title, vars) : input.title
    ).slice(0, 180);
    const renderedMsg = inAppTpl ? renderSafeTemplateText(inAppTpl.body, vars) : input.message;

    const notifIdemKey = input.idempotencyKey
      ? `${input.idempotencyKey}:${target.userId}`.slice(0, 200)
      : null;

    const [created] = notifIdemKey
      ? await db
          .insert(notifications)
          .values({
            recipientUserId: target.userId,
            category: input.module,
            module: input.module,
            eventType: input.eventType,
            severity,
            priority: effectivePriority,
            title: renderedTitle,
            message: renderedMsg,
            actionPath: input.actionPath ? input.actionPath.slice(0, 180) : null,
            relatedEntityType: input.relatedEntityType ?? null,
            relatedEntityId: input.relatedEntityId ?? null,
            requiredPermission: input.requiredPermission ?? null,
            idempotencyKey: notifIdemKey,
            metadataJson: input.metadata ?? null,
            createdByUserId: input.createdByUserId ?? null,
          })
          .onConflictDoNothing()
          .returning({ id: notifications.id, createdAt: notifications.createdAt })
      : await db
          .insert(notifications)
          .values({
            recipientUserId: target.userId,
            category: input.module,
            module: input.module,
            eventType: input.eventType,
            severity,
            priority: effectivePriority,
            title: renderedTitle,
            message: renderedMsg,
            actionPath: input.actionPath ? input.actionPath.slice(0, 180) : null,
            relatedEntityType: input.relatedEntityType ?? null,
            relatedEntityId: input.relatedEntityId ?? null,
            requiredPermission: input.requiredPermission ?? null,
            metadataJson: input.metadata ?? null,
            createdByUserId: input.createdByUserId ?? null,
          })
          .returning({ id: notifications.id, createdAt: notifications.createdAt });

    if (!created) continue;
    createdNotifications += 1;

    await db
      .insert(notificationRecipients)
      .values({
        notificationId: created.id,
        userId: target.userId,
      })
      .onConflictDoNothing();

    // Real-time SSE push (respects quiet hours for toast/external popup suppression)
    if (target.allowedChannels.has('in_app')) {
      notificationStreamHub.pushNotificationToUsers([target.userId], {
        id: created.id,
        category: input.module,
        module: input.module,
        priority: effectivePriority,
        severity,
        title: renderedTitle,
        message: renderedMsg,
        actionPath: input.actionPath ?? null,
        createdAt: created.createdAt.toISOString(),
      });

      const [inAppLog] = await db
        .insert(notificationDeliveryLogs)
        .values({
          notificationId: created.id,
          recipientUserId: target.userId,
          targetAddress: target.userId,
          channel: 'in_app',
          status: 'delivered',
          providerName: 'revotek_sse_in_app',
          attempts: 1,
          maxAttempts: 1,
          lastAttemptAt: new Date(),
          deliveredAt: new Date(),
          idempotencyKey: notifIdemKey ? `${notifIdemKey}:in_app`.slice(0, 200) : null,
        })
        .onConflictDoNothing()
        .returning({ id: notificationDeliveryLogs.id });
      if (inAppLog) deliveryLogIds.push(inAppLog.id);
    }

    // Dispatch external channels independently & skip non-critical during quiet hours/DND
    const externalChannels = Array.from(target.allowedChannels).filter((c) => c !== 'in_app');
    for (const ch of externalChannels) {
      if (target.isInQuietHours) {
        await db
          .insert(notificationDeliveryLogs)
          .values({
            notificationId: created.id,
            recipientUserId: target.userId,
            targetAddress: ch === 'email' ? target.email : target.phone ?? target.userId,
            channel: ch,
            status: 'cancelled',
            providerName: ch,
            attempts: 0,
            maxAttempts: settings.retryMaxAttempts,
            failureReason: 'Suppressed by user quiet hours / Do Not Disturb schedule.',
            isPermanentFailure: true,
          })
          .onConflictDoNothing();
        continue;
      }

      const tpl = tplByChannel.get(ch);
      const subj = tpl ? renderSafeTemplateText(tpl.subject || renderedTitle, vars) : renderedTitle;
      const bodyText = tpl ? renderSafeTemplateText(tpl.body, vars) : renderedMsg;

      const logIdem = notifIdemKey ? `${notifIdemKey}:${ch}`.slice(0, 200) : null;
      const targetAddress =
        ch === 'email' ? target.email : ch === 'whatsapp' || ch === 'sms' ? target.phone : target.userId;

      const [logRow] = await db
        .insert(notificationDeliveryLogs)
        .values({
          notificationId: created.id,
          recipientUserId: target.userId,
          targetAddress: targetAddress ?? null,
          channel: ch,
          status: 'processing',
          providerName: ch,
          attempts: 0,
          maxAttempts: settings.retryMaxAttempts,
          idempotencyKey: logIdem,
        })
        .onConflictDoNothing()
        .returning({ id: notificationDeliveryLogs.id });

      if (!logRow) continue;
      deliveryLogIds.push(logRow.id);

      let outcome: ChannelDispatchOutcome;
      if (ch === 'email') {
        outcome = await dispatchEmailChannel({
          toEmail: target.email,
          subject: subj,
          text: bodyText,
          html: renderSafeEmailHtmlFromText(subj, bodyText),
        });
      } else if (ch === 'whatsapp') {
        outcome = await dispatchWhatsAppChannel({
          toPhone: target.phone,
          messageBody: `${subj}\n\n${bodyText}`,
          templateName: tpl?.templateKey,
        });
      } else if (ch === 'sms') {
        outcome = await dispatchSmsChannel({
          toPhone: target.phone,
          messageBody: `${subj}: ${bodyText}`,
        });
      } else {
        const devices = await db
          .select()
          .from(notificationUserDevices)
          .where(
            and(
              eq(notificationUserDevices.userId, target.userId),
              ch === 'browser_push'
                ? eq(notificationUserDevices.platform, 'web_push')
                : inArray(notificationUserDevices.platform, ['android', 'ios']),
              eq(notificationUserDevices.isActive, true),
            ),
          );
        outcome = await dispatchPushRelayChannel({
          platform: ch === 'browser_push' ? 'browser_push' : 'mobile_push',
          devices: devices.map((d) => ({
            platform: d.platform,
            deviceId: d.deviceId,
            endpoint: d.endpoint,
            pushToken: d.pushToken,
            p256dh: d.p256dh,
            authKey: d.authKey,
          })),
          title: subj,
          body: bodyText,
          actionPath: input.actionPath ?? '/notifications',
          data: {
            module: input.module,
            eventType: input.eventType,
            relatedEntityType: input.relatedEntityType ?? null,
            relatedEntityId: input.relatedEntityId ?? null,
            actionPath: input.actionPath ?? '/notifications',
          },
        });
      }

      const now = new Date();
      const canRetry = !outcome.ok && !outcome.isPermanentFailure && settings.retryMaxAttempts > 1;
      const nextRetryAt = canRetry
        ? new Date(now.getTime() + settings.retryBackoffMinutes * 60_000)
        : null;

      await db
        .update(notificationDeliveryLogs)
        .set({
          status: outcome.ok
            ? outcome.status
            : canRetry
              ? 'retrying'
              : outcome.status === 'cancelled'
                ? 'cancelled'
                : 'failed',
          providerName: outcome.providerName,
          providerMessageId: outcome.providerMessageId ?? null,
          providerResponse: outcome.providerResponse ?? null,
          attempts: 1,
          lastAttemptAt: now,
          nextRetryAt,
          deliveredAt: outcome.status === 'delivered' ? now : null,
          failureReason: outcome.failureReason ?? null,
          isPermanentFailure: outcome.isPermanentFailure,
        })
        .where(eq(notificationDeliveryLogs.id, logRow.id));
    }
  }

  return { createdNotifications, deliveryLogIds };
}

export async function retryDeliveryLog(logId: string): Promise<{
  status: string;
  attempts: number;
  failureReason: string | null;
}> {
  const db = getDb();
  const [logRow] = await db
    .select()
    .from(notificationDeliveryLogs)
    .where(eq(notificationDeliveryLogs.id, logId))
    .limit(1);
  if (!logRow) {
    throw new Error('Delivery log not found');
  }

  const [notif] = await db
    .select()
    .from(notifications)
    .where(eq(notifications.id, logRow.notificationId))
    .limit(1);
  if (!notif) {
    throw new Error('Parent notification not found');
  }

  const recipient = logRow.recipientUserId
    ? (
        await db
          .select({ email: users.email, phone: users.phone })
          .from(users)
          .where(eq(users.id, logRow.recipientUserId))
          .limit(1)
      )[0]
    : undefined;

  const settings = await getNotificationSettingsRecord();
  const attemptNo = logRow.attempts + 1;
  let outcome: ChannelDispatchOutcome;

  if (logRow.channel === 'email') {
    outcome = await dispatchEmailChannel({
      toEmail: logRow.targetAddress ?? recipient?.email,
      subject: notif.title,
      text: notif.message,
      html: renderSafeEmailHtmlFromText(notif.title, notif.message),
    });
  } else if (logRow.channel === 'whatsapp') {
    outcome = await dispatchWhatsAppChannel({
      toPhone: logRow.targetAddress ?? recipient?.phone,
      messageBody: `${notif.title}\n\n${notif.message}`,
    });
  } else if (logRow.channel === 'sms') {
    outcome = await dispatchSmsChannel({
      toPhone: logRow.targetAddress ?? recipient?.phone,
      messageBody: `${notif.title}: ${notif.message}`,
    });
  } else {
    outcome = {
      ok: true,
      status: 'delivered',
      providerName: 'revotek_sse_in_app',
      isPermanentFailure: false,
    };
  }

  const now = new Date();
  const exhaustRetries = attemptNo >= logRow.maxAttempts || outcome.isPermanentFailure;
  const finalStatus = outcome.ok
    ? outcome.status
    : exhaustRetries
      ? 'failed'
      : 'retrying';

  const backoffMinutes = settings.retryBackoffMinutes * Math.pow(2, Math.max(0, attemptNo - 1));
  const nextRetryAt =
    finalStatus === 'retrying' ? new Date(now.getTime() + backoffMinutes * 60_000) : null;

  await db
    .update(notificationDeliveryLogs)
    .set({
      status: finalStatus,
      providerName: outcome.providerName,
      providerMessageId: outcome.providerMessageId ?? logRow.providerMessageId,
      providerResponse: outcome.providerResponse ?? null,
      attempts: attemptNo,
      lastAttemptAt: now,
      nextRetryAt,
      deliveredAt: outcome.status === 'delivered' ? now : logRow.deliveredAt,
      failureReason: outcome.failureReason ?? null,
      isPermanentFailure: outcome.isPermanentFailure,
    })
    .where(eq(notificationDeliveryLogs.id, logId));

  return {
    status: finalStatus,
    attempts: attemptNo,
    failureReason: outcome.failureReason ?? null,
  };
}

export async function processProviderWebhook(params: {
  providerMessageId: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  failureReason?: string;
  rawPayload?: Record<string, unknown>;
}): Promise<{ updated: number }> {
  const db = getDb();
  const now = new Date();
  const updated = await db
    .update(notificationDeliveryLogs)
    .set({
      status: params.status,
      deliveredAt: params.status === 'delivered' || params.status === 'read' ? now : undefined,
      readAt: params.status === 'read' ? now : undefined,
      failureReason: params.status === 'failed' ? params.failureReason ?? 'Provider callback failure' : undefined,
      providerResponse: params.rawPayload ?? undefined,
    })
    .where(eq(notificationDeliveryLogs.providerMessageId, params.providerMessageId))
    .returning({ id: notificationDeliveryLogs.id });

  return { updated: updated.length };
}

export async function listDeliveryLogs(params: {
  page: number;
  pageSize: number;
  channel?: string;
  status?: string;
  failedOnly?: boolean;
  search?: string;
}) {
  const db = getDb();
  const conds = [];
  if (params.channel) conds.push(eq(notificationDeliveryLogs.channel, params.channel as NotificationChannel));
  if (params.status) {
    conds.push(
      eq(
        notificationDeliveryLogs.status,
        params.status as typeof notificationDeliveryLogs.$inferSelect.status,
      ),
    );
  }
  if (params.failedOnly) {
    conds.push(inArray(notificationDeliveryLogs.status, ['failed', 'retrying']));
  }
  if (params.search?.trim()) {
    const q = `%${params.search.trim()}%`;
    conds.push(
      sql`(${notifications.title} ILIKE ${q} OR COALESCE(${notificationDeliveryLogs.targetAddress}, '') ILIKE ${q} OR COALESCE(${notificationDeliveryLogs.failureReason}, '') ILIKE ${q})`,
    );
  }

  const rows = await db
    .select({
      log: notificationDeliveryLogs,
      notifTitle: notifications.title,
      notifModule: notifications.category,
      notifPriority: notifications.priority,
      userFullName: users.fullName,
    })
    .from(notificationDeliveryLogs)
    .innerJoin(notifications, eq(notificationDeliveryLogs.notificationId, notifications.id))
    .leftJoin(users, eq(notificationDeliveryLogs.recipientUserId, users.id))
    .where(conds.length > 0 ? and(...conds) : undefined)
    .orderBy(desc(notificationDeliveryLogs.createdAt))
    .limit(500);

  const totalItems = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / params.pageSize));
  const offset = (params.page - 1) * params.pageSize;
  const paged = rows.slice(offset, offset + params.pageSize).map((r) => ({
    id: r.log.id,
    notificationId: r.log.notificationId,
    notificationTitle: r.notifTitle,
    module: r.notifModule,
    priority: r.notifPriority,
    recipientUserId: r.log.recipientUserId,
    recipientName: r.userFullName,
    targetAddress: r.log.targetAddress,
    channel: r.log.channel,
    status: r.log.status,
    providerName: r.log.providerName,
    providerMessageId: r.log.providerMessageId,
    attempts: r.log.attempts,
    maxAttempts: r.log.maxAttempts,
    lastAttemptAt: r.log.lastAttemptAt ? r.log.lastAttemptAt.toISOString() : null,
    nextRetryAt: r.log.nextRetryAt ? r.log.nextRetryAt.toISOString() : null,
    deliveredAt: r.log.deliveredAt ? r.log.deliveredAt.toISOString() : null,
    readAt: r.log.readAt ? r.log.readAt.toISOString() : null,
    failureReason: r.log.failureReason,
    isPermanentFailure: r.log.isPermanentFailure,
    createdAt: r.log.createdAt.toISOString(),
  }));

  return {
    items: paged,
    totalItems,
    pagination: { page: params.page, pageSize: params.pageSize, totalItems, totalPages },
  };
}
