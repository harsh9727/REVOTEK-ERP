import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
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

export const amcContractTypeEnum = pgEnum('amc_contract_type', [
  'new',
  'renewal',
  'upgrade',
  'takeover',
]);

export const amcBillingFrequencyEnum = pgEnum('amc_billing_frequency', [
  'monthly',
  'quarterly',
  'half_yearly',
  'annual',
  'one_time',
  'custom',
]);

export const amcVisitFrequencyEnum = pgEnum('amc_visit_frequency', [
  'weekly',
  'fortnightly',
  'monthly',
  'bi_monthly',
  'quarterly',
  'half_yearly',
  'yearly',
  'custom',
]);

export const amcStatusEnum = pgEnum('amc_status', [
  'draft',
  'pending_approval',
  'active',
  'on_hold',
  'expired',
  'renewed',
  'terminated',
  'cancelled',
]);

export const amcVisitStatusEnum = pgEnum('amc_visit_status', [
  'scheduled',
  'assigned',
  'in_progress',
  'completed',
  'verified',
  'missed',
  'rescheduled',
  'cancelled',
]);

export const amcVisitTypeEnum = pgEnum('amc_visit_type', [
  'preventive_maintenance',
  'breakdown',
  'emergency',
  'inspection',
  'safety_audit',
  'callback',
]);

export const amcDiscountTypeEnum = pgEnum('amc_discount_type', ['none', 'percent', 'fixed']);

export const amcScheduleModeEnum = pgEnum('amc_schedule_mode', ['per_elevator', 'grouped_site']);

export const amcContracts = pgTable(
  'amc_contracts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    contractNumber: varchar('contract_number', { length: 32 }).notNull().unique(),
    contractType: amcContractTypeEnum('contract_type').default('new').notNull(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    siteId: uuid('site_id')
      .notNull()
      .references(() => sites.id, { onDelete: 'restrict' }),
    buildingId: uuid('building_id'),
    packageId: uuid('package_id'),
    planType: amcPlanTypeEnum('plan_type').default('comprehensive').notNull(),
    billingFrequency: amcBillingFrequencyEnum('billing_frequency').default('quarterly').notNull(),
    visitFrequency: amcVisitFrequencyEnum('visit_frequency').default('monthly').notNull(),
    customVisitIntervalDays: integer('custom_visit_interval_days'),
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
    baseAmount: numeric('base_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    discountType: amcDiscountTypeEnum('discount_type').default('none').notNull(),
    discountValue: numeric('discount_value', { precision: 14, scale: 2 }).default('0').notNull(),
    taxRatePercent: numeric('tax_rate_percent', { precision: 5, scale: 2 }).default('18').notNull(),
    taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).default('0').notNull(),
    isInterstateGst: boolean('is_interstate_gst').default(false).notNull(),
    contractValue: numeric('contract_value', { precision: 14, scale: 2 }).default('0').notNull(),
    status: amcStatusEnum('status').default('active').notNull(),
    technicianEmployeeId: uuid('technician_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    backupTechnicianEmployeeId: uuid('backup_technician_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    salesOwnerId: uuid('sales_owner_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    supervisorEmployeeId: uuid('supervisor_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    sparePartsIncluded: boolean('spare_parts_included').default(false).notNull(),
    emergencyCalloutIncluded: boolean('emergency_callout_included').default(true).notNull(),
    includedCalloutsCount: integer('included_callouts_count').default(0).notNull(),
    responseSlaHours: integer('response_sla_hours').default(4).notNull(),
    resolutionSlaHours: integer('resolution_sla_hours').default(24).notNull(),
    preferredVisitDay: integer('preferred_visit_day'),
    scheduleMode: amcScheduleModeEnum('schedule_mode').default('per_elevator').notNull(),
    autoRenewal: boolean('auto_renewal').default(false).notNull(),
    checklistTemplateId: uuid('checklist_template_id'),
    sourceEstimateId: uuid('source_estimate_id'),
    sourceAmcOpportunityId: uuid('source_amc_opportunity_id'),
    signedDocumentMediaId: uuid('signed_document_media_id'),
    coverageScope: text('coverage_scope'),
    exclusions: text('exclusions'),
    paymentTerms: text('payment_terms'),
    slaNotes: text('sla_notes'),
    renewedFromContractId: uuid('renewed_from_contract_id'),
    approvedByUserId: uuid('approved_by_user_id'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    terminatedAt: timestamp('terminated_at', { withTimezone: true }),
    terminationReason: text('termination_reason'),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_amc_contracts_status').on(table.status),
    index('idx_amc_contracts_end_date').on(table.endDate),
    index('idx_amc_contracts_customer_id').on(table.customerId),
    index('idx_amc_contracts_technician_id').on(table.technicianEmployeeId),
    index('idx_amc_contracts_sales_owner_id').on(table.salesOwnerId),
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
    allocatedValue: numeric('allocated_value', { precision: 14, scale: 2 }),
    notes: text('notes'),
    addedAt: timestamp('added_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.amcContractId, table.elevatorId] })],
);

export const amcVisits = pgTable(
  'amc_visits',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    visitNumber: varchar('visit_number', { length: 32 }).unique(),
    visitGroupCode: varchar('visit_group_code', { length: 48 }),
    amcContractId: uuid('amc_contract_id')
      .notNull()
      .references(() => amcContracts.id, { onDelete: 'cascade' }),
    elevatorId: uuid('elevator_id').references(() => elevators.id, { onDelete: 'set null' }),
    visitType: amcVisitTypeEnum('visit_type').default('preventive_maintenance').notNull(),
    scheduledDate: date('scheduled_date').notNull(),
    rescheduledFromDate: date('rescheduled_from_date'),
    rescheduleReason: text('reschedule_reason'),
    completedDate: date('completed_date'),
    assignedEmployeeId: uuid('assigned_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    linkedTaskId: uuid('linked_task_id'),
    status: amcVisitStatusEnum('status').default('scheduled').notNull(),
    technicianSummary: text('technician_summary'),
    elevatorConditionOnExit: varchar('elevator_condition_on_exit', { length: 160 }),
    checklistSummary: jsonb('checklist_summary').$type<Record<string, unknown>>(),
    customerConfirmed: boolean('customer_confirmed'),
    verifiedByUserId: uuid('verified_by_user_id'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    verificationRemarks: text('verification_remarks'),
    remarks: text('remarks'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_amc_visits_contract_id').on(table.amcContractId),
    index('idx_amc_visits_scheduled_date').on(table.scheduledDate),
    index('idx_amc_visits_status').on(table.status),
    index('idx_amc_visits_assigned_emp').on(table.assignedEmployeeId),
    uniqueIndex('uq_amc_visit_contract_elevator_date_type').on(
      table.amcContractId,
      table.elevatorId,
      table.scheduledDate,
      table.visitType,
    ),
  ],
);
