import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import {
  amcBillingFrequencyEnum,
  amcContracts,
  amcPlanTypeEnum,
  amcVisitFrequencyEnum,
} from './amc.js';
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';
import { commercialDocuments } from './documents.js';
import { employees } from './hr.js';
import { users } from './identity.js';

export const amcRenewalFollowupStatusEnum = pgEnum('amc_renewal_followup_status', [
  'open',
  'proposal_sent',
  'negotiating',
  'won',
  'lost',
  'deferred',
]);

export const amcBillingMilestoneStatusEnum = pgEnum('amc_billing_milestone_status', [
  'pending',
  'invoiced',
  'partially_paid',
  'paid',
  'waived',
  'cancelled',
]);

export const amcPackages = pgTable(
  'amc_packages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: varchar('code', { length: 32 }).notNull().unique(),
    name: varchar('name', { length: 150 }).notNull(),
    planType: amcPlanTypeEnum('plan_type').notNull(),
    defaultBillingFrequency: amcBillingFrequencyEnum('default_billing_frequency')
      .default('quarterly')
      .notNull(),
    defaultVisitFrequency: amcVisitFrequencyEnum('default_visit_frequency')
      .default('monthly')
      .notNull(),
    defaultDurationMonths: integer('default_duration_months').default(12).notNull(),
    defaultPricePerElevator: numeric('default_price_per_elevator', { precision: 14, scale: 2 })
      .default('0')
      .notNull(),
    defaultTaxRatePercent: numeric('default_tax_rate_percent', { precision: 5, scale: 2 })
      .default('18')
      .notNull(),
    sparePartsIncluded: boolean('spare_parts_included').default(false).notNull(),
    emergencyCalloutIncluded: boolean('emergency_callout_included').default(true).notNull(),
    includedCalloutsCount: integer('included_callouts_count').default(0).notNull(),
    responseSlaHours: integer('response_sla_hours').default(4).notNull(),
    resolutionSlaHours: integer('resolution_sla_hours').default(24).notNull(),
    scopeSummary: text('scope_summary'),
    exclusionsSummary: text('exclusions_summary'),
    termsAndConditions: text('terms_and_conditions'),
    defaultChecklistItems: jsonb('default_checklist_items')
      .$type<Array<{ title: string; required: boolean; requiresPhoto: boolean }>>()
      .default([])
      .notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [index('idx_amc_packages_plan_type').on(table.planType)],
);

export const amcContractStatusHistory = pgTable(
  'amc_contract_status_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    amcContractId: uuid('amc_contract_id')
      .notNull()
      .references(() => amcContracts.id, { onDelete: 'cascade' }),
    fromStatus: varchar('from_status', { length: 40 }),
    toStatus: varchar('to_status', { length: 40 }).notNull(),
    reason: text('reason').notNull(),
    effectiveDate: date('effective_date'),
    changedByUserId: uuid('changed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_amc_status_history_contract').on(table.amcContractId)],
);

export const amcContractAmendments = pgTable(
  'amc_contract_amendments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    amendmentNumber: varchar('amendment_number', { length: 32 }).notNull().unique(),
    amcContractId: uuid('amc_contract_id')
      .notNull()
      .references(() => amcContracts.id, { onDelete: 'cascade' }),
    amendmentType: varchar('amendment_type', { length: 64 }).notNull(),
    summary: text('summary').notNull(),
    previousSnapshot: jsonb('previous_snapshot').$type<Record<string, unknown>>(),
    newSnapshot: jsonb('new_snapshot').$type<Record<string, unknown>>(),
    previousValue: numeric('previous_value', { precision: 14, scale: 2 }),
    newValue: numeric('new_value', { precision: 14, scale: 2 }),
    changedByUserId: uuid('changed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_amc_amendments_contract').on(table.amcContractId)],
);

export const amcRenewalFollowups = pgTable(
  'amc_renewal_followups',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    amcContractId: uuid('amc_contract_id')
      .notNull()
      .unique()
      .references(() => amcContracts.id, { onDelete: 'cascade' }),
    status: amcRenewalFollowupStatusEnum('status').default('open').notNull(),
    followupDate: date('followup_date'),
    proposedValue: numeric('proposed_value', { precision: 14, scale: 2 }),
    lostReason: varchar('lost_reason', { length: 300 }),
    notes: text('notes'),
    ownerEmployeeId: uuid('owner_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_amc_renewal_followups_status').on(table.status)],
);

export const amcBillingSchedules = pgTable(
  'amc_billing_schedules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    amcContractId: uuid('amc_contract_id')
      .notNull()
      .references(() => amcContracts.id, { onDelete: 'cascade' }),
    milestoneNumber: integer('milestone_number').notNull(),
    milestoneLabel: varchar('milestone_label', { length: 120 }).notNull(),
    dueDate: date('due_date').notNull(),
    amountBeforeTax: numeric('amount_before_tax', { precision: 14, scale: 2 }).notNull(),
    taxRatePercent: numeric('tax_rate_percent', { precision: 5, scale: 2 }).default('18').notNull(),
    taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
    status: amcBillingMilestoneStatusEnum('status').default('pending').notNull(),
    commercialDocumentId: uuid('commercial_document_id').references(() => commercialDocuments.id, {
      onDelete: 'set null',
    }),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_amc_billing_contract_id').on(table.amcContractId),
    index('idx_amc_billing_due_date').on(table.dueDate),
    uniqueIndex('uq_amc_billing_contract_milestone').on(table.amcContractId, table.milestoneNumber),
  ],
);

export const amcReminderLogs = pgTable(
  'amc_reminder_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reminderKey: varchar('reminder_key', { length: 160 }).notNull().unique(),
    entityType: varchar('entity_type', { length: 48 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    triggerDate: date('trigger_date').notNull(),
    leadDays: integer('lead_days'),
    recipientUserId: uuid('recipient_user_id').references(() => users.id, {
      onDelete: 'cascade',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_amc_reminder_logs_entity').on(table.entityType, table.entityId)],
);
