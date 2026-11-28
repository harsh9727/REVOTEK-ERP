import { boolean, index, jsonb, pgTable, text, uuid, varchar } from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps } from './base.js';

export const systemSettings = pgTable(
  'system_settings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    key: varchar('key', { length: 120 }).notNull().unique(),
    value: jsonb('value').notNull(),
    description: text('description'),
    isPublic: boolean('is_public').default(false).notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_system_settings_is_public').on(table.isPublic)],
);

export type SystemSetting = typeof systemSettings.$inferSelect;
export type NewSystemSetting = typeof systemSettings.$inferInsert;
