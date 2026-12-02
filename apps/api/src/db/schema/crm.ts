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
import { departments, employees } from './hr.js';

export const leadRequirementTypeEnum = pgEnum('lead_requirement_type', [
  'new_installation',
  'amc',
  'modernization',
  'repair',
  'other',
  'repair_maintenance',
  'replacement',
  'emergency_breakdown',
  'inspection',
  'spare_parts',
  'maintenance_contract',
]);

export const leadStageEnum = pgEnum('lead_stage', [
  'new',
  'contacted',
  'interested',
  'qualified',
  'site_visit_required',
  'site_visit_scheduled',
  'site_visit',
  'quotation_pending',
  'proposal_sent',
  'quotation_sent',
  'negotiation',
  'won',
  'lost',
  'not_interested',
  'on_hold',
]);

export const followUpTypeEnum = pgEnum('follow_up_type', [
  'call',
  'email',
  'site_visit',
  'meeting',
  'whatsapp',
  'first_contact',
  'quotation_followup',
  'payment_followup',
  'amc_renewal_followup',
  'general',
]);

export const followUpStatusEnum = pgEnum('follow_up_status', [
  'scheduled',
  'pending',
  'completed',
  'rescheduled',
  'cancelled',
  'missed',
]);

export const crmCustomerTypeEnum = pgEnum('crm_customer_type', [
  'individual',
  'residential_society',
  'builder_developer',
  'commercial_building',
  'hospital',
  'hotel',
  'office',
  'shopping_mall',
  'industrial_building',
  'government_organization',
  'other',
]);

export const crmPriorityEnum = pgEnum('crm_priority', ['low', 'normal', 'high', 'urgent']);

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
    leadDate: date('lead_date'),
    leadName: varchar('lead_name', { length: 180 }),
    contactName: varchar('contact_name', { length: 150 }).notNull(),
    companyName: varchar('company_name', { length: 180 }),
    email: varchar('email', { length: 255 }),
    phone: varchar('phone', { length: 30 }).notNull(),
    alternatePhone: varchar('alternate_phone', { length: 30 }),
    whatsappNumber: varchar('whatsapp_number', { length: 30 }),
    customerType: crmCustomerTypeEnum('customer_type').default('commercial_building').notNull(),
    address: text('address'),
    area: varchar('area', { length: 120 }),
    city: varchar('city', { length: 80 }),
    state: varchar('state', { length: 80 }),
    postalCode: varchar('postal_code', { length: 20 }),
    buildingName: varchar('building_name', { length: 180 }),
    requirementType: leadRequirementTypeEnum('requirement_type').default('new_installation').notNull(),
    interestedServiceId: uuid('interested_service_id'),
    elevatorCount: integer('elevator_count').default(1).notNull(),
    estimatedValue: numeric('estimated_value', { precision: 14, scale: 2 }).default('0').notNull(),
    expectedClosingDate: date('expected_closing_date'),
    sourceId: uuid('source_id').references(() => leadSources.id, { onDelete: 'set null' }),
    assignedEmployeeId: uuid('assigned_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    priority: crmPriorityEnum('priority').default('normal').notNull(),
    stage: leadStageEnum('stage').default('new').notNull(),
    lostReasonCategory: varchar('lost_reason_category', { length: 64 }),
    lostReason: text('lost_reason'),
    competitorName: varchar('competitor_name', { length: 150 }),
    nextFollowUpDate: date('next_follow_up_date'),
    convertedCustomerId: uuid('converted_customer_id'),
    convertedOpportunityId: uuid('converted_opportunity_id'),
    convertedAt: timestamp('converted_at', { withTimezone: true }),
    notes: text('notes'),
    internalRemarks: text('internal_remarks'),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_leads_stage').on(table.stage),
    index('idx_leads_phone').on(table.phone),
    index('idx_leads_assigned_emp').on(table.assignedEmployeeId),
    index('idx_leads_deleted_at').on(table.deletedAt),
  ],
);

export const leadFollowUps = pgTable(
  'lead_follow_ups',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    leadId: uuid('lead_id').references(() => leads.id, { onDelete: 'cascade' }),
    enquiryId: uuid('enquiry_id'),
    opportunityId: uuid('opportunity_id'),
    customerId: uuid('customer_id'),
    followUpType: followUpTypeEnum('follow_up_type').default('call').notNull(),
    communicationMethod: varchar('communication_method', { length: 40 }),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }).notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    discussionSummary: text('discussion_summary'),
    customerResponse: text('customer_response'),
    outcome: text('outcome'),
    nextFollowUpDate: date('next_follow_up_date'),
    nextFollowUpTime: varchar('next_follow_up_time', { length: 16 }),
    status: followUpStatusEnum('status').default('scheduled').notNull(),
    remarks: text('remarks'),
    assignedEmployeeId: uuid('assigned_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_lead_follow_ups_lead_id').on(table.leadId),
    index('idx_lead_follow_ups_customer_id').on(table.customerId),
    index('idx_lead_follow_ups_status').on(table.status),
  ],
);
