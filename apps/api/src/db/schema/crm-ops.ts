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
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { amcContracts } from './amc.js';
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';
import { crmCustomerTypeEnum, crmPriorityEnum, leads } from './crm.js';
import { customers, elevators, sites } from './customers.js';
import { employees } from './hr.js';
import { users } from './identity.js';
import { mediaAssets } from './media.js';

export const enquiryCategoryEnum = pgEnum('crm_enquiry_category', [
  'new_installation',
  'elevator_amc',
  'elevator_repair',
  'elevator_modernization',
  'elevator_replacement',
  'emergency_breakdown',
  'maintenance_contract',
  'other',
]);

export const enquiryStageEnum = pgEnum('crm_enquiry_stage', [
  'new',
  'assigned',
  'contacted',
  'requirement_understood',
  'site_visit_required',
  'site_inspection',
  'quotation_preparation',
  'quotation_sent',
  'negotiation',
  'converted',
  'lost',
]);

export const pipelineStageEnum = pgEnum('crm_pipeline_stage', [
  'new_lead',
  'contacted',
  'qualified',
  'site_visit',
  'requirement_confirmed',
  'quotation_preparation',
  'quotation_sent',
  'negotiation',
  'won',
  'lost',
]);

export const crmSiteVisitPurposeEnum = pgEnum('crm_site_visit_purpose', [
  'initial_visit',
  'technical_inspection',
  'elevator_survey',
  'amc_inspection',
  'quotation_discussion',
  'negotiation_meeting',
  'followup_visit',
]);

export const crmSiteVisitStatusEnum = pgEnum('crm_site_visit_status', [
  'scheduled',
  'completed',
  'rescheduled',
  'cancelled',
]);

export const crmCommunicationTypeEnum = pgEnum('crm_communication_type', [
  'phone_call',
  'whatsapp',
  'email',
  'meeting',
  'site_visit',
  'internal_note',
  'other',
]);

export const amcOpportunityStatusEnum = pgEnum('crm_amc_opportunity_status', [
  'upcoming_expiry',
  'renewal_reminder',
  'customer_contacted',
  'requirement_confirmed',
  'amc_quotation',
  'negotiation',
  'renewed',
  'lost',
]);

export const crmServiceCatalogue = pgTable('crm_service_catalogue', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 150 }).notNull().unique(),
  category: enquiryCategoryEnum('category').default('new_installation').notNull(),
  description: text('description'),
  defaultPriceReference: numeric('default_price_reference', { precision: 14, scale: 2 }),
  isActive: boolean('is_active').default(true).notNull(),
  ...actorColumns,
  ...auditTimestamps,
});

export const crmLostReasons = pgTable('crm_lost_reasons', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 48 }).notNull().unique(),
  label: varchar('label', { length: 150 }).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  ...auditTimestamps,
});

export const crmEnquiries = pgTable(
  'crm_enquiries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    enquiryNumber: varchar('enquiry_number', { length: 32 }).notNull().unique(),
    enquiryDate: date('enquiry_date').notNull(),
    leadId: uuid('lead_id').references(() => leads.id, { onDelete: 'set null' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    contactPerson: varchar('contact_person', { length: 150 }).notNull(),
    contactPhone: varchar('contact_phone', { length: 30 }),
    enquiryType: enquiryCategoryEnum('enquiry_type').default('new_installation').notNull(),
    interestedServiceId: uuid('interested_service_id').references(() => crmServiceCatalogue.id, {
      onDelete: 'set null',
    }),
    buildingType: crmCustomerTypeEnum('building_type').default('commercial_building').notNull(),
    floorsCount: integer('floors_count').default(5).notNull(),
    elevatorsCount: integer('elevators_count').default(1).notNull(),
    elevatorCapacityKg: integer('elevator_capacity_kg'),
    elevatorSpeedMps: varchar('elevator_speed_mps', { length: 32 }),
    siteLocation: varchar('site_location', { length: 300 }),
    budget: numeric('budget', { precision: 14, scale: 2 }).default('0').notNull(),
    expectedRequirementDate: date('expected_requirement_date'),
    description: text('description'),
    assignedEmployeeId: uuid('assigned_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    priority: crmPriorityEnum('priority').default('normal').notNull(),
    stage: enquiryStageEnum('stage').default('new').notNull(),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_crm_enquiries_stage').on(table.stage),
    index('idx_crm_enquiries_customer').on(table.customerId),
    index('idx_crm_enquiries_lead').on(table.leadId),
  ],
);

export const crmOpportunities = pgTable(
  'crm_opportunities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    opportunityNumber: varchar('opportunity_number', { length: 32 }).notNull().unique(),
    opportunityName: varchar('opportunity_name', { length: 200 }).notNull(),
    leadId: uuid('lead_id').references(() => leads.id, { onDelete: 'set null' }),
    enquiryId: uuid('enquiry_id').references(() => crmEnquiries.id, { onDelete: 'set null' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    serviceCategory: enquiryCategoryEnum('service_category').default('new_installation').notNull(),
    serviceCatalogueId: uuid('service_catalogue_id').references(() => crmServiceCatalogue.id, {
      onDelete: 'set null',
    }),
    estimatedValue: numeric('estimated_value', { precision: 14, scale: 2 }).default('0').notNull(),
    expectedClosingDate: date('expected_closing_date'),
    assignedEmployeeId: uuid('assigned_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    probabilityPercent: integer('probability_percent').default(10).notNull(),
    stage: pipelineStageEnum('stage').default('new_lead').notNull(),
    competitorInfo: text('competitor_info'),
    lostReasonCategory: varchar('lost_reason_category', { length: 64 }),
    lostReason: text('lost_reason'),
    orderConfirmationRef: varchar('order_confirmation_ref', { length: 120 }),
    wonAt: timestamp('won_at', { withTimezone: true }),
    lostAt: timestamp('lost_at', { withTimezone: true }),
    remarks: text('remarks'),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_crm_opps_stage').on(table.stage),
    index('idx_crm_opps_lead').on(table.leadId),
    index('idx_crm_opps_customer').on(table.customerId),
  ],
);

export const crmOpportunityHistory = pgTable(
  'crm_opportunity_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    opportunityId: uuid('opportunity_id')
      .notNull()
      .references(() => crmOpportunities.id, { onDelete: 'cascade' }),
    fromStage: varchar('from_stage', { length: 48 }),
    toStage: varchar('to_stage', { length: 48 }).notNull(),
    remarks: text('remarks'),
    changedByUserId: uuid('changed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_crm_opp_hist_opp').on(table.opportunityId)],
);

export const crmSiteVisits = pgTable(
  'crm_site_visits',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    visitNumber: varchar('visit_number', { length: 32 }).notNull().unique(),
    leadId: uuid('lead_id').references(() => leads.id, { onDelete: 'set null' }),
    enquiryId: uuid('enquiry_id').references(() => crmEnquiries.id, { onDelete: 'set null' }),
    opportunityId: uuid('opportunity_id').references(() => crmOpportunities.id, {
      onDelete: 'set null',
    }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    siteId: uuid('site_id').references(() => sites.id, { onDelete: 'set null' }),
    visitDate: date('visit_date').notNull(),
    visitTime: varchar('visit_time', { length: 16 }),
    assignedEmployeeId: uuid('assigned_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    supportingEmployeeId: uuid('supporting_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    purpose: crmSiteVisitPurposeEnum('purpose').default('technical_inspection').notNull(),
    status: crmSiteVisitStatusEnum('status').default('scheduled').notNull(),
    buildingInfo: text('building_info'),
    elevatorInfo: text('elevator_info'),
    customerRequirements: text('customer_requirements'),
    existingCondition: text('existing_condition'),
    technicalObservations: text('technical_observations'),
    requiredWork: text('required_work'),
    estimatedMaterial: text('estimated_material'),
    recommendation: text('recommendation'),
    nextAction: text('next_action'),
    photoMediaIds: jsonb('photo_media_ids').$type<string[]>().default([]).notNull(),
    remarks: text('remarks'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_crm_site_visits_date').on(table.visitDate),
    index('idx_crm_site_visits_lead').on(table.leadId),
    index('idx_crm_site_visits_customer').on(table.customerId),
  ],
);

export const crmCommunications = pgTable(
  'crm_communications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    leadId: uuid('lead_id').references(() => leads.id, { onDelete: 'set null' }),
    enquiryId: uuid('enquiry_id').references(() => crmEnquiries.id, { onDelete: 'set null' }),
    opportunityId: uuid('opportunity_id').references(() => crmOpportunities.id, {
      onDelete: 'set null',
    }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    followUpId: uuid('follow_up_id'),
    employeeId: uuid('employee_id').references(() => employees.id, { onDelete: 'set null' }),
    communicationType: crmCommunicationTypeEnum('communication_type').default('phone_call').notNull(),
    communicationAt: timestamp('communication_at', { withTimezone: true }).defaultNow().notNull(),
    summary: text('summary').notNull(),
    outcome: text('outcome'),
    nextAction: text('next_action'),
    attachmentMediaId: uuid('attachment_media_id').references(() => mediaAssets.id, {
      onDelete: 'set null',
    }),
    isInternal: boolean('is_internal').default(false).notNull(),
    remarks: text('remarks'),
    authorUserId: uuid('author_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_crm_comms_lead').on(table.leadId),
    index('idx_crm_comms_customer').on(table.customerId),
  ],
);

export const crmAmcOpportunities = pgTable(
  'crm_amc_opportunities',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    opportunityNumber: varchar('opportunity_number', { length: 32 }).notNull().unique(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    siteId: uuid('site_id').references(() => sites.id, { onDelete: 'set null' }),
    elevatorId: uuid('elevator_id').references(() => elevators.id, { onDelete: 'set null' }),
    existingContractId: uuid('existing_contract_id').references(() => amcContracts.id, {
      onDelete: 'set null',
    }),
    renewedContractId: uuid('renewed_contract_id').references(() => amcContracts.id, {
      onDelete: 'set null',
    }),
    existingProvider: varchar('existing_provider', { length: 150 }),
    currentExpiryDate: date('current_expiry_date'),
    proposedAmcType: varchar('proposed_amc_type', { length: 40 }).default('comprehensive').notNull(),
    elevatorsCount: integer('elevators_count').default(1).notNull(),
    expectedAmount: numeric('expected_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    assignedEmployeeId: uuid('assigned_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    nextFollowUpDate: date('next_follow_up_date'),
    status: amcOpportunityStatusEnum('status').default('upcoming_expiry').notNull(),
    lostReason: text('lost_reason'),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_crm_amc_opps_customer').on(table.customerId),
    index('idx_crm_amc_opps_status').on(table.status),
  ],
);

export const crmActivityLogs = pgTable(
  'crm_activity_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    entityType: varchar('entity_type', { length: 64 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    action: varchar('action', { length: 64 }).notNull(),
    previousValue: jsonb('previous_value'),
    newValue: jsonb('new_value'),
    remarks: text('remarks'),
    requestId: varchar('request_id', { length: 64 }),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_crm_activity_entity').on(table.entityType, table.entityId),
    index('idx_crm_activity_created').on(table.createdAt),
  ],
);
