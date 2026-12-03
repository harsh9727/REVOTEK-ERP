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
import { attendanceRecords } from './attendance.js';
import { actorColumns, auditTimestamps } from './base.js';
import { customers, elevators, sites } from './customers.js';
import { departments, employees } from './hr.js';
import { users } from './identity.js';
import { items, stockMovements, warehouses } from './inventory.js';
import { mediaAssets } from './media.js';
import {
  fieldTeams,
  taskCategoryEnum,
  taskPriorityEnum,
  tasks,
  taskTypeEnum,
} from './tasks.js';

export const checklistItemStatusEnum = pgEnum('task_checklist_item_status', [
  'pending',
  'completed',
  'not_applicable',
  'failed',
]);

export const materialRequestStatusEnum = pgEnum('task_material_request_status', [
  'requested',
  'approved',
  'rejected',
  'issued',
  'partially_returned',
  'closed',
]);

export const recurrenceFrequencyEnum = pgEnum('task_recurrence_frequency', [
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'half_yearly',
  'yearly',
  'custom',
]);

export const complaintSeverityEnum = pgEnum('service_complaint_severity', [
  'low',
  'normal',
  'high',
  'urgent',
  'emergency',
]);

export const complaintStatusEnum = pgEnum('service_complaint_status', [
  'open',
  'task_created',
  'in_progress',
  'resolved',
  'closed',
]);

export const serviceComplaints = pgTable(
  'service_complaints',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    complaintNumber: varchar('complaint_number', { length: 32 }).notNull().unique(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    siteId: uuid('site_id')
      .notNull()
      .references(() => sites.id, { onDelete: 'restrict' }),
    elevatorId: uuid('elevator_id').references(() => elevators.id, { onDelete: 'set null' }),
    amcContractId: uuid('amc_contract_id'),
    amcCoverageOutcome: varchar('amc_coverage_outcome', { length: 64 }),
    severity: complaintSeverityEnum('severity').default('high').notNull(),
    reportedByName: varchar('reported_by_name', { length: 150 }).notNull(),
    reportedByPhone: varchar('reported_by_phone', { length: 30 }).notNull(),
    complaintTitle: varchar('complaint_title', { length: 200 }).notNull(),
    description: text('description').notNull(),
    reportedAt: timestamp('reported_at', { withTimezone: true }).defaultNow().notNull(),
    status: complaintStatusEnum('status').default('open').notNull(),
    linkedTaskId: uuid('linked_task_id').references(() => tasks.id, { onDelete: 'set null' }),
    resolutionSummary: text('resolution_summary'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_service_complaints_customer').on(table.customerId),
    index('idx_service_complaints_status').on(table.status),
    index('idx_service_complaints_task').on(table.linkedTaskId),
  ],
);

export const taskSchedules = pgTable(
  'task_schedules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    scheduledDate: date('scheduled_date').notNull(),
    startTime: varchar('start_time', { length: 16 }),
    endTime: varchar('end_time', { length: 16 }),
    employeeId: uuid('employee_id').references(() => employees.id, { onDelete: 'set null' }),
    teamId: uuid('team_id').references(() => fieldTeams.id, { onDelete: 'set null' }),
    dispatchStatus: varchar('dispatch_status', { length: 32 }).default('scheduled').notNull(),
    dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
    dispatchedByUserId: uuid('dispatched_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    rescheduledFromId: uuid('rescheduled_from_id'),
    rescheduleReason: text('reschedule_reason'),
    dispatchRemarks: text('dispatch_remarks'),
    isActive: boolean('is_active').default(true).notNull(),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_task_schedules_task').on(table.taskId),
    index('idx_task_schedules_date_emp').on(table.scheduledDate, table.employeeId),
  ],
);

export const taskSiteVisits = pgTable(
  'task_site_visits',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    scheduleId: uuid('schedule_id').references(() => taskSchedules.id, { onDelete: 'set null' }),
    attendanceRecordId: uuid('attendance_record_id').references(() => attendanceRecords.id, {
      onDelete: 'set null',
    }),
    checkInAt: timestamp('check_in_at', { withTimezone: true }).defaultNow().notNull(),
    checkInLat: numeric('check_in_lat', { precision: 10, scale: 7 }),
    checkInLng: numeric('check_in_lng', { precision: 10, scale: 7 }),
    checkInRemarks: text('check_in_remarks'),
    checkInPhotoMediaId: uuid('check_in_photo_media_id').references(() => mediaAssets.id, {
      onDelete: 'set null',
    }),
    workStartedAt: timestamp('work_started_at', { withTimezone: true }),
    initialElevatorCondition: varchar('initial_elevator_condition', { length: 500 }),
    initialInspectionNotes: text('initial_inspection_notes'),
    problemObserved: text('problem_observed'),
    safetyInspectionPassed: boolean('safety_inspection_passed').default(true).notNull(),
    exceptionOverrideReason: text('exception_override_reason'),
    workCompletedAt: timestamp('work_completed_at', { withTimezone: true }),
    workPerformed: text('work_performed'),
    partsReplacedSummary: text('parts_replaced_summary'),
    testingResults: text('testing_results'),
    elevatorFinalCondition: varchar('elevator_final_condition', { length: 500 }),
    pendingIssues: text('pending_issues'),
    followUpRequired: boolean('follow_up_required').default(false).notNull(),
    nextVisitRequired: boolean('next_visit_required').default(false).notNull(),
    completionRemarks: text('completion_remarks'),
    checkOutAt: timestamp('check_out_at', { withTimezone: true }),
    checkOutLat: numeric('check_out_lat', { precision: 10, scale: 7 }),
    checkOutLng: numeric('check_out_lng', { precision: 10, scale: 7 }),
    siteDurationMinutes: integer('site_duration_minutes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_task_site_visits_task').on(table.taskId),
    index('idx_task_site_visits_emp').on(table.employeeId),
    index('idx_task_site_visits_checkin').on(table.checkInAt),
  ],
);

export const taskProgressUpdates = pgTable(
  'task_progress_updates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    siteVisitId: uuid('site_visit_id').references(() => taskSiteVisits.id, {
      onDelete: 'set null',
    }),
    employeeId: uuid('employee_id').references(() => employees.id, { onDelete: 'set null' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    workDescription: text('work_description').notNull(),
    completedActivities: text('completed_activities'),
    pendingActivities: text('pending_activities'),
    problemsFound: text('problems_found'),
    partsRequiredNotes: text('parts_required_notes'),
    additionalWorkRequired: text('additional_work_required'),
    customerCommunication: text('customer_communication'),
    progressPercent: integer('progress_percent').default(0).notNull(),
    remarks: text('remarks'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_task_progress_task').on(table.taskId)],
);

export const taskChecklistTemplates = pgTable(
  'task_checklist_templates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 150 }).notNull(),
    taskType: taskTypeEnum('task_type').notNull(),
    description: text('description'),
    isDefault: boolean('is_default').default(false).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_task_checklist_tpl_type').on(table.taskType)],
);

export const taskChecklistTemplateItems = pgTable(
  'task_checklist_template_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    templateId: uuid('template_id')
      .notNull()
      .references(() => taskChecklistTemplates.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 200 }).notNull(),
    sortOrder: integer('sort_order').default(1).notNull(),
    isRequired: boolean('is_required').default(true).notNull(),
    requiresPhoto: boolean('requires_photo').default(false).notNull(),
  },
  (table) => [index('idx_task_checklist_tpl_items_tpl').on(table.templateId)],
);

export const taskChecklists = pgTable(
  'task_checklists',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    templateId: uuid('template_id').references(() => taskChecklistTemplates.id, {
      onDelete: 'set null',
    }),
    title: varchar('title', { length: 150 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_task_checklists_task').on(table.taskId)],
);

export const taskChecklistItems = pgTable(
  'task_checklist_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    checklistId: uuid('checklist_id')
      .notNull()
      .references(() => taskChecklists.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 200 }).notNull(),
    sortOrder: integer('sort_order').default(1).notNull(),
    status: checklistItemStatusEnum('status').default('pending').notNull(),
    isRequired: boolean('is_required').default(true).notNull(),
    requiresPhoto: boolean('requires_photo').default(false).notNull(),
    remarks: text('remarks'),
    photoMediaId: uuid('photo_media_id').references(() => mediaAssets.id, { onDelete: 'set null' }),
    completedByEmployeeId: uuid('completed_by_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [index('idx_task_checklist_items_checklist').on(table.checklistId)],
);

export const taskMaterialRequests = pgTable(
  'task_material_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'restrict' }),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'restrict' }),
    requestedByEmployeeId: uuid('requested_by_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    requestedByUserId: uuid('requested_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    requestedQty: numeric('requested_qty', { precision: 14, scale: 2 }).notNull(),
    approvedQty: numeric('approved_qty', { precision: 14, scale: 2 }),
    issuedQty: numeric('issued_qty', { precision: 14, scale: 2 }),
    consumedQty: numeric('consumed_qty', { precision: 14, scale: 2 }),
    returnedQty: numeric('returned_qty', { precision: 14, scale: 2 }),
    damagedQty: numeric('damaged_qty', { precision: 14, scale: 2 }),
    status: materialRequestStatusEnum('status').default('requested').notNull(),
    approvedByUserId: uuid('approved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    issuedByUserId: uuid('issued_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    issuedAt: timestamp('issued_at', { withTimezone: true }),
    issueMovementId: uuid('issue_movement_id').references(() => stockMovements.id, {
      onDelete: 'set null',
    }),
    returnMovementId: uuid('return_movement_id').references(() => stockMovements.id, {
      onDelete: 'set null',
    }),
    remarks: text('remarks'),
    ...auditTimestamps,
  },
  (table) => [
    index('idx_task_mat_req_task').on(table.taskId),
    index('idx_task_mat_req_status').on(table.status),
  ],
);

export const taskCustomerConfirmations = pgTable(
  'task_customer_confirmations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    customerName: varchar('customer_name', { length: 150 }).notNull(),
    customerContact: varchar('customer_contact', { length: 40 }),
    confirmed: boolean('confirmed').default(true).notNull(),
    feedback: text('feedback'),
    remarks: text('remarks'),
    rating: integer('rating'),
    signatureMediaId: uuid('signature_media_id').references(() => mediaAssets.id, {
      onDelete: 'set null',
    }),
    unavailableOrRefusedReason: text('unavailable_or_refused_reason'),
    submittedForSupervisorReview: boolean('submitted_for_supervisor_review')
      .default(false)
      .notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }).defaultNow().notNull(),
    recordedByUserId: uuid('recorded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [index('idx_task_customer_conf_task').on(table.taskId)],
);

export const taskRecurringRules = pgTable(
  'task_recurring_rules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description'),
    taskCategory: taskCategoryEnum('task_category').default('field_service').notNull(),
    taskType: taskTypeEnum('task_type').default('amc_service').notNull(),
    priority: taskPriorityEnum('priority').default('normal').notNull(),
    frequency: recurrenceFrequencyEnum('frequency').default('monthly').notNull(),
    intervalDays: integer('interval_days'),
    startDate: date('start_date').notNull(),
    endDate: date('end_date'),
    nextRunDate: date('next_run_date').notNull(),
    lastRunAt: timestamp('last_run_at', { withTimezone: true }),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    siteId: uuid('site_id').references(() => sites.id, { onDelete: 'set null' }),
    elevatorId: uuid('elevator_id').references(() => elevators.id, { onDelete: 'set null' }),
    amcContractId: uuid('amc_contract_id').references(() => amcContracts.id, {
      onDelete: 'set null',
    }),
    assignedEmployeeId: uuid('assigned_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    teamId: uuid('team_id').references(() => fieldTeams.id, { onDelete: 'set null' }),
    isActive: boolean('is_active').default(true).notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_task_recurring_next_run').on(table.nextRunDate),
    index('idx_task_recurring_amc').on(table.amcContractId),
  ],
);

export const taskApprovals = pgTable(
  'task_approvals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    action: varchar('action', { length: 32 }).notNull(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    remarks: text('remarks'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_task_approvals_task').on(table.taskId)],
);

export const taskAuditLogs = pgTable(
  'task_audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    action: varchar('action', { length: 64 }).notNull(),
    previousValue: jsonb('previous_value'),
    newValue: jsonb('new_value'),
    reason: text('reason'),
    requestId: varchar('request_id', { length: 64 }),
    locationLat: numeric('location_lat', { precision: 10, scale: 7 }),
    locationLng: numeric('location_lng', { precision: 10, scale: 7 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_task_audit_logs_task').on(table.taskId),
    index('idx_task_audit_logs_created').on(table.createdAt),
  ],
);
