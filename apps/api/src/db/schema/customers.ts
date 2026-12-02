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

export const customerStatusEnum = pgEnum('customer_status', [
  'potential',
  'active',
  'inactive',
  'on_hold',
  'blacklisted',
]);

export const customers = pgTable(
  'customers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customerCode: varchar('customer_code', { length: 32 }).notNull().unique(),
    companyName: varchar('company_name', { length: 180 }).notNull(),
    customerType: customerTypeEnum('customer_type').default('commercial').notNull(),
    customerStatus: customerStatusEnum('customer_status').default('active').notNull(),
    gstin: varchar('gstin', { length: 24 }),
    pan: varchar('pan', { length: 16 }),
    primaryPhone: varchar('primary_phone', { length: 30 }).notNull(),
    alternatePhone: varchar('alternate_phone', { length: 30 }),
    whatsappNumber: varchar('whatsapp_number', { length: 30 }),
    email: varchar('email', { length: 255 }),
    billingAddress: text('billing_address'),
    communicationAddress: text('communication_address'),
    city: varchar('city', { length: 80 }),
    state: varchar('state', { length: 80 }),
    postalCode: varchar('postal_code', { length: 20 }),
    sourceLeadId: uuid('source_lead_id').references(() => leads.id, { onDelete: 'set null' }),
    accountManagerEmployeeId: uuid('account_manager_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    customerSource: varchar('customer_source', { length: 120 }),
    notes: text('notes'),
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
    siteId: uuid('site_id'),
    fullName: varchar('full_name', { length: 150 }).notNull(),
    designation: varchar('designation', { length: 100 }),
    department: varchar('department', { length: 100 }),
    phone: varchar('phone', { length: 30 }).notNull(),
    alternatePhone: varchar('alternate_phone', { length: 30 }),
    whatsappNumber: varchar('whatsapp_number', { length: 30 }),
    email: varchar('email', { length: 255 }),
    preferredMethod: varchar('preferred_method', { length: 24 }).default('phone').notNull(),
    isPrimary: boolean('is_primary').default(false).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    remarks: text('remarks'),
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
    buildingName: varchar('building_name', { length: 180 }),
    buildingType: varchar('building_type', { length: 80 }),
    address: text('address').notNull(),
    area: varchar('area', { length: 120 }),
    city: varchar('city', { length: 80 }).notNull(),
    state: varchar('state', { length: 80 }),
    postalCode: varchar('postal_code', { length: 20 }),
    floorsCount: integer('floors_count').default(5).notNull(),
    buildingsCount: integer('buildings_count').default(1).notNull(),
    contactPerson: varchar('contact_person', { length: 150 }),
    contactPhone: varchar('contact_phone', { length: 30 }),
    remarks: text('remarks'),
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
    brand: varchar('brand', { length: 100 }),
    makeModel: varchar('make_model', { length: 150 }).notNull(),
    elevatorType: elevatorTypeEnum('elevator_type').default('passenger').notNull(),
    driveType: elevatorDriveTypeEnum('drive_type').default('mrl').notNull(),
    capacityKg: integer('capacity_kg').default(680).notNull(),
    stopsCount: integer('stops_count').default(5).notNull(),
    speedMps: varchar('speed_mps', { length: 32 }),
    installationDate: date('installation_date'),
    warrantyExpiryDate: date('warranty_expiry_date'),
    currentCondition: varchar('current_condition', { length: 150 }),
    existingMaintenanceProvider: varchar('existing_maintenance_provider', { length: 150 }),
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
