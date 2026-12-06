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
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';
import { departments } from './hr.js';
import { roles, users } from './identity.js';
import { mediaAssets } from './media.js';

export const reportCategoryEnum = pgEnum('report_category', [
  'hr',
  'attendance',
  'leave',
  'payroll',
  'tasks',
  'crm',
  'customers',
  'sites_elevators',
  'amc',
  'complaints',
  'service',
  'inventory',
  'purchases',
  'finance',
  'documents',
  'notifications',
  'admin',
  'ceo',
  'custom',
]);

export const reportTypeEnum = pgEnum('report_type', [
  'summary',
  'detailed',
  'transaction',
  'analytical',
  'comparison',
  'performance',
  'compliance',
  'financial',
  'custom',
]);

export const reportVisibilityEnum = pgEnum('report_visibility', [
  'private',
  'shared',
  'department',
  'company',
]);

export const reportExecutionStatusEnum = pgEnum('report_execution_status', [
  'pending',
  'processing',
  'completed',
  'failed',
  'cancelled',
  'expired',
]);

export const reportExportFormatEnum = pgEnum('report_export_format', ['pdf', 'xlsx', 'csv']);

export const reportExportScopeEnum = pgEnum('report_export_scope', [
  'current_page',
  'selected_rows',
  'filtered',
  'full',
]);

export const reportScheduleFrequencyEnum = pgEnum('report_schedule_frequency', [
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'yearly',
  'custom',
]);

export const reportShareTargetTypeEnum = pgEnum('report_share_target_type', [
  'user',
  'department',
  'role',
]);

export const reportDefinitions = pgTable(
  'report_definitions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: varchar('code', { length: 64 }).notNull().unique(),
    name: varchar('name', { length: 160 }).notNull(),
    description: text('description'),
    category: reportCategoryEnum('category').notNull(),
    module: varchar('module', { length: 64 }).notNull(),
    reportType: reportTypeEnum('report_type').default('detailed').notNull(),
    isSystem: boolean('is_system').default(false).notNull(),
    isTemplate: boolean('is_template').default(false).notNull(),
    dataSourceKey: varchar('data_source_key', { length: 96 }).notNull(),
    definitionJson: jsonb('definition_json'),
    availableFiltersJson: jsonb('available_filters_json').default([]).notNull(),
    availableColumnsJson: jsonb('available_columns_json').default([]).notNull(),
    requiredPermissions: jsonb('required_permissions').default([]).notNull(),
    ownerUserId: uuid('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    visibility: reportVisibilityEnum('visibility').default('company').notNull(),
    isConfidential: boolean('is_confidential').default(false).notNull(),
    recordEntityType: varchar('record_entity_type', { length: 64 }),
    recordRouteBase: varchar('record_route_base', { length: 120 }),
    isActive: boolean('is_active').default(true).notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    ...softDeleteTimestamp,
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_report_definitions_module_active').on(table.module, table.isActive),
    index('idx_report_definitions_category').on(table.category),
    index('idx_report_definitions_owner').on(table.ownerUserId),
  ],
);

export const reportFavorites = pgTable(
  'report_favorites',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reportId: uuid('report_id')
      .notNull()
      .references(() => reportDefinitions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_report_favorites_report_user').on(table.reportId, table.userId),
    index('idx_report_favorites_user').on(table.userId),
  ],
);

export const reportSavedFilters = pgTable(
  'report_saved_filters',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reportId: uuid('report_id').references(() => reportDefinitions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    filterConfigJson: jsonb('filter_config_json').notNull(),
    isDefault: boolean('is_default').default(false).notNull(),
    ...auditTimestamps,
  },
  (table) => [
    index('idx_report_saved_filters_user_report').on(table.userId, table.reportId),
  ],
);

export const reportShares = pgTable(
  'report_shares',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reportId: uuid('report_id')
      .notNull()
      .references(() => reportDefinitions.id, { onDelete: 'cascade' }),
    shareTargetType: reportShareTargetTypeEnum('share_target_type').notNull(),
    targetUserId: uuid('target_user_id').references(() => users.id, { onDelete: 'cascade' }),
    targetDepartmentId: uuid('target_department_id').references(() => departments.id, {
      onDelete: 'cascade',
    }),
    targetRoleId: uuid('target_role_id').references(() => roles.id, { onDelete: 'cascade' }),
    canEdit: boolean('can_edit').default(false).notNull(),
    canExport: boolean('can_export').default(true).notNull(),
    sharedByUserId: uuid('shared_by_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ...auditTimestamps,
  },
  (table) => [
    index('idx_report_shares_report').on(table.reportId),
    index('idx_report_shares_target_user').on(table.targetUserId),
    index('idx_report_shares_target_dept').on(table.targetDepartmentId),
  ],
);

export const reportSchedules = pgTable(
  'report_schedules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reportId: uuid('report_id')
      .notNull()
      .references(() => reportDefinitions.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 160 }).notNull(),
    frequency: reportScheduleFrequencyEnum('frequency').notNull(),
    executionTime: varchar('execution_time', { length: 5 }).default('08:00').notNull(),
    dayOfWeek: integer('day_of_week'),
    dayOfMonth: integer('day_of_month'),
    intervalDays: integer('interval_days'),
    timezone: varchar('timezone', { length: 64 }).default('Asia/Kolkata').notNull(),
    exportFormat: reportExportFormatEnum('export_format').default('pdf').notNull(),
    savedFiltersJson: jsonb('saved_filters_json'),
    isEnabled: boolean('is_enabled').default(true).notNull(),
    isPaused: boolean('is_paused').default(false).notNull(),
    nextRunAt: timestamp('next_run_at', { withTimezone: true }),
    lastRunAt: timestamp('last_run_at', { withTimezone: true }),
    lastStatus: varchar('last_status', { length: 32 }),
    lastError: text('last_error'),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ...softDeleteTimestamp,
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_report_schedules_due').on(table.isEnabled, table.isPaused, table.nextRunAt),
    index('idx_report_schedules_report').on(table.reportId),
  ],
);

export const reportScheduleRecipients = pgTable(
  'report_schedule_recipients',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    scheduleId: uuid('schedule_id')
      .notNull()
      .references(() => reportSchedules.id, { onDelete: 'cascade' }),
    recipientType: varchar('recipient_type', { length: 32 }).default('user').notNull(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    email: varchar('email', { length: 255 }),
    isActive: boolean('is_active').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_report_schedule_recipients_schedule').on(table.scheduleId)],
);

export const reportExecutions = pgTable(
  'report_executions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reportId: uuid('report_id')
      .notNull()
      .references(() => reportDefinitions.id, { onDelete: 'cascade' }),
    scheduleId: uuid('schedule_id').references(() => reportSchedules.id, { onDelete: 'set null' }),
    triggerType: varchar('trigger_type', { length: 24 }).default('manual').notNull(),
    executedByUserId: uuid('executed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    appliedFiltersJson: jsonb('applied_filters_json').default({}).notNull(),
    status: reportExecutionStatusEnum('status').default('pending').notNull(),
    recordCount: integer('record_count').default(0).notNull(),
    durationMs: integer('duration_ms'),
    errorMessage: text('error_message'),
    idempotencyKey: varchar('idempotency_key', { length: 180 }).unique(),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_report_executions_report_created').on(table.reportId, table.createdAt),
    index('idx_report_executions_user_created').on(table.executedByUserId, table.createdAt),
    index('idx_report_executions_status_created').on(table.status, table.createdAt),
  ],
);

export const reportExports = pgTable(
  'report_exports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    executionId: uuid('execution_id')
      .notNull()
      .references(() => reportExecutions.id, { onDelete: 'cascade' }),
    reportId: uuid('report_id')
      .notNull()
      .references(() => reportDefinitions.id, { onDelete: 'cascade' }),
    requestedByUserId: uuid('requested_by_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    exportFormat: reportExportFormatEnum('export_format').notNull(),
    exportScope: reportExportScopeEnum('export_scope').default('filtered').notNull(),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    fileSizeBytes: integer('file_size_bytes'),
    mediaAssetId: uuid('media_asset_id').references(() => mediaAssets.id, { onDelete: 'set null' }),
    status: reportExecutionStatusEnum('status').default('pending').notNull(),
    failureReason: text('failure_reason'),
    downloadCount: integer('download_count').default(0).notNull(),
    lastDownloadedAt: timestamp('last_downloaded_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_report_exports_report_created').on(table.reportId, table.createdAt),
    index('idx_report_exports_user_created').on(table.requestedByUserId, table.createdAt),
    index('idx_report_exports_status').on(table.status),
  ],
);
