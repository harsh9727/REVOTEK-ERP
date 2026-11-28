import {
  boolean,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';
import { leads } from './crm.js';
import { employees } from './hr.js';

export const customerTypeEnum = pgEnum('customer_type', [
  'builder',
  'society',
  'commercial',
  'hospital',
  'industrial',
  'individual',
]);

export const elevatorTypeEnum = pgEnum('elevator_type', [
  'passenger',
  'goods',
  'hospital',
  'capsule',
  'dumbwaiter',
]);

export const elevatorDriveTypeEnum = pgEnum('elevator_drive_type', [
  'traction',
  'mrl',
  'hydraulic',
]);

export const elevatorStatusEnum = pgEnum('elevator_status', [
  'operational',
  'under_maintenance',
  'breakdown',
  'modernizing',
  'decommissioned',
]);

export const customers = pgTable(
  'customers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customerCode: varchar('customer_code', { length: 32 }).notNull().unique(),
    companyName: varchar('company_name', { length: 180 }).notNull(),
    customerType: customerTypeEnum('customer_type').default('commercial').notNull(),
    gstin: varchar('gstin', { length: 24 }),
    primaryPhone: varchar('primary_phone', { length: 30 }).notNull(),
    email: varchar('email', { length: 255 }),
    billingAddress: text('billing_address'),
    city: varchar('city', { length: 80 }),
    state: varchar('state', { length: 80 }),
    sourceLeadId: uuid('source_lead_id').references(() => leads.id, { onDelete: 'set null' }),
    isActive: boolean('is_active').default(true).notNull(),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_customers_phone').on(table.primaryPhone),
    index('idx_customers_deleted_at').on(table.deletedAt),
  ],
);

export const customerContacts = pgTable(
  'customer_contacts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    fullName: varchar('full_name', { length: 150 }).notNull(),
    designation: varchar('designation', { length: 100 }),
    phone: varchar('phone', { length: 30 }).notNull(),
    email: varchar('email', { length: 255 }),
    isPrimary: boolean('is_primary').default(false).notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_customer_contacts_customer_id').on(table.customerId)],
);

export const sites = pgTable(
  'sites',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    siteCode: varchar('site_code', { length: 32 }).notNull().unique(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    siteName: varchar('site_name', { length: 180 }).notNull(),
    address: text('address').notNull(),
    city: varchar('city', { length: 80 }).notNull(),
    state: varchar('state', { length: 80 }),
    postalCode: varchar('postal_code', { length: 20 }),
    floorsCount: integer('floors_count').default(5).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [index('idx_sites_customer_id').on(table.customerId)],
);

export const elevators = pgTable(
  'elevators',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    elevatorCode: varchar('elevator_code', { length: 32 }).notNull().unique(),
    siteId: uuid('site_id')
      .notNull()
      .references(() => sites.id, { onDelete: 'cascade' }),
    elevatorName: varchar('elevator_name', { length: 120 }).notNull(),
    serialNumber: varchar('serial_number', { length: 100 }),
    makeModel: varchar('make_model', { length: 150 }).notNull(),
    elevatorType: elevatorTypeEnum('elevator_type').default('passenger').notNull(),
    driveType: elevatorDriveTypeEnum('drive_type').default('mrl').notNull(),
    capacityKg: integer('capacity_kg').default(680).notNull(),
    stopsCount: integer('stops_count').default(5).notNull(),
    installationDate: date('installation_date'),
    warrantyExpiryDate: date('warranty_expiry_date'),
    status: elevatorStatusEnum('status').default('operational').notNull(),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_elevators_site_id').on(table.siteId),
    index('idx_elevators_status').on(table.status),
  ],
);

export const elevatorServiceHistory = pgTable(
  'elevator_service_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    elevatorId: uuid('elevator_id')
      .notNull()
      .references(() => elevators.id, { onDelete: 'cascade' }),
    serviceDate: date('service_date').notNull(),
    serviceType: varchar('service_type', { length: 80 }).notNull(),
    technicianEmployeeId: uuid('technician_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    summary: text('summary').notNull(),
    partsReplaced: text('parts_replaced'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_elevator_service_history_elevator_id').on(table.elevatorId)],
);
