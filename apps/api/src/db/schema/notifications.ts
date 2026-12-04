import {
  boolean,
  date,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './identity.js';

export const notificationCategoryEnum = pgEnum('notification_category', [
  'amc',
  'customer',
  'documents',
  'task',
  'complaints',
  'inventory',
  'purchases',
  'finance',
  'hr',
  'payroll',
  'crm',
  'system',
]);

export const notificationSeverityEnum = pgEnum('notification_severity', [
  'info',
  'warning',
  'critical',
]);

export const notificationPriorityEnum = pgEnum('notification_priority', [
  'critical',
  'high',
  'medium',
  'normal',
  'low',
]);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    recipientUserId: uuid('recipient_user_id').references(() => users.id, { onDelete: 'cascade' }),
    category: notificationCategoryEnum('category').default('system').notNull(),
    module: varchar('module', { length: 48 }),
    eventType: varchar('event_type', { length: 96 }),
    severity: notificationSeverityEnum('severity').default('info').notNull(),
    priority: notificationPriorityEnum('priority').default('normal').notNull(),
    title: varchar('title', { length: 180 }).notNull(),
    message: text('message').notNull(),
    actionPath: varchar('action_path', { length: 180 }),
    relatedEntityType: varchar('related_entity_type', { length: 64 }),
    relatedEntityId: varchar('related_entity_id', { length: 64 }),
    requiredPermission: varchar('required_permission', { length: 100 }),
    idempotencyKey: varchar('idempotency_key', { length: 200 }),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>(),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    isRead: boolean('is_read').default(false).notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    isArchived: boolean('is_archived').default(false).notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    isDeleted: boolean('is_deleted').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_notifications_recipient_read').on(table.recipientUserId, table.isRead),
    index('idx_notifications_recipient_state').on(
      table.recipientUserId,
      table.isArchived,
      table.isRead,
      table.createdAt,
    ),
    index('idx_notifications_category_priority').on(table.category, table.priority),
    uniqueIndex('uq_notifications_idempotency').on(table.idempotencyKey),
  ],
);

export const notificationRecipients = pgTable(
  'notification_recipients',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    notificationId: uuid('notification_id')
      .notNull()
      .references(() => notifications.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    isRead: boolean('is_read').default(false).notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    isArchived: boolean('is_archived').default(false).notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    isDeleted: boolean('is_deleted').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_notification_recipients_notif_user').on(table.notificationId, table.userId),
    index('idx_notification_recipients_user_state').on(
      table.userId,
      table.isDeleted,
      table.isArchived,
      table.isRead,
    ),
  ],
);

export const notificationReminderLogs = pgTable(
  'notification_reminder_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reminderKey: varchar('reminder_key', { length: 200 }).notNull().unique(),
    module: varchar('module', { length: 48 }).notNull(),
    entityType: varchar('entity_type', { length: 64 }).notNull(),
    entityId: varchar('entity_id', { length: 64 }).notNull(),
    triggerDate: date('trigger_date').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_notif_reminder_logs_module_date').on(table.module, table.triggerDate),
  ],
);

export const notificationPreferences = pgTable('notification_preferences', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  amcExpiryAlerts: boolean('amc_expiry_alerts').default(true).notNull(),
  amcVisitAlerts: boolean('amc_visit_alerts').default(true).notNull(),
  overdueTaskAlerts: boolean('overdue_task_alerts').default(true).notNull(),
  lowStockAlerts: boolean('low_stock_alerts').default(true).notNull(),
  inventoryWorkflowAlerts: boolean('inventory_workflow_alerts').default(true).notNull(),
  purchaseWorkflowAlerts: boolean('purchase_workflow_alerts').default(true).notNull(),
  paymentDueAlerts: boolean('payment_due_alerts').default(true).notNull(),
  hrLeaveAlerts: boolean('hr_leave_alerts').default(true).notNull(),
  hrExpiryAlerts: boolean('hr_expiry_alerts').default(true).notNull(),
  payrollAlerts: boolean('payroll_alerts').default(true).notNull(),
  documentAlerts: boolean('document_alerts').default(true).notNull(),
  emailDigestEnabled: boolean('email_digest_enabled').default(false).notNull(),
  inAppEnabled: boolean('in_app_enabled').default(true).notNull(),
  emailEnabled: boolean('email_enabled').default(true).notNull(),
  whatsappEnabled: boolean('whatsapp_enabled').default(false).notNull(),
  smsEnabled: boolean('sms_enabled').default(false).notNull(),
  pushEnabled: boolean('push_enabled').default(false).notNull(),
  weeklySummaryEnabled: boolean('weekly_summary_enabled').default(false).notNull(),
  reminderAlertsEnabled: boolean('reminder_alerts_enabled').default(true).notNull(),
  soundEnabled: boolean('sound_enabled').default(true).notNull(),
  quietHoursEnabled: boolean('quiet_hours_enabled').default(false).notNull(),
  quietHoursStart: varchar('quiet_hours_start', { length: 5 }).default('22:00').notNull(),
  quietHoursEnd: varchar('quiet_hours_end', { length: 5 }).default('08:00').notNull(),
  dndUntil: timestamp('dnd_until', { withTimezone: true }),
  modulePreferences: jsonb('module_preferences').$type<Record<string, boolean>>().default({}).notNull(),
  eventPreferences: jsonb('event_preferences').$type<Record<string, boolean>>().default({}).notNull(),
  priorityPreferences: jsonb('priority_preferences').$type<Record<string, boolean>>().default({}).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
