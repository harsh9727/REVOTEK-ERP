import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { departments, employees } from './hr.js';
import { users } from './identity.js';
import { mediaAssets } from './media.js';

export const employeeRequests = pgTable(
  'employee_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requestNumber: varchar('request_number', { length: 40 }).notNull().unique(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    category: varchar('category', { length: 40 }).notNull(),
    subject: varchar('subject', { length: 200 }).notNull(),
    description: text('description').notNull(),
    requestedDataJson: jsonb('requested_data_json').$type<Record<string, unknown> | null>(),
    attachmentMediaId: uuid('attachment_media_id').references(() => mediaAssets.id, {
      onDelete: 'set null',
    }),
    status: varchar('status', { length: 30 }).default('pending').notNull(),
    reviewedByUserId: uuid('reviewed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    hrRemarks: text('hr_remarks'),
    createdBy: uuid('created_by'),
    updatedBy: uuid('updated_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_employee_requests_emp_created').on(t.employeeId, t.createdAt),
    index('idx_employee_requests_user_status').on(t.userId, t.status),
    index('idx_employee_requests_cat_status').on(t.category, t.status),
  ],
);

export const employeeRequestComments = pgTable(
  'employee_request_comments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requestId: uuid('request_id')
      .notNull()
      .references(() => employeeRequests.id, { onDelete: 'cascade' }),
    authorUserId: uuid('author_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    message: text('message').notNull(),
    attachmentMediaId: uuid('attachment_media_id').references(() => mediaAssets.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_employee_request_comments_req_created').on(t.requestId, t.createdAt)],
);

export const companyAnnouncements = pgTable(
  'company_announcements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    title: varchar('title', { length: 200 }).notNull(),
    body: text('body').notNull(),
    category: varchar('category', { length: 40 }).default('announcement').notNull(),
    priority: varchar('priority', { length: 20 }).default('normal').notNull(),
    isPinned: boolean('is_pinned').default(false).notNull(),
    targetDepartmentId: uuid('target_department_id').references(() => departments.id, {
      onDelete: 'set null',
    }),
    targetRoleCode: varchar('target_role_code', { length: 64 }),
    attachmentMediaId: uuid('attachment_media_id').references(() => mediaAssets.id, {
      onDelete: 'set null',
    }),
    status: varchar('status', { length: 20 }).default('draft').notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    index('idx_company_announcements_status_pub').on(t.status, t.publishedAt),
    index('idx_company_announcements_cat_status').on(t.category, t.status),
    index('idx_company_announcements_dept').on(t.targetDepartmentId),
  ],
);

export const announcementReads = pgTable(
  'announcement_reads',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => companyAnnouncements.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    readAt: timestamp('read_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('uq_announcement_reads_ann_user').on(t.announcementId, t.userId)],
);
