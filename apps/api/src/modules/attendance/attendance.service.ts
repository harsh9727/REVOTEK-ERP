import type {
  AttendanceCheckInInput,
  AttendanceCheckOutInput,
  AttendanceCorrectionInput,
  CreateHolidayInput,
  CreateLeaveRequestInput,
  CreateLeaveTypeInput,
  CreateShiftInput,
  ListAttendanceQuery,
  PaginationMeta,
  ReviewLeaveRequestInput,
  UpdateShiftInput,
} from '@revotek/shared';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { hrRepository } from '../hr/hr.repository.js';
import { attendanceRepository } from './attendance.repository.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

export const attendanceService = {
  // Shifts
  async listShifts() {
    return attendanceRepository.listShifts();
  },

  async createShift(input: CreateShiftInput, meta: ActorMeta) {
    if (await attendanceRepository.findShiftByCode(input.code)) {
      throw new ConflictError('Shift code already exists');
    }
    const created = await attendanceRepository.createShift(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'attendance.shift_create',
      entityType: 'shift',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateShift(id: string, input: UpdateShiftInput, meta: ActorMeta) {
    const updated = await attendanceRepository.updateShift(id, input, meta.actorUserId);
    if (!updated) throw new NotFoundError('Shift not found');
    return updated;
  },

  // Holidays
  async listHolidays() {
    return attendanceRepository.listHolidays();
  },

  async createHoliday(input: CreateHolidayInput, meta: ActorMeta) {
    if (await attendanceRepository.findHolidayByDate(input.holidayDate)) {
      throw new ConflictError('A holiday is already configured for this date');
    }
    const created = await attendanceRepository.createHoliday(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'attendance.holiday_create',
      entityType: 'holiday',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  // Attendance Check-In / Check-Out / Correction
  async listAttendance(
    query: ListAttendanceQuery,
  ): Promise<{ items: Awaited<ReturnType<typeof attendanceRepository.listAttendance>>['items']; pagination: PaginationMeta }> {
    const { items, totalItems } = await attendanceRepository.listAttendance(query);
    return {
      items,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
      },
    };
  },

  async checkIn(input: AttendanceCheckInInput, meta: ActorMeta) {
    const emp = await hrRepository.findEmployeeById(input.employeeId);
    if (!emp) throw new NotFoundError('Employee not found');

    const existing = await attendanceRepository.findAttendanceByEmployeeAndDate(
      input.employeeId,
      input.attendanceDate,
    );
    if (existing) {
      throw new ConflictError('Employee already has an attendance check-in for this date');
    }

    const checkInAt = input.checkInTime ? new Date(input.checkInTime) : new Date();
    if (Number.isNaN(checkInAt.getTime())) {
      throw new BadRequestError('Invalid check-in timestamp');
    }

    const created = await attendanceRepository.insertCheckIn({
      employeeId: input.employeeId,
      shiftId: input.shiftId ?? null,
      attendanceDate: input.attendanceDate,
      checkInAt,
      notes: input.notes || null,
      actorUserId: meta.actorUserId,
    });

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'attendance.check_in',
      entityType: 'attendance_record',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async checkOut(recordId: string, input: AttendanceCheckOutInput, meta: ActorMeta) {
    const existing = await attendanceRepository.findAttendanceById(recordId);
    if (!existing) throw new NotFoundError('Attendance record not found');
    if (!existing.checkInAt) {
      throw new BadRequestError('Cannot check out before check-in');
    }
    if (existing.checkOutAt) {
      throw new ConflictError('Employee has already checked out for this record');
    }

    const checkOutAt = input.checkOutTime ? new Date(input.checkOutTime) : new Date();
    if (Number.isNaN(checkOutAt.getTime())) {
      throw new BadRequestError('Invalid check-out timestamp');
    }
    if (checkOutAt.getTime() < existing.checkInAt.getTime()) {
      throw new BadRequestError('Check-out time cannot be earlier than check-in time');
    }

    const workMinutes = Math.round((checkOutAt.getTime() - existing.checkInAt.getTime()) / 60_000);
    const updated = await attendanceRepository.updateCheckOut(
      recordId,
      checkOutAt,
      workMinutes,
      input.notes ?? null,
      meta.actorUserId,
    );

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'attendance.check_out',
      entityType: 'attendance_record',
      entityId: recordId,
      beforeData: existing,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async correctAttendance(recordId: string, input: AttendanceCorrectionInput, meta: ActorMeta) {
    const existing = await attendanceRepository.findAttendanceById(recordId);
    if (!existing) throw new NotFoundError('Attendance record not found');

    const checkInAt =
      input.checkInAt === undefined
        ? existing.checkInAt
        : input.checkInAt === null
          ? null
          : new Date(input.checkInAt);
    const checkOutAt =
      input.checkOutAt === undefined
        ? existing.checkOutAt
        : input.checkOutAt === null
          ? null
          : new Date(input.checkOutAt);

    if (checkInAt && checkOutAt && checkOutAt.getTime() < checkInAt.getTime()) {
      throw new BadRequestError('Corrected check-out cannot be earlier than check-in');
    }

    const workMinutes =
      checkInAt && checkOutAt
        ? Math.round((checkOutAt.getTime() - checkInAt.getTime()) / 60_000)
        : null;

    const updated = await attendanceRepository.correctAttendance(recordId, {
      status: input.status,
      checkInAt,
      checkOutAt,
      workMinutes,
      correctionReason: input.correctionReason,
      actorUserId: meta.actorUserId,
    });

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'attendance.correct',
      entityType: 'attendance_record',
      entityId: recordId,
      beforeData: existing,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  // Leave Types & Requests
  async listLeaveTypes() {
    return attendanceRepository.listLeaveTypes();
  },

  async createLeaveType(input: CreateLeaveTypeInput, meta: ActorMeta) {
    if (await attendanceRepository.findLeaveTypeByCode(input.code)) {
      throw new ConflictError('Leave type code already exists');
    }
    const created = await attendanceRepository.createLeaveType(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'leave.type_create',
      entityType: 'leave_type',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async listLeaveRequests() {
    return attendanceRepository.listLeaveRequests();
  },

  async createLeaveRequest(input: CreateLeaveRequestInput, meta: ActorMeta) {
    const emp = await hrRepository.findEmployeeById(input.employeeId);
    if (!emp) throw new NotFoundError('Employee not found');

    const leaveType = await attendanceRepository.findLeaveTypeById(input.leaveTypeId);
    if (!leaveType || !leaveType.isActive) {
      throw new BadRequestError('Selected leave type is invalid or inactive');
    }

    if (input.startDate > input.endDate) {
      throw new BadRequestError('Start date cannot be later than end date');
    }

    if (await attendanceRepository.hasOverlappingLeave(input.employeeId, input.startDate, input.endDate)) {
      throw new ConflictError('Employee already has a pending or approved leave overlapping these dates');
    }

    const startMs = Date.parse(input.startDate);
    const endMs = Date.parse(input.endDate);
    const totalDays = Math.floor((endMs - startMs) / 86_400_000) + 1;

    const created = await attendanceRepository.createLeaveRequest(
      { ...input, totalDays },
      meta.actorUserId,
    );

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'leave.request_create',
      entityType: 'leave_request',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async reviewLeaveRequest(
    requestId: string,
    input: ReviewLeaveRequestInput,
    meta: ActorMeta,
  ) {
    const existing = await attendanceRepository.findLeaveRequestById(requestId);
    if (!existing) throw new NotFoundError('Leave request not found');

    if (existing.status !== 'pending') {
      throw new ConflictError(`Leave request has already been ${existing.status}`);
    }

    const updated = await attendanceRepository.reviewLeaveRequestTransaction({
      leaveRequestId: requestId,
      decision: input.decision,
      reviewRemarks: input.reviewRemarks || null,
      reviewerUserId: meta.actorUserId,
    });

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `leave.request_${input.decision}`,
      entityType: 'leave_request',
      entityId: requestId,
      beforeData: existing,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },
};
