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
import { actorColumns, auditTimestamps } from './base.js';
import { departments, employees } from './hr.js';
import { users } from './identity.js';
import { mediaAssets } from './media.js';

export const attendanceStatusEnum = pgEnum('attendance_status', [
  'present',
  'absent',
  'half_day',
  'late',
  'on_leave',
  'holiday',
  'weekend',
  'wfh',
]);

export const holidayTypeEnum = pgEnum('holiday_type', ['national', 'regional', 'company']);

export const leaveRequestStatusEnum = pgEnum('leave_request_status', [
  'pending',
  'approved',
  'rejected',
  'cancelled',
]);

export const approvalDecisionEnum = pgEnum('hr_approval_decision', [
  'pending',
  'approved',
  'rejected',
]);

export const shifts = pgTable('shifts', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  startTime: varchar('start_time', { length: 8 }).notNull(),
  endTime: varchar('end_time', { length: 8 }).notNull(),
  graceMinutes: integer('grace_minutes').default(15).notNull(),
  breakMinutes: integer('break_minutes').default(60).notNull(),
  weeklyOffDays: jsonb('weekly_off_days').$type<number[]>().default([0]).notNull(),
  overtimeEnabled: boolean('overtime_enabled').default(false).notNull(),
  overtimeRateMultiplier: numeric('overtime_rate_multiplier', { precision: 4, scale: 2 })
    .default('1.50')
    .notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  ...actorColumns,
  ...auditTimestamps,
});

export const shiftChangeRequests = pgTable(
  'shift_change_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    currentShiftId: uuid('current_shift_id').references(() => shifts.id, { onDelete: 'set null' }),
    requestedShiftId: uuid('requested_shift_id')
      .notNull()
      .references(() => shifts.id, { onDelete: 'restrict' }),
    effectiveDate: date('effective_date').notNull(),
    reason: text('reason').notNull(),
    status: approvalDecisionEnum('status').default('pending').notNull(),
    reviewedByUserId: uuid('reviewed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewRemarks: text('review_remarks'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_shift_change_req_emp').on(table.employeeId),
    index('idx_shift_change_req_status').on(table.status),
  ],
);

export const holidays = pgTable(
  'holidays',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 150 }).notNull(),
    holidayDate: date('holiday_date').notNull(),
    departmentId: uuid('department_id').references(() => departments.id, { onDelete: 'set null' }),
    holidayType: holidayTypeEnum('holiday_type').default('company').notNull(),
    isOptional: boolean('is_optional').default(false).notNull(),
    description: text('description'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_holidays_date').on(table.holidayDate),
    index('idx_holidays_dept_date').on(table.departmentId, table.holidayDate),
  ],
);

export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    shiftId: uuid('shift_id').references(() => shifts.id, { onDelete: 'set null' }),
    attendanceDate: date('attendance_date').notNull(),
    checkInAt: timestamp('check_in_at', { withTimezone: true }),
    checkOutAt: timestamp('check_out_at', { withTimezone: true }),
    workMinutes: integer('work_minutes'),
    lateMinutes: integer('late_minutes').default(0).notNull(),
    earlyDepartureMinutes: integer('early_departure_minutes').default(0).notNull(),
    overtimeMinutes: integer('overtime_minutes').default(0).notNull(),
    overtimeApproved: boolean('overtime_approved').default(false).notNull(),
    isMissingPunch: boolean('is_missing_punch').default(false).notNull(),
    isFieldVisit: boolean('is_field_visit').default(false).notNull(),
    siteId: uuid('site_id'),
    taskId: uuid('task_id'),
    checkInLat: numeric('check_in_lat', { precision: 10, scale: 7 }),
    checkInLng: numeric('check_in_lng', { precision: 10, scale: 7 }),
    checkOutLat: numeric('check_out_lat', { precision: 10, scale: 7 }),
    checkOutLng: numeric('check_out_lng', { precision: 10, scale: 7 }),
    status: attendanceStatusEnum('status').default('present').notNull(),
    correctionReason: text('correction_reason'),
    correctedByUserId: uuid('corrected_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    notes: text('notes'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    uniqueIndex('uq_attendance_employee_date').on(table.employeeId, table.attendanceDate),
    index('idx_attendance_date').on(table.attendanceDate),
    index('idx_attendance_status').on(table.status),
  ],
);

export const attendanceCorrectionRequests = pgTable(
  'attendance_correction_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    attendanceRecordId: uuid('attendance_record_id').references(() => attendanceRecords.id, {
      onDelete: 'set null',
    }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    attendanceDate: date('attendance_date').notNull(),
    originalStatus: attendanceStatusEnum('original_status'),
    originalCheckInAt: timestamp('original_check_in_at', { withTimezone: true }),
    originalCheckOutAt: timestamp('original_check_out_at', { withTimezone: true }),
    requestedStatus: attendanceStatusEnum('requested_status').notNull(),
    requestedCheckInAt: timestamp('requested_check_in_at', { withTimezone: true }),
    requestedCheckOutAt: timestamp('requested_check_out_at', { withTimezone: true }),
    reason: text('reason').notNull(),
    status: approvalDecisionEnum('status').default('pending').notNull(),
    reviewedByUserId: uuid('reviewed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewRemarks: text('review_remarks'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_att_correction_emp').on(table.employeeId),
    index('idx_att_correction_status').on(table.status),
  ],
);

export const leaveTypes = pgTable('leave_types', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 100 }).notNull(),
  annualQuotaDays: integer('annual_quota_days').default(12).notNull(),
  isPaid: boolean('is_paid').default(true).notNull(),
  allowHalfDay: boolean('allow_half_day').default(true).notNull(),
  requiresDocument: boolean('requires_document').default(false).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  ...actorColumns,
  ...auditTimestamps,
});

export const leaveBalances = pgTable(
  'leave_balances',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    leaveTypeId: uuid('leave_type_id')
      .notNull()
      .references(() => leaveTypes.id, { onDelete: 'cascade' }),
    year: integer('year').notNull(),
    allocatedDays: numeric('allocated_days', { precision: 5, scale: 1 }).default('0').notNull(),
    usedDays: numeric('used_days', { precision: 5, scale: 1 }).default('0').notNull(),
    ...auditTimestamps,
  },
  (table) => [
    uniqueIndex('uq_leave_balance_emp_type_year').on(
      table.employeeId,
      table.leaveTypeId,
      table.year,
    ),
  ],
);

export const leaveBalanceTransactions = pgTable(
  'leave_balance_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    leaveBalanceId: uuid('leave_balance_id')
      .notNull()
      .references(() => leaveBalances.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    leaveTypeId: uuid('leave_type_id')
      .notNull()
      .references(() => leaveTypes.id, { onDelete: 'cascade' }),
    year: integer('year').notNull(),
    deltaDays: numeric('delta_days', { precision: 5, scale: 1 }).notNull(),
    balanceAfter: numeric('balance_after', { precision: 5, scale: 1 }).notNull(),
    transactionType: varchar('transaction_type', { length: 40 }).notNull(),
    referenceId: uuid('reference_id'),
    reason: text('reason').notNull(),
    createdBy: uuid('created_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_leave_balance_tx_emp').on(table.employeeId, table.year)],
);

export const leaveRequests = pgTable(
  'leave_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    leaveTypeId: uuid('leave_type_id')
      .notNull()
      .references(() => leaveTypes.id, { onDelete: 'restrict' }),
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
    totalDays: numeric('total_days', { precision: 5, scale: 1 }).notNull(),
    isHalfDay: boolean('is_half_day').default(false).notNull(),
    halfDaySession: varchar('half_day_session', { length: 16 }),
    reason: text('reason').notNull(),
    supportingMediaId: uuid('supporting_media_id').references(() => mediaAssets.id, {
      onDelete: 'set null',
    }),
    status: leaveRequestStatusEnum('status').default('pending').notNull(),
    approvalStage: varchar('approval_stage', { length: 32 }).default('pending_manager').notNull(),
    managerApprovedByUserId: uuid('manager_approved_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    managerApprovedAt: timestamp('manager_approved_at', { withTimezone: true }),
    managerRemarks: text('manager_remarks'),
    reviewedByUserId: uuid('reviewed_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewRemarks: text('review_remarks'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_leave_requests_employee_id').on(table.employeeId),
    index('idx_leave_requests_status').on(table.status),
  ],
);
