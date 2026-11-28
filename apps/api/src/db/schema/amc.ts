import {
  date,
  index,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';
import { customers, elevators, sites } from './customers.js';
import { employees } from './hr.js';

export const amcPlanTypeEnum = pgEnum('amc_plan_type', [
  'comprehensive',
  'non_comprehensive',
  'semi_comprehensive',
]);

export const amcBillingFrequencyEnum = pgEnum('amc_billing_frequency', [
  'monthly',
  'quarterly',
  'half_yearly',
  'annual',
]);

export const amcVisitFrequencyEnum = pgEnum('amc_visit_frequency', [
  'monthly',
  'bi_monthly',
  'quarterly',
]);

export const amcStatusEnum = pgEnum('amc_status', [
  'draft',
  'active',
  'expired',
  'renewed',
  'cancelled',
]);

export const amcVisitStatusEnum = pgEnum('amc_visit_status', [
  'scheduled',
  'completed',
  'missed',
  'rescheduled',
]);

export const amcContracts = pgTable(
  'amc_contracts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    contractNumber: varchar('contract_number', { length: 32 }).notNull().unique(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    siteId: uuid('site_id')
      .notNull()
      .references(() => sites.id, { onDelete: 'restrict' }),
    planType: amcPlanTypeEnum('plan_type').default('comprehensive').notNull(),
    billingFrequency: amcBillingFrequencyEnum('billing_frequency').default('quarterly').notNull(),
    visitFrequency: amcVisitFrequencyEnum('visit_frequency').default('monthly').notNull(),
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
    contractValue: numeric('contract_value', { precision: 14, scale: 2 }).default('0').notNull(),
    status: amcStatusEnum('status').default('active').notNull(),
    renewedFromContractId: uuid('renewed_from_contract_id'),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_amc_contracts_status').on(table.status),
    index('idx_amc_contracts_end_date').on(table.endDate),
    index('idx_amc_contracts_customer_id').on(table.customerId),
  ],
);

export const amcContractElevators = pgTable(
  'amc_contract_elevators',
  {
    amcContractId: uuid('amc_contract_id')
      .notNull()
      .references(() => amcContracts.id, { onDelete: 'cascade' }),
    elevatorId: uuid('elevator_id')
      .notNull()
      .references(() => elevators.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.amcContractId, table.elevatorId] })],
);

export const amcVisits = pgTable(
  'amc_visits',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    amcContractId: uuid('amc_contract_id')
      .notNull()
      .references(() => amcContracts.id, { onDelete: 'cascade' }),
    elevatorId: uuid('elevator_id').references(() => elevators.id, { onDelete: 'set null' }),
    scheduledDate: date('scheduled_date').notNull(),
    completedDate: date('completed_date'),
    assignedEmployeeId: uuid('assigned_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    status: amcVisitStatusEnum('status').default('scheduled').notNull(),
    remarks: text('remarks'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_amc_visits_contract_id').on(table.amcContractId),
    index('idx_amc_visits_scheduled_date').on(table.scheduledDate),
  ],
);
