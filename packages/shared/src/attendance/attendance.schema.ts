import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';
import { isoDateSchema, optionalIsoDateSchema } from '../hr/hr.schema.js';
import { deltaSyncQueryShape, optimisticLockShape } from '../mobile/mobile.schema.js';

export const ATTENDANCE_STATUSES = [
  'present',
  'absent',
  'half_day',
  'late',
  'on_leave',
  'holiday',
  'weekend',
  'wfh',
] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const HOLIDAY_TYPES = ['national', 'regional', 'company'] as const;
export type HolidayType = (typeof HOLIDAY_TYPES)[number];

export const LEAVE_REQUEST_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'] as const;
export type LeaveRequestStatus = (typeof LEAVE_REQUEST_STATUSES)[number];

export const createShiftSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Use uppercase letters, numbers, hyphens, or underscores')
    .optional()
    .or(z.literal('')),
  name: z.string().trim().min(2, 'Shift name is required').max(120),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
  graceMinutes: z.number().int().min(0).max(120),
  breakMinutes: z.number().int().min(0).max(240).default(60),
  weeklyOffDays: z.array(z.number().int().min(0).max(6)).min(0).max(7).default([0]),
  overtimeEnabled: z.boolean().default(false),
  overtimeRateMultiplier: z.number().min(1).max(4).default(1.5),
  isActive: z.boolean(),
});
export type CreateShiftInput = z.infer<typeof createShiftSchema>;

export const updateShiftSchema = createShiftSchema.partial();
export type UpdateShiftInput = z.infer<typeof updateShiftSchema>;

export const createShiftChangeRequestSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  requestedShiftId: z.string().uuid('Select requested shift'),
  effectiveDate: isoDateSchema,
  reason: z.string().trim().min(3, 'Reason is required').max(500),
});
export type CreateShiftChangeRequestInput = z.infer<typeof createShiftChangeRequestSchema>;

export const reviewShiftChangeRequestSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  reviewRemarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type ReviewShiftChangeRequestInput = z.infer<typeof reviewShiftChangeRequestSchema>;

export const createHolidaySchema = z.object({
  name: z.string().trim().min(2, 'Holiday name is required').max(150),
  holidayDate: isoDateSchema,
  departmentId: z.string().uuid().nullable().optional(),
  holidayType: z.enum(HOLIDAY_TYPES),
  isOptional: z.boolean(),
  description: z.string().trim().max(500).optional().or(z.literal('')),
});
export type CreateHolidayInput = z.infer<typeof createHolidaySchema>;

export const updateHolidaySchema = createHolidaySchema.partial();
export type UpdateHolidayInput = z.infer<typeof updateHolidaySchema>;

export const attendanceCheckInSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  attendanceDate: isoDateSchema,
  shiftId: z.string().uuid().nullable().optional(),
  checkInTime: z.string().trim().optional(),
  isFieldVisit: z.boolean().optional().default(false),
  siteId: z.string().uuid().nullable().optional(),
  taskId: z.string().uuid().nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  accuracyMeters: z.number().min(0).max(50_000).nullable().optional(),
  altitudeMeters: z.number().min(-1000).max(20_000).nullable().optional(),
  isMockLocation: z.boolean().optional(),
  capturedAt: z.string().datetime({ offset: true }).optional(),
  deviceId: z.string().trim().min(1).max(128).optional(),
  appVersion: z.string().trim().min(1).max(40).optional(),
  status: z.enum(['present', 'wfh']).optional().default('present'),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type AttendanceCheckInInput = z.infer<typeof attendanceCheckInSchema>;

export const attendanceCheckOutSchema = z.object({
  checkOutTime: z.string().trim().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  accuracyMeters: z.number().min(0).max(50_000).nullable().optional(),
  altitudeMeters: z.number().min(-1000).max(20_000).nullable().optional(),
  isMockLocation: z.boolean().optional(),
  capturedAt: z.string().datetime({ offset: true }).optional(),
  deviceId: z.string().trim().min(1).max(128).optional(),
  appVersion: z.string().trim().min(1).max(40).optional(),
  ...optimisticLockShape,
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type AttendanceCheckOutInput = z.infer<typeof attendanceCheckOutSchema>;

export const attendanceCorrectionSchema = z.object({
  status: z.enum(ATTENDANCE_STATUSES),
  checkInAt: z.string().trim().nullable().optional(),
  checkOutAt: z.string().trim().nullable().optional(),
  overtimeApproved: z.boolean().optional(),
  correctionReason: z.string().trim().min(3, 'Correction reason is required').max(500),
});
export type AttendanceCorrectionInput = z.infer<typeof attendanceCorrectionSchema>;

export const createAttendanceCorrectionRequestSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  attendanceRecordId: z.string().uuid().nullable().optional(),
  attendanceDate: isoDateSchema,
  requestedStatus: z.enum(ATTENDANCE_STATUSES),
  requestedCheckInAt: z.string().trim().nullable().optional(),
  requestedCheckOutAt: z.string().trim().nullable().optional(),
  reason: z.string().trim().min(3, 'Reason is required').max(500),
});
export type CreateAttendanceCorrectionRequestInput = z.infer<
  typeof createAttendanceCorrectionRequestSchema
>;

export const createMyAttendanceCorrectionRequestSchema =
  createAttendanceCorrectionRequestSchema.omit({ employeeId: true });
export type CreateMyAttendanceCorrectionRequestInput = z.infer<
  typeof createMyAttendanceCorrectionRequestSchema
>;

export const reviewAttendanceCorrectionRequestSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  reviewRemarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type ReviewAttendanceCorrectionRequestInput = z.infer<
  typeof reviewAttendanceCorrectionRequestSchema
>;

export const listAttendanceQuerySchema = paginationQuerySchema
  .extend({
    status: z.enum(['all', ...ATTENDANCE_STATUSES]).default('all'),
    attendanceDate: optionalIsoDateSchema,
    fromDate: optionalIsoDateSchema,
    toDate: optionalIsoDateSchema,
    departmentId: z.string().uuid().optional(),
    employeeId: z.string().uuid().optional(),
    shiftId: z.string().uuid().optional(),
    isFieldVisit: z.enum(['all', 'true', 'false']).default('all'),
    ...deltaSyncQueryShape,
  })
  .refine((data) => !data.fromDate || !data.toDate || data.fromDate <= data.toDate, {
    message: 'From date cannot be after to date',
    path: ['fromDate'],
  });
export type ListAttendanceQuery = z.infer<typeof listAttendanceQuerySchema>;

export const createLeaveTypeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Use uppercase letters, numbers, hyphens, or underscores')
    .optional()
    .or(z.literal('')),
  name: z.string().trim().min(2).max(100),
  annualQuotaDays: z.number().int().min(0).max(365),
  isPaid: z.boolean(),
  allowHalfDay: z.boolean().default(true),
  requiresDocument: z.boolean().default(false),
  isActive: z.boolean(),
});
export type CreateLeaveTypeInput = z.infer<typeof createLeaveTypeSchema>;

export const updateLeaveTypeSchema = createLeaveTypeSchema.partial();
export type UpdateLeaveTypeInput = z.infer<typeof updateLeaveTypeSchema>;

export const createLeaveRequestSchema = z
  .object({
    employeeId: z.string().uuid('Select an employee'),
    leaveTypeId: z.string().uuid('Select a leave type'),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    isHalfDay: z.boolean().default(false),
    halfDaySession: z.enum(['first_half', 'second_half']).nullable().optional(),
    supportingMediaId: z.string().uuid().nullable().optional(),
    reason: z.string().trim().min(3, 'Reason is required').max(1000),
  })
  .refine((data) => data.endDate >= data.startDate, {
    path: ['endDate'],
    message: 'End date cannot be earlier than start date',
  })
  .refine((data) => !data.isHalfDay || data.startDate === data.endDate, {
    path: ['endDate'],
    message: 'Half-day leave must be for a single date',
  });
export type CreateLeaveRequestInput = z.infer<typeof createLeaveRequestSchema>;

export const reviewLeaveRequestSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  reviewRemarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type ReviewLeaveRequestInput = z.infer<typeof reviewLeaveRequestSchema>;

export const adjustLeaveBalanceSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  leaveTypeId: z.string().uuid('Select a leave type'),
  year: z.number().int().min(2020).max(2100),
  allocatedDays: z.number().min(0).max(365),
  reason: z.string().trim().min(3, 'Reason is required').max(500),
});
export type AdjustLeaveBalanceInput = z.infer<typeof adjustLeaveBalanceSchema>;

export interface ShiftItem {
  id: string;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  graceMinutes: number;
  breakMinutes: number;
  weeklyOffDays: number[];
  overtimeEnabled: boolean;
  overtimeRateMultiplier: string;
  isActive: boolean;
  createdAt: string;
}

export interface ShiftChangeRequestItem {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  currentShiftId: string | null;
  currentShiftName: string | null;
  requestedShiftId: string;
  requestedShiftName: string;
  effectiveDate: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewRemarks: string | null;
  createdAt: string;
}

export interface HolidayItem {
  id: string;
  name: string;
  holidayDate: string;
  departmentId: string | null;
  departmentName: string | null;
  holidayType: HolidayType;
  isOptional: boolean;
  description: string | null;
  createdAt: string;
}

export interface AttendanceRecordItem {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  shiftId: string | null;
  shiftName: string | null;
  attendanceDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  workMinutes: number | null;
  lateMinutes: number;
  earlyDepartureMinutes: number;
  overtimeMinutes: number;
  overtimeApproved: boolean;
  isMissingPunch: boolean;
  isFieldVisit: boolean;
  siteId: string | null;
  taskId: string | null;
  checkInLat: string | null;
  checkInLng: string | null;
  checkOutLat: string | null;
  checkOutLng: string | null;
  status: AttendanceStatus;
  correctionReason: string | null;
  notes: string | null;
}

export interface AttendanceCorrectionRequestItem {
  id: string;
  attendanceRecordId: string | null;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  attendanceDate: string;
  originalStatus: AttendanceStatus | null;
  requestedStatus: AttendanceStatus;
  requestedCheckInAt: string | null;
  requestedCheckOutAt: string | null;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewRemarks: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface LeaveTypeItem {
  id: string;
  code: string;
  name: string;
  annualQuotaDays: number;
  isPaid: boolean;
  allowHalfDay: boolean;
  requiresDocument: boolean;
  isActive: boolean;
}

export interface LeaveBalanceItem {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  leaveTypeId: string;
  leaveTypeCode: string;
  leaveTypeName: string;
  isPaid: boolean;
  year: number;
  allocatedDays: string;
  usedDays: string;
  remainingDays: number;
}

export interface LeaveBalanceTransactionItem {
  id: string;
  employeeId: string;
  leaveTypeId: string;
  leaveTypeName: string;
  year: number;
  deltaDays: string;
  balanceAfter: string;
  transactionType: string;
  reason: string;
  createdAt: string;
}

export interface LeaveRequestItem {
  id: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  leaveTypeId: string;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  isHalfDay: boolean;
  halfDaySession: string | null;
  supportingMediaId: string | null;
  reason: string;
  status: LeaveRequestStatus;
  approvalStage: string;
  managerRemarks: string | null;
  reviewRemarks: string | null;
  reviewedAt: string | null;
  createdAt: string;
}
