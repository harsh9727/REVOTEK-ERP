import {
  boolean,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './identity.js';

export const notificationCategoryEnum = pgEnum('notification_category', [
  'amc',
  'customer',
  'documents',
  'task',
  'inventory',
  'purchases',
  'finance',
  'hr',
  'system',
]);

export const notificationSeverityEnum = pgEnum('notification_severity', [
  'info',
  'warning',
  'critical',
]);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    recipientUserId: uuid('recipient_user_id').references(() => users.id, { onDelete: 'cascade' }),
    category: notificationCategoryEnum('category').default('system').notNull(),
    severity: notificationSeverityEnum('severity').default('info').notNull(),
    title: varchar('title', { length: 180 }).notNull(),
    message: text('message').notNull(),
    actionPath: varchar('action_path', { length: 180 }),
    isRead: boolean('is_read').default(false).notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_notifications_recipient_read').on(table.recipientUserId, table.isRead)],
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
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});
