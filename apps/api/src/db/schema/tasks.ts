import {
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';
import { employees } from './hr.js';
import { users } from './identity.js';
import { mediaAssets } from './media.js';

export const taskTypeEnum = pgEnum('task_type', [
  'installation',
  'amc_service',
  'breakdown_repair',
  'modernization',
  'inspection',
  'site_survey',
  'general',
]);

export const taskPriorityEnum = pgEnum('task_priority', ['low', 'medium', 'high', 'urgent']);

export const taskStatusEnum = pgEnum('task_status', [
  'pending',
  'assigned',
  'in_progress',
  'on_hold',
  'completed',
  'verified',
  'cancelled',
]);

export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskNumber: varchar('task_number', { length: 32 }).notNull().unique(),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description'),
    taskType: taskTypeEnum('task_type').default('general').notNull(),
    priority: taskPriorityEnum('priority').default('medium').notNull(),
    status: taskStatusEnum('status').default('pending').notNull(),
    dueDate: date('due_date').notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    siteName: varchar('site_name', { length: 180 }),
    estimatedMinutes: integer('estimated_minutes'),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_tasks_status').on(table.status),
    index('idx_tasks_priority').on(table.priority),
    index('idx_tasks_due_date').on(table.dueDate),
    index('idx_tasks_deleted_at').on(table.deletedAt),
  ],
);

export const taskAssignments = pgTable(
  'task_assignments',
  {
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    role: varchar('role', { length: 32 }).default('assignee').notNull(),
    assignedBy: uuid('assigned_by'),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.taskId, table.employeeId] }),
    index('idx_task_assignments_employee_id').on(table.employeeId),
  ],
);

export const taskStatusHistory = pgTable(
  'task_status_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    fromStatus: varchar('from_status', { length: 32 }),
    toStatus: varchar('to_status', { length: 32 }).notNull(),
    remarks: text('remarks'),
    changedByUserId: uuid('changed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_task_status_history_task_id').on(table.taskId)],
);

export const taskComments = pgTable(
  'task_comments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    authorUserId: uuid('author_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    comment: text('comment').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_task_comments_task_id').on(table.taskId)],
);

export const taskAttachments = pgTable(
  'task_attachments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    mediaAssetId: uuid('media_asset_id')
      .notNull()
      .references(() => mediaAssets.id, { onDelete: 'cascade' }),
    caption: varchar('caption', { length: 255 }),
    uploadedByUserId: uuid('uploaded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_task_attachments_task_id').on(table.taskId)],
);
