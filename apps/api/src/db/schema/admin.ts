import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps } from './base.js';
import { departments, employees } from './hr.js';
import { roles, users } from './identity.js';

export const userInvitationStatusEnum = pgEnum('user_invitation_status', [
  'pending',
  'accepted',
  'revoked',
  'expired',
]);

export const accessRequestTypeEnum = pgEnum('access_request_type', [
  'new_module_access',
  'additional_permission',
  'temporary_access',
  'role_change',
  'department_access',
  'restricted_report_access',
]);

export const accessRequestStatusEnum = pgEnum('access_request_status', [
  'draft',
  'submitted',
  'pending_manager',
  'pending_admin',
  'pending_ceo',
  'approved',
  'rejected',
  'expired',
  'cancelled',
]);

export const backupStatusEnum = pgEnum('backup_status', [
  'running',
  'completed',
  'failed',
  'restore_requested',
  'restore_approved',
  'restored',
]);

export const securityEventSeverityEnum = pgEnum('security_event_severity', [
  'low',
  'medium',
  'high',
  'critical',
]);

export const approvalWorkflows = pgTable('approval_workflows', {
  id: uuid('id').defaultRandom().primaryKey(),
  workflowCode: varchar('workflow_code', { length: 32 }).notNull().unique(),
  moduleName: varchar('module_name', { length: 80 }).notNull(),
  workflowName: varchar('workflow_name', { length: 150 }).notNull(),
  approverRoleCode: varchar('approver_role_code', { length: 64 }).notNull(),
  minAmountThreshold: numeric('min_amount_threshold', { precision: 14, scale: 2 })
    .default('0')
    .notNull(),
  maxAmountThreshold: numeric('max_amount_threshold', { precision: 14, scale: 2 }),
  stepOrder: integer('step_order').default(1).notNull(),
  departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
  description: text('description'),
  isActive: boolean('is_active').default(true).notNull(),
  ...actorColumns,
  ...auditTimestamps,
});

export const userInvitations = pgTable(
  'user_invitations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    email: varchar('email', { length: 255 }).notNull(),
    tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
    status: userInvitationStatusEnum('status').default('pending').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    invitedByUserId: uuid('invited_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_user_invitations_user').on(table.userId),
    index('idx_user_invitations_status').on(table.status),
  ],
);

export const accessRequests = pgTable(
  'access_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requestNumber: varchar('request_number', { length: 32 }).notNull().unique(),
    requesterUserId: uuid('requester_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    requesterEmployeeId: uuid('requester_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    requestType: accessRequestTypeEnum('request_type').notNull(),
    targetModule: varchar('target_module', { length: 64 }).notNull(),
    targetPermissionCode: varchar('target_permission_code', { length: 100 }),
    targetRoleId: uuid('target_role_id').references(() => roles.id, { onDelete: 'set null' }),
    targetDepartmentId: uuid('target_department_id').references(() => departments.id, {
      onDelete: 'set null',
    }),
    reason: text('reason').notNull(),
    durationDays: integer('duration_days'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    status: accessRequestStatusEnum('status').default('submitted').notNull(),
    requiresCeoApproval: boolean('requires_ceo_approval').default(false).notNull(),
    managerApproverUserId: uuid('manager_approver_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    managerDecidedAt: timestamp('manager_decided_at', { withTimezone: true }),
    managerComments: text('manager_comments'),
    adminDeciderUserId: uuid('admin_decider_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    adminDecidedAt: timestamp('admin_decided_at', { withTimezone: true }),
    adminComments: text('admin_comments'),
    ceoDeciderUserId: uuid('ceo_decider_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    ceoDecidedAt: timestamp('ceo_decided_at', { withTimezone: true }),
    ceoComments: text('ceo_comments'),
    grantedAt: timestamp('granted_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    ...auditTimestamps,
  },
  (table) => [
    index('idx_access_requests_requester').on(table.requesterUserId),
    index('idx_access_requests_status').on(table.status),
  ],
);

export const accessRequestGrants = pgTable(
  'access_request_grants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    accessRequestId: uuid('access_request_id')
      .notNull()
      .references(() => accessRequests.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    grantedRoleId: uuid('granted_role_id').references(() => roles.id, { onDelete: 'cascade' }),
    grantedPermissionCode: varchar('granted_permission_code', { length: 100 }),
    isActive: boolean('is_active').default(true).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_access_request_grants_active').on(table.userId, table.isActive, table.expiresAt),
  ],
);

export const backupHistory = pgTable(
  'backup_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    backupCode: varchar('backup_code', { length: 40 }).notNull().unique(),
    backupType: varchar('backup_type', { length: 32 }).default('manual').notNull(),
    storageProvider: varchar('storage_provider', { length: 48 })
      .default('postgresql_pg_dump')
      .notNull(),
    fileSizeBytes: integer('file_size_bytes'),
    checksumSha256: varchar('checksum_sha256', { length: 128 }),
    status: backupStatusEnum('status').default('completed').notNull(),
    verifiedRecoverable: boolean('verified_recoverable').default(false).notNull(),
    retentionUntil: timestamp('retention_until', { withTimezone: true }),
    initiatedByUserId: uuid('initiated_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    restoreRequestedByUserId: uuid('restore_requested_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    restoreRequestedAt: timestamp('restore_requested_at', { withTimezone: true }),
    restoreApprovedByUserId: uuid('restore_approved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    restoreApprovedAt: timestamp('restore_approved_at', { withTimezone: true }),
    notes: text('notes'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_backup_history_status').on(table.status, table.createdAt)],
);

export const securityEvents = pgTable(
  'security_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    eventType: varchar('event_type', { length: 80 }).notNull(),
    severity: securityEventSeverityEnum('severity').default('medium').notNull(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    ipAddress: varchar('ip_address', { length: 64 }),
    userAgent: text('user_agent'),
    description: text('description').notNull(),
    metadataJson: jsonb('metadata_json'),
    isResolved: boolean('is_resolved').default(false).notNull(),
    resolvedByUserId: uuid('resolved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_security_events_resolved').on(table.isResolved, table.severity, table.createdAt),
    index('idx_security_events_user').on(table.userId),
  ],
);

export const featureFlags = pgTable(
  'feature_flags',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    featureKey: varchar('feature_key', { length: 64 }).notNull().unique(),
    module: varchar('module', { length: 64 }).notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description'),
    isEnabled: boolean('is_enabled').default(true).notNull(),
    dependsOnKeys: jsonb('depends_on_keys').$type<string[]>().default([]).notNull(),
    configJson: jsonb('config_json'),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    ...auditTimestamps,
  },
  (table) => [index('idx_feature_flags_module').on(table.module)],
);
