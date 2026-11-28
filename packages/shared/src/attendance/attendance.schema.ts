import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';

export const ATTENDANCE_STATUSES = [
  'present',
  'absent',
  'half_day',
  'late',
  'on_leave',
  'holiday',
  'weekend',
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
    .regex(/^[A-Z0-9_-]+$/, 'Use uppercase letters, numbers, hyphens, or underscores'),
  name: z.string().trim().min(2, 'Shift name is required').max(120),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
  graceMinutes: z.number().int().min(0).max(120),
  isActive: z.boolean(),
});
export type CreateShiftInput = z.infer<typeof createShiftSchema>;

export const updateShiftSchema = createShiftSchema.partial();
export type UpdateShiftInput = z.infer<typeof updateShiftSchema>;

export const createHolidaySchema = z.object({
  name: z.string().trim().min(2, 'Holiday name is required').max(150),
  holidayDate: z.string().trim().min(1, 'Date is required'),
  holidayType: z.enum(HOLIDAY_TYPES),
  isOptional: z.boolean(),
  description: z.string().trim().max(500).optional().or(z.literal('')),
});
export type CreateHolidayInput = z.infer<typeof createHolidaySchema>;

export const attendanceCheckInSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  attendanceDate: z.string().trim().min(1, 'Date is required'),
  shiftId: z.string().uuid().nullable().optional(),
  checkInTime: z.string().trim().optional(),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type AttendanceCheckInInput = z.infer<typeof attendanceCheckInSchema>;

export const attendanceCheckOutSchema = z.object({
  checkOutTime: z.string().trim().optional(),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type AttendanceCheckOutInput = z.infer<typeof attendanceCheckOutSchema>;

export const attendanceCorrectionSchema = z.object({
  status: z.enum(ATTENDANCE_STATUSES),
  checkInAt: z.string().trim().nullable().optional(),
  checkOutAt: z.string().trim().nullable().optional(),
  correctionReason: z.string().trim().min(3, 'Correction reason is required').max(500),
});
export type AttendanceCorrectionInput = z.infer<typeof attendanceCorrectionSchema>;

export const listAttendanceQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['all', ...ATTENDANCE_STATUSES]).default('all'),
  attendanceDate: z.string().trim().optional(),
  employeeId: z.string().uuid().optional(),
});
export type ListAttendanceQuery = z.infer<typeof listAttendanceQuerySchema>;

export const createLeaveTypeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Use uppercase letters, numbers, hyphens, or underscores'),
  name: z.string().trim().min(2).max(100),
  annualQuotaDays: z.number().int().min(0).max(365),
  isPaid: z.boolean(),
  isActive: z.boolean(),
});
export type CreateLeaveTypeInput = z.infer<typeof createLeaveTypeSchema>;

export const createLeaveRequestSchema = z.object({
  employeeId: z.string().uuid('Select an employee'),
  leaveTypeId: z.string().uuid('Select a leave type'),
  startDate: z.string().trim().min(1, 'Start date is required'),
  endDate: z.string().trim().min(1, 'End date is required'),
  reason: z.string().trim().min(3, 'Reason is required').max(1000),
});
export type CreateLeaveRequestInput = z.infer<typeof createLeaveRequestSchema>;

export const reviewLeaveRequestSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  reviewRemarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type ReviewLeaveRequestInput = z.infer<typeof reviewLeaveRequestSchema>;

export interface ShiftItem {
  id: string;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  graceMinutes: number;
  isActive: boolean;
  createdAt: string;
}

export interface HolidayItem {
  id: string;
  name: string;
  holidayDate: string;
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
  status: AttendanceStatus;
  correctionReason: string | null;
  notes: string | null;
}

export interface LeaveTypeItem {
  id: string;
  code: string;
  name: string;
  annualQuotaDays: number;
  isPaid: boolean;
  isActive: boolean;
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
  reason: string;
  status: LeaveRequestStatus;
  reviewRemarks: string | null;
  reviewedAt: string | null;
  createdAt: string;
}
