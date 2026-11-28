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
import { employees } from './hr.js';
import { users } from './identity.js';

export const attendanceStatusEnum = pgEnum('attendance_status', [
  'present',
  'absent',
  'half_day',
  'late',
  'on_leave',
  'holiday',
  'weekend',
]);

export const holidayTypeEnum = pgEnum('holiday_type', ['national', 'regional', 'company']);

export const leaveRequestStatusEnum = pgEnum('leave_request_status', [
  'pending',
  'approved',
  'rejected',
  'cancelled',
]);

export const shifts = pgTable('shifts', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  startTime: varchar('start_time', { length: 8 }).notNull(),
  endTime: varchar('end_time', { length: 8 }).notNull(),
  graceMinutes: integer('grace_minutes').default(15).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  ...actorColumns,
  ...auditTimestamps,
});

export const holidays = pgTable(
  'holidays',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: varchar('name', { length: 150 }).notNull(),
    holidayDate: date('holiday_date').notNull().unique(),
    holidayType: holidayTypeEnum('holiday_type').default('company').notNull(),
    isOptional: boolean('is_optional').default(false).notNull(),
    description: text('description'),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_holidays_date').on(table.holidayDate)],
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

export const leaveTypes = pgTable('leave_types', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: varchar('code', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 100 }).notNull(),
  annualQuotaDays: integer('annual_quota_days').default(12).notNull(),
  isPaid: boolean('is_paid').default(true).notNull(),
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
    totalDays: integer('total_days').notNull(),
    reason: text('reason').notNull(),
    status: leaveRequestStatusEnum('status').default('pending').notNull(),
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
