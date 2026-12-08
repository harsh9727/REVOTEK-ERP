import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { amcContracts, amcVisits } from './amc.js';
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';
import { customers, elevators, sites } from './customers.js';
import { departments, employees } from './hr.js';
import { users } from './identity.js';
import { mediaAssets } from './media.js';

export const taskCategoryEnum = pgEnum('task_category', [
  'office',
  'field_service',
  'project_installation',
]);

export const taskTypeEnum = pgEnum('task_type', [
  'installation',
  'amc_service',
  'breakdown_repair',
  'modernization',
  'inspection',
  'site_survey',
  'general',
  'general_office',
  'hr_task',
  'accounts_task',
  'sales_followup',
  'customer_followup',
  'documentation',
  'purchase_followup',
  'inventory_work',
  'admin_task',
  'internal_meeting',
  'emergency_breakdown',
  'elevator_repair',
  'preventive_maintenance',
  'routine_inspection',
  'testing_commissioning',
  'safety_inspection',
  'material_delivery',
  'material_replacement',
  'revisit',
  'technical_inspection',
  'material_planning',
  'material_dispatch',
  'installation_prep',
  'mechanical_install',
  'electrical_install',
  'controller_config',
  'door_install',
  'handover',
  'custom',
]);

export const taskPriorityEnum = pgEnum('task_priority', [
  'low',
  'normal',
  'medium',
  'high',
  'urgent',
  'emergency',
]);

export const taskSourceEnum = pgEnum('task_source', [
  'manual',
  'customer_complaint',
  'amc_schedule',
  'installation_project',
  'modernization_project',
  'internal_department',
  'followup',
  'recurring_task',
]);

export const taskStatusEnum = pgEnum('task_status', [
  'draft',
  'new',
  'pending',
  'assigned',
  'accepted',
  'scheduled',
  'dispatched',
  'in_progress',
  'on_hold',
  'pending_material',
  'pending_customer',
  'completed',
  'submitted_for_review',
  'approved',
  'verified',
  'reopened',
  'cancelled',
]);

export const assignmentAcceptanceEnum = pgEnum('task_assignment_acceptance', [
  'pending',
  'accepted',
  'rejected',
  'clarification_requested',
  'reassignment_requested',
]);

export const taskAttachmentCategoryEnum = pgEnum('task_attachment_category', [
  'before_work',
  'during_work',
  'after_work',
  'inspection_report',
  'customer_document',
  'technical_report',
  'video',
  'other',
]);

export const taskDependencyTypeEnum = pgEnum('task_dependency_type', ['blocks', 'related']);

export const taskCustomTypes = pgTable(
  'task_custom_types',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: varchar('code', { length: 40 }).notNull().unique(),
    name: varchar('name', { length: 120 }).notNull().unique(),
    category: taskCategoryEnum('category').default('office').notNull(),
    description: text('description'),
    defaultSlaMinutes: integer('default_sla_minutes'),
    isActive: boolean('is_active').default(true).notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_task_custom_types_category').on(table.category)],
);

export const fieldTeams = pgTable(
  'field_teams',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 120 }).notNull().unique(),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    teamLeaderEmployeeId: uuid('team_leader_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    description: text('description'),
    isActive: boolean('is_active').default(true).notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_field_teams_dept').on(table.departmentId)],
);

export const fieldTeamMembers = pgTable(
  'field_team_members',
  {
    teamId: uuid('team_id')
      .notNull()
      .references(() => fieldTeams.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.teamId, table.employeeId] }),
    index('idx_field_team_members_emp').on(table.employeeId),
  ],
);

export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskNumber: varchar('task_number', { length: 32 }).notNull().unique(),
    title: varchar('title', { length: 200 }).notNull(),
    description: text('description'),
    taskCategory: taskCategoryEnum('task_category').default('office').notNull(),
    taskType: taskTypeEnum('task_type').default('general').notNull(),
    customTaskTypeId: uuid('custom_task_type_id').references(() => taskCustomTypes.id, {
      onDelete: 'set null',
    }),
    priority: taskPriorityEnum('priority').default('medium').notNull(),
    status: taskStatusEnum('status').default('pending').notNull(),
    source: taskSourceEnum('source').default('manual').notNull(),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    siteId: uuid('site_id').references(() => sites.id, { onDelete: 'set null' }),
    elevatorId: uuid('elevator_id').references(() => elevators.id, { onDelete: 'set null' }),
    amcContractId: uuid('amc_contract_id').references(() => amcContracts.id, {
      onDelete: 'set null',
    }),
    amcVisitId: uuid('amc_visit_id').references(() => amcVisits.id, { onDelete: 'set null' }),
    complaintId: uuid('complaint_id'),
    leadId: uuid('lead_id'),
    enquiryId: uuid('enquiry_id'),
    opportunityId: uuid('opportunity_id'),
    followUpId: uuid('follow_up_id'),
    crmSiteVisitId: uuid('crm_site_visit_id'),
    amcOpportunityId: uuid('amc_opportunity_id'),
    parentTaskId: uuid('parent_task_id'),
    teamId: uuid('team_id').references(() => fieldTeams.id, { onDelete: 'set null' }),
    teamLeaderEmployeeId: uuid('team_leader_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    supervisorEmployeeId: uuid('supervisor_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    dueDate: date('due_date').notNull(),
    expectedStartDate: date('expected_start_date'),
    expectedEndDate: date('expected_end_date'),
    scheduledVisitDate: date('scheduled_visit_date'),
    expectedArrivalTime: varchar('expected_arrival_time', { length: 16 }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    siteName: varchar('site_name', { length: 180 }),
    siteAddress: text('site_address'),
    contactPerson: varchar('contact_person', { length: 150 }),
    contactPhone: varchar('contact_phone', { length: 30 }),
    estimatedMinutes: integer('estimated_minutes'),
    internalRemarks: text('internal_remarks'),
    isEmergency: boolean('is_emergency').default(false).notNull(),
    escalationLevel: integer('escalation_level').default(0).notNull(),
    escalatedAt: timestamp('escalated_at', { withTimezone: true }),
    slaResponseMinutes: integer('sla_response_minutes'),
    slaResolutionMinutes: integer('sla_resolution_minutes'),
    firstAssignedAt: timestamp('first_assigned_at', { withTimezone: true }),
    dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
    firstCheckedInAt: timestamp('first_checked_in_at', { withTimezone: true }),
    workStartedAt: timestamp('work_started_at', { withTimezone: true }),
    submittedForReviewAt: timestamp('submitted_for_review_at', { withTimezone: true }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    approvedByUserId: uuid('approved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    recurringRuleId: uuid('recurring_rule_id'),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_tasks_status').on(table.status),
    index('idx_tasks_priority').on(table.priority),
    index('idx_tasks_category').on(table.taskCategory),
    index('idx_tasks_due_date').on(table.dueDate),
    index('idx_tasks_scheduled_visit').on(table.scheduledVisitDate),
    index('idx_tasks_department').on(table.departmentId),
    index('idx_tasks_customer').on(table.customerId),
    index('idx_tasks_site').on(table.siteId),
    index('idx_tasks_parent').on(table.parentTaskId),
    index('idx_tasks_complaint').on(table.complaintId),
    index('idx_tasks_amc_visit').on(table.amcVisitId),
    uniqueIndex('uq_tasks_active_amc_visit')
      .on(table.amcVisitId)
      .where(sql`${table.amcVisitId} IS NOT NULL AND ${table.deletedAt} IS NULL`),
    index('idx_tasks_emergency').on(table.isEmergency),
    index('idx_tasks_deleted_at').on(table.deletedAt),
  ],
);

export const taskAssignments = pgTable(
  'task_assignments',
  {
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    role: varchar('role', { length: 32 }).default('assignee').notNull(),
    isPrimary: boolean('is_primary').default(false).notNull(),
    instructions: text('instructions'),
    acceptanceStatus: assignmentAcceptanceEnum('acceptance_status').default('pending').notNull(),
    acceptanceRemarks: text('acceptance_remarks'),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
    assignedBy: uuid('assigned_by'),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.taskId, table.employeeId] }),
    index('idx_task_assignments_employee_id').on(table.employeeId),
    index('idx_task_assignments_acceptance').on(table.acceptanceStatus),
  ],
);

export const taskAssignmentHistory = pgTable(
  'task_assignment_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id').references(() => employees.id, { onDelete: 'set null' }),
    teamId: uuid('team_id').references(() => fieldTeams.id, { onDelete: 'set null' }),
    role: varchar('role', { length: 32 }),
    action: varchar('action', { length: 48 }).notNull(),
    reason: text('reason'),
    overrideFlag: boolean('override_flag').default(false).notNull(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_task_assign_hist_task').on(table.taskId)],
);

export const taskStatusHistory = pgTable(
  'task_status_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    fromStatus: varchar('from_status', { length: 32 }),
    toStatus: varchar('to_status', { length: 32 }).notNull(),
    remarks: text('remarks'),
    changedByUserId: uuid('changed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_task_status_history_task_id').on(table.taskId)],
);

export const taskComments = pgTable(
  'task_comments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    parentCommentId: uuid('parent_comment_id'),
    isInternal: boolean('is_internal').default(true).notNull(),
    authorUserId: uuid('author_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    comment: text('comment').notNull(),
    editedAt: timestamp('edited_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_task_comments_task_id').on(table.taskId)],
);

export const taskAttachments = pgTable(
  'task_attachments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    mediaAssetId: uuid('media_asset_id')
      .notNull()
      .references(() => mediaAssets.id, { onDelete: 'cascade' }),
    attachmentCategory: taskAttachmentCategoryEnum('attachment_category').default('other').notNull(),
    caption: varchar('caption', { length: 255 }),
    uploadedByUserId: uuid('uploaded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_task_attachments_task_id').on(table.taskId)],
);

export const taskDependencies = pgTable(
  'task_dependencies',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    taskId: uuid('task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    dependsOnTaskId: uuid('depends_on_task_id')
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    dependencyType: taskDependencyTypeEnum('dependency_type').default('blocks').notNull(),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_task_dependencies_task').on(table.taskId),
    index('idx_task_dependencies_prereq').on(table.dependsOnTaskId),
  ],
);
