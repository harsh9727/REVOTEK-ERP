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
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { actorColumns, auditTimestamps } from './base.js';
import { departments, designations, employees } from './hr.js';
import { users } from './identity.js';
import { items, stockMovements, warehouses } from './inventory.js';
import { mediaAssets } from './media.js';

export const recruitmentJobStatusEnum = pgEnum('recruitment_job_status', [
  'open',
  'on_hold',
  'closed',
]);

export const candidateStageEnum = pgEnum('candidate_stage', [
  'applied',
  'shortlisted',
  'interview_scheduled',
  'interview_completed',
  'selected',
  'rejected',
  'offer_released',
  'joined',
]);

export const interviewStatusEnum = pgEnum('interview_status', [
  'scheduled',
  'completed',
  'cancelled',
  'no_show',
]);

export const exitStatusEnum = pgEnum('employee_exit_status', [
  'submitted',
  'manager_approved',
  'hr_approved',
  'clearance_pending',
  'completed',
  'withdrawn',
]);

export const skillLevelEnum = pgEnum('employee_skill_level', [
  'beginner',
  'intermediate',
  'expert',
]);

export const assetAllocationStatusEnum = pgEnum('asset_allocation_status', [
  'allocated',
  'returned',
  'damaged',
  'lost',
]);

export const recruitmentJobs = pgTable(
  'recruitment_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    jobCode: varchar('job_code', { length: 32 }).notNull().unique(),
    title: varchar('title', { length: 150 }).notNull(),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    designationId: uuid('designation_id').references(() => designations.id, {
      onDelete: 'set null',
    }),
    requiredExperience: varchar('required_experience', { length: 80 }),
    requiredSkills: text('required_skills'),
    description: text('description').notNull(),
    openingsCount: integer('openings_count').default(1).notNull(),
    status: recruitmentJobStatusEnum('status').default('open').notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_recruitment_jobs_status').on(table.status)],
);

export const recruitmentCandidates = pgTable(
  'recruitment_candidates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    jobId: uuid('job_id')
      .notNull()
      .references(() => recruitmentJobs.id, { onDelete: 'cascade' }),
    candidateName: varchar('candidate_name', { length: 150 }).notNull(),
    email: varchar('email', { length: 255 }).notNull(),
    phone: varchar('phone', { length: 30 }).notNull(),
    experienceSummary: varchar('experience_summary', { length: 255 }),
    skills: text('skills'),
    resumeMediaId: uuid('resume_media_id').references(() => mediaAssets.id, {
      onDelete: 'set null',
    }),
    appliedDate: date('applied_date').notNull(),
    stage: candidateStageEnum('stage').default('applied').notNull(),
    linkedEmployeeId: uuid('linked_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    uniqueIndex('uq_candidate_job_email').on(table.jobId, table.email),
    index('idx_candidates_stage').on(table.stage),
  ],
);

export const candidateInterviews = pgTable(
  'candidate_interviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    candidateId: uuid('candidate_id')
      .notNull()
      .references(() => recruitmentCandidates.id, { onDelete: 'cascade' }),
    interviewerEmployeeId: uuid('interviewer_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }).notNull(),
    mode: varchar('mode', { length: 32 }).default('in_person').notNull(),
    locationOrLink: varchar('location_or_link', { length: 255 }),
    feedback: text('feedback'),
    rating: integer('rating'),
    status: interviewStatusEnum('status').default('scheduled').notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_interviews_candidate').on(table.candidateId)],
);

export const employeeOnboardings = pgTable('employee_onboardings', {
  id: uuid('id').defaultRandom().primaryKey(),
  employeeId: uuid('employee_id')
    .notNull()
    .unique()
    .references(() => employees.id, { onDelete: 'cascade' }),
  status: varchar('status', { length: 24 }).default('in_progress').notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  notes: text('notes'),
  ...actorColumns,
  ...auditTimestamps,
});

export const onboardingChecklistItems = pgTable(
  'onboarding_checklist_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    onboardingId: uuid('onboarding_id')
      .notNull()
      .references(() => employeeOnboardings.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    taskKey: varchar('task_key', { length: 64 }).notNull(),
    title: varchar('title', { length: 160 }).notNull(),
    category: varchar('category', { length: 48 }).notNull(),
    assignedToUserId: uuid('assigned_to_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    isCompleted: boolean('is_completed').default(false).notNull(),
    completedByUserId: uuid('completed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    dueDate: date('due_date'),
    remarks: text('remarks'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_onboarding_items_emp').on(table.employeeId)],
);

export const employeeExits = pgTable(
  'employee_exits',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    resignationDate: date('resignation_date').notNull(),
    noticePeriodDays: integer('notice_period_days').default(30).notNull(),
    lastWorkingDay: date('last_working_day').notNull(),
    reason: text('reason').notNull(),
    status: exitStatusEnum('status').default('submitted').notNull(),
    exitInterviewNotes: text('exit_interview_notes'),
    assetsReturned: boolean('assets_returned').default(false).notNull(),
    toolsReturned: boolean('tools_returned').default(false).notNull(),
    pendingTasksCleared: boolean('pending_tasks_cleared').default(false).notNull(),
    outstandingAdvanceAmount: numeric('outstanding_advance_amount', { precision: 12, scale: 2 })
      .default('0')
      .notNull(),
    finalSettlementAmount: numeric('final_settlement_amount', { precision: 12, scale: 2 })
      .default('0')
      .notNull(),
    settlementStatus: varchar('settlement_status', { length: 24 }).default('pending').notNull(),
    relievingLetterNumber: varchar('relieving_letter_number', { length: 48 }),
    experienceLetterNumber: varchar('experience_letter_number', { length: 48 }),
    approvedByUserId: uuid('approved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_employee_exits_emp').on(table.employeeId)],
);

export const performanceGoals = pgTable(
  'performance_goals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    reviewPeriod: varchar('review_period', { length: 64 }).notNull(),
    title: varchar('title', { length: 180 }).notNull(),
    targetValue: numeric('target_value', { precision: 12, scale: 2 }).default('1').notNull(),
    achievedValue: numeric('achieved_value', { precision: 12, scale: 2 }).default('0').notNull(),
    unit: varchar('unit', { length: 32 }).default('count').notNull(),
    status: varchar('status', { length: 24 }).default('active').notNull(),
    dueDate: date('due_date'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_performance_goals_emp').on(table.employeeId)],
);

export const skills = pgTable('skills', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull().unique(),
  category: varchar('category', { length: 64 }).default('technical').notNull(),
  description: text('description'),
  isActive: boolean('is_active').default(true).notNull(),
  ...actorColumns,
  ...auditTimestamps,
});

export const employeeSkills = pgTable(
  'employee_skills',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    skillId: uuid('skill_id')
      .notNull()
      .references(() => skills.id, { onDelete: 'cascade' }),
    level: skillLevelEnum('level').default('beginner').notNull(),
    assessedDate: date('assessed_date').notNull(),
    assessedByEmployeeId: uuid('assessed_by_employee_id').references(() => employees.id, {
      onDelete: 'set null',
    }),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [uniqueIndex('uq_emp_skill').on(table.employeeId, table.skillId)],
);

export const trainingPrograms = pgTable('training_programs', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  title: varchar('title', { length: 160 }).notNull(),
  skillId: uuid('skill_id').references(() => skills.id, { onDelete: 'set null' }),
  trainerName: varchar('trainer_name', { length: 120 }).notNull(),
  scheduledDate: date('scheduled_date').notNull(),
  durationHours: numeric('duration_hours', { precision: 5, scale: 1 }).default('2').notNull(),
  location: varchar('location', { length: 120 }),
  status: varchar('status', { length: 24 }).default('scheduled').notNull(),
  description: text('description'),
  ...actorColumns,
  ...auditTimestamps,
});

export const trainingEnrollments = pgTable(
  'training_enrollments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    programId: uuid('program_id')
      .notNull()
      .references(() => trainingPrograms.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    attendanceStatus: varchar('attendance_status', { length: 24 }).default('enrolled').notNull(),
    assessmentScore: integer('assessment_score'),
    assessmentResult: varchar('assessment_result', { length: 24 }).default('pending').notNull(),
    certificateMediaId: uuid('certificate_media_id').references(() => mediaAssets.id, {
      onDelete: 'set null',
    }),
    certificateIssuedDate: date('certificate_issued_date'),
    certificateExpiryDate: date('certificate_expiry_date'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [uniqueIndex('uq_training_program_emp').on(table.programId, table.employeeId)],
);

export const employeeAssetAllocations = pgTable(
  'employee_asset_allocations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    allocationNumber: varchar('allocation_number', { length: 32 }).notNull().unique(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'restrict' }),
    warehouseId: uuid('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'restrict' }),
    category: varchar('category', { length: 40 }).default('tool').notNull(),
    serialNumber: varchar('serial_number', { length: 80 }),
    quantity: numeric('quantity', { precision: 12, scale: 2 }).default('1').notNull(),
    allocatedDate: date('allocated_date').notNull(),
    expectedReturnDate: date('expected_return_date'),
    returnedDate: date('returned_date'),
    conditionOnIssue: varchar('condition_on_issue', { length: 80 }).default('good').notNull(),
    conditionOnReturn: varchar('condition_on_return', { length: 80 }),
    acknowledgedByEmployee: boolean('acknowledged_by_employee').default(false).notNull(),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    status: assetAllocationStatusEnum('status').default('allocated').notNull(),
    issueMovementId: uuid('issue_movement_id').references(() => stockMovements.id, {
      onDelete: 'set null',
    }),
    returnMovementId: uuid('return_movement_id').references(() => stockMovements.id, {
      onDelete: 'set null',
    }),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_emp_assets_employee').on(table.employeeId),
    index('idx_emp_assets_status').on(table.status),
  ],
);
