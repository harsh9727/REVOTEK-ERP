import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';

export const userStatusEnum = pgEnum('user_status', [
  'active',
  'inactive',
  'locked',
  'suspended',
  'invited',
]);

export const loginEventTypeEnum = pgEnum('login_event_type', [
  'login_success',
  'login_failed',
  'logout',
  'session_revoked',
]);

export const passwordResetTokenTypeEnum = pgEnum('password_reset_token_type', [
  'otp',
  'reset_grant',
]);

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: varchar('email', { length: 255 }).notNull().unique(),
    username: varchar('username', { length: 64 }).unique(),
    fullName: varchar('full_name', { length: 150 }).notNull(),
    phone: varchar('phone', { length: 30 }),
    passwordHash: text('password_hash').notNull(),
    status: userStatusEnum('status').default('active').notNull(),
    mustChangePassword: boolean('must_change_password').default(false).notNull(),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    failedLoginAttempts: integer('failed_login_attempts').default(0).notNull(),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lockedReason: varchar('locked_reason', { length: 255 }),
    suspendedReason: text('suspended_reason'),
    passwordChangedAt: timestamp('password_changed_at', { withTimezone: true }),
    invitedAt: timestamp('invited_at', { withTimezone: true }),
    invitedByUserId: uuid('invited_by_user_id'),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_users_status').on(table.status),
    index('idx_users_deleted_at').on(table.deletedAt),
  ],
);

export const roles = pgTable(
  'roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: varchar('code', { length: 64 }).notNull().unique(),
    name: varchar('name', { length: 100 }).notNull(),
    description: text('description'),
    isSystem: boolean('is_system').default(false).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    hierarchyLevel: integer('hierarchy_level').default(10).notNull(),
    ...softDeleteTimestamp,
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_roles_is_active').on(table.isActive)],
);

export const permissions = pgTable(
  'permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: varchar('code', { length: 100 }).notNull().unique(),
    module: varchar('module', { length: 64 }).notNull(),
    action: varchar('action', { length: 32 }).notNull(),
    category: varchar('category', { length: 64 }),
    isSensitive: boolean('is_sensitive').default(false).notNull(),
    description: text('description'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_permissions_module').on(table.module)],
);

export const userRoles = pgTable(
  'user_roles',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    assignedBy: uuid('assigned_by'),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.roleId] }),
    index('idx_user_roles_role_id').on(table.roleId),
  ],
);

export const rolePermissions = pgTable(
  'role_permissions',
  {
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: uuid('permission_id')
      .notNull()
      .references(() => permissions.id, { onDelete: 'cascade' }),
    grantedAt: timestamp('granted_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.roleId, table.permissionId] }),
    index('idx_role_permissions_permission_id').on(table.permissionId),
  ],
);

export const userSessions = pgTable(
  'user_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
    csrfToken: varchar('csrf_token', { length: 128 }).notNull(),
    ipAddress: varchar('ip_address', { length: 64 }),
    userAgent: text('user_agent'),
    deviceType: varchar('device_type', { length: 32 }).default('web').notNull(),
    deviceLabel: varchar('device_label', { length: 160 }),
    deviceId: varchar('device_id', { length: 128 }),
    refreshTokenHash: varchar('refresh_token_hash', { length: 128 }).unique(),
    refreshExpiresAt: timestamp('refresh_expires_at', { withTimezone: true }),
    lastRefreshedAt: timestamp('last_refreshed_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedByUserId: uuid('revoked_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    revokeReason: varchar('revoke_reason', { length: 160 }),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_user_sessions_user_id').on(table.userId),
    index('idx_user_sessions_expires_at').on(table.expiresAt),
    index('idx_user_sessions_device_id').on(table.userId, table.deviceId),
  ],
);

export const userRefreshTokens = pgTable(
  'user_refresh_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sessionId: uuid('session_id')
      .notNull()
      .references(() => userSessions.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 128 }).notNull(),
    replacedById: uuid('replaced_by_id'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_user_refresh_tokens_token_hash').on(table.tokenHash),
    index('idx_user_refresh_tokens_session_consumed').on(table.sessionId, table.consumedAt),
    index('idx_user_refresh_tokens_user_id').on(table.userId),
    index('idx_user_refresh_tokens_expires_at').on(table.expiresAt),
  ],
);

export const loginEvents = pgTable(
  'login_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    email: varchar('email', { length: 255 }).notNull(),
    eventType: loginEventTypeEnum('event_type').notNull(),
    ipAddress: varchar('ip_address', { length: 64 }),
    userAgent: text('user_agent'),
    failureReason: varchar('failure_reason', { length: 255 }),
    requestId: varchar('request_id', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_login_events_user_id').on(table.userId),
    index('idx_login_events_created_at').on(table.createdAt),
  ],
);

export const passwordResetTokens = pgTable(
  'password_reset_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: varchar('purpose', { length: 48 }).default('password_reset').notNull(),
    tokenType: passwordResetTokenTypeEnum('token_type').default('otp').notNull(),
    tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
    attempts: integer('attempts').default(0).notNull(),
    requestedIp: varchar('requested_ip', { length: 64 }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_password_reset_tokens_user_id').on(table.userId),
    index('idx_password_reset_tokens_expires_at').on(table.expiresAt),
    index('idx_password_reset_tokens_user_purpose').on(table.userId, table.purpose),
  ],
);

export type UserRecord = typeof users.$inferSelect;
export type RoleRecord = typeof roles.$inferSelect;
export type PermissionRecord = typeof permissions.$inferSelect;
export type UserSessionRecord = typeof userSessions.$inferSelect;
export type UserRefreshTokenRecord = typeof userRefreshTokens.$inferSelect;
export type PasswordResetTokenRecord = typeof passwordResetTokens.$inferSelect;
