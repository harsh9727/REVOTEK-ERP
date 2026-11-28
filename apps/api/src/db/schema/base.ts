import { timestamp, uuid } from 'drizzle-orm/pg-core';

export const auditTimestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
};

export const softDeleteTimestamp = {
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
};

export const actorColumns = {
  createdBy: uuid('created_by'),
  updatedBy: uuid('updated_by'),
};
