import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import type {
  AdjustLeaveBalanceInput,
  AttendanceCheckInInput,
  AttendanceCheckOutInput,
  AttendanceCorrectionInput,
  AttendanceCorrectionRequestItem,
  AttendanceRecordItem,
  CreateAttendanceCorrectionRequestInput,
  CreateHolidayInput,
  CreateLeaveRequestInput,
  CreateLeaveTypeInput,
  CreateShiftChangeRequestInput,
  CreateShiftInput,
  HolidayItem,
  LeaveBalanceItem,
  LeaveBalanceTransactionItem,
  LeaveRequestItem,
  LeaveTypeItem,
  ListAttendanceQuery,
  ReviewAttendanceCorrectionRequestInput,
  ReviewLeaveRequestInput,
  ReviewShiftChangeRequestInput,
  ShiftChangeRequestItem,
  ShiftItem,
  UpdateShiftInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  attendanceCorrectionRequests,
  attendanceRecords,
  departments,
  employees,
  holidays,
  leaveBalances,
  leaveBalanceTransactions,
  leaveRequests,
  leaveTypes,
  shiftChangeRequests,
  shifts,
} from '../../db/schema/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { generateUniqueCode } from '../../shared/utils/code-gen.js';
import { type HrAccessScope, getScopedEmployeeIds } from '../hr/hr.scope.js';

function eachIsoDate(startDate: string, endDate: string): string[] {
  const result: string[] = [];
  const cursor = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  while (cursor.getTime() <= end.getTime() && result.length < 366) {
    result.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}

function parseHhMmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

const DEFAULT_SHIFT_TIMEZONE_OFFSET = '+05:30';

function toShiftIsoTimestamp(attendanceDate: string, timeStr: string): Date {
  const normalizedTime = timeStr.length === 5 ? `${timeStr}:00` : timeStr;
  return new Date(`${attendanceDate}T${normalizedTime}${DEFAULT_SHIFT_TIMEZONE_OFFSET}`);
}

/**
 * Evaluates late arrival, early departure, overtime, and net worked minutes against
 * an assigned shift in IST (+05:30 office local time), supporting overnight shifts.
 */
export function computeShiftMetrics(
  shift: Pick<
    typeof shifts.$inferSelect,
    'startTime' | 'endTime' | 'graceMinutes' | 'breakMinutes' | 'overtimeEnabled'
  > | null,
  attendanceDate: string,
  checkInAt: Date,
  checkOutAt: Date | null,
) {
  let lateMinutes = 0;
  let earlyDepartureMinutes = 0;
  let overtimeMinutes = 0;
  let workMinutes: number | null = null;

  if (shift) {
    const startMins = parseHhMmToMinutes(shift.startTime);
    const endMins = parseHhMmToMinutes(shift.endTime);
    const isOvernight = endMins <= startMins;

    const scheduledStart = toShiftIsoTimestamp(attendanceDate, shift.startTime);
    let scheduledEnd = toShiftIsoTimestamp(attendanceDate, shift.endTime);
    if (isOvernight) {
      scheduledEnd = new Date(scheduledEnd.getTime() + 86_400_000);
    }

    const diffStart = Math.floor((checkInAt.getTime() - scheduledStart.getTime()) / 60_000);
    if (diffStart > shift.graceMinutes && diffStart < 600) {
      lateMinutes = diffStart;
    }

    if (checkOutAt) {
      const diffEarly = Math.floor((scheduledEnd.getTime() - checkOutAt.getTime()) / 60_000);
      if (diffEarly > 10 && diffEarly < 600) {
        earlyDepartureMinutes = diffEarly;
      }
      const diffOt = Math.floor((checkOutAt.getTime() - scheduledEnd.getTime()) / 60_000);
      if (shift.overtimeEnabled && diffOt > 15 && diffOt < 720) {
        overtimeMinutes = diffOt;
      }
    }
  }

  if (checkOutAt) {
    const rawWork = Math.max(0, Math.floor((checkOutAt.getTime() - checkInAt.getTime()) / 60_000));
    const breakDed = shift && rawWork > shift.breakMinutes + 60 ? shift.breakMinutes : 0;
    workMinutes = Math.max(0, rawWork - breakDed);
  }

  return { workMinutes, lateMinutes, earlyDepartureMinutes, overtimeMinutes };
}

export const attendanceRepository = {
  // -------- Shifts --------
  async listShifts(): Promise<ShiftItem[]> {
    const db = getDb();
    const rows = await db.select().from(shifts).orderBy(asc(shifts.name));
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      startTime: r.startTime,
      endTime: r.endTime,
      graceMinutes: r.graceMinutes,
      breakMinutes: r.breakMinutes,
      weeklyOffDays: (r.weeklyOffDays as number[]) ?? [0],
      overtimeEnabled: r.overtimeEnabled,
      overtimeRateMultiplier: r.overtimeRateMultiplier,
      isActive: r.isActive,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async findShiftById(id: string) {
    const db = getDb();
    const [row] = await db.select().from(shifts).where(eq(shifts.id, id)).limit(1);
    return row ?? null;
  },

  async createShift(input: CreateShiftInput, actorUserId: string): Promise<ShiftItem> {
    const db = getDb();
    let normalizedCode: string;
    if (input.code?.trim()) {
      normalizedCode = input.code.trim().toUpperCase();
      const [dup] = await db
        .select({ id: shifts.id })
        .from(shifts)
        .where(eq(shifts.code, normalizedCode))
        .limit(1);
      if (dup) throw new ConflictError(`Shift code '${normalizedCode}' already exists.`);
    } else {
      normalizedCode = await generateUniqueCode(input.name, 'SHIFT', async (candidate) => {
        const [dup] = await db
          .select({ id: shifts.id })
          .from(shifts)
          .where(eq(shifts.code, candidate))
          .limit(1);
        return Boolean(dup);
      });
    }

    const [created] = await db
      .insert(shifts)
      .values({
        code: normalizedCode,
        name: input.name.trim(),
        startTime: input.startTime,
        endTime: input.endTime,
        graceMinutes: input.graceMinutes,
        breakMinutes: input.breakMinutes,
        weeklyOffDays: input.weeklyOffDays,
        overtimeEnabled: input.overtimeEnabled,
        overtimeRateMultiplier: input.overtimeRateMultiplier.toFixed(2),
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    if (!created) throw new BadRequestError('Failed to create shift.');

    return {
      id: created.id,
      code: created.code,
      name: created.name,
      startTime: created.startTime,
      endTime: created.endTime,
      graceMinutes: created.graceMinutes,
      breakMinutes: created.breakMinutes,
      weeklyOffDays: (created.weeklyOffDays as number[]) ?? [0],
      overtimeEnabled: created.overtimeEnabled,
      overtimeRateMultiplier: created.overtimeRateMultiplier,
      isActive: created.isActive,
      createdAt: created.createdAt.toISOString(),
    };
  },

  async updateShift(id: string, input: UpdateShiftInput, actorUserId: string): Promise<ShiftItem> {
    const db = getDb();
    const existing = await this.findShiftById(id);
    if (!existing) throw new NotFoundError('Shift not found');

    if (input.code?.trim()) {
      const normalized = input.code.trim().toUpperCase();
      const [dup] = await db
        .select({ id: shifts.id })
        .from(shifts)
        .where(and(eq(shifts.code, normalized), ne(shifts.id, id)))
        .limit(1);
      if (dup) throw new ConflictError(`Shift code '${normalized}' already exists.`);
    }

    const [updated] = await db
      .update(shifts)
      .set({
        ...(input.code?.trim() ? { code: input.code.trim().toUpperCase() } : {}),
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.startTime !== undefined ? { startTime: input.startTime } : {}),
        ...(input.endTime !== undefined ? { endTime: input.endTime } : {}),
        ...(input.graceMinutes !== undefined ? { graceMinutes: input.graceMinutes } : {}),
        ...(input.breakMinutes !== undefined ? { breakMinutes: input.breakMinutes } : {}),
        ...(input.weeklyOffDays !== undefined ? { weeklyOffDays: input.weeklyOffDays } : {}),
        ...(input.overtimeEnabled !== undefined ? { overtimeEnabled: input.overtimeEnabled } : {}),
        ...(input.overtimeRateMultiplier !== undefined
          ? { overtimeRateMultiplier: input.overtimeRateMultiplier.toFixed(2) }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(shifts.id, id))
      .returning();

    if (!updated) throw new NotFoundError('Shift not found');

    return {
      id: updated.id,
      code: updated.code,
      name: updated.name,
      startTime: updated.startTime,
      endTime: updated.endTime,
      graceMinutes: updated.graceMinutes,
      breakMinutes: updated.breakMinutes,
      weeklyOffDays: (updated.weeklyOffDays as number[]) ?? [0],
      overtimeEnabled: updated.overtimeEnabled,
      overtimeRateMultiplier: updated.overtimeRateMultiplier,
      isActive: updated.isActive,
      createdAt: updated.createdAt.toISOString(),
    };
  },

  async listShiftChangeRequests(scope?: HrAccessScope): Promise<ShiftChangeRequestItem[]> {
    const scopedIds = scope ? getScopedEmployeeIds(scope) : null;
    if (scopedIds && scopedIds.length === 0) return [];

    const db = getDb();
    const [rows, shiftRows] = await Promise.all([
      db
        .select({
          req: shiftChangeRequests,
          employeeCode: employees.employeeCode,
          employeeName: employees.fullName,
        })
        .from(shiftChangeRequests)
        .innerJoin(employees, eq(shiftChangeRequests.employeeId, employees.id))
        .where(scopedIds ? inArray(shiftChangeRequests.employeeId, scopedIds) : undefined)
        .orderBy(desc(shiftChangeRequests.createdAt)),
      db.select({ id: shifts.id, name: shifts.name }).from(shifts),
    ]);

    const shiftMap = new Map(shiftRows.map((s) => [s.id, s.name]));

    return rows.map((r) => ({
      id: r.req.id,
      employeeId: r.req.employeeId,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      currentShiftId: r.req.currentShiftId,
      currentShiftName: r.req.currentShiftId ? shiftMap.get(r.req.currentShiftId) ?? null : null,
      requestedShiftId: r.req.requestedShiftId,
      requestedShiftName: shiftMap.get(r.req.requestedShiftId) ?? 'Shift',
      effectiveDate: r.req.effectiveDate,
      reason: r.req.reason,
      status: r.req.status,
      reviewRemarks: r.req.reviewRemarks,
      createdAt: r.req.createdAt.toISOString(),
    }));
  },

  async findShiftChangeRequestById(id: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(shiftChangeRequests)
      .where(eq(shiftChangeRequests.id, id))
      .limit(1);
    return row ?? null;
  },

  async createShiftChangeRequest(
    input: CreateShiftChangeRequestInput,
    actorUserId: string,
  ): Promise<ShiftChangeRequestItem> {
    const db = getDb();
    const [emp] = await db
      .select({ id: employees.id, assignedShiftId: employees.assignedShiftId })
      .from(employees)
      .where(and(eq(employees.id, input.employeeId), isNull(employees.deletedAt)))
      .limit(1);
    if (!emp) throw new BadRequestError('Employee not found.');

    const targetShift = await this.findShiftById(input.requestedShiftId);
    if (!targetShift) throw new BadRequestError('Requested shift does not exist.');

    const [created] = await db
      .insert(shiftChangeRequests)
      .values({
        employeeId: input.employeeId,
        currentShiftId: emp.assignedShiftId,
        requestedShiftId: input.requestedShiftId,
        effectiveDate: input.effectiveDate,
        reason: input.reason.trim(),
        status: 'pending',
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    if (!created) throw new BadRequestError('Failed to submit shift change request.');

    const list = await this.listShiftChangeRequests();
    return list.find((s) => s.id === created.id)!;
  },

  async reviewShiftChangeRequest(
    requestId: string,
    input: ReviewShiftChangeRequestInput,
    actorUserId: string,
  ): Promise<ShiftChangeRequestItem> {
    const db = getDb();
    const existing = await this.findShiftChangeRequestById(requestId);
    if (!existing) throw new NotFoundError('Shift change request not found.');
    if (existing.status !== 'pending') {
      throw new ConflictError('Shift change request has already been reviewed.');
    }

    await db.transaction(async (tx) => {
      const updated = await tx
        .update(shiftChangeRequests)
        .set({
          status: input.decision,
          reviewedByUserId: actorUserId,
          reviewedAt: new Date(),
          reviewRemarks: input.reviewRemarks?.trim() || null,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(shiftChangeRequests.id, requestId),
            eq(shiftChangeRequests.status, 'pending'),
          ),
        )
        .returning({ id: shiftChangeRequests.id });

      if (updated.length === 0) {
        throw new ConflictError('Shift change request was already processed.');
      }

      if (input.decision === 'approved') {
        await tx
          .update(employees)
          .set({
            assignedShiftId: existing.requestedShiftId,
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(eq(employees.id, existing.employeeId));
      }
    });

    const list = await this.listShiftChangeRequests();
    return list.find((s) => s.id === requestId)!;
  },

  // -------- Holidays --------
  async listHolidays(): Promise<HolidayItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        hol: holidays,
        departmentName: departments.name,
      })
      .from(holidays)
      .leftJoin(departments, eq(holidays.departmentId, departments.id))
      .orderBy(asc(holidays.holidayDate));

    return rows.map((r) => ({
      id: r.hol.id,
      name: r.hol.name,
      holidayDate: r.hol.holidayDate,
      departmentId: r.hol.departmentId,
      departmentName: r.departmentName ?? null,
      holidayType: r.hol.holidayType,
      isOptional: r.hol.isOptional,
      description: r.hol.description,
      createdAt: r.hol.createdAt.toISOString(),
    }));
  },

  async createHoliday(input: CreateHolidayInput, actorUserId: string): Promise<HolidayItem> {
    const db = getDb();
    const deptCond = input.departmentId
      ? eq(holidays.departmentId, input.departmentId)
      : isNull(holidays.departmentId);
    const [dup] = await db
      .select({ id: holidays.id })
      .from(holidays)
      .where(and(eq(holidays.holidayDate, input.holidayDate), deptCond))
      .limit(1);
    if (dup) {
      throw new ConflictError(
        `A holiday already exists on ${input.holidayDate} for this scope.`,
      );
    }

    const [created] = await db
      .insert(holidays)
      .values({
        name: input.name.trim(),
        holidayDate: input.holidayDate,
        departmentId: input.departmentId || null,
        holidayType: input.holidayType,
        isOptional: input.isOptional,
        description: input.description?.trim() || null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    if (!created) throw new BadRequestError('Failed to create holiday.');

    const list = await this.listHolidays();
    return list.find((h) => h.id === created.id)!;
  },

  // -------- Attendance Records & Corrections --------
  async listAttendance(
    query: ListAttendanceQuery,
    scope?: HrAccessScope,
  ): Promise<{ items: AttendanceRecordItem[]; totalItems: number }> {
    const scopedIds = scope ? getScopedEmployeeIds(scope) : null;
    if (scopedIds && scopedIds.length === 0) {
      return { items: [], totalItems: 0 };
    }

    const db = getDb();
    const conds = [];
    if (query.attendanceDate) conds.push(eq(attendanceRecords.attendanceDate, query.attendanceDate));
    if (query.fromDate) conds.push(gte(attendanceRecords.attendanceDate, query.fromDate));
    if (query.toDate) conds.push(lte(attendanceRecords.attendanceDate, query.toDate));
    if (query.employeeId) conds.push(eq(attendanceRecords.employeeId, query.employeeId));
    if (query.departmentId) conds.push(eq(employees.departmentId, query.departmentId));
    if (query.shiftId) conds.push(eq(attendanceRecords.shiftId, query.shiftId));
    if (query.isFieldVisit === 'true') conds.push(eq(attendanceRecords.isFieldVisit, true));
    if (query.isFieldVisit === 'false') conds.push(eq(attendanceRecords.isFieldVisit, false));
    if (query.status !== 'all') conds.push(eq(attendanceRecords.status, query.status));
    if (query.updatedAfter) {
      conds.push(gte(attendanceRecords.updatedAt, new Date(query.updatedAfter)));
    }
    if (scopedIds) conds.push(inArray(attendanceRecords.employeeId, scopedIds));
    if (query.search?.trim()) {
      const term = `%${query.search.trim()}%`;
      conds.push(or(ilike(employees.fullName, term), ilike(employees.employeeCode, term))!);
    }

    const whereClause = conds.length > 0 ? and(...conds) : undefined;
    const offset = (query.page - 1) * query.pageSize;

    const [rows, countRows] = await Promise.all([
      db
        .select({
          att: attendanceRecords,
          empCode: employees.employeeCode,
          empName: employees.fullName,
          shiftName: shifts.name,
        })
        .from(attendanceRecords)
        .innerJoin(employees, eq(attendanceRecords.employeeId, employees.id))
        .leftJoin(shifts, eq(attendanceRecords.shiftId, shifts.id))
        .where(whereClause)
        .orderBy(desc(attendanceRecords.attendanceDate), asc(employees.employeeCode))
        .limit(query.pageSize)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(attendanceRecords)
        .innerJoin(employees, eq(attendanceRecords.employeeId, employees.id))
        .where(whereClause),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.att.id,
        employeeId: r.att.employeeId,
        employeeCode: r.empCode,
        employeeName: r.empName,
        shiftId: r.att.shiftId,
        shiftName: r.shiftName ?? null,
        attendanceDate: r.att.attendanceDate,
        checkInAt: r.att.checkInAt ? r.att.checkInAt.toISOString() : null,
        checkOutAt: r.att.checkOutAt ? r.att.checkOutAt.toISOString() : null,
        workMinutes: r.att.workMinutes,
        lateMinutes: r.att.lateMinutes,
        earlyDepartureMinutes: r.att.earlyDepartureMinutes,
        overtimeMinutes: r.att.overtimeMinutes,
        overtimeApproved: r.att.overtimeApproved,
        isMissingPunch: r.att.isMissingPunch,
        isFieldVisit: r.att.isFieldVisit,
        siteId: r.att.siteId,
        taskId: r.att.taskId,
        checkInLat: r.att.checkInLat,
        checkInLng: r.att.checkInLng,
        checkOutLat: r.att.checkOutLat,
        checkOutLng: r.att.checkOutLng,
        status: r.att.status,
        correctionReason: r.att.correctionReason,
        notes: r.att.notes,
      })),
      totalItems: countRows[0]?.count ?? 0,
    };
  },

  async findAttendanceById(id: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(attendanceRecords)
      .where(eq(attendanceRecords.id, id))
      .limit(1);
    return row ?? null;
  },

  async findAttendanceByEmployeeAndDate(employeeId: string, attendanceDate: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.employeeId, employeeId),
          eq(attendanceRecords.attendanceDate, attendanceDate),
        ),
      )
      .limit(1);
    return row ?? null;
  },

  async findOpenAttendanceByEmployee(employeeId: string) {
    const db = getDb();
    const rows = await db
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.employeeId, employeeId),
          sql`${attendanceRecords.checkInAt} IS NOT NULL`,
          sql`${attendanceRecords.checkOutAt} IS NULL`,
        ),
      )
      .orderBy(desc(attendanceRecords.checkInAt))
      .limit(1);
    return rows[0] ?? null;
  },

  async checkIn(input: AttendanceCheckInInput, actorUserId: string) {
    const db = getDb();
    const checkInDate = input.checkInTime ? new Date(input.checkInTime) : new Date();
    const [empRow] = await db
      .select({ assignedShiftId: employees.assignedShiftId })
      .from(employees)
      .where(eq(employees.id, input.employeeId))
      .limit(1);

    const effectiveShiftId = input.shiftId || empRow?.assignedShiftId || null;
    const shift = effectiveShiftId ? await this.findShiftById(effectiveShiftId) : null;
    const metrics = computeShiftMetrics(shift, input.attendanceDate, checkInDate, null);

    const [existingRow] = await db
      .select()
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.employeeId, input.employeeId),
          eq(attendanceRecords.attendanceDate, input.attendanceDate),
        ),
      )
      .limit(1);

    if (existingRow && existingRow.status === 'half_day' && !existingRow.checkInAt) {
      const [updatedHalfDay] = await db
        .update(attendanceRecords)
        .set({
          shiftId: effectiveShiftId,
          checkInAt: checkInDate,
          lateMinutes: metrics.lateMinutes,
          isMissingPunch: true,
          isFieldVisit: input.isFieldVisit,
          siteId: input.siteId || null,
          taskId: input.taskId || null,
          checkInLat:
            input.latitude !== null && input.latitude !== undefined ? String(input.latitude) : null,
          checkInLng:
            input.longitude !== null && input.longitude !== undefined
              ? String(input.longitude)
              : null,
          ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(attendanceRecords.id, existingRow.id))
        .returning();
      return updatedHalfDay;
    }

    const derivedStatus =
      input.status === 'wfh'
        ? 'wfh'
        : metrics.lateMinutes > 0
          ? 'late'
          : 'present';

    try {
      const [created] = await db
        .insert(attendanceRecords)
        .values({
          employeeId: input.employeeId,
          shiftId: effectiveShiftId,
          attendanceDate: input.attendanceDate,
          checkInAt: checkInDate,
          lateMinutes: metrics.lateMinutes,
          isMissingPunch: true,
          isFieldVisit: input.isFieldVisit,
          siteId: input.siteId || null,
          taskId: input.taskId || null,
          checkInLat:
            input.latitude !== null && input.latitude !== undefined ? String(input.latitude) : null,
          checkInLng:
            input.longitude !== null && input.longitude !== undefined
              ? String(input.longitude)
              : null,
          status: derivedStatus,
          notes: input.notes?.trim() || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    } catch (err) {
      const pgCode =
        err && typeof err === 'object'
          ? ((err as { code?: unknown }).code ??
            (err as { cause?: { code?: unknown } }).cause?.code)
          : undefined;
      if (pgCode === '23505') {
        throw new ConflictError('Attendance has already been logged for this employee and date.');
      }
      throw err;
    }
  },

  async checkOut(recordId: string, input: AttendanceCheckOutInput, actorUserId: string) {
    const db = getDb();
    const existing = await this.findAttendanceById(recordId);
    if (!existing) throw new NotFoundError('Attendance record not found.');

    const checkOutDate = input.checkOutTime ? new Date(input.checkOutTime) : new Date();
    const shift = existing.shiftId ? await this.findShiftById(existing.shiftId) : null;
    const checkInDate = existing.checkInAt ?? checkOutDate;
    const metrics = computeShiftMetrics(shift, existing.attendanceDate, checkInDate, checkOutDate);

    const [updated] = await db
      .update(attendanceRecords)
      .set({
        checkOutAt: checkOutDate,
        workMinutes: metrics.workMinutes,
        earlyDepartureMinutes: metrics.earlyDepartureMinutes,
        overtimeMinutes: metrics.overtimeMinutes,
        isMissingPunch: false,
        ...(input.latitude !== null && input.latitude !== undefined
          ? { checkOutLat: String(input.latitude) }
          : {}),
        ...(input.longitude !== null && input.longitude !== undefined
          ? { checkOutLng: String(input.longitude) }
          : {}),
        ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(attendanceRecords.id, recordId))
      .returning();

    return updated;
  },

  async correctAttendance(
    recordId: string,
    input: AttendanceCorrectionInput,
    actorUserId: string,
  ) {
    const db = getDb();
    const existing = await this.findAttendanceById(recordId);
    if (!existing) throw new NotFoundError('Attendance record not found.');

    const nextIn = input.checkInAt ? new Date(input.checkInAt) : existing.checkInAt;
    const nextOut = input.checkOutAt ? new Date(input.checkOutAt) : existing.checkOutAt;

    if (nextIn && nextOut && nextOut.getTime() <= nextIn.getTime()) {
      throw new BadRequestError('Corrected check-out must be later than check-in.');
    }

    const shift = existing.shiftId ? await this.findShiftById(existing.shiftId) : null;
    const metrics = nextIn
      ? computeShiftMetrics(shift, existing.attendanceDate, nextIn, nextOut)
      : { workMinutes: existing.workMinutes, lateMinutes: 0, earlyDepartureMinutes: 0, overtimeMinutes: 0 };

    const [updated] = await db
      .update(attendanceRecords)
      .set({
        status: input.status,
        checkInAt: nextIn,
        checkOutAt: nextOut,
        workMinutes: metrics.workMinutes,
        lateMinutes: metrics.lateMinutes,
        earlyDepartureMinutes: metrics.earlyDepartureMinutes,
        overtimeMinutes: metrics.overtimeMinutes,
        ...(input.overtimeApproved !== undefined
          ? { overtimeApproved: input.overtimeApproved }
          : {}),
        isMissingPunch: Boolean(nextIn && !nextOut),
        correctionReason: input.correctionReason.trim(),
        correctedByUserId: actorUserId,
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(attendanceRecords.id, recordId))
      .returning();
    return updated;
  },

  async listCorrectionRequests(scope?: HrAccessScope): Promise<AttendanceCorrectionRequestItem[]> {
    const scopedIds = scope ? getScopedEmployeeIds(scope) : null;
    if (scopedIds && scopedIds.length === 0) return [];

    const db = getDb();
    const rows = await db
      .select({
        req: attendanceCorrectionRequests,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
      })
      .from(attendanceCorrectionRequests)
      .innerJoin(employees, eq(attendanceCorrectionRequests.employeeId, employees.id))
      .where(scopedIds ? inArray(attendanceCorrectionRequests.employeeId, scopedIds) : undefined)
      .orderBy(desc(attendanceCorrectionRequests.createdAt));

    return rows.map((r) => ({
      id: r.req.id,
      attendanceRecordId: r.req.attendanceRecordId,
      employeeId: r.req.employeeId,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      attendanceDate: r.req.attendanceDate,
      originalStatus: r.req.originalStatus,
      requestedStatus: r.req.requestedStatus,
      requestedCheckInAt: r.req.requestedCheckInAt
        ? r.req.requestedCheckInAt.toISOString()
        : null,
      requestedCheckOutAt: r.req.requestedCheckOutAt
        ? r.req.requestedCheckOutAt.toISOString()
        : null,
      reason: r.req.reason,
      status: r.req.status,
      reviewRemarks: r.req.reviewRemarks,
      reviewedAt: r.req.reviewedAt ? r.req.reviewedAt.toISOString() : null,
      createdAt: r.req.createdAt.toISOString(),
    }));
  },

  async findCorrectionRequestById(id: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(attendanceCorrectionRequests)
      .where(eq(attendanceCorrectionRequests.id, id))
      .limit(1);
    return row ?? null;
  },

  async createCorrectionRequest(
    input: CreateAttendanceCorrectionRequestInput,
    actorUserId: string,
  ): Promise<AttendanceCorrectionRequestItem> {
    const db = getDb();
    const existingRecord = input.attendanceRecordId
      ? await this.findAttendanceById(input.attendanceRecordId)
      : await this.findAttendanceByEmployeeAndDate(input.employeeId, input.attendanceDate);

    const [created] = await db
      .insert(attendanceCorrectionRequests)
      .values({
        attendanceRecordId: existingRecord?.id ?? input.attendanceRecordId ?? null,
        employeeId: input.employeeId,
        attendanceDate: input.attendanceDate,
        originalStatus: existingRecord?.status ?? null,
        requestedStatus: input.requestedStatus,
        requestedCheckInAt: input.requestedCheckInAt ? new Date(input.requestedCheckInAt) : null,
        requestedCheckOutAt: input.requestedCheckOutAt ? new Date(input.requestedCheckOutAt) : null,
        reason: input.reason.trim(),
        status: 'pending',
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    if (!created) throw new BadRequestError('Failed to create attendance correction request.');

    const list = await this.listCorrectionRequests();
    return list.find((c) => c.id === created.id)!;
  },

  async reviewCorrectionRequest(
    requestId: string,
    input: ReviewAttendanceCorrectionRequestInput,
    actorUserId: string,
  ): Promise<AttendanceCorrectionRequestItem> {
    const db = getDb();
    const existing = await this.findCorrectionRequestById(requestId);
    if (!existing) throw new NotFoundError('Attendance correction request not found.');
    if (existing.status !== 'pending') {
      throw new ConflictError('Attendance correction request has already been reviewed.');
    }

    await db.transaction(async (tx) => {
      const updated = await tx
        .update(attendanceCorrectionRequests)
        .set({
          status: input.decision,
          reviewedByUserId: actorUserId,
          reviewedAt: new Date(),
          reviewRemarks: input.reviewRemarks?.trim() || null,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(attendanceCorrectionRequests.id, requestId),
            eq(attendanceCorrectionRequests.status, 'pending'),
          ),
        )
        .returning({ id: attendanceCorrectionRequests.id });

      if (updated.length === 0) {
        throw new ConflictError('Correction request was already decided.');
      }

      if (input.decision === 'approved') {
        const [empRow] = await tx
          .select({ assignedShiftId: employees.assignedShiftId })
          .from(employees)
          .where(eq(employees.id, existing.employeeId))
          .limit(1);

        const existingAtt = existing.attendanceRecordId
          ? await tx
              .select()
              .from(attendanceRecords)
              .where(eq(attendanceRecords.id, existing.attendanceRecordId))
              .limit(1)
              .then((rows) => rows[0] ?? null)
          : null;

        const effectiveShiftId = existingAtt?.shiftId ?? empRow?.assignedShiftId ?? null;
        const shift = effectiveShiftId ? await this.findShiftById(effectiveShiftId) : null;
        const checkInAt = existing.requestedCheckInAt ?? existingAtt?.checkInAt ?? null;
        const checkOutAt = existing.requestedCheckOutAt ?? existingAtt?.checkOutAt ?? null;
        const hasValidPair = Boolean(
          checkInAt && checkOutAt && checkOutAt.getTime() > checkInAt.getTime(),
        );
        const metrics = checkInAt
          ? computeShiftMetrics(shift, existing.attendanceDate, checkInAt, checkOutAt)
          : { workMinutes: 0, lateMinutes: 0, earlyDepartureMinutes: 0, overtimeMinutes: 0 };

        if (existing.attendanceRecordId) {
          await tx
            .update(attendanceRecords)
            .set({
              status: existing.requestedStatus,
              ...(existing.requestedCheckInAt ? { checkInAt: existing.requestedCheckInAt } : {}),
              ...(existing.requestedCheckOutAt ? { checkOutAt: existing.requestedCheckOutAt } : {}),
              ...(checkInAt
                ? {
                    lateMinutes: metrics.lateMinutes,
                    earlyDepartureMinutes: hasValidPair ? metrics.earlyDepartureMinutes : 0,
                    overtimeMinutes: hasValidPair ? metrics.overtimeMinutes : 0,
                  }
                : {}),
              ...(hasValidPair
                ? { workMinutes: metrics.workMinutes, isMissingPunch: false }
                : checkInAt && !checkOutAt
                  ? { isMissingPunch: true }
                  : {}),
              correctionReason: existing.reason,
              correctedByUserId: actorUserId,
              updatedBy: actorUserId,
              updatedAt: new Date(),
            })
            .where(eq(attendanceRecords.id, existing.attendanceRecordId));
        } else {
          await tx.insert(attendanceRecords).values({
            employeeId: existing.employeeId,
            shiftId: effectiveShiftId,
            attendanceDate: existing.attendanceDate,
            checkInAt,
            checkOutAt,
            workMinutes: hasValidPair ? metrics.workMinutes : null,
            lateMinutes: checkInAt ? metrics.lateMinutes : 0,
            earlyDepartureMinutes: hasValidPair ? metrics.earlyDepartureMinutes : 0,
            overtimeMinutes: hasValidPair ? metrics.overtimeMinutes : 0,
            status: existing.requestedStatus,
            isMissingPunch: Boolean(checkInAt && !checkOutAt),
            correctionReason: existing.reason,
            correctedByUserId: actorUserId,
            createdBy: actorUserId,
            updatedBy: actorUserId,
          });
        }
      }
    });

    const list = await this.listCorrectionRequests();
    return list.find((c) => c.id === requestId)!;
  },

  // -------- Leave Types, Balances & Requests --------
  async listLeaveTypes(): Promise<LeaveTypeItem[]> {
    const db = getDb();
    const rows = await db.select().from(leaveTypes).orderBy(asc(leaveTypes.name));
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      annualQuotaDays: r.annualQuotaDays,
      isPaid: r.isPaid,
      allowHalfDay: r.allowHalfDay,
      requiresDocument: r.requiresDocument,
      isActive: r.isActive,
    }));
  },

  async findLeaveTypeById(id: string) {
    const db = getDb();
    const [row] = await db.select().from(leaveTypes).where(eq(leaveTypes.id, id)).limit(1);
    return row ?? null;
  },

  async createLeaveType(input: CreateLeaveTypeInput, actorUserId: string): Promise<LeaveTypeItem> {
    const db = getDb();
    let normalizedCode: string;
    if (input.code?.trim()) {
      normalizedCode = input.code.trim().toUpperCase();
      const [dup] = await db
        .select({ id: leaveTypes.id })
        .from(leaveTypes)
        .where(eq(leaveTypes.code, normalizedCode))
        .limit(1);
      if (dup) throw new ConflictError(`Leave type code '${normalizedCode}' already exists.`);
    } else {
      normalizedCode = await generateUniqueCode(input.name, 'LEAVE', async (candidate) => {
        const [dup] = await db
          .select({ id: leaveTypes.id })
          .from(leaveTypes)
          .where(eq(leaveTypes.code, candidate))
          .limit(1);
        return Boolean(dup);
      });
    }

    const [created] = await db
      .insert(leaveTypes)
      .values({
        code: normalizedCode,
        name: input.name.trim(),
        annualQuotaDays: input.annualQuotaDays,
        isPaid: input.isPaid,
        allowHalfDay: input.allowHalfDay,
        requiresDocument: input.requiresDocument,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    if (!created) throw new BadRequestError('Failed to create shift.');

    return {
      id: created.id,
      code: created.code,
      name: created.name,
      annualQuotaDays: created.annualQuotaDays,
      isPaid: created.isPaid,
      allowHalfDay: created.allowHalfDay,
      requiresDocument: created.requiresDocument,
      isActive: created.isActive,
    };
  },

  async listLeaveBalances(
    query: { employeeId?: string; year?: number },
    scope?: HrAccessScope,
  ): Promise<LeaveBalanceItem[]> {
    const scopedIds = scope ? getScopedEmployeeIds(scope) : null;
    if (scopedIds && scopedIds.length === 0) return [];

    const db = getDb();
    const targetYear = query.year ?? new Date().getUTCFullYear();
    const conds = [eq(leaveBalances.year, targetYear)];
    if (query.employeeId) conds.push(eq(leaveBalances.employeeId, query.employeeId));
    if (scopedIds) conds.push(inArray(leaveBalances.employeeId, scopedIds));

    const rows = await db
      .select({
        bal: leaveBalances,
        empCode: employees.employeeCode,
        empName: employees.fullName,
        ltCode: leaveTypes.code,
        ltName: leaveTypes.name,
        isPaid: leaveTypes.isPaid,
      })
      .from(leaveBalances)
      .innerJoin(employees, eq(leaveBalances.employeeId, employees.id))
      .innerJoin(leaveTypes, eq(leaveBalances.leaveTypeId, leaveTypes.id))
      .where(and(...conds))
      .orderBy(asc(employees.employeeCode), asc(leaveTypes.name));

    return rows.map((r) => ({
      id: r.bal.id,
      employeeId: r.bal.employeeId,
      employeeCode: r.empCode,
      employeeName: r.empName,
      leaveTypeId: r.bal.leaveTypeId,
      leaveTypeCode: r.ltCode,
      leaveTypeName: r.ltName,
      isPaid: r.isPaid,
      year: r.bal.year,
      allocatedDays: r.bal.allocatedDays,
      usedDays: r.bal.usedDays,
      remainingDays: Math.max(0, Number(r.bal.allocatedDays) - Number(r.bal.usedDays)),
    }));
  },

  async listLeaveBalanceTransactions(
    employeeId?: string,
    scope?: HrAccessScope,
  ): Promise<LeaveBalanceTransactionItem[]> {
    const scopedIds = scope ? getScopedEmployeeIds(scope) : null;
    if (scopedIds && scopedIds.length === 0) return [];

    const db = getDb();
    const conds = [];
    if (employeeId) conds.push(eq(leaveBalanceTransactions.employeeId, employeeId));
    if (scopedIds) conds.push(inArray(leaveBalanceTransactions.employeeId, scopedIds));

    const rows = await db
      .select({
        tx: leaveBalanceTransactions,
        ltName: leaveTypes.name,
      })
      .from(leaveBalanceTransactions)
      .innerJoin(leaveTypes, eq(leaveBalanceTransactions.leaveTypeId, leaveTypes.id))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(leaveBalanceTransactions.createdAt))
      .limit(100);

    return rows.map((r) => ({
      id: r.tx.id,
      employeeId: r.tx.employeeId,
      leaveTypeId: r.tx.leaveTypeId,
      leaveTypeName: r.ltName,
      year: r.tx.year,
      deltaDays: r.tx.deltaDays,
      balanceAfter: r.tx.balanceAfter,
      transactionType: r.tx.transactionType,
      reason: r.tx.reason,
      createdAt: r.tx.createdAt.toISOString(),
    }));
  },

  async adjustLeaveBalance(
    input: AdjustLeaveBalanceInput,
    actorUserId: string,
  ): Promise<LeaveBalanceItem> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(leaveBalances)
      .where(
        and(
          eq(leaveBalances.employeeId, input.employeeId),
          eq(leaveBalances.leaveTypeId, input.leaveTypeId),
          eq(leaveBalances.year, input.year),
        ),
      )
      .limit(1);

    await db.transaction(async (tx) => {
      const prevAllocated = existing ? Number(existing.allocatedDays) : 0;
      const used = existing ? Number(existing.usedDays) : 0;
      const delta = input.allocatedDays - prevAllocated;

      let balanceId: string;
      if (existing) {
        await tx
          .update(leaveBalances)
          .set({ allocatedDays: input.allocatedDays.toFixed(1), updatedAt: new Date() })
          .where(eq(leaveBalances.id, existing.id));
        balanceId = existing.id;
      } else {
        const [insertedBal] = await tx
          .insert(leaveBalances)
          .values({
            employeeId: input.employeeId,
            leaveTypeId: input.leaveTypeId,
            year: input.year,
            allocatedDays: input.allocatedDays.toFixed(1),
            usedDays: '0',
          })
          .returning({ id: leaveBalances.id });
        if (!insertedBal) throw new BadRequestError('Failed to create leave balance.');
        balanceId = insertedBal.id;
      }

      await tx.insert(leaveBalanceTransactions).values({
        leaveBalanceId: balanceId,
        employeeId: input.employeeId,
        leaveTypeId: input.leaveTypeId,
        year: input.year,
        deltaDays: delta.toFixed(1),
        balanceAfter: Math.max(0, input.allocatedDays - used).toFixed(1),
        transactionType: 'adjustment',
        reason: input.reason.trim(),
        createdBy: actorUserId,
      });
    });

    const list = await this.listLeaveBalances({
      employeeId: input.employeeId,
      year: input.year,
    });
    return list.find((b) => b.leaveTypeId === input.leaveTypeId)!;
  },

  async listLeaveRequests(
    query: { status?: string; employeeId?: string },
    scope?: HrAccessScope,
  ): Promise<LeaveRequestItem[]> {
    const scopedIds = scope ? getScopedEmployeeIds(scope) : null;
    if (scopedIds && scopedIds.length === 0) return [];

    const db = getDb();
    const conds = [];
    if (query.status && query.status !== 'all') {
      conds.push(
        eq(
          leaveRequests.status,
          query.status as 'pending' | 'approved' | 'rejected' | 'cancelled',
        ),
      );
    }
    if (query.employeeId) conds.push(eq(leaveRequests.employeeId, query.employeeId));
    if (scopedIds) conds.push(inArray(leaveRequests.employeeId, scopedIds));

    const rows = await db
      .select({
        req: leaveRequests,
        empCode: employees.employeeCode,
        empName: employees.fullName,
        ltName: leaveTypes.name,
      })
      .from(leaveRequests)
      .innerJoin(employees, eq(leaveRequests.employeeId, employees.id))
      .innerJoin(leaveTypes, eq(leaveRequests.leaveTypeId, leaveTypes.id))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(leaveRequests.createdAt));

    return rows.map((r) => ({
      id: r.req.id,
      employeeId: r.req.employeeId,
      employeeCode: r.empCode,
      employeeName: r.empName,
      leaveTypeId: r.req.leaveTypeId,
      leaveTypeName: r.ltName,
      startDate: r.req.startDate,
      endDate: r.req.endDate,
      totalDays: Number(r.req.totalDays),
      isHalfDay: r.req.isHalfDay,
      halfDaySession: r.req.halfDaySession,
      supportingMediaId: r.req.supportingMediaId,
      reason: r.req.reason,
      status: r.req.status,
      approvalStage: r.req.approvalStage,
      managerRemarks: r.req.managerRemarks,
      reviewRemarks: r.req.reviewRemarks,
      reviewedAt: r.req.reviewedAt ? r.req.reviewedAt.toISOString() : null,
      createdAt: r.req.createdAt.toISOString(),
    }));
  },

  async findLeaveRequestById(id: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(leaveRequests)
      .where(eq(leaveRequests.id, id))
      .limit(1);
    return row ?? null;
  },

  async createLeaveRequest(input: CreateLeaveRequestInput, actorUserId: string) {
    const db = getDb();
    const lt = await this.findLeaveTypeById(input.leaveTypeId);
    if (!lt) throw new BadRequestError('Leave type not found.');
    if (input.isHalfDay && !lt.allowHalfDay) {
      throw new BadRequestError(`Half-day leave is not allowed for '${lt.name}'.`);
    }
    if (lt.requiresDocument && !input.supportingMediaId) {
      throw new BadRequestError(`Supporting document upload is required for '${lt.name}'.`);
    }

    const overlaps = await db
      .select({
        id: leaveRequests.id,
        isHalfDay: leaveRequests.isHalfDay,
        halfDaySession: leaveRequests.halfDaySession,
      })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.employeeId, input.employeeId),
          inArray(leaveRequests.status, ['pending', 'approved']),
          lte(leaveRequests.startDate, input.endDate),
          gte(leaveRequests.endDate, input.startDate),
        ),
      );

    for (const ov of overlaps) {
      const bothHalfDayDifferentSession =
        input.isHalfDay &&
        ov.isHalfDay &&
        input.halfDaySession &&
        ov.halfDaySession &&
        input.halfDaySession !== ov.halfDaySession;
      if (!bothHalfDayDifferentSession) {
        throw new ConflictError(
          'An overlapping pending or approved leave request already exists for those dates.',
        );
      }
    }

    const totalDays = input.isHalfDay
      ? 0.5
      : Math.max(1, eachIsoDate(input.startDate, input.endDate).length);
    const year = Number(input.startDate.slice(0, 4));

    const created = await db.transaction(async (tx) => {
      let [bal] = await tx
        .select()
        .from(leaveBalances)
        .where(
          and(
            eq(leaveBalances.employeeId, input.employeeId),
            eq(leaveBalances.leaveTypeId, input.leaveTypeId),
            eq(leaveBalances.year, year),
          ),
        )
        .limit(1);

      if (!bal) {
        [bal] = await tx
          .insert(leaveBalances)
          .values({
            employeeId: input.employeeId,
            leaveTypeId: input.leaveTypeId,
            year,
            allocatedDays: String(lt.annualQuotaDays),
            usedDays: '0',
          })
          .returning();

        if (!bal) throw new BadRequestError('Failed to initialize leave balance.');

        await tx.insert(leaveBalanceTransactions).values({
          leaveBalanceId: bal.id,
          employeeId: input.employeeId,
          leaveTypeId: input.leaveTypeId,
          year,
          deltaDays: String(lt.annualQuotaDays),
          balanceAfter: String(lt.annualQuotaDays),
          transactionType: 'opening',
          reason: `Annual quota opening allocation for ${year}`,
          createdBy: actorUserId,
        });
      }

      if (lt.isPaid && lt.annualQuotaDays > 0) {
        const remaining = Number(bal.allocatedDays) - Number(bal.usedDays);
        if (remaining < totalDays) {
          throw new BadRequestError(
            `Insufficient leave balance for '${lt.name}'. Remaining: ${remaining} day(s), requested: ${totalDays}.`,
          );
        }
      }

      const [inserted] = await tx
        .insert(leaveRequests)
        .values({
          employeeId: input.employeeId,
          leaveTypeId: input.leaveTypeId,
          startDate: input.startDate,
          endDate: input.endDate,
          totalDays: totalDays.toFixed(1),
          isHalfDay: input.isHalfDay,
          halfDaySession: input.isHalfDay ? input.halfDaySession ?? 'first_half' : null,
          supportingMediaId: input.supportingMediaId || null,
          reason: input.reason.trim(),
          status: 'pending',
          approvalStage: 'submitted',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      if (!inserted) throw new BadRequestError('Failed to submit leave request.');
      return inserted;
    });

    return created;
  },

  async reviewLeaveRequest(
    requestId: string,
    input: ReviewLeaveRequestInput,
    actorUserId: string,
    options?: { managerOnlyStage?: boolean },
  ) {
    const db = getDb();
    const existing = await this.findLeaveRequestById(requestId);
    if (!existing) throw new NotFoundError('Leave request not found.');
    if (existing.status !== 'pending') {
      throw new ConflictError('Leave request has already been reviewed.');
    }

    return db.transaction(async (tx) => {
      if (options?.managerOnlyStage && input.decision === 'approved') {
        const [updated] = await tx
          .update(leaveRequests)
          .set({
            approvalStage: 'manager_approved',
            managerApprovedByUserId: actorUserId,
            managerApprovedAt: new Date(),
            managerRemarks: input.reviewRemarks?.trim() || null,
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(and(eq(leaveRequests.id, requestId), eq(leaveRequests.status, 'pending')))
          .returning();
        if (!updated) throw new ConflictError('Leave request has already been processed.');
        return updated;
      }

      const [updated] = await tx
        .update(leaveRequests)
        .set({
          status: input.decision,
          approvalStage: input.decision === 'approved' ? 'hr_approved' : 'rejected',
          reviewedByUserId: actorUserId,
          reviewedAt: new Date(),
          reviewRemarks: input.reviewRemarks?.trim() || null,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(and(eq(leaveRequests.id, requestId), eq(leaveRequests.status, 'pending')))
        .returning();

      if (!updated) throw new ConflictError('Leave request has already been reviewed.');

      if (input.decision === 'approved') {
        const year = Number(existing.startDate.slice(0, 4));
        const requestedDays = Number(existing.totalDays);

        const [lt] = await tx
          .select()
          .from(leaveTypes)
          .where(eq(leaveTypes.id, existing.leaveTypeId))
          .limit(1);

        let [bal] = await tx
          .select()
          .from(leaveBalances)
          .where(
            and(
              eq(leaveBalances.employeeId, existing.employeeId),
              eq(leaveBalances.leaveTypeId, existing.leaveTypeId),
              eq(leaveBalances.year, year),
            ),
          )
          .limit(1);

        if (!bal) {
          [bal] = await tx
            .insert(leaveBalances)
            .values({
              employeeId: existing.employeeId,
              leaveTypeId: existing.leaveTypeId,
              year,
              allocatedDays: String(lt?.annualQuotaDays ?? 12),
              usedDays: '0',
            })
            .returning();
        }

        if (!bal) throw new BadRequestError('Failed to resolve leave balance.');

        const newUsed = Number(bal.usedDays) + requestedDays;
        const remainingAfter = Math.max(0, Number(bal.allocatedDays) - newUsed);

        await tx
          .update(leaveBalances)
          .set({ usedDays: newUsed.toFixed(1), updatedAt: new Date() })
          .where(eq(leaveBalances.id, bal.id));

        await tx.insert(leaveBalanceTransactions).values({
          leaveBalanceId: bal.id,
          employeeId: existing.employeeId,
          leaveTypeId: existing.leaveTypeId,
          year,
          deltaDays: (-requestedDays).toFixed(1),
          balanceAfter: remainingAfter.toFixed(1),
          transactionType: 'deduction',
          referenceId: existing.id,
          reason: `Approved leave ${existing.startDate} to ${existing.endDate}`,
          createdBy: actorUserId,
        });

        const leaveStatusForAtt = existing.isHalfDay ? 'half_day' : 'on_leave';
        for (const day of eachIsoDate(existing.startDate, existing.endDate)) {
          const [att] = await tx
            .select({ id: attendanceRecords.id, checkInAt: attendanceRecords.checkInAt })
            .from(attendanceRecords)
            .where(
              and(
                eq(attendanceRecords.employeeId, existing.employeeId),
                eq(attendanceRecords.attendanceDate, day),
              ),
            )
            .limit(1);

          if (!att) {
            await tx.insert(attendanceRecords).values({
              employeeId: existing.employeeId,
              attendanceDate: day,
              status: leaveStatusForAtt,
              notes: `Approved leave: ${existing.reason}`,
              createdBy: actorUserId,
              updatedBy: actorUserId,
            });
          } else if (!att.checkInAt && !existing.isHalfDay) {
            await tx
              .update(attendanceRecords)
              .set({ status: 'on_leave', updatedBy: actorUserId, updatedAt: new Date() })
              .where(eq(attendanceRecords.id, att.id));
          }
        }
      }

      return updated;
    });
  },

  async cancelLeaveRequest(requestId: string, actorUserId: string) {
    const db = getDb();
    const existing = await this.findLeaveRequestById(requestId);
    if (!existing) throw new NotFoundError('Leave request not found.');
    if (!['pending', 'approved'].includes(existing.status)) {
      throw new ConflictError('Only pending or approved leave requests can be cancelled.');
    }

    return db.transaction(async (tx) => {
      const [updated] = await tx
        .update(leaveRequests)
        .set({
          status: 'cancelled',
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(leaveRequests.id, requestId),
            inArray(leaveRequests.status, ['pending', 'approved']),
          ),
        )
        .returning();

      if (!updated) throw new ConflictError('Leave request could not be cancelled.');

      if (existing.status === 'approved') {
        const year = Number(existing.startDate.slice(0, 4));
        const refundDays = Number(existing.totalDays);

        const [bal] = await tx
          .select()
          .from(leaveBalances)
          .where(
            and(
              eq(leaveBalances.employeeId, existing.employeeId),
              eq(leaveBalances.leaveTypeId, existing.leaveTypeId),
              eq(leaveBalances.year, year),
            ),
          )
          .limit(1);

        if (bal) {
          const newUsed = Math.max(0, Number(bal.usedDays) - refundDays);
          const remainingAfter = Math.max(0, Number(bal.allocatedDays) - newUsed);
          await tx
            .update(leaveBalances)
            .set({ usedDays: newUsed.toFixed(1), updatedAt: new Date() })
            .where(eq(leaveBalances.id, bal.id));

          await tx.insert(leaveBalanceTransactions).values({
            leaveBalanceId: bal.id,
            employeeId: existing.employeeId,
            leaveTypeId: existing.leaveTypeId,
            year,
            deltaDays: refundDays.toFixed(1),
            balanceAfter: remainingAfter.toFixed(1),
            transactionType: 'refund',
            referenceId: existing.id,
            reason: `Leave cancelled: ${existing.startDate} to ${existing.endDate}`,
            createdBy: actorUserId,
          });
        }

        const dates = eachIsoDate(existing.startDate, existing.endDate);
        if (dates.length > 0) {
          await tx
            .delete(attendanceRecords)
            .where(
              and(
                eq(attendanceRecords.employeeId, existing.employeeId),
                inArray(attendanceRecords.attendanceDate, dates),
                inArray(attendanceRecords.status, ['on_leave', 'half_day']),
                isNull(attendanceRecords.checkInAt),
              ),
            );
        }
      }

      return updated;
    });
  },
};
