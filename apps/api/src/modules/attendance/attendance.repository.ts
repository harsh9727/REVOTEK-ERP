import { and, asc, desc, eq, gte, lte, sql, type SQL } from 'drizzle-orm';
import type {
  AttendanceRecordItem,
  CreateHolidayInput,
  CreateLeaveRequestInput,
  CreateLeaveTypeInput,
  CreateShiftInput,
  HolidayItem,
  LeaveRequestItem,
  LeaveTypeItem,
  ListAttendanceQuery,
  ShiftItem,
  UpdateShiftInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  attendanceRecords,
  employees,
  holidays,
  leaveBalances,
  leaveRequests,
  leaveTypes,
  shifts,
} from '../../db/schema/index.js';

export const attendanceRepository = {
  // Shifts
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
      isActive: r.isActive,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async findShiftByCode(code: string) {
    const db = getDb();
    const [row] = await db.select().from(shifts).where(eq(shifts.code, code)).limit(1);
    return row ?? null;
  },

  async createShift(input: CreateShiftInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(shifts)
      .values({ ...input, createdBy: actorUserId, updatedBy: actorUserId })
      .returning();
    return created;
  },

  async updateShift(id: string, input: UpdateShiftInput, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(shifts)
      .set({ ...input, updatedBy: actorUserId, updatedAt: new Date() })
      .where(eq(shifts.id, id))
      .returning();
    return updated ?? null;
  },

  // Holidays
  async listHolidays(): Promise<HolidayItem[]> {
    const db = getDb();
    const rows = await db.select().from(holidays).orderBy(asc(holidays.holidayDate));
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      holidayDate: r.holidayDate,
      holidayType: r.holidayType,
      isOptional: r.isOptional,
      description: r.description,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async findHolidayByDate(dateStr: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(holidays)
      .where(eq(holidays.holidayDate, dateStr))
      .limit(1);
    return row ?? null;
  },

  async createHoliday(input: CreateHolidayInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(holidays)
      .values({
        name: input.name,
        holidayDate: input.holidayDate,
        holidayType: input.holidayType,
        isOptional: input.isOptional,
        description: input.description || null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  // Attendance Records
  async listAttendance(
    query: ListAttendanceQuery,
  ): Promise<{ items: AttendanceRecordItem[]; totalItems: number }> {
    const db = getDb();
    const conditions: SQL[] = [];

    if (query.status !== 'all') conditions.push(eq(attendanceRecords.status, query.status));
    if (query.attendanceDate) {
      conditions.push(eq(attendanceRecords.attendanceDate, query.attendanceDate));
    }
    if (query.employeeId) conditions.push(eq(attendanceRecords.employeeId, query.employeeId));

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(attendanceRecords)
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const rows = await db
      .select({
        id: attendanceRecords.id,
        employeeId: attendanceRecords.employeeId,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
        shiftId: attendanceRecords.shiftId,
        shiftName: shifts.name,
        attendanceDate: attendanceRecords.attendanceDate,
        checkInAt: attendanceRecords.checkInAt,
        checkOutAt: attendanceRecords.checkOutAt,
        workMinutes: attendanceRecords.workMinutes,
        status: attendanceRecords.status,
        correctionReason: attendanceRecords.correctionReason,
        notes: attendanceRecords.notes,
      })
      .from(attendanceRecords)
      .innerJoin(employees, eq(attendanceRecords.employeeId, employees.id))
      .leftJoin(shifts, eq(attendanceRecords.shiftId, shifts.id))
      .where(whereClause)
      .orderBy(desc(attendanceRecords.attendanceDate), desc(attendanceRecords.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    return {
      totalItems,
      items: rows.map((r) => ({
        ...r,
        shiftName: r.shiftName ?? null,
        checkInAt: r.checkInAt ? r.checkInAt.toISOString() : null,
        checkOutAt: r.checkOutAt ? r.checkOutAt.toISOString() : null,
      })),
    };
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

  async findAttendanceById(id: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(attendanceRecords)
      .where(eq(attendanceRecords.id, id))
      .limit(1);
    return row ?? null;
  },

  async insertCheckIn(input: {
    employeeId: string;
    shiftId: string | null;
    attendanceDate: string;
    checkInAt: Date;
    notes: string | null;
    actorUserId: string;
  }) {
    const db = getDb();
    const [created] = await db
      .insert(attendanceRecords)
      .values({
        employeeId: input.employeeId,
        shiftId: input.shiftId,
        attendanceDate: input.attendanceDate,
        checkInAt: input.checkInAt,
        status: 'present',
        notes: input.notes,
        createdBy: input.actorUserId,
        updatedBy: input.actorUserId,
      })
      .returning();
    return created;
  },

  async updateCheckOut(
    id: string,
    checkOutAt: Date,
    workMinutes: number,
    notes: string | null,
    actorUserId: string,
  ) {
    const db = getDb();
    const [updated] = await db
      .update(attendanceRecords)
      .set({
        checkOutAt,
        workMinutes,
        ...(notes !== null ? { notes } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(attendanceRecords.id, id))
      .returning();
    return updated;
  },

  async correctAttendance(
    id: string,
    input: {
      status: AttendanceRecordItem['status'];
      checkInAt: Date | null;
      checkOutAt: Date | null;
      workMinutes: number | null;
      correctionReason: string;
      actorUserId: string;
    },
  ) {
    const db = getDb();
    const [updated] = await db
      .update(attendanceRecords)
      .set({
        status: input.status,
        checkInAt: input.checkInAt,
        checkOutAt: input.checkOutAt,
        workMinutes: input.workMinutes,
        correctionReason: input.correctionReason,
        correctedByUserId: input.actorUserId,
        updatedBy: input.actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(attendanceRecords.id, id))
      .returning();
    return updated;
  },

  // Leave Types & Requests
  async listLeaveTypes(): Promise<LeaveTypeItem[]> {
    const db = getDb();
    return db
      .select({
        id: leaveTypes.id,
        code: leaveTypes.code,
        name: leaveTypes.name,
        annualQuotaDays: leaveTypes.annualQuotaDays,
        isPaid: leaveTypes.isPaid,
        isActive: leaveTypes.isActive,
      })
      .from(leaveTypes)
      .orderBy(asc(leaveTypes.name));
  },

  async findLeaveTypeById(id: string) {
    const db = getDb();
    const [row] = await db.select().from(leaveTypes).where(eq(leaveTypes.id, id)).limit(1);
    return row ?? null;
  },

  async findLeaveTypeByCode(code: string) {
    const db = getDb();
    const [row] = await db.select().from(leaveTypes).where(eq(leaveTypes.code, code)).limit(1);
    return row ?? null;
  },

  async createLeaveType(input: CreateLeaveTypeInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(leaveTypes)
      .values({ ...input, createdBy: actorUserId, updatedBy: actorUserId })
      .returning();
    return created;
  },

  async listLeaveRequests(): Promise<LeaveRequestItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: leaveRequests.id,
        employeeId: leaveRequests.employeeId,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
        leaveTypeId: leaveRequests.leaveTypeId,
        leaveTypeName: leaveTypes.name,
        startDate: leaveRequests.startDate,
        endDate: leaveRequests.endDate,
        totalDays: leaveRequests.totalDays,
        reason: leaveRequests.reason,
        status: leaveRequests.status,
        reviewRemarks: leaveRequests.reviewRemarks,
        reviewedAt: leaveRequests.reviewedAt,
        createdAt: leaveRequests.createdAt,
      })
      .from(leaveRequests)
      .innerJoin(employees, eq(leaveRequests.employeeId, employees.id))
      .innerJoin(leaveTypes, eq(leaveRequests.leaveTypeId, leaveTypes.id))
      .orderBy(desc(leaveRequests.createdAt));

    return rows.map((r) => ({
      ...r,
      reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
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

  async hasOverlappingLeave(employeeId: string, startDate: string, endDate: string): Promise<boolean> {
    const db = getDb();
    const rows = await db
      .select({ id: leaveRequests.id, status: leaveRequests.status })
      .from(leaveRequests)
      .where(
        and(
          eq(leaveRequests.employeeId, employeeId),
          lte(leaveRequests.startDate, endDate),
          gte(leaveRequests.endDate, startDate),
        ),
      );
    return rows.some((r) => r.status === 'pending' || r.status === 'approved');
  },

  async createLeaveRequest(
    input: CreateLeaveRequestInput & { totalDays: number },
    actorUserId: string,
  ) {
    const db = getDb();
    const [created] = await db
      .insert(leaveRequests)
      .values({
        employeeId: input.employeeId,
        leaveTypeId: input.leaveTypeId,
        startDate: input.startDate,
        endDate: input.endDate,
        totalDays: input.totalDays,
        reason: input.reason,
        status: 'pending',
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async reviewLeaveRequestTransaction(input: {
    leaveRequestId: string;
    decision: 'approved' | 'rejected';
    reviewRemarks: string | null;
    reviewerUserId: string;
  }) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [reqRow] = await tx
        .select()
        .from(leaveRequests)
        .where(eq(leaveRequests.id, input.leaveRequestId))
        .limit(1);

      if (!reqRow) return null;

      const [updated] = await tx
        .update(leaveRequests)
        .set({
          status: input.decision,
          reviewedByUserId: input.reviewerUserId,
          reviewedAt: new Date(),
          reviewRemarks: input.reviewRemarks,
          updatedBy: input.reviewerUserId,
          updatedAt: new Date(),
        })
        .where(eq(leaveRequests.id, input.leaveRequestId))
        .returning();

      if (input.decision === 'approved') {
        const year = Number(reqRow.startDate.slice(0, 4));
        const [leaveType] = await tx
          .select()
          .from(leaveTypes)
          .where(eq(leaveTypes.id, reqRow.leaveTypeId))
          .limit(1);

        const [balance] = await tx
          .select()
          .from(leaveBalances)
          .where(
            and(
              eq(leaveBalances.employeeId, reqRow.employeeId),
              eq(leaveBalances.leaveTypeId, reqRow.leaveTypeId),
              eq(leaveBalances.year, year),
            ),
          )
          .limit(1);

        if (balance) {
          const nextUsed = Number(balance.usedDays) + reqRow.totalDays;
          await tx
            .update(leaveBalances)
            .set({ usedDays: String(nextUsed), updatedAt: new Date() })
            .where(eq(leaveBalances.id, balance.id));
        } else {
          await tx.insert(leaveBalances).values({
            employeeId: reqRow.employeeId,
            leaveTypeId: reqRow.leaveTypeId,
            year,
            allocatedDays: String(leaveType?.annualQuotaDays ?? 12),
            usedDays: String(reqRow.totalDays),
          });
        }
      }

      return updated;
    });
  },
};
