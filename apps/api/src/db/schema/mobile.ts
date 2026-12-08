import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { sites } from './customers.js';
import { employees } from './hr.js';
import { users } from './identity.js';

export const actionLocationEvents = pgTable(
  'action_location_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id').references(() => employees.id, { onDelete: 'set null' }),
    actionType: varchar('action_type', { length: 48 }).notNull(),
    entityType: varchar('entity_type', { length: 48 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    siteId: uuid('site_id').references(() => sites.id, { onDelete: 'set null' }),
    latitude: numeric('latitude', { precision: 10, scale: 7 }).notNull(),
    longitude: numeric('longitude', { precision: 10, scale: 7 }).notNull(),
    accuracyMeters: numeric('accuracy_meters', { precision: 8, scale: 2 }),
    altitudeMeters: numeric('altitude_meters', { precision: 8, scale: 2 }),
    distanceFromSiteMeters: integer('distance_from_site_meters'),
    geofenceStatus: varchar('geofence_status', { length: 32 }).default('not_evaluated').notNull(),
    isMockLocation: boolean('is_mock_location').default(false).notNull(),
    deviceId: varchar('device_id', { length: 128 }),
    appVersion: varchar('app_version', { length: 40 }),
    capturedAt: timestamp('captured_at', { withTimezone: true }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).defaultNow().notNull(),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>(),
  },
  (table) => [
    index('idx_action_location_emp_captured').on(table.employeeId, table.capturedAt),
    index('idx_action_location_entity').on(table.entityType, table.entityId),
    index('idx_action_location_action_captured').on(table.actionType, table.capturedAt),
  ],
);

export const mobileIdempotencyKeys = pgTable(
  'mobile_idempotency_keys',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    idempotencyKey: varchar('idempotency_key', { length: 128 }).notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    method: varchar('method', { length: 12 }).notNull(),
    path: varchar('path', { length: 240 }).notNull(),
    requestHash: varchar('request_hash', { length: 64 }).notNull(),
    status: varchar('status', { length: 24 }).default('in_progress').notNull(),
    responseStatus: integer('response_status'),
    responseBody: jsonb('response_body').$type<unknown>(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_mobile_idempotency_user_method_path_key').on(
      table.userId,
      table.method,
      table.path,
      table.idempotencyKey,
    ),
    index('idx_mobile_idempotency_expires_at').on(table.expiresAt),
  ],
);
