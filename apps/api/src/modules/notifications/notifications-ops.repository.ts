import { and, desc, eq } from 'drizzle-orm';
import type {
  NotificationRuleItem,
  NotificationScheduleItem,
  NotificationSettingsItem,
  NotificationTemplateItem,
  NotificationUserDeviceItem,
  RegisterNotificationDeviceInput,
  UpdateNotificationSettingsInput,
  UpsertNotificationRuleInput,
  UpsertNotificationScheduleInput,
  UpsertNotificationTemplateInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  notificationRules,
  notificationSchedules,
  notificationSettings,
  notificationTemplates,
  notificationUserDevices,
} from '../../db/schema/index.js';
import { getProviderReadiness } from './notification-providers.js';
import { ensureNotificationDefaultsSeeded, getNotificationSettingsRecord } from './notification-seed.helper.js';
import { extractTemplateVariables } from './notification-template.service.js';

function maskEndpoint(endpoint: string | null): string | null {
  if (!endpoint) return null;
  if (endpoint.length <= 24) return `${endpoint.slice(0, 8)}***`;
  return `${endpoint.slice(0, 18)}...${endpoint.slice(-10)}`;
}

export const notificationsOpsRepository = {
  async getSettings(): Promise<NotificationSettingsItem> {
    return getNotificationSettingsRecord();
  },

  async updateSettings(
    input: UpdateNotificationSettingsInput,
    actorUserId: string,
  ): Promise<NotificationSettingsItem> {
    await ensureNotificationDefaultsSeeded();
    const db = getDb();
    await db
      .update(notificationSettings)
      .set({
        ...input,
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(notificationSettings.configKey, 'default'));
    return {
      ...input,
      providers: getProviderReadiness(),
    };
  },

  async listTemplates(): Promise<NotificationTemplateItem[]> {
    await ensureNotificationDefaultsSeeded();
    const db = getDb();
    const rows = await db
      .select()
      .from(notificationTemplates)
      .orderBy(desc(notificationTemplates.updatedAt));
    return rows.map((r) => ({
      id: r.id,
      templateKey: r.templateKey,
      name: r.name,
      module: r.module,
      eventType: r.eventType,
      channel: r.channel,
      language: r.language,
      subject: r.subject,
      body: r.body,
      variables: r.variables,
      isActive: r.isActive,
      isSystemDefault: r.isSystemDefault,
      updatedAt: r.updatedAt.toISOString(),
    }));
  },

  async upsertTemplate(
    input: UpsertNotificationTemplateInput,
    actorUserId: string,
  ): Promise<NotificationTemplateItem> {
    await ensureNotificationDefaultsSeeded();
    const db = getDb();
    const detectedVars = Array.from(
      new Set([
        ...input.variables,
        ...extractTemplateVariables(input.subject),
        ...extractTemplateVariables(input.body),
      ]),
    );

    if (input.id) {
      const [updated] = await db
        .update(notificationTemplates)
        .set({
          templateKey: input.templateKey,
          name: input.name,
          module: input.module,
          eventType: input.eventType,
          channel: input.channel,
          language: input.language,
          subject: input.subject,
          body: input.body,
          variables: detectedVars,
          isActive: input.isActive,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(notificationTemplates.id, input.id))
        .returning();
      if (updated) {
        return {
          ...updated,
          updatedAt: updated.updatedAt.toISOString(),
        };
      }
    }

    const [created] = await db
      .insert(notificationTemplates)
      .values({
        templateKey: input.templateKey,
        name: input.name,
        module: input.module,
        eventType: input.eventType,
        channel: input.channel,
        language: input.language,
        subject: input.subject,
        body: input.body,
        variables: detectedVars,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    return {
      ...created!,
      updatedAt: created!.updatedAt.toISOString(),
    };
  },

  async listRules(): Promise<NotificationRuleItem[]> {
    await ensureNotificationDefaultsSeeded();
    const db = getDb();
    const rows = await db
      .select()
      .from(notificationRules)
      .orderBy(desc(notificationRules.updatedAt));
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      module: r.module,
      eventType: r.eventType,
      defaultPriority: r.defaultPriority,
      channels: r.channels as NotificationRuleItem['channels'],
      recipientTypes: r.recipientTypes as NotificationRuleItem['recipientTypes'],
      roleCodes: r.roleCodes,
      departmentIds: r.departmentIds,
      specificUserIds: r.specificUserIds,
      escalationEnabled: r.escalationEnabled,
      escalationAfterMinutes: r.escalationAfterMinutes,
      escalateToRoles: r.escalateToRoles,
      cooldownMinutes: r.cooldownMinutes,
      isActive: r.isActive,
      updatedAt: r.updatedAt.toISOString(),
    }));
  },

  async upsertRule(
    input: UpsertNotificationRuleInput,
    actorUserId: string,
  ): Promise<NotificationRuleItem> {
    await ensureNotificationDefaultsSeeded();
    const db = getDb();
    if (input.id) {
      const [updated] = await db
        .update(notificationRules)
        .set({
          name: input.name,
          module: input.module,
          eventType: input.eventType,
          defaultPriority: input.defaultPriority,
          channels: input.channels,
          recipientTypes: input.recipientTypes,
          roleCodes: input.roleCodes,
          departmentIds: input.departmentIds,
          specificUserIds: input.specificUserIds,
          escalationEnabled: input.escalationEnabled,
          escalationAfterMinutes: input.escalationAfterMinutes,
          escalateToRoles: input.escalateToRoles,
          cooldownMinutes: input.cooldownMinutes,
          isActive: input.isActive,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(notificationRules.id, input.id))
        .returning();
      if (updated) {
        return {
          ...updated,
          channels: updated.channels as NotificationRuleItem['channels'],
          recipientTypes: updated.recipientTypes as NotificationRuleItem['recipientTypes'],
          updatedAt: updated.updatedAt.toISOString(),
        };
      }
    }

    const [created] = await db
      .insert(notificationRules)
      .values({
        name: input.name,
        module: input.module,
        eventType: input.eventType,
        defaultPriority: input.defaultPriority,
        channels: input.channels,
        recipientTypes: input.recipientTypes,
        roleCodes: input.roleCodes,
        departmentIds: input.departmentIds,
        specificUserIds: input.specificUserIds,
        escalationEnabled: input.escalationEnabled,
        escalationAfterMinutes: input.escalationAfterMinutes,
        escalateToRoles: input.escalateToRoles,
        cooldownMinutes: input.cooldownMinutes,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    return {
      ...created!,
      channels: created!.channels as NotificationRuleItem['channels'],
      recipientTypes: created!.recipientTypes as NotificationRuleItem['recipientTypes'],
      updatedAt: created!.updatedAt.toISOString(),
    };
  },

  async listSchedules(): Promise<NotificationScheduleItem[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(notificationSchedules)
      .orderBy(desc(notificationSchedules.updatedAt));
    return rows.map((s) => ({
      id: s.id,
      name: s.name,
      module: s.module,
      eventType: s.eventType,
      scheduleType: s.scheduleType,
      priority: s.priority,
      channels: s.channels as NotificationScheduleItem['channels'],
      recipientRoleCodes: s.recipientRoleCodes,
      recipientUserIds: s.recipientUserIds,
      title: s.title,
      message: s.message,
      actionPath: s.actionPath,
      timezone: s.timezone,
      nextRunAt: s.nextRunAt.toISOString(),
      lastRunAt: s.lastRunAt ? s.lastRunAt.toISOString() : null,
      lastStatus: s.lastStatus,
      intervalMinutes: s.intervalMinutes,
      isPaused: s.isPaused,
      updatedAt: s.updatedAt.toISOString(),
    }));
  },

  async upsertSchedule(
    input: UpsertNotificationScheduleInput,
    actorUserId: string,
  ): Promise<NotificationScheduleItem> {
    const db = getDb();
    const nextRunDate = new Date(input.nextRunAt);
    if (input.id) {
      const [updated] = await db
        .update(notificationSchedules)
        .set({
          name: input.name,
          module: input.module,
          eventType: input.eventType,
          scheduleType: input.scheduleType,
          priority: input.priority,
          channels: input.channels,
          recipientRoleCodes: input.recipientRoleCodes,
          recipientUserIds: input.recipientUserIds,
          title: input.title,
          message: input.message,
          actionPath: input.actionPath ?? null,
          timezone: input.timezone,
          nextRunAt: nextRunDate,
          intervalMinutes: input.intervalMinutes ?? null,
          isPaused: input.isPaused,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(notificationSchedules.id, input.id))
        .returning();
      if (updated) {
        return {
          ...updated,
          channels: updated.channels as NotificationScheduleItem['channels'],
          nextRunAt: updated.nextRunAt.toISOString(),
          lastRunAt: updated.lastRunAt ? updated.lastRunAt.toISOString() : null,
          updatedAt: updated.updatedAt.toISOString(),
        };
      }
    }

    const [created] = await db
      .insert(notificationSchedules)
      .values({
        name: input.name,
        module: input.module,
        eventType: input.eventType,
        scheduleType: input.scheduleType,
        priority: input.priority,
        channels: input.channels,
        recipientRoleCodes: input.recipientRoleCodes,
        recipientUserIds: input.recipientUserIds,
        title: input.title,
        message: input.message,
        actionPath: input.actionPath ?? null,
        timezone: input.timezone,
        nextRunAt: nextRunDate,
        intervalMinutes: input.intervalMinutes ?? null,
        isPaused: input.isPaused,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    return {
      ...created!,
      channels: created!.channels as NotificationScheduleItem['channels'],
      nextRunAt: created!.nextRunAt.toISOString(),
      lastRunAt: created!.lastRunAt ? created!.lastRunAt.toISOString() : null,
      updatedAt: created!.updatedAt.toISOString(),
    };
  },

  async toggleSchedulePause(id: string, isPaused: boolean, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(notificationSchedules)
      .set({ isPaused, updatedBy: actorUserId, updatedAt: new Date() })
      .where(eq(notificationSchedules.id, id))
      .returning();
    return updated ?? null;
  },

  async listDevicesForUser(userId: string): Promise<NotificationUserDeviceItem[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(notificationUserDevices)
      .where(and(eq(notificationUserDevices.userId, userId), eq(notificationUserDevices.isActive, true)))
      .orderBy(desc(notificationUserDevices.createdAt));

    return rows.map((d) => ({
      id: d.id,
      platform: d.platform,
      deviceId: d.deviceId,
      deviceLabel: d.deviceLabel,
      osVersion: d.osVersion,
      deviceModel: d.deviceModel,
      endpointMasked: maskEndpoint(d.endpoint ?? d.pushToken),
      appVersion: d.appVersion,
      isActive: d.isActive,
      lastSeenAt: d.lastSeenAt ? d.lastSeenAt.toISOString() : null,
      createdAt: d.createdAt.toISOString(),
    }));
  },

  async registerDevice(
    userId: string,
    input: RegisterNotificationDeviceInput,
  ): Promise<NotificationUserDeviceItem> {
    const db = getDb();
    const now = new Date();
    // Deduplicate by physical deviceId first, otherwise endpoint or pushToken
    if (input.deviceId || input.endpoint || input.pushToken) {
      const existing = await db
        .select()
        .from(notificationUserDevices)
        .where(
          and(
            eq(notificationUserDevices.userId, userId),
            input.deviceId
              ? eq(notificationUserDevices.deviceId, input.deviceId)
              : input.endpoint
                ? eq(notificationUserDevices.endpoint, input.endpoint)
                : eq(notificationUserDevices.pushToken, input.pushToken!),
          ),
        )
        .limit(1);
      if (existing[0]) {
        const [updated] = await db
          .update(notificationUserDevices)
          .set({
            platform: input.platform,
            deviceId: input.deviceId ?? existing[0].deviceId,
            deviceLabel: input.deviceLabel ?? existing[0].deviceLabel,
            osVersion: input.osVersion ?? existing[0].osVersion,
            deviceModel: input.deviceModel ?? existing[0].deviceModel,
            endpoint: input.endpoint ?? existing[0].endpoint,
            pushToken: input.pushToken ?? existing[0].pushToken,
            p256dh: input.p256dh ?? existing[0].p256dh,
            authKey: input.authKey ?? existing[0].authKey,
            appVersion: input.appVersion ?? existing[0].appVersion,
            isActive: true,
            revokedAt: null,
            lastSeenAt: now,
          })
          .where(eq(notificationUserDevices.id, existing[0].id))
          .returning();
        return {
          id: updated!.id,
          platform: updated!.platform,
          deviceId: updated!.deviceId,
          deviceLabel: updated!.deviceLabel,
          osVersion: updated!.osVersion,
          deviceModel: updated!.deviceModel,
          endpointMasked: maskEndpoint(updated!.endpoint ?? updated!.pushToken),
          appVersion: updated!.appVersion,
          isActive: updated!.isActive,
          lastSeenAt: updated!.lastSeenAt ? updated!.lastSeenAt.toISOString() : null,
          createdAt: updated!.createdAt.toISOString(),
        };
      }
    }

    const [created] = await db
      .insert(notificationUserDevices)
      .values({
        userId,
        platform: input.platform,
        deviceId: input.deviceId ?? null,
        deviceLabel: input.deviceLabel ?? `${input.platform.toUpperCase()} Device`,
        osVersion: input.osVersion ?? null,
        deviceModel: input.deviceModel ?? null,
        endpoint: input.endpoint ?? null,
        p256dh: input.p256dh ?? null,
        authKey: input.authKey ?? null,
        pushToken: input.pushToken ?? null,
        appVersion: input.appVersion ?? null,
        isActive: true,
        lastSeenAt: now,
      })
      .returning();

    return {
      id: created!.id,
      platform: created!.platform,
      deviceId: created!.deviceId,
      deviceLabel: created!.deviceLabel,
      osVersion: created!.osVersion,
      deviceModel: created!.deviceModel,
      endpointMasked: maskEndpoint(created!.endpoint ?? created!.pushToken),
      appVersion: created!.appVersion,
      isActive: created!.isActive,
      lastSeenAt: created!.lastSeenAt ? created!.lastSeenAt.toISOString() : null,
      createdAt: created!.createdAt.toISOString(),
    };
  },

  async revokeDevice(id: string, userId: string, canManage = false) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(notificationUserDevices)
      .where(eq(notificationUserDevices.id, id))
      .limit(1);
    if (!existing) return null;
    if (existing.userId !== userId && !canManage) return null;

    await db
      .update(notificationUserDevices)
      .set({ isActive: false, revokedAt: new Date() })
      .where(eq(notificationUserDevices.id, id));
    return { id, revoked: true };
  },
};
