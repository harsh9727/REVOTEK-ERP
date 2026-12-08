import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { auditTimestamps } from './base.js';
import { users } from './identity.js';
import {
  notificationCategoryEnum,
  notificationPriorityEnum,
  notifications,
} from './notifications.js';

export const notificationChannelEnum = pgEnum('notification_channel', [
  'in_app',
  'email',
  'whatsapp',
  'sms',
  'browser_push',
  'mobile_push',
]);

export const notificationDeliveryStatusEnum = pgEnum('notification_delivery_status', [
  'pending',
  'queued',
  'processing',
  'sent',
  'delivered',
  'read',
  'failed',
  'retrying',
  'cancelled',
]);

export const notificationLanguageEnum = pgEnum('notification_language', ['en', 'gu']);

export const notificationScheduleTypeEnum = pgEnum('notification_schedule_type', [
  'once',
  'recurring',
  'daily_digest',
  'weekly_summary',
]);

export const notificationDevicePlatformEnum = pgEnum('notification_device_platform', [
  'web_push',
  'android',
  'ios',
]);

export const notificationSettings = pgTable('notification_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  configKey: varchar('config_key', { length: 40 }).default('default').notNull().unique(),
  globalEnabled: boolean('global_enabled').default(true).notNull(),
  inAppEnabled: boolean('in_app_enabled').default(true).notNull(),
  emailEnabled: boolean('email_enabled').default(true).notNull(),
  whatsappEnabled: boolean('whatsapp_enabled').default(false).notNull(),
  smsEnabled: boolean('sms_enabled').default(false).notNull(),
  browserPushEnabled: boolean('browser_push_enabled').default(false).notNull(),
  mobilePushEnabled: boolean('mobile_push_enabled').default(false).notNull(),
  defaultPriority: notificationPriorityEnum('default_priority').default('normal').notNull(),
  amcReminderDays: jsonb('amc_reminder_days').$type<number[]>().default([30, 15, 7, 1, 0]).notNull(),
  invoiceReminderDays: jsonb('invoice_reminder_days').$type<number[]>().default([7, 3, 1]).notNull(),
  supplierBillReminderDays: jsonb('supplier_bill_reminder_days').$type<number[]>().default([7, 3, 1]).notNull(),
  taskReminderDays: jsonb('task_reminder_days').$type<number[]>().default([1]).notNull(),
  hrDocumentReminderDays: jsonb('hr_document_reminder_days').$type<number[]>().default([30, 15, 7]).notNull(),
  retryMaxAttempts: integer('retry_max_attempts').default(3).notNull(),
  retryBackoffMinutes: integer('retry_backoff_minutes').default(10).notNull(),
  escalationDefaultMinutes: integer('escalation_default_minutes').default(240).notNull(),
  quietHoursPolicyEnabled: boolean('quiet_hours_policy_enabled').default(false).notNull(),
  quietHoursStart: varchar('quiet_hours_start', { length: 5 }).default('22:00').notNull(),
  quietHoursEnd: varchar('quiet_hours_end', { length: 5 }).default('08:00').notNull(),
  retentionDays: integer('retention_days').default(180).notNull(),
  enforceCriticalSecurityAlerts: boolean('enforce_critical_security_alerts').default(true).notNull(),
  enabledModules: jsonb('enabled_modules').$type<Record<string, boolean>>().default({}).notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  ...auditTimestamps,
});

export const notificationTemplates = pgTable(
  'notification_templates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    templateKey: varchar('template_key', { length: 120 }).notNull(),
    name: varchar('name', { length: 160 }).notNull(),
    module: notificationCategoryEnum('module').notNull(),
    eventType: varchar('event_type', { length: 96 }).notNull(),
    channel: notificationChannelEnum('channel').default('email').notNull(),
    language: notificationLanguageEnum('language').default('en').notNull(),
    subject: varchar('subject', { length: 240 }).default('').notNull(),
    body: text('body').notNull(),
    variables: jsonb('variables').$type<string[]>().default([]).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    isSystemDefault: boolean('is_system_default').default(false).notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    ...auditTimestamps,
  },
  (table) => [
    uniqueIndex('uq_notification_template_key_lang_chan').on(
      table.templateKey,
      table.channel,
      table.language,
    ),
    index('idx_notification_templates_event').on(table.module, table.eventType),
  ],
);

export const notificationRules = pgTable(
  'notification_rules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 160 }).notNull(),
    module: notificationCategoryEnum('module').notNull(),
    eventType: varchar('event_type', { length: 96 }).notNull(),
    defaultPriority: notificationPriorityEnum('default_priority').default('normal').notNull(),
    channels: jsonb('channels').$type<string[]>().default(['in_app']).notNull(),
    recipientTypes: jsonb('recipient_types').$type<string[]>().default(['assigned_employee']).notNull(),
    roleCodes: jsonb('role_codes').$type<string[]>().default([]).notNull(),
    departmentIds: jsonb('department_ids').$type<string[]>().default([]).notNull(),
    specificUserIds: jsonb('specific_user_ids').$type<string[]>().default([]).notNull(),
    escalationEnabled: boolean('escalation_enabled').default(false).notNull(),
    escalationAfterMinutes: integer('escalation_after_minutes').default(240).notNull(),
    escalateToRoles: jsonb('escalate_to_roles').$type<string[]>().default([]).notNull(),
    cooldownMinutes: integer('cooldown_minutes').default(0).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    ...auditTimestamps,
  },
  (table) => [
    uniqueIndex('uq_notification_rules_module_event').on(table.module, table.eventType),
  ],
);

export const notificationDeliveryLogs = pgTable(
  'notification_delivery_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    notificationId: uuid('notification_id')
      .notNull()
      .references(() => notifications.id, { onDelete: 'cascade' }),
    recipientUserId: uuid('recipient_user_id').references(() => users.id, { onDelete: 'set null' }),
    targetAddress: varchar('target_address', { length: 255 }),
    channel: notificationChannelEnum('channel').notNull(),
    status: notificationDeliveryStatusEnum('status').default('pending').notNull(),
    providerName: varchar('provider_name', { length: 64 }),
    providerMessageId: varchar('provider_message_id', { length: 180 }),
    providerResponse: jsonb('provider_response').$type<Record<string, unknown>>(),
    attempts: integer('attempts').default(0).notNull(),
    maxAttempts: integer('max_attempts').default(3).notNull(),
    lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true }),
    nextRetryAt: timestamp('next_retry_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
    failureReason: text('failure_reason'),
    isPermanentFailure: boolean('is_permanent_failure').default(false).notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 200 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_notif_delivery_status_retry').on(table.status, table.nextRetryAt),
    index('idx_notif_delivery_notif').on(table.notificationId, table.channel),
    uniqueIndex('uq_notif_delivery_idempotency').on(table.idempotencyKey),
  ],
);

export const notificationSchedules = pgTable(
  'notification_schedules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 160 }).notNull(),
    module: notificationCategoryEnum('module').notNull(),
    eventType: varchar('event_type', { length: 96 }).notNull(),
    scheduleType: notificationScheduleTypeEnum('schedule_type').default('once').notNull(),
    priority: notificationPriorityEnum('priority').default('normal').notNull(),
    channels: jsonb('channels').$type<string[]>().default(['in_app']).notNull(),
    recipientRoleCodes: jsonb('recipient_role_codes').$type<string[]>().default([]).notNull(),
    recipientUserIds: jsonb('recipient_user_ids').$type<string[]>().default([]).notNull(),
    title: varchar('title', { length: 180 }).notNull(),
    message: text('message').notNull(),
    actionPath: varchar('action_path', { length: 180 }),
    timezone: varchar('timezone', { length: 64 }).default('Asia/Kolkata').notNull(),
    nextRunAt: timestamp('next_run_at', { withTimezone: true }).notNull(),
    lastRunAt: timestamp('last_run_at', { withTimezone: true }),
    lastStatus: varchar('last_status', { length: 32 }),
    intervalMinutes: integer('interval_minutes'),
    isPaused: boolean('is_paused').default(false).notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    ...auditTimestamps,
  },
  (table) => [index('idx_notif_schedules_next_run').on(table.isPaused, table.nextRunAt)],
);

export const notificationJobRuns = pgTable(
  'notification_job_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    scheduleId: uuid('schedule_id').references(() => notificationSchedules.id, {
      onDelete: 'set null',
    }),
    jobType: varchar('job_type', { length: 48 }).notNull(),
    status: varchar('status', { length: 32 }).default('running').notNull(),
    processedCount: integer('processed_count').default(0).notNull(),
    createdCount: integer('created_count').default(0).notNull(),
    failureCount: integer('failure_count').default(0).notNull(),
    errorSummary: text('error_summary'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [index('idx_notif_job_runs_type_started').on(table.jobType, table.startedAt)],
);

export const notificationUserDevices = pgTable(
  'notification_user_devices',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    platform: notificationDevicePlatformEnum('platform').notNull(),
    deviceLabel: varchar('device_label', { length: 120 }),
    endpoint: varchar('endpoint', { length: 1000 }),
    p256dh: varchar('p256dh', { length: 500 }),
    authKey: varchar('auth_key', { length: 500 }),
    pushToken: varchar('push_token', { length: 1000 }),
    deviceId: varchar('device_id', { length: 128 }),
    osVersion: varchar('os_version', { length: 64 }),
    deviceModel: varchar('device_model', { length: 120 }),
    appVersion: varchar('app_version', { length: 40 }),
    isActive: boolean('is_active').default(true).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_notif_devices_user_active').on(table.userId, table.isActive),
    index('idx_notif_devices_user_device').on(table.userId, table.deviceId),
  ],
);
