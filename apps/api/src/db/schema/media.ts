import { index, integer, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { softDeleteTimestamp } from './base.js';
import { users } from './identity.js';

export const mediaAssets = pgTable(
  'media_assets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    provider: varchar('provider', { length: 32 }).default('cloudinary').notNull(),
    publicId: varchar('public_id', { length: 255 }).notNull().unique(),
    resourceType: varchar('resource_type', { length: 32 }).default('image').notNull(),
    deliveryType: varchar('delivery_type', { length: 32 }).default('upload').notNull(),
    secureUrl: text('secure_url'),
    format: varchar('format', { length: 32 }),
    width: integer('width'),
    height: integer('height'),
    bytes: integer('bytes').notNull(),
    originalFilename: varchar('original_filename', { length: 255 }).notNull(),
    mimeType: varchar('mime_type', { length: 120 }).notNull(),
    category: varchar('category', { length: 64 }).notNull(),
    ownerUserId: uuid('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
    relatedEntityType: varchar('related_entity_type', { length: 64 }).notNull(),
    relatedEntityId: varchar('related_entity_id', { length: 100 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_media_assets_related').on(table.relatedEntityType, table.relatedEntityId),
    index('idx_media_assets_owner').on(table.ownerUserId),
  ],
);

export type MediaAssetRecord = typeof mediaAssets.$inferSelect;
