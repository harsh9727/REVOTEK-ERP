import {
  boolean,
  date,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps } from './base.js';
import { customers, elevators, sites } from './customers.js';
import { users } from './identity.js';
import { mediaAssets } from './media.js';

export const customerAddressTypeEnum = pgEnum('customer_address_type', [
  'billing',
  'communication',
  'registered',
  'branch',
]);

export const customerDocumentCategoryEnum = pgEnum('customer_document_category', [
  'agreement',
  'amc_contract',
  'gst_certificate',
  'pan_document',
  'purchase_order',
  'work_order',
  'technical_doc',
  'site_photo',
  'elevator_doc',
  'inspection_report',
  'other',
]);

export const customerDocumentStatusEnum = pgEnum('customer_document_status', [
  'active',
  'expired',
  'archived',
]);

export const customerAddresses = pgTable(
  'customer_addresses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    addressType: customerAddressTypeEnum('address_type').default('billing').notNull(),
    addressLine1: varchar('address_line_1', { length: 250 }).notNull(),
    addressLine2: varchar('address_line_2', { length: 250 }),
    area: varchar('area', { length: 120 }),
    city: varchar('city', { length: 80 }).notNull(),
    district: varchar('district', { length: 80 }),
    state: varchar('state', { length: 80 }),
    postalCode: varchar('postal_code', { length: 20 }),
    country: varchar('country', { length: 80 }).default('India').notNull(),
    isPrimary: boolean('is_primary').default(false).notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_customer_addresses_customer_id').on(table.customerId)],
);

export const customerStatusHistory = pgTable(
  'customer_status_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    previousStatus: varchar('previous_status', { length: 32 }),
    newStatus: varchar('new_status', { length: 32 }).notNull(),
    reason: text('reason'),
    changedByUserId: uuid('changed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    changedAt: timestamp('changed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_customer_status_hist_cust').on(table.customerId)],
);

export const customerDocuments = pgTable(
  'customer_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    documentCode: varchar('document_code', { length: 32 }).notNull().unique(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    siteId: uuid('site_id').references(() => sites.id, { onDelete: 'set null' }),
    elevatorId: uuid('elevator_id').references(() => elevators.id, { onDelete: 'set null' }),
    mediaAssetId: uuid('media_asset_id')
      .notNull()
      .references(() => mediaAssets.id, { onDelete: 'restrict' }),
    category: customerDocumentCategoryEnum('category').default('other').notNull(),
    documentName: varchar('document_name', { length: 180 }).notNull(),
    expiryDate: date('expiry_date'),
    status: customerDocumentStatusEnum('status').default('active').notNull(),
    isConfidential: boolean('is_confidential').default(false).notNull(),
    remarks: text('remarks'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_customer_docs_customer').on(table.customerId),
    index('idx_customer_docs_status').on(table.status),
  ],
);

export const customerActivityLogs = pgTable(
  'customer_activity_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    entityType: varchar('entity_type', { length: 64 }).notNull(),
    entityId: uuid('entity_id'),
    action: varchar('action', { length: 64 }).notNull(),
    previousValue: jsonb('previous_value'),
    newValue: jsonb('new_value'),
    remarks: text('remarks'),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_customer_activity_cust').on(table.customerId),
    index('idx_customer_activity_created').on(table.createdAt),
  ],
);
