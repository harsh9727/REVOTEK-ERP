import type {
  AdjustLeaveBalanceInput,
  AttendanceCheckInInput,
  AttendanceCheckOutInput,
  AttendanceCorrectionInput,
  CreateAttendanceCorrectionRequestInput,
  CreateMyAttendanceCorrectionRequestInput,
  CreateHolidayInput,
  CreateLeaveRequestInput,
  CreateLeaveTypeInput,
  CreateShiftChangeRequestInput,
  CreateShiftInput,
  ListAttendanceQuery,
  ReviewAttendanceCorrectionRequestInput,
  ReviewLeaveRequestInput,
  ReviewShiftChangeRequestInput,
  UpdateShiftInput,
} from '@revotek/shared';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { hrRepository } from '../hr/hr.repository.js';
import { hrService } from '../hr/hr.service.js';
import { recordActionLocationEvent } from '../mobile/location.service.js';
import { dispatchDomainEvent } from '../notifications/notification-dispatcher.service.js';
import {
  assertNotSelfApproval,
  assertReadableEmployee,
  assertSelfOrHr,
  resolveHrAccessScope,
  type HrAccessScope,
} from '../hr/hr.scope.js';
import { attendanceRepository } from './attendance.repository.js';

function buildSelfHrScope(auth: AuthContext, ownEmployeeId: string): HrAccessScope {
  return {
    userId: auth.user.id,
    roleCodes: auth.roles.map((r) => r.code),
    permissions: new Set(auth.permissions),
    isFullHrAdmin: false,
    isPayrollAdmin: false,
    isManager: false,
    canViewSensitiveIdentity: false,
    canViewMaskedSalaryBank: false,
    ownEmployeeId,
    managedDepartmentIds: [],
    teamEmployeeIds: [],
  };
}

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

/** Calendar date at the office (IST), where shifts are defined. */
function getOfficeToday(): string {
  return new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * Staff punch for themselves, now, on their own shift: the server sets the time. Another day, another
 * shift or working from home has to be entered by HR or go through a correction request.
 */
function toOwnCheckIn(input: AttendanceCheckInInput): AttendanceCheckInInput {
  const today = getOfficeToday();
  if (input.attendanceDate !== today) {
    throw new ForbiddenError(
      'You can only check in for today. Submit a correction request for another date.',
    );
  }
  if (input.status === 'wfh') {
    throw new ForbiddenError('Only HR can record work from home. Submit a correction request instead.');
  }
  if (input.shiftId) {
    throw new ForbiddenError('Only HR can choose the shift. Leave it empty to use your assigned shift.');
  }
  return { ...input, checkInTime: undefined };
}

export const attendanceService = {
  // -------- Shifts --------
  listShifts: () => attendanceRepository.listShifts(),

  async createShift(input: CreateShiftInput, meta: ActorMeta) {
    const created = await attendanceRepository.createShift(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'attendance.shift_create',
      entityType: 'shift',
      entityId: created.id,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateShift(shiftId: string, input: UpdateShiftInput, meta: ActorMeta) {
    const before = await attendanceRepository.findShiftById(shiftId);
    if (!before) throw new NotFoundError('Shift not found');
    const updated = await attendanceRepository.updateShift(shiftId, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'attendance.shift_update',
      entityType: 'shift',
      entityId: shiftId,
      beforeData: before,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async listShiftChangeRequests(auth?: AuthContext) {
    const scope = auth ? await resolveHrAccessScope(auth) : undefined;
    return attendanceRepository.listShiftChangeRequests(scope);
  },

  async createShiftChangeRequest(
    input: CreateShiftChangeRequestInput,
    meta: ActorMeta,
    auth?: AuthContext,
  ) {
    if (auth) {
      const scope = await resolveHrAccessScope(auth);
      assertSelfOrHr(scope, input.employeeId);
    }
    const created = await attendanceRepository.createShiftChangeRequest(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'attendance.shift_change_request_create',
      entityType: 'shift_change_request',
      entityId: created.id,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async reviewShiftChangeRequest(
    requestId: string,
    input: ReviewShiftChangeRequestInput,
    meta: ActorMeta,
    auth?: AuthContext,
  ) {
    const existing = await attendanceRepository.findShiftChangeRequestById(requestId);
    if (!existing) throw new NotFoundError('Shift change request not found.');
    if (auth) {
      const scope = await resolveHrAccessScope(auth);
      assertReadableEmployee(scope, existing.employeeId);
      const emp = await hrRepository.findEmployeeById(existing.employeeId);
      assertNotSelfApproval(auth, emp?.userId, 'shift change request');
    }
    const updated = await attendanceRepository.reviewShiftChangeRequest(
      requestId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `attendance.shift_change_request_${input.decision}`,
      entityType: 'shift_change_request',
      entityId: requestId,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  // -------- Holidays --------
  listHolidays: () => attendanceRepository.listHolidays(),

  async createHoliday(input: CreateHolidayInput, meta: ActorMeta) {
    const created = await attendanceRepository.createHoliday(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'attendance.holiday_create',
      entityType: 'holiday',
      entityId: created.id,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  // -------- Attendance Records --------
  async listAttendance(query: ListAttendanceQuery, auth?: AuthContext) {
    const scope = auth ? await resolveHrAccessScope(auth) : undefined;
    if (scope && query.employeeId) {
      assertReadableEmployee(scope, query.employeeId);
    }
    const { items, totalItems } = await attendanceRepository.listAttendance(query, scope);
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

  async listMyAttendance(query: ListAttendanceQuery, auth: AuthContext) {
    const emp = await hrRepository.findEmployeeByUserId(auth.user.id);
    if (!emp) {
      return {
        items: [],
        pagination: {
          page: query.page,
          pageSize: query.pageSize,
          totalItems: 0,
          totalPages: 1,
        },
      };
    }
    const selfQuery: ListAttendanceQuery = {
      ...query,
      employeeId: emp.id,
      departmentId: undefined,
    };
    const selfScope = buildSelfHrScope(auth, emp.id);
    const { items, totalItems } = await attendanceRepository.listAttendance(selfQuery, selfScope);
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

  async getMySchedule(auth: AuthContext) {
    const emp = await hrRepository.findEmployeeByUserId(auth.user.id);
    const holidays = await attendanceRepository.listHolidays();
    if (!emp) {
      return {
        linked: false as const,
        employeeId: null,
        shift: null,
        holidays,
        shiftChangeRequests: [],
      };
    }
    const selfScope = buildSelfHrScope(auth, emp.id);
    const [shift, shiftChangeRequests] = await Promise.all([
      emp.assignedShiftId
        ? attendanceRepository.findShiftById(emp.assignedShiftId)
        : Promise.resolve(null),
      attendanceRepository.listShiftChangeRequests(selfScope),
    ]);
    return {
      linked: true as const,
      employeeId: emp.id,
      shift,
      holidays: holidays.filter(
        (h) => !h.departmentId || h.departmentId === emp.departmentId,
      ),
      shiftChangeRequests,
    };
  },

  async getMyTodayAttendance(auth: AuthContext) {
    const emp = await hrRepository.findEmployeeByUserId(auth.user.id);
    const todayStr = getOfficeToday();
    if (!emp) {
      return {
        linked: false as const,
        attendanceDate: todayStr,
        employee: null,
        shift: null,
        record: null,
        canCheckIn: false,
        canCheckOut: false,
      };
    }

    const [todayRecord, openRecord, shift] = await Promise.all([
      attendanceRepository.findAttendanceByEmployeeAndDate(emp.id, todayStr),
      attendanceRepository.findOpenAttendanceByEmployee(emp.id),
      emp.assignedShiftId ? attendanceRepository.findShiftById(emp.assignedShiftId) : Promise.resolve(null),
    ]);

    const activeRecord = todayRecord ?? openRecord;
    const canCheckIn = !todayRecord || (todayRecord.status === 'half_day' && !todayRecord.checkInAt);
    const canCheckOut = Boolean(activeRecord && activeRecord.checkInAt && !activeRecord.checkOutAt);

    return {
      linked: true as const,
      attendanceDate: todayStr,
      employee: {
        id: emp.id,
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        assignedShiftId: emp.assignedShiftId,
      },
      shift,
      record: activeRecord ?? null,
      canCheckIn,
      canCheckOut,
    };
  },

  async checkInMe(
    input: Omit<AttendanceCheckInInput, 'employeeId' | 'attendanceDate'> & {
      attendanceDate?: string;
    },
    meta: ActorMeta,
    auth: AuthContext,
  ) {
    const emp = await hrRepository.findEmployeeByUserId(auth.user.id);
    if (!emp) {
      throw new NotFoundError('Current user is not linked to an active employee profile.');
    }
    const todayStr = getOfficeToday();
    return this.checkIn(
      toOwnCheckIn({
        ...input,
        employeeId: emp.id,
        attendanceDate: input.attendanceDate || todayStr,
      }),
      meta,
      auth,
    );
  },

  async checkOutMe(input: AttendanceCheckOutInput, meta: ActorMeta, auth: AuthContext) {
    const emp = await hrRepository.findEmployeeByUserId(auth.user.id);
    if (!emp) {
      throw new NotFoundError('Current user is not linked to an active employee profile.');
    }
    const todayStr = getOfficeToday();
    const todayRecord = await attendanceRepository.findAttendanceByEmployeeAndDate(emp.id, todayStr);
    const targetRecord =
      todayRecord && todayRecord.checkInAt && !todayRecord.checkOutAt
        ? todayRecord
        : await attendanceRepository.findOpenAttendanceByEmployee(emp.id);

    if (!targetRecord || !targetRecord.checkInAt) {
      throw new NotFoundError('No open attendance check-in record found to check out.');
    }
    return this.checkOut(targetRecord.id, { ...input, checkOutTime: undefined }, meta, auth);
  },

  async checkIn(input: AttendanceCheckInInput, meta: ActorMeta, auth?: AuthContext) {
    const emp = await hrRepository.findEmployeeById(input.employeeId);
    if (!emp) {
      throw new NotFoundError('Employee not found.');
    }
    if (auth) {
      const scope = await resolveHrAccessScope(auth);
      if (!scope.isFullHrAdmin && scope.ownEmployeeId !== input.employeeId) {
        throw new ForbiddenError('You can only check in for yourself.');
      }
      if (!scope.isFullHrAdmin) input = toOwnCheckIn(input);
    }

    if (input.isFieldVisit) {
      const hrSettings = await hrService
        .getHrSettings()
        .catch(() => ({ fieldVisitGpsRequired: false }));
      if (hrSettings.fieldVisitGpsRequired && (input.latitude == null || input.longitude == null)) {
        throw new ValidationError('Foreground GPS coordinates are required for field visit check-in.');
      }
    }

    const existing = await attendanceRepository.findAttendanceByEmployeeAndDate(
      input.employeeId,
      input.attendanceDate,
    );
    if (existing && !(existing.status === 'half_day' && !existing.checkInAt)) {
      throw new ConflictError(
        `Attendance has already been logged for ${emp.employeeCode} on ${input.attendanceDate}.`,
      );
    }

    const created = await attendanceRepository.checkIn(input, meta.actorUserId);
    if (!created) {
      throw new BadRequestError('Unable to create attendance check-in record.');
    }

    const locationEvent = await recordActionLocationEvent({
      userId: meta.actorUserId,
      employeeId: input.employeeId,
      actionType: 'ATTENDANCE_CHECK_IN',
      entityType: 'attendance_record',
      entityId: created.id,
      siteId: input.siteId ?? null,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracyMeters: input.accuracyMeters,
      altitudeMeters: input.altitudeMeters,
      isMockLocation: input.isMockLocation,
      capturedAt: input.capturedAt,
      deviceId: input.deviceId,
      appVersion: input.appVersion,
      metadata: { isFieldVisit: input.isFieldVisit, taskId: input.taskId ?? null },
    });

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'attendance.check_in',
      entityType: 'attendance_record',
      entityId: created.id,
      afterData: {
        employeeId: created.employeeId,
        attendanceDate: created.attendanceDate,
        status: created.status,
        isFieldVisit: created.isFieldVisit,
        ...(locationEvent ? { geofenceStatus: locationEvent.geofenceStatus } : {}),
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return locationEvent ? { ...created, locationEvent } : created;
  },

  async checkOut(
    recordId: string,
    input: AttendanceCheckOutInput,
    meta: ActorMeta,
    auth?: AuthContext,
  ) {
    const existing = await attendanceRepository.findAttendanceById(recordId);
    if (!existing) {
      throw new NotFoundError('Attendance record not found.');
    }
    if (existing.checkOutAt) {
      throw new ConflictError('Employee has already checked out for this attendance record.');
    }
    if (
      input.expectedUpdatedAt &&
      existing.updatedAt &&
      new Date(input.expectedUpdatedAt).getTime() !== existing.updatedAt.getTime()
    ) {
      throw new ConflictError('Attendance record was modified by another request. Refresh and retry.');
    }
    if (auth) {
      const scope = await resolveHrAccessScope(auth);
      if (!scope.isFullHrAdmin && scope.ownEmployeeId !== existing.employeeId) {
        throw new ForbiddenError('You can only check out your own attendance record.');
      }
      if (!scope.isFullHrAdmin) input = { ...input, checkOutTime: undefined };
    }

    if (existing.isFieldVisit) {
      const hrSettings = await hrService
        .getHrSettings()
        .catch(() => ({ fieldVisitGpsRequired: false }));
      if (hrSettings.fieldVisitGpsRequired && (input.latitude == null || input.longitude == null)) {
        throw new ValidationError('Foreground GPS coordinates are required for field visit check-out.');
      }
    }

    const checkOutDate = input.checkOutTime ? new Date(input.checkOutTime) : new Date();
    if (existing.checkInAt && checkOutDate.getTime() <= existing.checkInAt.getTime()) {
      throw new BadRequestError('Check-out time must be later than check-in time.');
    }

    const updated = await attendanceRepository.checkOut(recordId, input, meta.actorUserId);
    if (!updated) {
      throw new NotFoundError('Attendance record not found.');
    }

    const locationEvent = await recordActionLocationEvent({
      userId: meta.actorUserId,
      employeeId: existing.employeeId,
      actionType: 'ATTENDANCE_CHECK_OUT',
      entityType: 'attendance_record',
      entityId: recordId,
      siteId: existing.siteId ?? null,
      latitude: input.latitude,
      longitude: input.longitude,
      accuracyMeters: input.accuracyMeters,
      altitudeMeters: input.altitudeMeters,
      isMockLocation: input.isMockLocation,
      capturedAt: input.capturedAt,
      deviceId: input.deviceId,
      appVersion: input.appVersion,
      metadata: { isFieldVisit: existing.isFieldVisit },
    });

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'attendance.check_out',
      entityType: 'attendance_record',
      entityId: recordId,
      afterData: {
        workMinutes: updated.workMinutes,
        overtimeMinutes: updated.overtimeMinutes,
        earlyDepartureMinutes: updated.earlyDepartureMinutes,
        ...(locationEvent ? { geofenceStatus: locationEvent.geofenceStatus } : {}),
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return locationEvent ? { ...updated, locationEvent } : updated;
  },

  async correctAttendance(
    recordId: string,
    input: AttendanceCorrectionInput,
    meta: ActorMeta,
    auth?: AuthContext,
  ) {
    const existing = await attendanceRepository.findAttendanceById(recordId);
    if (!existing) throw new NotFoundError('Attendance record not found.');
    if (auth) {
      const scope = await resolveHrAccessScope(auth);
      assertReadableEmployee(scope, existing.employeeId);
      const emp = await hrRepository.findEmployeeById(existing.employeeId);
      assertNotSelfApproval(auth, emp?.userId, 'attendance correction');
    }

    const updated = await attendanceRepository.correctAttendance(
      recordId,
      input,
      meta.actorUserId,
    );
    if (!updated) {
      throw new NotFoundError('Attendance record not found.');
    }
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'attendance.correct',
      entityType: 'attendance_record',
      entityId: recordId,
      beforeData: {
        status: existing.status,
        checkInAt: existing.checkInAt,
        checkOutAt: existing.checkOutAt,
      },
      afterData: {
        status: updated.status,
        checkInAt: updated.checkInAt,
        checkOutAt: updated.checkOutAt,
        overtimeApproved: updated.overtimeApproved,
        correctionReason: updated.correctionReason,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async listCorrectionRequests(auth?: AuthContext) {
    const scope = auth ? await resolveHrAccessScope(auth) : undefined;
    return attendanceRepository.listCorrectionRequests(scope);
  },

  async listMyCorrectionRequests(auth: AuthContext) {
    const emp = await hrRepository.findEmployeeByUserId(auth.user.id);
    if (!emp) return [];
    const selfScope = buildSelfHrScope(auth, emp.id);
    return attendanceRepository.listCorrectionRequests(selfScope);
  },

  async createMyCorrectionRequest(
    input: CreateMyAttendanceCorrectionRequestInput,
    meta: ActorMeta,
    auth: AuthContext,
  ) {
    const emp = await hrRepository.findEmployeeByUserId(auth.user.id);
    if (!emp) {
      throw new NotFoundError('Current user is not linked to an active employee profile.');
    }
    return this.createCorrectionRequest(
      {
        ...input,
        employeeId: emp.id,
      },
      meta,
      auth,
    );
  },

  async createCorrectionRequest(
    input: CreateAttendanceCorrectionRequestInput,
    meta: ActorMeta,
    auth?: AuthContext,
  ) {
    if (auth) {
      const scope = await resolveHrAccessScope(auth);
      assertSelfOrHr(scope, input.employeeId);
    }
    const created = await attendanceRepository.createCorrectionRequest(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'attendance.correction_request_create',
      entityType: 'attendance_correction_request',
      entityId: created.id,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async reviewCorrectionRequest(
    requestId: string,
    input: ReviewAttendanceCorrectionRequestInput,
    meta: ActorMeta,
    auth?: AuthContext,
  ) {
    const existing = await attendanceRepository.findCorrectionRequestById(requestId);
    if (!existing) throw new NotFoundError('Attendance correction request not found.');
    if (auth) {
      const scope = await resolveHrAccessScope(auth);
      assertReadableEmployee(scope, existing.employeeId);
      const emp = await hrRepository.findEmployeeById(existing.employeeId);
      assertNotSelfApproval(auth, emp?.userId, 'attendance correction');
    }
    const updated = await attendanceRepository.reviewCorrectionRequest(
      requestId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `attendance.correction_request_${input.decision}`,
      entityType: 'attendance_correction_request',
      entityId: requestId,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  // -------- Leave --------
  listLeaveTypes: () => attendanceRepository.listLeaveTypes(),

  async createLeaveType(input: CreateLeaveTypeInput, meta: ActorMeta) {
    const created = await attendanceRepository.createLeaveType(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'leave.type_create',
      entityType: 'leave_type',
      entityId: created.id,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async listLeaveBalances(query: { employeeId?: string; year?: number }, auth?: AuthContext) {
    const scope = auth ? await resolveHrAccessScope(auth) : undefined;
    if (scope && query.employeeId) {
      assertReadableEmployee(scope, query.employeeId);
    }
    return attendanceRepository.listLeaveBalances(query, scope);
  },

  async listLeaveBalanceTransactions(employeeId: string | undefined, auth?: AuthContext) {
    const scope = auth ? await resolveHrAccessScope(auth) : undefined;
    if (scope && employeeId) {
      assertReadableEmployee(scope, employeeId);
    }
    return attendanceRepository.listLeaveBalanceTransactions(employeeId, scope);
  },

  async adjustLeaveBalance(input: AdjustLeaveBalanceInput, meta: ActorMeta) {
    const updated = await attendanceRepository.adjustLeaveBalance(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'leave.balance_adjust',
      entityType: 'leave_balance',
      entityId: updated.id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async listLeaveRequests(query: { status?: string; employeeId?: string }, auth?: AuthContext) {
    const scope = auth ? await resolveHrAccessScope(auth) : undefined;
    if (scope && query.employeeId) {
      assertReadableEmployee(scope, query.employeeId);
    }
    return attendanceRepository.listLeaveRequests(query, scope);
  },

  async createLeaveRequest(
    input: CreateLeaveRequestInput,
    meta: ActorMeta,
    auth?: AuthContext,
  ) {
    const emp = await hrRepository.findEmployeeById(input.employeeId);
    if (!emp) throw new NotFoundError('Employee not found.');
    if (auth) {
      const scope = await resolveHrAccessScope(auth);
      assertSelfOrHr(scope, input.employeeId);
    }
    const created = await attendanceRepository.createLeaveRequest(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'leave.request_create',
      entityType: 'leave_request',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    void dispatchDomainEvent({
      module: 'hr',
      eventType: 'leave.submitted',
      priority: 'high',
      title: `Leave Request Submitted: ${emp.fullName}`,
      message: `${emp.fullName} submitted a leave request from ${input.startDate} to ${input.endDate}.`,
      actionPath: '/hr/leave',
      relatedEntityType: 'leave_request',
      relatedEntityId: created?.id ?? null,
      requiredPermission: 'leave.read',
      createdByUserId: meta.actorUserId,
    }).catch(() => {});
    return created;
  },

  async reviewLeaveRequest(
    requestId: string,
    input: ReviewLeaveRequestInput,
    meta: ActorMeta,
    auth?: AuthContext,
  ) {
    const existing = await attendanceRepository.findLeaveRequestById(requestId);
    if (!existing) throw new NotFoundError('Leave request not found.');
    if (existing.status !== 'pending') {
      throw new ConflictError('Leave request has already been reviewed.');
    }

    let managerOnlyStage = false;
    if (auth) {
      const emp = await hrRepository.findEmployeeById(existing.employeeId);
      assertNotSelfApproval(auth, emp?.userId, 'leave request');
      const scope = await resolveHrAccessScope(auth);
      assertReadableEmployee(scope, existing.employeeId);
      if (!scope.isFullHrAdmin) {
        if (!scope.isManager) {
          throw new ForbiddenError('Only authorized managers or HR administrators can review leave requests.');
        }
        if (existing.approvalStage !== 'submitted') {
          throw new ForbiddenError('Only HR administrators can complete final approval on manager-approved leave requests.');
        }
        managerOnlyStage = true;
      }
    }

    const updated = await attendanceRepository.reviewLeaveRequest(
      requestId,
      input,
      meta.actorUserId,
      { managerOnlyStage },
    );

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: managerOnlyStage
        ? 'leave.request_manager_approve'
        : `leave.request_${input.decision}`,
      entityType: 'leave_request',
      entityId: requestId,
      beforeData: { status: existing.status, approvalStage: existing.approvalStage },
      afterData: { status: updated.status, approvalStage: updated.approvalStage },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    void dispatchDomainEvent({
      module: 'hr',
      eventType: 'leave.decision',
      priority: input.decision === 'rejected' ? 'high' : 'normal',
      title: `Leave Request ${updated.status.toUpperCase()}`,
      message: `Your leave request status is now ${updated.status}.`,
      actionPath: '/hr/leave',
      relatedEntityType: 'leave_request',
      relatedEntityId: requestId,
      requiredPermission: 'leave.read',
      variables: { approval_status: updated.status },
      recipients: { specificEmployeeIds: [existing.employeeId] },
      createdByUserId: meta.actorUserId,
    }).catch(() => {});
    return updated;
  },

  async cancelLeaveRequest(requestId: string, meta: ActorMeta, auth?: AuthContext) {
    const existing = await attendanceRepository.findLeaveRequestById(requestId);
    if (!existing) throw new NotFoundError('Leave request not found.');
    if (auth) {
      const scope = await resolveHrAccessScope(auth);
      assertSelfOrHr(scope, existing.employeeId);
    }
    const updated = await attendanceRepository.cancelLeaveRequest(requestId, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'leave.request_cancel',
      entityType: 'leave_request',
      entityId: requestId,
      beforeData: { status: existing.status },
      afterData: { status: updated.status },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },
};
