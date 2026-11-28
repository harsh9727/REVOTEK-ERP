import {
  boolean,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';
import { employees } from './hr.js';

export const leadRequirementTypeEnum = pgEnum('lead_requirement_type', [
  'new_installation',
  'amc',
  'modernization',
  'repair',
  'other',
]);

export const leadStageEnum = pgEnum('lead_stage', [
  'new',
  'contacted',
  'site_visit',
  'proposal_sent',
  'negotiation',
  'won',
  'lost',
]);

export const followUpTypeEnum = pgEnum('follow_up_type', [
  'call',
  'email',
  'site_visit',
  'meeting',
  'whatsapp',
]);

export const followUpStatusEnum = pgEnum('follow_up_status', ['scheduled', 'completed', 'missed']);

export const leadSources = pgTable('lead_sources', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull().unique(),
  isActive: boolean('is_active').default(true).notNull(),
  ...actorColumns,
  ...auditTimestamps,
});

export const leads = pgTable(
  'leads',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    leadNumber: varchar('lead_number', { length: 32 }).notNull().unique(),
    contactName: varchar('contact_name', { length: 150 }).notNull(),
    companyName: varchar('company_name', { length: 180 }),
    email: varchar('email', { length: 255 }),
    phone: varchar('phone', { length: 30 }).notNull(),
    city: varchar('city', { length: 80 }),
    buildingName: varchar('building_name', { length: 180 }),
    requirementType: leadRequirementTypeEnum('requirement_type').default('new_installation').notNull(),
    elevatorCount: integer('elevator_count').default(1).notNull(),
    estimatedValue: numeric('estimated_value', { precision: 14, scale: 2 }).default('0').notNull(),
    sourceId: uuid('source_id').references(() => leadSources.id, { onDelete: 'set null' }),
    assignedEmployeeId: uuid('assigned_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    stage: leadStageEnum('stage').default('new').notNull(),
    lostReason: text('lost_reason'),
    nextFollowUpDate: date('next_follow_up_date'),
    convertedCustomerId: uuid('converted_customer_id'),
    convertedAt: timestamp('converted_at', { withTimezone: true }),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_leads_stage').on(table.stage),
    index('idx_leads_phone').on(table.phone),
    index('idx_leads_deleted_at').on(table.deletedAt),
  ],
);

export const leadFollowUps = pgTable(
  'lead_follow_ups',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    leadId: uuid('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    followUpType: followUpTypeEnum('follow_up_type').default('call').notNull(),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }).notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    outcome: text('outcome'),
    status: followUpStatusEnum('status').default('scheduled').notNull(),
    assignedEmployeeId: uuid('assigned_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_lead_follow_ups_lead_id').on(table.leadId)],
);
