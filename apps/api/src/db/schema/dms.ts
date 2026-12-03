import {
  type AnyPgColumn,
  boolean,
  date,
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
import { amcContracts } from './amc.js';
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';
import { customers, elevators, sites } from './customers.js';
import { commercialDocuments } from './documents.js';
import { departments, employees } from './hr.js';
import { users } from './identity.js';
import { mediaAssets } from './media.js';

export const dmsRelatedModuleEnum = pgEnum('dms_related_module', [
  'hr',
  'employee',
  'customer',
  'site',
  'building',
  'elevator',
  'amc',
  'sales',
  'finance',
  'purchase',
  'inventory',
  'service',
  'legal',
  'company',
  'other',
]);

export const dmsDocumentStatusEnum = pgEnum('dms_document_status', [
  'draft',
  'pending_approval',
  'approved',
  'rejected',
  'changes_requested',
  'archived',
]);

export const dmsVersionStatusEnum = pgEnum('dms_version_status', [
  'active',
  'superseded',
  'restored',
]);

export const dmsApprovalActionEnum = pgEnum('dms_approval_action', [
  'submitted',
  'approved',
  'rejected',
  'changes_requested',
  'resubmitted',
]);

export const dmsGranteeTypeEnum = pgEnum('dms_grantee_type', [
  'employee',
  'user',
  'department',
  'role',
  'designation',
]);

export const dmsCategories = pgTable(
  'dms_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: varchar('code', { length: 24 }).notNull().unique(),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description'),
    icon: varchar('icon', { length: 48 }).default('FileText').notNull(),
    parentId: uuid('parent_id').references((): AnyPgColumn => dmsCategories.id, {
      onDelete: 'set null',
    }),
    approvalRequired: boolean('approval_required').default(false).notNull(),
    approvalLevels: integer('approval_levels').default(1).notNull(),
    expiryTrackingEnabled: boolean('expiry_tracking_enabled').default(false).notNull(),
    reminderDays: jsonb('reminder_days').$type<number[]>().default([30, 15, 7, 1, 0]).notNull(),
    retentionDays: integer('retention_days').default(2555).notNull(),
    defaultPermissionRoles: jsonb('default_permission_roles')
      .$type<string[]>()
      .default([])
      .notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    sortOrder: integer('sort_order').default(100).notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_dms_categories_parent').on(table.parentId),
    index('idx_dms_categories_active').on(table.isActive),
  ],
);

export const dmsFolders = pgTable(
  'dms_folders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 140 }).notNull(),
    slug: varchar('slug', { length: 160 }).notNull(),
    parentId: uuid('parent_id').references((): AnyPgColumn => dmsFolders.id, {
      onDelete: 'set null',
    }),
    categoryId: uuid('category_id').references(() => dmsCategories.id, {
      onDelete: 'set null',
    }),
    moduleScope: dmsRelatedModuleEnum('module_scope'),
    departmentId: uuid('department_id').references(() => departments.id, {
      onDelete: 'set null',
    }),
    permissionRoles: jsonb('permission_roles').$type<string[]>().default([]).notNull(),
    isSystem: boolean('is_system').default(false).notNull(),
    isArchived: boolean('is_archived').default(false).notNull(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_dms_folders_parent').on(table.parentId),
    index('idx_dms_folders_category').on(table.categoryId),
  ],
);

export const dmsDocuments = pgTable(
  'dms_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentNumber: varchar('document_number', { length: 36 }).notNull().unique(),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description'),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => dmsCategories.id, { onDelete: 'restrict' }),
    subcategoryId: uuid('subcategory_id').references(() => dmsCategories.id, {
      onDelete: 'set null',
    }),
    folderId: uuid('folder_id').references(() => dmsFolders.id, { onDelete: 'set null' }),
    documentType: varchar('document_type', { length: 100 }).notNull(),
    relatedModule: dmsRelatedModuleEnum('related_module').default('company').notNull(),
    relatedRecordId: uuid('related_record_id'),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    employeeId: uuid('employee_id').references(() => employees.id, { onDelete: 'set null' }),
    siteId: uuid('site_id').references(() => sites.id, { onDelete: 'set null' }),
    elevatorId: uuid('elevator_id').references(() => elevators.id, { onDelete: 'set null' }),
    amcContractId: uuid('amc_contract_id').references(() => amcContracts.id, {
      onDelete: 'set null',
    }),
    commercialDocumentId: uuid('commercial_document_id').references(() => commercialDocuments.id, {
      onDelete: 'set null',
    }),
    departmentId: uuid('department_id').references(() => departments.id, {
      onDelete: 'set null',
    }),
    currentVersionId: uuid('current_version_id'),
    currentVersionNumber: integer('current_version_number').default(1).notNull(),
    currentMediaAssetId: uuid('current_media_asset_id')
      .notNull()
      .references(() => mediaAssets.id, { onDelete: 'restrict' }),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    mimeType: varchar('mime_type', { length: 120 }).notNull(),
    fileExtension: varchar('file_extension', { length: 16 }).notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull(),
    sha256Hash: varchar('sha256_hash', { length: 64 }),
    documentDate: date('document_date'),
    expiryDate: date('expiry_date'),
    isExpired: boolean('is_expired').default(false).notNull(),
    tags: jsonb('tags').$type<string[]>().default([]).notNull(),
    remarks: text('remarks'),
    status: dmsDocumentStatusEnum('status').default('draft').notNull(),
    isConfidential: boolean('is_confidential').default(false).notNull(),
    legalHold: boolean('legal_hold').default(false).notNull(),
    retentionUntil: date('retention_until'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    archivedByUserId: uuid('archived_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    archiveReason: text('archive_reason'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    approvedByUserId: uuid('approved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    uploadedByUserId: uuid('uploaded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_dms_docs_category').on(table.categoryId),
    index('idx_dms_docs_folder').on(table.folderId),
    index('idx_dms_docs_status').on(table.status),
    index('idx_dms_docs_module').on(table.relatedModule),
    index('idx_dms_docs_customer').on(table.customerId),
    index('idx_dms_docs_employee').on(table.employeeId),
    index('idx_dms_docs_site').on(table.siteId),
    index('idx_dms_docs_elevator').on(table.elevatorId),
    index('idx_dms_docs_amc').on(table.amcContractId),
    index('idx_dms_docs_expiry').on(table.expiryDate),
    index('idx_dms_docs_sha256').on(table.sha256Hash),
  ],
);

export const dmsDocumentVersions = pgTable(
  'dms_document_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => dmsDocuments.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    versionLabel: varchar('version_label', { length: 24 }).notNull(),
    mediaAssetId: uuid('media_asset_id')
      .notNull()
      .references(() => mediaAssets.id, { onDelete: 'restrict' }),
    fileName: varchar('file_name', { length: 255 }).notNull(),
    mimeType: varchar('mime_type', { length: 120 }).notNull(),
    fileExtension: varchar('file_extension', { length: 16 }).notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull(),
    sha256Hash: varchar('sha256_hash', { length: 64 }),
    changeDescription: text('change_description'),
    versionStatus: dmsVersionStatusEnum('version_status').default('active').notNull(),
    isCurrent: boolean('is_current').default(true).notNull(),
    restoredFromVersionId: uuid('restored_from_version_id'),
    uploadedByUserId: uuid('uploaded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_dms_doc_version_num').on(table.documentId, table.versionNumber),
    index('idx_dms_versions_doc').on(table.documentId),
    index('idx_dms_versions_media').on(table.mediaAssetId),
  ],
);

export const dmsDocumentApprovals = pgTable(
  'dms_document_approvals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => dmsDocuments.id, { onDelete: 'cascade' }),
    versionId: uuid('version_id').references(() => dmsDocumentVersions.id, {
      onDelete: 'set null',
    }),
    stepNumber: integer('step_number').default(1).notNull(),
    stepLabel: varchar('step_label', { length: 120 }),
    assignedApproverUserId: uuid('assigned_approver_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    assignedRoleCode: varchar('assigned_role_code', { length: 64 }),
    action: dmsApprovalActionEnum('action').notNull(),
    remarks: text('remarks'),
    actedByUserId: uuid('acted_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    actedAt: timestamp('acted_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_dms_approvals_doc').on(table.documentId)],
);

export const dmsDocumentPermissions = pgTable(
  'dms_document_permissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => dmsDocuments.id, { onDelete: 'cascade' }),
    granteeType: dmsGranteeTypeEnum('grantee_type').notNull(),
    granteeId: uuid('grantee_id'),
    granteeCode: varchar('grantee_code', { length: 80 }),
    canView: boolean('can_view').default(true).notNull(),
    canDownload: boolean('can_download').default(true).notNull(),
    canEditMetadata: boolean('can_edit_metadata').default(false).notNull(),
    canUploadVersion: boolean('can_upload_version').default(false).notNull(),
    canApprove: boolean('can_approve').default(false).notNull(),
    canArchive: boolean('can_archive').default(false).notNull(),
    canShare: boolean('can_share').default(false).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    isRevoked: boolean('is_revoked').default(false).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedByUserId: uuid('revoked_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    grantedByUserId: uuid('granted_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    ...auditTimestamps,
  },
  (table) => [
    index('idx_dms_perms_doc').on(table.documentId),
    index('idx_dms_perms_grantee').on(table.granteeType, table.granteeId),
  ],
);

export const dmsDocumentShares = pgTable(
  'dms_document_shares',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => dmsDocuments.id, { onDelete: 'cascade' }),
    shareType: varchar('share_type', { length: 24 }).default('internal').notNull(),
    recipientUserId: uuid('recipient_user_id').references(() => users.id, {
      onDelete: 'cascade',
    }),
    recipientDepartmentId: uuid('recipient_department_id').references(() => departments.id, {
      onDelete: 'cascade',
    }),
    recipientRoleCode: varchar('recipient_role_code', { length: 64 }),
    tokenHash: varchar('token_hash', { length: 128 }),
    canDownload: boolean('can_download').default(true).notNull(),
    canPrint: boolean('can_print').default(true).notNull(),
    canEditMetadata: boolean('can_edit_metadata').default(false).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedByUserId: uuid('revoked_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    accessCount: integer('access_count').default(0).notNull(),
    lastAccessedAt: timestamp('last_accessed_at', { withTimezone: true }),
    sharedByUserId: uuid('shared_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    remarks: text('remarks'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_dms_shares_doc').on(table.documentId),
    index('idx_dms_shares_recipient_user').on(table.recipientUserId),
    index('idx_dms_shares_token').on(table.tokenHash),
  ],
);

export const dmsDocumentFavorites = pgTable(
  'dms_document_favorites',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => dmsDocuments.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_dms_favorite_doc_user').on(table.documentId, table.userId)],
);

export const dmsDocumentExpiryLogs = pgTable(
  'dms_document_expiry_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => dmsDocuments.id, { onDelete: 'cascade' }),
    reminderIntervalDays: integer('reminder_interval_days').notNull(),
    expiryDate: date('expiry_date').notNull(),
    notifiedAt: timestamp('notified_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_dms_expiry_reminder').on(
      table.documentId,
      table.reminderIntervalDays,
      table.expiryDate,
    ),
  ],
);

export const dmsActivityLogs = pgTable(
  'dms_activity_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => dmsDocuments.id, { onDelete: 'cascade' }),
    versionId: uuid('version_id'),
    action: varchar('action', { length: 64 }).notNull(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorName: varchar('actor_name', { length: 150 }),
    ipAddress: varchar('ip_address', { length: 64 }),
    remarks: text('remarks'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_dms_activity_doc').on(table.documentId),
    index('idx_dms_activity_created').on(table.createdAt),
  ],
);
