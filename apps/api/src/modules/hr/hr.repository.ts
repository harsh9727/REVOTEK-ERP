import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type {
  CreateDepartmentInput,
  CreateDesignationInput,
  CreateEmployeeDocumentInput,
  CreateEmployeeInput,
  CreatePerformanceGoalInput,
  CreatePerformanceReviewInput,
  DepartmentItem,
  DesignationItem,
  EmployeeDocumentItem,
  EmployeeItem,
  EmployeeProfileBundle,
  HrDashboardQuery,
  HrDashboardSummary,
  ListEmployeeDocumentsQuery,
  ListEmployeesQuery,
  PerformanceGoalItem,
  PerformanceReviewItem,
  UpdateDepartmentInput,
  UpdateDesignationInput,
  UpdateEmployeeDocumentInput,
  UpdateEmployeeInput,
  UpdateMyHrProfileInput,
  UpdatePerformanceGoalInput,
  UpdatePerformanceReviewInput,
  VerifiedEmployeeMetrics,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcVisits,
  attendanceCorrectionRequests,
  attendanceRecords,
  auditLogs,
  candidateInterviews,
  commercialDocuments,
  departments,
  designations,
  employeeAssetAllocations,
  employeeDocuments,
  employeeSkills,
  employees,
  leaveBalances,
  items,
  leadFollowUps,
  leads,
  leaveRequests,
  leaveTypes,
  mediaAssets,
  onboardingChecklistItems,
  payrollItems,
  payrollRuns,
  performanceGoals,
  performanceReviews,
  recruitmentCandidates,
  recruitmentJobs,
  salaryStructures,
  shifts,
  skills,
  taskAssignments,
  tasks,
  trainingEnrollments,
  trainingPrograms,
  userSessions,
  users,
} from '../../db/schema/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { generateUniqueCode } from '../../shared/utils/code-gen.js';
import { type HrAccessScope, getScopedEmployeeIds, maskDocumentNumber } from './hr.scope.js';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysIso(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function deriveSplitNames(input: {
  fullName: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
}) {
  const parts = input.fullName.trim().split(/\s+/).filter(Boolean);
  const firstName = input.firstName?.trim() || parts[0] || null;
  const lastName =
    input.lastName?.trim() || (parts.length > 1 ? parts[parts.length - 1] : null);
  const middleName =
    input.middleName?.trim() ||
    (parts.length > 2 ? parts.slice(1, -1).join(' ') : null);
  return { firstName, middleName, lastName };
}

function getMonthDayDistance(targetDateStr: string, refDateStr: string): number {
  const [, tm, td] = targetDateStr.split('-').map(Number);
  const [ry, rm, rd] = refDateStr.split('-').map(Number);
  if (!tm || !td || !ry || !rm || !rd) return 9999;

  const ref = new Date(Date.UTC(ry, rm - 1, rd));
  let candidate = new Date(Date.UTC(ry, tm - 1, td));
  if (candidate.getTime() < ref.getTime()) {
    candidate = new Date(Date.UTC(ry + 1, tm - 1, td));
  }
  return Math.round((candidate.getTime() - ref.getTime()) / 86_400_000);
}

export const hrRepository = {
  async listDepartments(): Promise<DepartmentItem[]> {
    const db = getDb();
    const headEmp = alias(employees, 'head_emp');

    const [deptRows, countRows] = await Promise.all([
      db
        .select({
          dept: departments,
          headEmployeeName: headEmp.fullName,
        })
        .from(departments)
        .leftJoin(headEmp, eq(departments.headEmployeeId, headEmp.id))
        .where(isNull(departments.deletedAt))
        .orderBy(asc(departments.name)),
      db
        .select({
          departmentId: employees.departmentId,
          count: sql<number>`count(*)::int`,
        })
        .from(employees)
        .where(isNull(employees.deletedAt))
        .groupBy(employees.departmentId),
    ]);

    const countMap = new Map(countRows.map((row) => [row.departmentId, row.count]));

    return deptRows.map(({ dept, headEmployeeName }) => ({
      id: dept.id,
      code: dept.code,
      name: dept.name,
      headEmployeeId: dept.headEmployeeId ?? null,
      headEmployeeName: headEmployeeName ?? null,
      description: dept.description,
      isActive: dept.isActive,
      employeeCount: countMap.get(dept.id) ?? 0,
      createdAt: dept.createdAt.toISOString(),
    }));
  },

  async findDepartmentById(id: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(departments)
      .where(and(eq(departments.id, id), isNull(departments.deletedAt)))
      .limit(1);
    return row ?? null;
  },

  async findDepartmentByCode(code: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(departments)
      .where(and(eq(departments.code, code.trim().toUpperCase()), isNull(departments.deletedAt)))
      .limit(1);
    return row ?? null;
  },

  async createDepartment(input: CreateDepartmentInput, actorUserId: string): Promise<DepartmentItem> {
    const db = getDb();
    let normalizedCode: string;
    if (input.code?.trim()) {
      normalizedCode = input.code.trim().toUpperCase();
      const existingCode = await this.findDepartmentByCode(normalizedCode);
      if (existingCode) {
        throw new ConflictError(`Department code '${normalizedCode}' already exists.`);
      }
    } else {
      normalizedCode = await generateUniqueCode(input.name, 'DEPT', async (candidate) =>
        Boolean(await this.findDepartmentByCode(candidate)),
      );
    }

    const [existingName] = await db
      .select({ id: departments.id })
      .from(departments)
      .where(and(ilike(departments.name, input.name.trim()), isNull(departments.deletedAt)))
      .limit(1);
    if (existingName) {
      throw new ConflictError(`Department '${input.name.trim()}' already exists.`);
    }

    if (input.headEmployeeId) {
      const head = await this.findEmployeeById(input.headEmployeeId);
      if (!head) {
        throw new BadRequestError('Selected department head employee does not exist.');
      }
    }

    const [created] = await db
      .insert(departments)
      .values({
        code: normalizedCode,
        name: input.name.trim(),
        headEmployeeId: input.headEmployeeId || null,
        description: input.description?.trim() || null,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    if (!created) throw new BadRequestError('Failed to create department.');

    const itemsList = await this.listDepartments();
    return (
      itemsList.find((d) => d.id === created.id) ?? {
        id: created.id,
        code: created.code,
        name: created.name,
        headEmployeeId: created.headEmployeeId ?? null,
        headEmployeeName: null,
        description: created.description,
        isActive: created.isActive,
        employeeCount: 0,
        createdAt: created.createdAt.toISOString(),
      }
    );
  },

  async updateDepartment(
    id: string,
    input: UpdateDepartmentInput,
    actorUserId: string,
  ): Promise<DepartmentItem> {
    const db = getDb();
    const existing = await this.findDepartmentById(id);
    if (!existing) {
      throw new NotFoundError('Department not found');
    }

    if (input.code?.trim()) {
      const normalized = input.code.trim().toUpperCase();
      const [dup] = await db
        .select({ id: departments.id })
        .from(departments)
        .where(
          and(eq(departments.code, normalized), ne(departments.id, id), isNull(departments.deletedAt)),
        )
        .limit(1);
      if (dup) {
        throw new ConflictError(`Department code '${normalized}' already exists.`);
      }
    }

    if (input.headEmployeeId) {
      const head = await this.findEmployeeById(input.headEmployeeId);
      if (!head) {
        throw new BadRequestError('Selected department head employee does not exist.');
      }
    }

    await db
      .update(departments)
      .set({
        ...(input.code?.trim() ? { code: input.code.trim().toUpperCase() } : {}),
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.headEmployeeId !== undefined
          ? { headEmployeeId: input.headEmployeeId || null }
          : {}),
        ...(input.description !== undefined
          ? { description: input.description.trim() || null }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(departments.id, id));

    const updatedList = await this.listDepartments();
    const found = updatedList.find((d) => d.id === id);
    if (!found) {
      throw new NotFoundError('Department not found');
    }
    return found;
  },

  async countEmployeesInDepartment(departmentId: string): Promise<number> {
    const db = getDb();
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(employees)
      .where(and(eq(employees.departmentId, departmentId), isNull(employees.deletedAt)));
    return row?.count ?? 0;
  },

  async countDesignationsInDepartment(departmentId: string): Promise<number> {
    const db = getDb();
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(designations)
      .where(and(eq(designations.departmentId, departmentId), isNull(designations.deletedAt)));
    return row?.count ?? 0;
  },

  async archiveDepartment(id: string, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(departments)
      .set({
        isActive: false,
        deletedAt: new Date(),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(departments.id, id))
      .returning();
    return updated;
  },

  async listDesignations(): Promise<DesignationItem[]> {
    const db = getDb();
    const managerDesig = alias(designations, 'manager_desig');

    const [rows, empCounts] = await Promise.all([
      db
        .select({
          desig: designations,
          departmentName: departments.name,
          reportingManagerDesignationName: managerDesig.name,
        })
        .from(designations)
        .leftJoin(departments, eq(designations.departmentId, departments.id))
        .leftJoin(managerDesig, eq(designations.reportingManagerDesignationId, managerDesig.id))
        .where(isNull(designations.deletedAt))
        .orderBy(asc(designations.level), asc(designations.name)),
      db
        .select({
          designationId: employees.designationId,
          count: sql<number>`count(*)::int`,
        })
        .from(employees)
        .where(isNull(employees.deletedAt))
        .groupBy(employees.designationId),
    ]);

    const countMap = new Map(empCounts.map((c) => [c.designationId, c.count]));

    return rows.map(({ desig, departmentName, reportingManagerDesignationName }) => ({
      id: desig.id,
      code: desig.code,
      name: desig.name,
      departmentId: desig.departmentId,
      departmentName: departmentName ?? null,
      reportingManagerDesignationId: desig.reportingManagerDesignationId ?? null,
      reportingManagerDesignationName: reportingManagerDesignationName ?? null,
      level: desig.level,
      description: desig.description,
      isActive: desig.isActive,
      employeeCount: countMap.get(desig.id) ?? 0,
      createdAt: desig.createdAt.toISOString(),
    }));
  },

  async findDesignationById(id: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(designations)
      .where(and(eq(designations.id, id), isNull(designations.deletedAt)))
      .limit(1);
    return row ?? null;
  },

  async findDesignationByCode(code: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(designations)
      .where(and(eq(designations.code, code.trim().toUpperCase()), isNull(designations.deletedAt)))
      .limit(1);
    return row ?? null;
  },

  async createDesignation(input: CreateDesignationInput, actorUserId: string): Promise<DesignationItem> {
    const db = getDb();
    let normalizedCode: string;
    if (input.code?.trim()) {
      normalizedCode = input.code.trim().toUpperCase();
      const existing = await this.findDesignationByCode(normalizedCode);
      if (existing) {
        throw new ConflictError(`Designation code '${normalizedCode}' already exists.`);
      }
    } else {
      normalizedCode = await generateUniqueCode(input.name, 'DESIG', async (candidate) =>
        Boolean(await this.findDesignationByCode(candidate)),
      );
    }

    if (input.departmentId) {
      const dept = await this.findDepartmentById(input.departmentId);
      if (!dept) {
        throw new BadRequestError('Selected department does not exist.');
      }
    }

    if (input.reportingManagerDesignationId) {
      const mgrDesig = await this.findDesignationById(input.reportingManagerDesignationId);
      if (!mgrDesig) {
        throw new BadRequestError('Selected reporting manager designation does not exist.');
      }
    }

    const [created] = await db
      .insert(designations)
      .values({
        code: normalizedCode,
        name: input.name.trim(),
        departmentId: input.departmentId || null,
        reportingManagerDesignationId: input.reportingManagerDesignationId || null,
        level: input.level ?? 1,
        description: input.description?.trim() || null,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    if (!created) throw new BadRequestError('Failed to create designation.');

    const list = await this.listDesignations();
    return (
      list.find((d) => d.id === created.id) ?? {
        id: created.id,
        code: created.code,
        name: created.name,
        departmentId: created.departmentId,
        departmentName: null,
        reportingManagerDesignationId: created.reportingManagerDesignationId ?? null,
        reportingManagerDesignationName: null,
        level: created.level,
        description: created.description,
        isActive: created.isActive,
        employeeCount: 0,
        createdAt: created.createdAt.toISOString(),
      }
    );
  },

  async updateDesignation(
    id: string,
    input: UpdateDesignationInput,
    actorUserId: string,
  ): Promise<DesignationItem> {
    const db = getDb();
    const existing = await this.findDesignationById(id);
    if (!existing) {
      throw new NotFoundError('Designation not found');
    }

    if (input.reportingManagerDesignationId === id) {
      throw new BadRequestError('Designation cannot report to itself.');
    }

    if (input.code?.trim()) {
      const normalized = input.code.trim().toUpperCase();
      const [dup] = await db
        .select({ id: designations.id })
        .from(designations)
        .where(
          and(eq(designations.code, normalized), ne(designations.id, id), isNull(designations.deletedAt)),
        )
        .limit(1);
      if (dup) {
        throw new ConflictError(`Designation code '${normalized}' already exists.`);
      }
    }

    await db
      .update(designations)
      .set({
        ...(input.code?.trim() ? { code: input.code.trim().toUpperCase() } : {}),
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.departmentId !== undefined ? { departmentId: input.departmentId || null } : {}),
        ...(input.reportingManagerDesignationId !== undefined
          ? { reportingManagerDesignationId: input.reportingManagerDesignationId || null }
          : {}),
        ...(input.level !== undefined ? { level: input.level } : {}),
        ...(input.description !== undefined
          ? { description: input.description.trim() || null }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(designations.id, id));

    const list = await this.listDesignations();
    const found = list.find((d) => d.id === id);
    if (!found) {
      throw new NotFoundError('Designation not found');
    }
    return found;
  },

  async countEmployeesInDesignation(designationId: string): Promise<number> {
    const db = getDb();
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(employees)
      .where(and(eq(employees.designationId, designationId), isNull(employees.deletedAt)));
    return row?.count ?? 0;
  },

  async archiveDesignation(id: string, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(designations)
      .set({
        isActive: false,
        deletedAt: new Date(),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(designations.id, id))
      .returning();
    return updated;
  },

  async employeeEmailExists(email: string, excludeId?: string): Promise<boolean> {
    const db = getDb();
    const normalized = email.trim().toLowerCase();
    const conds = [eq(employees.email, normalized), isNull(employees.deletedAt)];
    if (excludeId) {
      conds.push(ne(employees.id, excludeId));
    }
    const [row] = await db
      .select({ id: employees.id })
      .from(employees)
      .where(and(...conds))
      .limit(1);
    return Boolean(row);
  },

  async listEmployees(
    query: ListEmployeesQuery,
    scope?: HrAccessScope,
  ): Promise<{ items: EmployeeItem[]; totalItems: number }> {
    const scopedIds = scope ? getScopedEmployeeIds(scope) : null;
    if (scopedIds && scopedIds.length === 0) {
      return { items: [], totalItems: 0 };
    }

    const db = getDb();
    const mgrEmp = alias(employees, 'mgr_emp');
    const conds = [];

    const effectiveStatuses =
      query.statuses && query.statuses.length > 0
        ? query.statuses
        : query.status !== 'all'
          ? [query.status]
          : [];
    if (!effectiveStatuses.includes('archived')) {
      conds.push(isNull(employees.deletedAt));
    }
    if (effectiveStatuses.length > 0) {
      conds.push(inArray(employees.status, effectiveStatuses));
    }

    const effectiveDepartments =
      query.departmentIds && query.departmentIds.length > 0
        ? query.departmentIds
        : query.departmentId
          ? [query.departmentId]
          : [];
    if (effectiveDepartments.length > 0) {
      conds.push(inArray(employees.departmentId, effectiveDepartments));
    }

    const effectiveDesignations =
      query.designationIds && query.designationIds.length > 0
        ? query.designationIds
        : query.designationId
          ? [query.designationId]
          : [];
    if (effectiveDesignations.length > 0) {
      conds.push(inArray(employees.designationId, effectiveDesignations));
    }

    const effectiveTypes =
      query.employmentTypes && query.employmentTypes.length > 0
        ? query.employmentTypes
        : query.employmentType && query.employmentType !== 'all'
          ? [query.employmentType]
          : [];
    if (effectiveTypes.length > 0) {
      conds.push(inArray(employees.employmentType, effectiveTypes));
    }

    if (query.joiningFrom) {
      conds.push(gte(employees.joiningDate, query.joiningFrom));
    }
    if (query.joiningTo) {
      conds.push(lte(employees.joiningDate, query.joiningTo));
    }
    if (query.gender && query.gender !== 'all') {
      conds.push(eq(employees.gender, query.gender));
    }

    const effectiveShifts =
      query.shiftIds && query.shiftIds.length > 0
        ? query.shiftIds
        : query.shiftId
          ? [query.shiftId]
          : [];
    if (effectiveShifts.length > 0) {
      conds.push(inArray(employees.assignedShiftId, effectiveShifts));
    }

    if (query.workLocation?.trim()) {
      conds.push(ilike(employees.workLocation, query.workLocation.trim()));
    }

    if (query.probationStatus && query.probationStatus !== 'all') {
      const today = todayIso();
      if (query.probationStatus === 'on_probation') {
        conds.push(
          or(
            eq(employees.status, 'probation'),
            eq(employees.employmentType, 'probation'),
            and(
              isNotNull(employees.probationStartDate),
              isNull(employees.confirmationDate),
              gte(employees.probationEndDate, today),
            ),
          )!,
        );
      } else if (query.probationStatus === 'completed' || query.probationStatus === 'confirmed') {
        conds.push(
          or(
            isNotNull(employees.confirmationDate),
            and(
              isNotNull(employees.probationEndDate),
              lt(employees.probationEndDate, today),
              ne(employees.status, 'probation'),
            ),
          )!,
        );
      } else if (query.probationStatus === 'not_applicable') {
        conds.push(
          and(
            isNull(employees.probationStartDate),
            isNull(employees.probationEndDate),
            isNull(employees.confirmationDate),
            ne(employees.employmentType, 'probation'),
            ne(employees.status, 'probation'),
          )!,
        );
      }
    }

    if (scopedIds) {
      conds.push(inArray(employees.id, scopedIds));
    }
    if (query.search?.trim()) {
      const term = `%${query.search.trim()}%`;
      conds.push(
        or(
          ilike(employees.fullName, term),
          ilike(employees.employeeCode, term),
          ilike(employees.email, term),
          ilike(employees.phone, term),
          ilike(departments.name, term),
          ilike(designations.name, term),
        )!,
      );
    }

    const whereClause = conds.length > 0 ? and(...conds) : undefined;
    const offset = (query.page - 1) * query.pageSize;

    const sortDir = query.sortOrder === 'asc' ? asc : desc;
    const sortColumn =
      query.sortBy === 'fullName'
        ? sortDir(employees.fullName)
        : query.sortBy === 'employeeCode'
          ? sortDir(employees.employeeCode)
          : query.sortBy === 'joiningDate'
            ? sortDir(employees.joiningDate)
            : query.sortBy === 'status'
              ? sortDir(employees.status)
              : desc(employees.createdAt);

    const [rows, countResult] = await Promise.all([
      db
        .select({
          emp: employees,
          deptName: departments.name,
          desigName: designations.name,
          mgrName: mgrEmp.fullName,
          shiftName: shifts.name,
          photoUrl: mediaAssets.secureUrl,
        })
        .from(employees)
        .innerJoin(departments, eq(employees.departmentId, departments.id))
        .innerJoin(designations, eq(employees.designationId, designations.id))
        .leftJoin(mgrEmp, eq(employees.reportingManagerId, mgrEmp.id))
        .leftJoin(shifts, eq(employees.assignedShiftId, shifts.id))
        .leftJoin(mediaAssets, eq(employees.profileMediaId, mediaAssets.id))
        .where(whereClause)
        .orderBy(sortColumn)
        .limit(query.pageSize)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(employees)
        .innerJoin(departments, eq(employees.departmentId, departments.id))
        .innerJoin(designations, eq(employees.designationId, designations.id))
        .where(whereClause),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.emp.id,
        employeeCode: r.emp.employeeCode,
        userId: r.emp.userId,
        fullName: r.emp.fullName,
        firstName: r.emp.firstName,
        middleName: r.emp.middleName,
        lastName: r.emp.lastName,
        email: r.emp.email,
        personalEmail: r.emp.personalEmail,
        phone: r.emp.phone,
        alternatePhone: r.emp.alternatePhone,
        departmentId: r.emp.departmentId,
        departmentName: r.deptName,
        designationId: r.emp.designationId,
        designationName: r.desigName,
        reportingManagerId: r.emp.reportingManagerId,
        reportingManagerName: r.mgrName ?? null,
        employmentType: r.emp.employmentType,
        status: r.emp.status,
        joiningDate: r.emp.joiningDate,
        probationStartDate: r.emp.probationStartDate,
        probationEndDate: r.emp.probationEndDate,
        confirmationDate: r.emp.confirmationDate,
        exitDate: r.emp.exitDate,
        workLocation: r.emp.workLocation,
        assignedShiftId: r.emp.assignedShiftId,
        assignedShiftName: r.shiftName ?? null,
        dateOfBirth: r.emp.dateOfBirth,
        gender: r.emp.gender,
        bloodGroup: r.emp.bloodGroup,
        address: r.emp.address,
        permanentAddress: r.emp.permanentAddress,
        country: r.emp.country,
        city: r.emp.city,
        state: r.emp.state,
        postalCode: r.emp.postalCode,
        emergencyContactName: r.emp.emergencyContactName,
        emergencyContactPhone: r.emp.emergencyContactPhone,
        emergencyContactRelationship: r.emp.emergencyContactRelationship,
        profileMediaId: r.emp.profileMediaId,
        profilePhotoUrl: r.photoUrl ?? null,
        notes: r.emp.notes,
        createdAt: r.emp.createdAt.toISOString(),
      })),
      totalItems: countResult[0]?.count ?? 0,
    };
  },

  async listWorkLocations(scope?: HrAccessScope): Promise<string[]> {
    const scopedIds = scope ? getScopedEmployeeIds(scope) : null;
    if (scopedIds && scopedIds.length === 0) return [];

    const db = getDb();
    const conds = [isNull(employees.deletedAt), isNotNull(employees.workLocation)];
    if (scopedIds) {
      conds.push(inArray(employees.id, scopedIds));
    }

    const rows = await db
      .selectDistinct({ workLocation: employees.workLocation })
      .from(employees)
      .where(and(...conds))
      .orderBy(asc(employees.workLocation));

    return rows
      .map((r) => r.workLocation?.trim() ?? '')
      .filter((loc) => loc.length > 0);
  },

  async findEmployeeById(id: string): Promise<EmployeeItem | null> {
    const db = getDb();
    const mgrEmp = alias(employees, 'mgr_emp');
    const [r] = await db
      .select({
        emp: employees,
        deptName: departments.name,
        desigName: designations.name,
        mgrName: mgrEmp.fullName,
        shiftName: shifts.name,
        photoUrl: mediaAssets.secureUrl,
      })
      .from(employees)
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .innerJoin(designations, eq(employees.designationId, designations.id))
      .leftJoin(mgrEmp, eq(employees.reportingManagerId, mgrEmp.id))
      .leftJoin(shifts, eq(employees.assignedShiftId, shifts.id))
      .leftJoin(mediaAssets, eq(employees.profileMediaId, mediaAssets.id))
      .where(and(eq(employees.id, id), isNull(employees.deletedAt)))
      .limit(1);

    if (!r) return null;
    return {
      id: r.emp.id,
      employeeCode: r.emp.employeeCode,
      userId: r.emp.userId,
      fullName: r.emp.fullName,
      firstName: r.emp.firstName,
      middleName: r.emp.middleName,
      lastName: r.emp.lastName,
      email: r.emp.email,
      personalEmail: r.emp.personalEmail,
      phone: r.emp.phone,
      alternatePhone: r.emp.alternatePhone,
      departmentId: r.emp.departmentId,
      departmentName: r.deptName,
      designationId: r.emp.designationId,
      designationName: r.desigName,
      reportingManagerId: r.emp.reportingManagerId,
      reportingManagerName: r.mgrName ?? null,
      employmentType: r.emp.employmentType,
      status: r.emp.status,
      joiningDate: r.emp.joiningDate,
      probationStartDate: r.emp.probationStartDate,
      probationEndDate: r.emp.probationEndDate,
      confirmationDate: r.emp.confirmationDate,
      exitDate: r.emp.exitDate,
      workLocation: r.emp.workLocation,
      assignedShiftId: r.emp.assignedShiftId,
      assignedShiftName: r.shiftName ?? null,
      dateOfBirth: r.emp.dateOfBirth,
      gender: r.emp.gender,
      bloodGroup: r.emp.bloodGroup,
      address: r.emp.address,
      permanentAddress: r.emp.permanentAddress,
      country: r.emp.country,
      city: r.emp.city,
      state: r.emp.state,
      postalCode: r.emp.postalCode,
      emergencyContactName: r.emp.emergencyContactName,
      emergencyContactPhone: r.emp.emergencyContactPhone,
      emergencyContactRelationship: r.emp.emergencyContactRelationship,
      profileMediaId: r.emp.profileMediaId,
      profilePhotoUrl: r.photoUrl ?? null,
      notes: r.emp.notes,
      createdAt: r.emp.createdAt.toISOString(),
    };
  },

  async findEmployeeByUserId(userId: string): Promise<EmployeeItem | null> {
    const db = getDb();
    const [row] = await db
      .select({ id: employees.id })
      .from(employees)
      .where(and(eq(employees.userId, userId), isNull(employees.deletedAt)))
      .limit(1);
    if (!row) return null;
    return this.findEmployeeById(row.id);
  },

  async createEmployee(input: CreateEmployeeInput, actorUserId: string): Promise<EmployeeItem> {
    const db = getDb();
    const [dept, desig] = await Promise.all([
      this.findDepartmentById(input.departmentId),
      this.findDesignationById(input.designationId),
    ]);
    if (!dept) throw new BadRequestError('Selected department does not exist.');
    if (!desig) throw new BadRequestError('Selected designation does not exist.');

    if (input.reportingManagerId) {
      const mgr = await this.findEmployeeById(input.reportingManagerId);
      if (!mgr) throw new BadRequestError('Selected reporting manager does not exist.');
    }

    if (input.userId) {
      const [userRow] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, input.userId), isNull(users.deletedAt)))
        .limit(1);
      if (!userRow) throw new BadRequestError('Linked user account does not exist.');

      const [alreadyLinked] = await db
        .select({ id: employees.id })
        .from(employees)
        .where(and(eq(employees.userId, input.userId), isNull(employees.deletedAt)))
        .limit(1);
      if (alreadyLinked) {
        throw new ConflictError('That ERP user account is already linked to another employee.');
      }
    }

    if (input.assignedShiftId) {
      const [shiftRow] = await db
        .select({ id: shifts.id })
        .from(shifts)
        .where(eq(shifts.id, input.assignedShiftId))
        .limit(1);
      if (!shiftRow) throw new BadRequestError('Selected assigned shift does not exist.');
    }

    const split = deriveSplitNames(input);

    const createdId = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(71001)`);
      const maxRes = await tx.execute<{ max_num: number }>(sql`
        SELECT COALESCE(
          MAX(
            CASE
              WHEN employee_code ~ '^EMP-[0-9]+$'
              THEN CAST(SUBSTRING(employee_code FROM '([0-9]+)$') AS INTEGER)
              ELSE 0
            END
          ),
          0
        ) AS max_num
        FROM employees
      `);
      const nextNum = Number(maxRes.rows[0]?.max_num ?? 0) + 1;
      const employeeCode = `EMP-${String(nextNum).padStart(4, '0')}`;

      const [inserted] = await tx
        .insert(employees)
        .values({
          employeeCode,
          userId: input.userId || null,
          fullName: input.fullName.trim(),
          firstName: split.firstName,
          middleName: split.middleName,
          lastName: split.lastName,
          email: input.email.trim().toLowerCase(),
          personalEmail: input.personalEmail?.trim().toLowerCase() || null,
          phone: input.phone.trim(),
          alternatePhone: input.alternatePhone?.trim() || null,
          departmentId: input.departmentId,
          designationId: input.designationId,
          reportingManagerId: input.reportingManagerId || null,
          employmentType: input.employmentType,
          status: input.status,
          joiningDate: input.joiningDate,
          probationStartDate: input.probationStartDate || null,
          probationEndDate: input.probationEndDate || null,
          confirmationDate: input.confirmationDate || null,
          exitDate: input.exitDate || null,
          workLocation: input.workLocation?.trim() || null,
          assignedShiftId: input.assignedShiftId || null,
          dateOfBirth: input.dateOfBirth || null,
          gender: input.gender?.trim() || null,
          bloodGroup: input.bloodGroup?.trim() || null,
          address: input.address?.trim() || null,
          permanentAddress: input.permanentAddress?.trim() || null,
          country: input.country?.trim() || null,
          city: input.city?.trim() || null,
          state: input.state?.trim() || null,
          postalCode: input.postalCode?.trim() || null,
          emergencyContactName: input.emergencyContactName?.trim() || null,
          emergencyContactPhone: input.emergencyContactPhone?.trim() || null,
          emergencyContactRelationship: input.emergencyContactRelationship?.trim() || null,
          profileMediaId: input.profileMediaId || null,
          notes: input.notes?.trim() || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning({ id: employees.id });

      if (!inserted) throw new BadRequestError('Failed to create employee.');
      return inserted.id;
    });

    const emp = await this.findEmployeeById(createdId);
    if (!emp) {
      throw new NotFoundError('Employee creation failed');
    }
    return emp;
  },

  async updateEmployee(
    id: string,
    input: UpdateEmployeeInput,
    actorUserId: string,
  ): Promise<EmployeeItem> {
    const db = getDb();
    const existing = await this.findEmployeeById(id);
    if (!existing) {
      throw new NotFoundError('Employee not found');
    }

    if (input.reportingManagerId === id) {
      throw new BadRequestError('An employee cannot be their own reporting manager.');
    }

    if (input.departmentId) {
      const dept = await this.findDepartmentById(input.departmentId);
      if (!dept) throw new BadRequestError('Selected department does not exist.');
    }
    if (input.designationId) {
      const desig = await this.findDesignationById(input.designationId);
      if (!desig) throw new BadRequestError('Selected designation does not exist.');
    }

    const split =
      input.fullName !== undefined
        ? deriveSplitNames({
          fullName: input.fullName,
          firstName: input.firstName,
          middleName: input.middleName,
          lastName: input.lastName,
        })
        : null;

    await db.transaction(async (tx) => {
      await tx
        .update(employees)
        .set({
          ...(input.fullName !== undefined
            ? {
              fullName: input.fullName.trim(),
              firstName: split?.firstName ?? undefined,
              middleName: split?.middleName ?? undefined,
              lastName: split?.lastName ?? undefined,
            }
            : {}),
          ...(input.firstName !== undefined && input.fullName === undefined
            ? { firstName: input.firstName.trim() || null }
            : {}),
          ...(input.middleName !== undefined && input.fullName === undefined
            ? { middleName: input.middleName.trim() || null }
            : {}),
          ...(input.lastName !== undefined && input.fullName === undefined
            ? { lastName: input.lastName.trim() || null }
            : {}),
          ...(input.email !== undefined ? { email: input.email.trim().toLowerCase() } : {}),
          ...(input.personalEmail !== undefined
            ? { personalEmail: input.personalEmail.trim().toLowerCase() || null }
            : {}),
          ...(input.phone !== undefined ? { phone: input.phone.trim() } : {}),
          ...(input.alternatePhone !== undefined
            ? { alternatePhone: input.alternatePhone.trim() || null }
            : {}),
          ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
          ...(input.designationId !== undefined ? { designationId: input.designationId } : {}),
          ...(input.reportingManagerId !== undefined
            ? { reportingManagerId: input.reportingManagerId || null }
            : {}),
          ...(input.userId !== undefined ? { userId: input.userId || null } : {}),
          ...(input.employmentType !== undefined ? { employmentType: input.employmentType } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.joiningDate !== undefined ? { joiningDate: input.joiningDate } : {}),
          ...(input.probationStartDate !== undefined
            ? { probationStartDate: input.probationStartDate || null }
            : {}),
          ...(input.probationEndDate !== undefined
            ? { probationEndDate: input.probationEndDate || null }
            : {}),
          ...(input.confirmationDate !== undefined
            ? { confirmationDate: input.confirmationDate || null }
            : {}),
          ...(input.exitDate !== undefined ? { exitDate: input.exitDate || null } : {}),
          ...(input.workLocation !== undefined
            ? { workLocation: input.workLocation.trim() || null }
            : {}),
          ...(input.assignedShiftId !== undefined
            ? { assignedShiftId: input.assignedShiftId || null }
            : {}),
          ...(input.dateOfBirth !== undefined ? { dateOfBirth: input.dateOfBirth || null } : {}),
          ...(input.gender !== undefined ? { gender: input.gender?.trim() || null } : {}),
          ...(input.bloodGroup !== undefined
            ? { bloodGroup: input.bloodGroup.trim() || null }
            : {}),
          ...(input.address !== undefined ? { address: input.address.trim() || null } : {}),
          ...(input.permanentAddress !== undefined
            ? { permanentAddress: input.permanentAddress.trim() || null }
            : {}),
          ...(input.country !== undefined ? { country: input.country?.trim() || null } : {}),
          ...(input.city !== undefined ? { city: input.city?.trim() || null } : {}),
          ...(input.state !== undefined ? { state: input.state?.trim() || null } : {}),
          ...(input.postalCode !== undefined
            ? { postalCode: input.postalCode.trim() || null }
            : {}),
          ...(input.emergencyContactName !== undefined
            ? { emergencyContactName: input.emergencyContactName.trim() || null }
            : {}),
          ...(input.emergencyContactPhone !== undefined
            ? { emergencyContactPhone: input.emergencyContactPhone.trim() || null }
            : {}),
          ...(input.emergencyContactRelationship !== undefined
            ? { emergencyContactRelationship: input.emergencyContactRelationship.trim() || null }
            : {}),
          ...(input.profileMediaId !== undefined
            ? { profileMediaId: input.profileMediaId || null }
            : {}),
          ...(input.notes !== undefined ? { notes: input.notes.trim() || null } : {}),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(employees.id, id));

      const linkedUserId = input.userId !== undefined ? input.userId : existing.userId;
      if (
        linkedUserId &&
        input.status &&
        ['inactive', 'suspended', 'resigned', 'terminated', 'retired', 'archived'].includes(
          input.status,
        )
      ) {
        await tx
          .update(users)
          .set({ status: 'inactive', updatedBy: actorUserId, updatedAt: new Date() })
          .where(eq(users.id, linkedUserId));
        await tx
          .update(userSessions)
          .set({ revokedAt: new Date() })
          .where(and(eq(userSessions.userId, linkedUserId), isNull(userSessions.revokedAt)));
      }
    });

    const updated = await this.findEmployeeById(id);
    if (!updated) throw new NotFoundError('Employee not found');
    return updated;
  },

  async updateMyEmployeeProfile(
    employeeId: string,
    input: UpdateMyHrProfileInput,
    actorUserId: string,
  ): Promise<EmployeeItem> {
    const db = getDb();
    if (input.profileMediaId) {
      const [asset] = await db
        .select({
          id: mediaAssets.id,
          ownerUserId: mediaAssets.ownerUserId,
          relatedEntityType: mediaAssets.relatedEntityType,
          relatedEntityId: mediaAssets.relatedEntityId,
        })
        .from(mediaAssets)
        .where(and(eq(mediaAssets.id, input.profileMediaId), isNull(mediaAssets.deletedAt)))
        .limit(1);

      if (!asset) {
        throw new NotFoundError('Referenced profile media asset was not found');
      }
      const isOwned =
        asset.ownerUserId === actorUserId ||
        (asset.relatedEntityType === 'employee' && asset.relatedEntityId === employeeId);
      if (!isOwned) {
        throw new BadRequestError('Profile media asset is not owned by this employee');
      }
    }

    await db
      .update(employees)
      .set({
        ...(input.phone !== undefined ? { phone: input.phone.trim() } : {}),
        ...(input.alternatePhone !== undefined
          ? { alternatePhone: input.alternatePhone ? input.alternatePhone.trim() || null : null }
          : {}),
        ...(input.personalEmail !== undefined
          ? { personalEmail: input.personalEmail ? input.personalEmail.trim().toLowerCase() || null : null }
          : {}),
        ...(input.address !== undefined
          ? { address: input.address ? input.address.trim() || null : null }
          : {}),
        ...(input.permanentAddress !== undefined
          ? { permanentAddress: input.permanentAddress ? input.permanentAddress.trim() || null : null }
          : {}),
        ...(input.city !== undefined
          ? { city: input.city ? input.city.trim() || null : null }
          : {}),
        ...(input.state !== undefined
          ? { state: input.state ? input.state.trim() || null : null }
          : {}),
        ...(input.postalCode !== undefined
          ? { postalCode: input.postalCode ? input.postalCode.trim() || null : null }
          : {}),
        ...(input.country !== undefined
          ? { country: input.country ? input.country.trim() || null : null }
          : {}),
        ...(input.emergencyContactName !== undefined
          ? { emergencyContactName: input.emergencyContactName ? input.emergencyContactName.trim() || null : null }
          : {}),
        ...(input.emergencyContactPhone !== undefined
          ? { emergencyContactPhone: input.emergencyContactPhone ? input.emergencyContactPhone.trim() || null : null }
          : {}),
        ...(input.emergencyContactRelationship !== undefined
          ? {
              emergencyContactRelationship: input.emergencyContactRelationship
                ? input.emergencyContactRelationship.trim() || null
                : null,
            }
          : {}),
        ...(input.bloodGroup !== undefined
          ? { bloodGroup: input.bloodGroup ? input.bloodGroup.trim() || null : null }
          : {}),
        ...(input.profileMediaId !== undefined ? { profileMediaId: input.profileMediaId } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(employees.id, employeeId));

    const updated = await this.findEmployeeById(employeeId);
    if (!updated) throw new NotFoundError('Employee not found');
    return updated;
  },

  async archiveEmployee(id: string, actorUserId: string) {
    const db = getDb();
    const existing = await this.findEmployeeById(id);
    if (!existing) throw new NotFoundError('Employee not found');

    const now = new Date();
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(employees)
        .set({
          status: 'archived',
          exitDate: existing.exitDate ?? todayIso(),
          deletedAt: now,
          updatedBy: actorUserId,
          updatedAt: now,
        })
        .where(eq(employees.id, id))
        .returning();

      if (existing.userId) {
        await tx
          .update(users)
          .set({ status: 'inactive', updatedBy: actorUserId, updatedAt: now })
          .where(eq(users.id, existing.userId));
        await tx
          .update(userSessions)
          .set({ revokedAt: now })
          .where(and(eq(userSessions.userId, existing.userId), isNull(userSessions.revokedAt)));
      }
      return row;
    });
    return updated;
  },

  async getHrDashboardSummary(
    query: HrDashboardQuery,
    scope: HrAccessScope,
  ): Promise<HrDashboardSummary> {
    const db = getDb();
    const today = todayIso();

    let fromDate = today;
    let toDate = today;
    if (query.preset === 'week') {
      fromDate = addDaysIso(today, -6);
    } else if (query.preset === 'month') {
      fromDate = `${today.slice(0, 7)}-01`;
    } else if (query.preset === 'custom') {
      fromDate = query.fromDate || `${today.slice(0, 7)}-01`;
      toDate = query.toDate || today;
    }

    const scopedIds = getScopedEmployeeIds(scope);
    const empConds = [isNull(employees.deletedAt)];
    if (query.departmentId) empConds.push(eq(employees.departmentId, query.departmentId));
    if (query.status !== 'all') empConds.push(eq(employees.status, query.status));
    if (scopedIds) {
      if (scopedIds.length === 0) {
        return {
          range: { preset: query.preset, fromDate, toDate },
          employeeOverview: {
            totalEmployees: 0,
            activeEmployees: 0,
            inactiveEmployees: 0,
            probationEmployees: 0,
            newJoinings: 0,
            resignedEmployees: 0,
            departmentCounts: [],
          },
          attendanceOverview: {
            presentToday: 0,
            absentToday: 0,
            lateArrivals: 0,
            halfDay: 0,
            onLeave: 0,
            attendancePercentage: 0,
          },
          activities: {
            pendingLeaveApprovals: 0,
            pendingAttendanceCorrections: 0,
            upcomingBirthdays: [],
            workAnniversaries: [],
            expiringDocuments: [],
            expiringCertifications: [],
            upcomingInterviews: [],
            pendingOnboardingTasks: 0,
          },
        };
      }
      empConds.push(inArray(employees.id, scopedIds));
    }

    const empRows = await db
      .select({
        id: employees.id,
        fullName: employees.fullName,
        status: employees.status,
        employmentType: employees.employmentType,
        joiningDate: employees.joiningDate,
        exitDate: employees.exitDate,
        dateOfBirth: employees.dateOfBirth,
        departmentId: employees.departmentId,
        departmentName: departments.name,
      })
      .from(employees)
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .where(and(...empConds));

    const visibleEmployeeIds = empRows.map((e) => e.id);
    const deptCountsMap = new Map<string, { departmentId: string; departmentName: string; count: number }>();

    let activeEmployees = 0;
    let inactiveEmployees = 0;
    let probationEmployees = 0;
    let newJoinings = 0;
    let resignedEmployees = 0;

    const upcomingBirthdays: HrDashboardSummary['activities']['upcomingBirthdays'] = [];
    const workAnniversaries: HrDashboardSummary['activities']['workAnniversaries'] = [];

    for (const emp of empRows) {
      const existingDept = deptCountsMap.get(emp.departmentId);
      if (existingDept) {
        existingDept.count += 1;
      } else {
        deptCountsMap.set(emp.departmentId, {
          departmentId: emp.departmentId,
          departmentName: emp.departmentName,
          count: 1,
        });
      }

      if (emp.status === 'active') activeEmployees += 1;
      if (['inactive', 'resigned', 'terminated', 'retired', 'suspended'].includes(emp.status)) {
        inactiveEmployees += 1;
      }
      if (emp.status === 'probation' || emp.employmentType === 'probation') {
        probationEmployees += 1;
      }
      if (emp.joiningDate >= fromDate && emp.joiningDate <= toDate) {
        newJoinings += 1;
      }
      if (
        (emp.status === 'resigned' || (emp.exitDate && emp.exitDate >= fromDate && emp.exitDate <= toDate))
      ) {
        resignedEmployees += 1;
      }

      if (emp.dateOfBirth) {
        const dist = getMonthDayDistance(emp.dateOfBirth, today);
        if (dist >= 0 && dist <= 30) {
          upcomingBirthdays.push({ employeeId: emp.id, fullName: emp.fullName, date: emp.dateOfBirth });
        }
      }

      if (emp.joiningDate && emp.joiningDate < today) {
        const dist = getMonthDayDistance(emp.joiningDate, today);
        const years = Number(today.slice(0, 4)) - Number(emp.joiningDate.slice(0, 4));
        if (dist >= 0 && dist <= 30 && years >= 1) {
          workAnniversaries.push({
            employeeId: emp.id,
            fullName: emp.fullName,
            date: emp.joiningDate,
            years,
          });
        }
      }
    }

    let presentToday = 0;
    let absentToday = 0;
    let lateArrivals = 0;
    let halfDay = 0;
    let onLeave = 0;

    let pendingLeaveApprovals = 0;
    let pendingAttendanceCorrections = 0;
    let expiringDocuments: HrDashboardSummary['activities']['expiringDocuments'] = [];
    let expiringCertifications: HrDashboardSummary['activities']['expiringCertifications'] = [];
    let upcomingInterviews: HrDashboardSummary['activities']['upcomingInterviews'] = [];
    let pendingOnboardingTasks = 0;

    if (visibleEmployeeIds.length > 0) {
      const expiryHorizon = addDaysIso(today, 45);

      const [
        attRows,
        pendingLeaveRow,
        pendingCorrRow,
        docExpiryRows,
        certExpiryRows,
        interviewRows,
        onboardingRow,
      ] = await Promise.all([
        db
          .select({
            status: attendanceRecords.status,
            lateMinutes: attendanceRecords.lateMinutes,
          })
          .from(attendanceRecords)
          .where(
            and(
              inArray(attendanceRecords.employeeId, visibleEmployeeIds),
              eq(attendanceRecords.attendanceDate, today),
            ),
          ),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(leaveRequests)
          .where(
            and(
              inArray(leaveRequests.employeeId, visibleEmployeeIds),
              eq(leaveRequests.status, 'pending'),
            ),
          ),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(attendanceCorrectionRequests)
          .where(
            and(
              inArray(attendanceCorrectionRequests.employeeId, visibleEmployeeIds),
              eq(attendanceCorrectionRequests.status, 'pending'),
            ),
          ),
        db
          .select({
            documentId: employeeDocuments.id,
            employeeId: employeeDocuments.employeeId,
            employeeName: employees.fullName,
            title: employeeDocuments.title,
            expiryDate: employeeDocuments.expiryDate,
          })
          .from(employeeDocuments)
          .innerJoin(employees, eq(employeeDocuments.employeeId, employees.id))
          .where(
            and(
              isNull(employeeDocuments.deletedAt),
              inArray(employeeDocuments.employeeId, visibleEmployeeIds),
              gte(employeeDocuments.expiryDate, today),
              lte(employeeDocuments.expiryDate, expiryHorizon),
            ),
          )
          .orderBy(asc(employeeDocuments.expiryDate))
          .limit(10),
        db
          .select({
            enrollmentId: trainingEnrollments.id,
            employeeId: trainingEnrollments.employeeId,
            employeeName: employees.fullName,
            programTitle: trainingPrograms.title,
            expiryDate: trainingEnrollments.certificateExpiryDate,
          })
          .from(trainingEnrollments)
          .innerJoin(employees, eq(trainingEnrollments.employeeId, employees.id))
          .innerJoin(trainingPrograms, eq(trainingEnrollments.programId, trainingPrograms.id))
          .where(
            and(
              inArray(trainingEnrollments.employeeId, visibleEmployeeIds),
              gte(trainingEnrollments.certificateExpiryDate, today),
              lte(trainingEnrollments.certificateExpiryDate, expiryHorizon),
            ),
          )
          .orderBy(asc(trainingEnrollments.certificateExpiryDate))
          .limit(10),
        scope.isFullHrAdmin || scope.isManager
          ? db
            .select({
              interviewId: candidateInterviews.id,
              candidateName: recruitmentCandidates.candidateName,
              jobTitle: recruitmentJobs.title,
              scheduledAt: candidateInterviews.scheduledAt,
            })
            .from(candidateInterviews)
            .innerJoin(
              recruitmentCandidates,
              eq(candidateInterviews.candidateId, recruitmentCandidates.id),
            )
            .innerJoin(recruitmentJobs, eq(recruitmentCandidates.jobId, recruitmentJobs.id))
            .where(
              and(
                eq(candidateInterviews.status, 'scheduled'),
                gte(candidateInterviews.scheduledAt, new Date()),
              ),
            )
            .orderBy(asc(candidateInterviews.scheduledAt))
            .limit(10)
          : Promise.resolve([]),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(onboardingChecklistItems)
          .where(eq(onboardingChecklistItems.isCompleted, false)),
      ]);

      for (const att of attRows) {
        if (att.status === 'present' || att.status === 'wfh') presentToday += 1;
        if (att.status === 'late') {
          presentToday += 1;
          lateArrivals += 1;
        } else if (att.lateMinutes > 0) {
          lateArrivals += 1;
        }
        if (att.status === 'half_day') {
          halfDay += 1;
          presentToday += 1;
        }
        if (att.status === 'on_leave') onLeave += 1;
        if (att.status === 'absent') absentToday += 1;
      }

      const unmarkedActive = Math.max(
        0,
        activeEmployees - (presentToday + onLeave + absentToday),
      );
      absentToday += unmarkedActive;

      pendingLeaveApprovals = pendingLeaveRow[0]?.count ?? 0;
      pendingAttendanceCorrections = pendingCorrRow[0]?.count ?? 0;
      expiringDocuments = docExpiryRows
        .filter((d): d is typeof d & { expiryDate: string } => Boolean(d.expiryDate))
        .map((d) => ({ ...d, expiryDate: d.expiryDate }));
      expiringCertifications = certExpiryRows
        .filter((c): c is typeof c & { expiryDate: string } => Boolean(c.expiryDate))
        .map((c) => ({ ...c, expiryDate: c.expiryDate }));
      upcomingInterviews = interviewRows.map((i) => ({
        interviewId: i.interviewId,
        candidateName: i.candidateName,
        jobTitle: i.jobTitle,
        scheduledAt: i.scheduledAt.toISOString(),
      }));
      pendingOnboardingTasks = scope.isFullHrAdmin ? onboardingRow[0]?.count ?? 0 : 0;
    }

    const totalExpected = Math.max(1, activeEmployees);
    const attendancePercentage =
      activeEmployees > 0 ? Math.min(100, Math.round((presentToday / totalExpected) * 1000) / 10) : 0;

    return {
      range: { preset: query.preset, fromDate, toDate },
      employeeOverview: {
        totalEmployees: empRows.length,
        activeEmployees,
        inactiveEmployees,
        probationEmployees,
        newJoinings,
        resignedEmployees,
        departmentCounts: Array.from(deptCountsMap.values()).sort((a, b) => b.count - a.count),
      },
      attendanceOverview: {
        presentToday,
        absentToday,
        lateArrivals,
        halfDay,
        onLeave,
        attendancePercentage,
      },
      activities: {
        pendingLeaveApprovals,
        pendingAttendanceCorrections,
        upcomingBirthdays: upcomingBirthdays.slice(0, 8),
        workAnniversaries: workAnniversaries.slice(0, 8),
        expiringDocuments,
        expiringCertifications,
        upcomingInterviews,
        pendingOnboardingTasks,
      },
    };
  },

  async getEmployeeProfileBundle(
    employeeId: string,
    scope: HrAccessScope,
  ): Promise<EmployeeProfileBundle> {
    const employee = await this.findEmployeeById(employeeId);
    if (!employee) {
      throw new NotFoundError('Employee not found');
    }

    const db = getDb();
    const currentYear = new Date().getUTCFullYear();
    const canSeeSalaryAndPayslips =
      scope.isPayrollAdmin || scope.isFullHrAdmin || scope.ownEmployeeId === employeeId;
    const canSeeAudit = scope.isFullHrAdmin || scope.permissions.has('audit_logs.read');

    const [
      attRows,
      leaveBalRows,
      leaveReqRows,
      salaryRow,
      payslipRows,
      docs,
      reviews,
      goals,
      skillRows,
      trainingRows,
      assetRows,
      taskRows,
      auditRows,
    ] = await Promise.all([
      db
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.employeeId, employeeId))
        .orderBy(desc(attendanceRecords.attendanceDate))
        .limit(30),
      db
        .select({
          leaveTypeId: leaveBalances.leaveTypeId,
          leaveTypeName: leaveTypes.name,
          year: leaveBalances.year,
          allocatedDays: leaveBalances.allocatedDays,
          usedDays: leaveBalances.usedDays,
        })
        .from(leaveBalances)
        .innerJoin(leaveTypes, eq(leaveBalances.leaveTypeId, leaveTypes.id))
        .where(
          and(eq(leaveBalances.employeeId, employeeId), eq(leaveBalances.year, currentYear)),
        ),
      db
        .select({
          id: leaveRequests.id,
          leaveTypeName: leaveTypes.name,
          startDate: leaveRequests.startDate,
          endDate: leaveRequests.endDate,
          totalDays: leaveRequests.totalDays,
          status: leaveRequests.status,
        })
        .from(leaveRequests)
        .innerJoin(leaveTypes, eq(leaveRequests.leaveTypeId, leaveTypes.id))
        .where(eq(leaveRequests.employeeId, employeeId))
        .orderBy(desc(leaveRequests.createdAt))
        .limit(20),
      canSeeSalaryAndPayslips
        ? db
          .select()
          .from(salaryStructures)
          .where(eq(salaryStructures.employeeId, employeeId))
          .limit(1)
        : Promise.resolve([]),
      canSeeSalaryAndPayslips
        ? db
          .select({
            id: payrollItems.id,
            payslipNumber: payrollItems.payslipNumber,
            payrollMonth: payrollRuns.payrollMonth,
            grossPay: payrollItems.grossPay,
            netPay: payrollItems.netPay,
            runStatus: payrollRuns.status,
          })
          .from(payrollItems)
          .innerJoin(payrollRuns, eq(payrollItems.payrollRunId, payrollRuns.id))
          .where(
            scope.isPayrollAdmin
              ? eq(payrollItems.employeeId, employeeId)
              : and(
                eq(payrollItems.employeeId, employeeId),
                ne(payrollRuns.status, 'draft'),
              ),
          )
          .orderBy(desc(payrollRuns.payrollMonth))
          .limit(12)
        : Promise.resolve([]),
      this.listDocuments(
        { employeeId, verificationStatus: 'all', documentType: 'all' },
        scope,
      ),
      this.listPerformanceReviews(employeeId, scope),
      this.listPerformanceGoals(employeeId, scope),
      db
        .select({
          id: employeeSkills.id,
          skillName: skills.name,
          category: skills.category,
          level: employeeSkills.level,
          assessedDate: employeeSkills.assessedDate,
        })
        .from(employeeSkills)
        .innerJoin(skills, eq(employeeSkills.skillId, skills.id))
        .where(eq(employeeSkills.employeeId, employeeId)),
      db
        .select({
          id: trainingEnrollments.id,
          programTitle: trainingPrograms.title,
          scheduledDate: trainingPrograms.scheduledDate,
          attendanceStatus: trainingEnrollments.attendanceStatus,
          assessmentResult: trainingEnrollments.assessmentResult,
          certificateExpiryDate: trainingEnrollments.certificateExpiryDate,
        })
        .from(trainingEnrollments)
        .innerJoin(trainingPrograms, eq(trainingEnrollments.programId, trainingPrograms.id))
        .where(eq(trainingEnrollments.employeeId, employeeId))
        .orderBy(desc(trainingPrograms.scheduledDate)),
      db
        .select({
          id: employeeAssetAllocations.id,
          allocationNumber: employeeAssetAllocations.allocationNumber,
          itemName: items.name,
          category: employeeAssetAllocations.category,
          serialNumber: employeeAssetAllocations.serialNumber,
          quantity: employeeAssetAllocations.quantity,
          allocatedDate: employeeAssetAllocations.allocatedDate,
          status: employeeAssetAllocations.status,
          acknowledgedByEmployee: employeeAssetAllocations.acknowledgedByEmployee,
        })
        .from(employeeAssetAllocations)
        .innerJoin(items, eq(employeeAssetAllocations.itemId, items.id))
        .where(eq(employeeAssetAllocations.employeeId, employeeId))
        .orderBy(desc(employeeAssetAllocations.allocatedDate)),
      db
        .select({
          id: tasks.id,
          taskNumber: tasks.taskNumber,
          title: tasks.title,
          status: tasks.status,
          dueDate: tasks.dueDate,
        })
        .from(taskAssignments)
        .innerJoin(tasks, eq(taskAssignments.taskId, tasks.id))
        .where(and(eq(taskAssignments.employeeId, employeeId), isNull(tasks.deletedAt)))
        .orderBy(desc(tasks.dueDate))
        .limit(25),
      canSeeAudit
        ? db
          .select({
            id: auditLogs.id,
            action: auditLogs.action,
            actorName: users.fullName,
            createdAt: auditLogs.createdAt,
          })
          .from(auditLogs)
          .leftJoin(users, eq(auditLogs.actorUserId, users.id))
          .where(eq(auditLogs.entityId, employeeId))
          .orderBy(desc(auditLogs.createdAt))
          .limit(30)
        : Promise.resolve([]),
    ]);

    const attendanceSummary = attRows.reduce(
      (acc, r) => {
        if (r.status === 'present' || r.status === 'wfh') acc.presentDays += 1;
        if (r.status === 'late') {
          acc.presentDays += 1;
          acc.lateDays += 1;
        }
        if (r.status === 'half_day') acc.halfDays += 1;
        if (r.status === 'absent') acc.absentDays += 1;
        acc.overtimeMinutes += r.overtimeMinutes ?? 0;
        return acc;
      },
      { presentDays: 0, lateDays: 0, halfDays: 0, absentDays: 0, overtimeMinutes: 0 },
    );

    const s = salaryRow[0];
    const salaryStructure = s
      ? {
        basicPay: s.basicPay,
        hra: s.hra,
        allowances: s.allowances,
        netMonthlyEstimate: Math.max(
          0,
          Math.round(
            (Number(s.basicPay) +
              Number(s.hra) +
              Number(s.allowances) -
              Number(s.pfDeduction) -
              Number(s.esiDeduction) -
              Number(s.professionalTax)) *
            100,
          ) / 100,
        ),
        effectiveFrom: s.effectiveFrom,
      }
      : null;

    return {
      employee,
      attendanceSummary,
      recentAttendance: attRows.map((a) => ({
        id: a.id,
        attendanceDate: a.attendanceDate,
        status: a.status,
        checkInAt: a.checkInAt ? a.checkInAt.toISOString() : null,
        checkOutAt: a.checkOutAt ? a.checkOutAt.toISOString() : null,
        workMinutes: a.workMinutes,
        isFieldVisit: a.isFieldVisit,
      })),
      leaveBalances: leaveBalRows.map((b) => ({
        leaveTypeId: b.leaveTypeId,
        leaveTypeName: b.leaveTypeName,
        year: b.year,
        allocatedDays: b.allocatedDays,
        usedDays: b.usedDays,
        remainingDays: Math.max(0, Number(b.allocatedDays) - Number(b.usedDays)),
      })),
      leaveRequests: leaveReqRows,
      salaryStructure,
      payslips: payslipRows,
      documents: docs,
      performanceReviews: reviews,
      performanceGoals: goals,
      skills: skillRows,
      trainingEnrollments: trainingRows,
      assetAllocations: assetRows,
      tasks: taskRows,
      auditHistory: auditRows.map((a) => ({
        id: a.id,
        action: a.action,
        actorName: a.actorName ?? null,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  },

  async listDocuments(
    query: ListEmployeeDocumentsQuery,
    scope?: HrAccessScope,
  ): Promise<EmployeeDocumentItem[]> {
    const scopedIds = scope ? getScopedEmployeeIds(scope) : null;
    if (scopedIds && scopedIds.length === 0) {
      return [];
    }

    const db = getDb();
    const verifier = alias(users, 'doc_verifier');
    const conds = [isNull(employeeDocuments.deletedAt)];
    if (query.employeeId) conds.push(eq(employeeDocuments.employeeId, query.employeeId));
    if (query.verificationStatus !== 'all') {
      conds.push(eq(employeeDocuments.verificationStatus, query.verificationStatus));
    }
    if (query.documentType !== 'all') {
      conds.push(eq(employeeDocuments.documentType, query.documentType));
    }
    if (scopedIds) {
      conds.push(inArray(employeeDocuments.employeeId, scopedIds));
    }

    const rows = await db
      .select({
        doc: employeeDocuments,
        employeeName: employees.fullName,
        employeeCode: employees.employeeCode,
        verifiedByName: verifier.fullName,
      })
      .from(employeeDocuments)
      .innerJoin(employees, eq(employeeDocuments.employeeId, employees.id))
      .leftJoin(verifier, eq(employeeDocuments.verifiedByUserId, verifier.id))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(employeeDocuments.createdAt));

    return rows.map((r) => ({
      id: r.doc.id,
      employeeId: r.doc.employeeId,
      employeeName: r.employeeName,
      employeeCode: r.employeeCode,
      documentType: r.doc.documentType,
      title: r.doc.title,
      documentNumber: maskDocumentNumber(r.doc.documentNumber, false),
      issuedDate: r.doc.issuedDate,
      expiryDate: r.doc.expiryDate,
      mediaAssetId: r.doc.mediaAssetId,
      mediaUrl: null,
      verificationStatus: r.doc.verificationStatus,
      verifiedByUserId: r.doc.verifiedByUserId ?? null,
      verifiedByName: r.verifiedByName ?? null,
      verifiedAt: r.doc.verifiedAt ? r.doc.verifiedAt.toISOString() : null,
      rejectionReason: r.doc.rejectionReason ?? null,
      notes: r.doc.notes,
      createdAt: r.doc.createdAt.toISOString(),
    }));
  },

  async findDocumentById(id: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(employeeDocuments)
      .where(and(eq(employeeDocuments.id, id), isNull(employeeDocuments.deletedAt)))
      .limit(1);
    return row ?? null;
  },

  async createDocument(
    input: CreateEmployeeDocumentInput,
    actorUserId: string,
  ): Promise<EmployeeDocumentItem> {
    const db = getDb();
    const emp = await this.findEmployeeById(input.employeeId);
    if (!emp) throw new BadRequestError('Employee not found.');

    const [created] = await db
      .insert(employeeDocuments)
      .values({
        employeeId: input.employeeId,
        documentType: input.documentType,
        title: input.title.trim(),
        documentNumber: input.documentNumber?.trim() || null,
        issuedDate: input.issuedDate || null,
        expiryDate: input.expiryDate || null,
        mediaAssetId: input.mediaAssetId || null,
        verificationStatus: input.verificationStatus,
        verifiedByUserId: input.verificationStatus === 'verified' ? actorUserId : null,
        verifiedAt: input.verificationStatus === 'verified' ? new Date() : null,
        rejectionReason: input.rejectionReason?.trim() || null,
        notes: input.notes?.trim() || null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    if (!created) throw new BadRequestError('Failed to create employee document.');

    return {
      id: created.id,
      employeeId: created.employeeId,
      employeeName: emp.fullName,
      employeeCode: emp.employeeCode,
      documentType: created.documentType,
      title: created.title,
      documentNumber: maskDocumentNumber(created.documentNumber, false),
      issuedDate: created.issuedDate,
      expiryDate: created.expiryDate,
      mediaAssetId: created.mediaAssetId,
      mediaUrl: null,
      verificationStatus: created.verificationStatus,
      verifiedByUserId: created.verifiedByUserId ?? null,
      verifiedByName: null,
      verifiedAt: created.verifiedAt ? created.verifiedAt.toISOString() : null,
      rejectionReason: created.rejectionReason ?? null,
      notes: created.notes,
      createdAt: created.createdAt.toISOString(),
    };
  },

  async updateDocument(
    id: string,
    input: UpdateEmployeeDocumentInput,
    actorUserId: string,
  ): Promise<EmployeeDocumentItem> {
    const db = getDb();
    const existing = await this.findDocumentById(id);
    if (!existing) throw new NotFoundError('Employee document not found.');

    const nextStatus = input.verificationStatus ?? existing.verificationStatus;
    const isDecisionChange = input.verificationStatus && input.verificationStatus !== 'pending';

    await db
      .update(employeeDocuments)
      .set({
        ...(input.documentType !== undefined ? { documentType: input.documentType } : {}),
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.documentNumber !== undefined
          ? { documentNumber: input.documentNumber.trim() || null }
          : {}),
        ...(input.issuedDate !== undefined ? { issuedDate: input.issuedDate || null } : {}),
        ...(input.expiryDate !== undefined ? { expiryDate: input.expiryDate || null } : {}),
        ...(input.mediaAssetId !== undefined ? { mediaAssetId: input.mediaAssetId || null } : {}),
        ...(input.verificationStatus !== undefined ? { verificationStatus: nextStatus } : {}),
        ...(isDecisionChange ? { verifiedByUserId: actorUserId, verifiedAt: new Date() } : {}),
        ...(input.rejectionReason !== undefined
          ? { rejectionReason: input.rejectionReason.trim() || null }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes.trim() || null } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(employeeDocuments.id, id));

    const docs = await this.listDocuments({
      employeeId: existing.employeeId,
      verificationStatus: 'all',
      documentType: 'all',
    });
    const found = docs.find((d) => d.id === id);
    if (!found) throw new NotFoundError('Employee document not found.');
    return found;
  },

  async computeVerifiedEmployeeMetrics(employee: EmployeeItem): Promise<VerifiedEmployeeMetrics> {
    const db = getDb();
    const [
      tasksAssignedRow,
      tasksCompletedRow,
      amcCompletedRow,
      leadsAssignedRow,
      followUpsRow,
      serviceReportRow,
      estimatesRow,
      contractsRow,
    ] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(taskAssignments)
        .where(eq(taskAssignments.employeeId, employee.id)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(taskAssignments)
        .innerJoin(tasks, eq(taskAssignments.taskId, tasks.id))
        .where(
          and(
            eq(taskAssignments.employeeId, employee.id),
            inArray(tasks.status, ['completed', 'verified']),
          ),
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(amcVisits)
        .where(
          and(eq(amcVisits.assignedEmployeeId, employee.id), eq(amcVisits.status, 'completed')),
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(leads)
        .where(and(eq(leads.assignedEmployeeId, employee.id), isNull(leads.deletedAt))),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(leadFollowUps)
        .where(
          and(
            eq(leadFollowUps.assignedEmployeeId, employee.id),
            eq(leadFollowUps.status, 'completed'),
          ),
        ),
      employee.userId
        ? db
          .select({ count: sql<number>`count(*)::int` })
          .from(commercialDocuments)
          .where(
            and(
              eq(commercialDocuments.createdBy, employee.userId),
              eq(commercialDocuments.documentType, 'service_report'),
              isNull(commercialDocuments.deletedAt),
            ),
          )
        : Promise.resolve([{ count: 0 }]),
      employee.userId
        ? db
          .select({ count: sql<number>`count(*)::int` })
          .from(commercialDocuments)
          .where(
            and(
              eq(commercialDocuments.createdBy, employee.userId),
              eq(commercialDocuments.documentType, 'estimate'),
              isNull(commercialDocuments.deletedAt),
            ),
          )
        : Promise.resolve([{ count: 0 }]),
      employee.userId
        ? db
          .select({ count: sql<number>`count(*)::int` })
          .from(commercialDocuments)
          .where(
            and(
              eq(commercialDocuments.createdBy, employee.userId),
              eq(commercialDocuments.documentType, 'contract'),
              inArray(commercialDocuments.status, ['approved', 'issued', 'paid', 'partially_paid']),
              isNull(commercialDocuments.deletedAt),
            ),
          )
        : Promise.resolve([{ count: 0 }]),
    ]);

    const deptLower = `${employee.departmentName} ${employee.designationName}`.toLowerCase();
    const roleFocus: VerifiedEmployeeMetrics['roleFocus'] = deptLower.includes('sales')
      ? 'sales'
      : deptLower.includes('service') ||
        deptLower.includes('tech') ||
        deptLower.includes('install')
        ? 'technical'
        : 'general';

    return {
      roleFocus,
      tasksCompleted: tasksCompletedRow[0]?.count ?? 0,
      tasksAssigned: tasksAssignedRow[0]?.count ?? 0,
      amcVisitsCompleted: amcCompletedRow[0]?.count ?? 0,
      serviceReportsLogged: serviceReportRow[0]?.count ?? 0,
      leadsCreated: leadsAssignedRow[0]?.count ?? 0,
      followUpsLogged: followUpsRow[0]?.count ?? 0,
      estimatesGenerated: estimatesRow[0]?.count ?? 0,
      contractsConfirmed: contractsRow[0]?.count ?? 0,
    };
  },

  async listPerformanceReviews(
    employeeId?: string,
    scope?: HrAccessScope,
  ): Promise<PerformanceReviewItem[]> {
    const scopedIds = scope ? getScopedEmployeeIds(scope) : null;
    if (scopedIds && scopedIds.length === 0) return [];

    const db = getDb();
    const reviewerEmp = alias(employees, 'reviewer_emp');
    const conds = [];
    if (employeeId) conds.push(eq(performanceReviews.employeeId, employeeId));
    if (scopedIds) conds.push(inArray(performanceReviews.employeeId, scopedIds));

    const rows = await db
      .select({
        rev: performanceReviews,
        empName: employees.fullName,
        empCode: employees.employeeCode,
        reviewerName: reviewerEmp.fullName,
      })
      .from(performanceReviews)
      .innerJoin(employees, eq(performanceReviews.employeeId, employees.id))
      .leftJoin(reviewerEmp, eq(performanceReviews.reviewerEmployeeId, reviewerEmp.id))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(performanceReviews.reviewDate));

    return rows.map((r) => ({
      id: r.rev.id,
      employeeId: r.rev.employeeId,
      employeeName: r.empName,
      employeeCode: r.empCode,
      reviewerEmployeeId: r.rev.reviewerEmployeeId,
      reviewerName: r.reviewerName ?? null,
      reviewPeriod: r.rev.reviewPeriod,
      reviewDate: r.rev.reviewDate,
      rating: r.rev.rating,
      goalsSummary: r.rev.goalsSummary,
      strengths: r.rev.strengths,
      areasForImprovement: r.rev.areasForImprovement,
      employeeFeedback: r.rev.employeeFeedback ?? null,
      appreciationNote: r.rev.appreciationNote ?? null,
      warningIssued: r.rev.warningIssued,
      promotionRecommended: r.rev.promotionRecommended,
      verifiedMetrics: (r.rev.verifiedMetrics as VerifiedEmployeeMetrics | null) ?? null,
      status: r.rev.status,
      createdAt: r.rev.createdAt.toISOString(),
    }));
  },

  async createPerformanceReview(
    input: CreatePerformanceReviewInput,
    actorUserId: string,
  ): Promise<PerformanceReviewItem> {
    const emp = await this.findEmployeeById(input.employeeId);
    if (!emp) throw new BadRequestError('Employee not found.');

    const verifiedMetrics = await this.computeVerifiedEmployeeMetrics(emp);
    const db = getDb();
    const [created] = await db
      .insert(performanceReviews)
      .values({
        employeeId: input.employeeId,
        reviewerEmployeeId: input.reviewerEmployeeId || null,
        reviewPeriod: input.reviewPeriod.trim(),
        reviewDate: input.reviewDate,
        rating: input.rating,
        goalsSummary: input.goalsSummary.trim(),
        strengths: input.strengths?.trim() || null,
        areasForImprovement: input.areasForImprovement?.trim() || null,
        employeeFeedback: input.employeeFeedback?.trim() || null,
        appreciationNote: input.appreciationNote?.trim() || null,
        warningIssued: input.warningIssued,
        promotionRecommended: input.promotionRecommended,
        verifiedMetrics,
        status: input.status,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    if (!created) throw new BadRequestError('Failed to create performance review.');

    const list = await this.listPerformanceReviews(input.employeeId);
    return list.find((r) => r.id === created.id)!;
  },

  async updatePerformanceReview(
    id: string,
    input: UpdatePerformanceReviewInput,
    actorUserId: string,
  ): Promise<PerformanceReviewItem> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(performanceReviews)
      .where(eq(performanceReviews.id, id))
      .limit(1);
    if (!existing) throw new NotFoundError('Performance review not found.');

    await db
      .update(performanceReviews)
      .set({
        ...(input.reviewerEmployeeId !== undefined
          ? { reviewerEmployeeId: input.reviewerEmployeeId || null }
          : {}),
        ...(input.reviewPeriod !== undefined ? { reviewPeriod: input.reviewPeriod.trim() } : {}),
        ...(input.reviewDate !== undefined ? { reviewDate: input.reviewDate } : {}),
        ...(input.rating !== undefined ? { rating: input.rating } : {}),
        ...(input.goalsSummary !== undefined ? { goalsSummary: input.goalsSummary.trim() } : {}),
        ...(input.strengths !== undefined ? { strengths: input.strengths.trim() || null } : {}),
        ...(input.areasForImprovement !== undefined
          ? { areasForImprovement: input.areasForImprovement.trim() || null }
          : {}),
        ...(input.employeeFeedback !== undefined
          ? { employeeFeedback: input.employeeFeedback.trim() || null }
          : {}),
        ...(input.appreciationNote !== undefined
          ? { appreciationNote: input.appreciationNote.trim() || null }
          : {}),
        ...(input.warningIssued !== undefined ? { warningIssued: input.warningIssued } : {}),
        ...(input.promotionRecommended !== undefined
          ? { promotionRecommended: input.promotionRecommended }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(performanceReviews.id, id));

    const list = await this.listPerformanceReviews(existing.employeeId);
    const found = list.find((r) => r.id === id);
    if (!found) throw new NotFoundError('Performance review not found.');
    return found;
  },

  async listPerformanceGoals(
    employeeId?: string,
    scope?: HrAccessScope,
  ): Promise<PerformanceGoalItem[]> {
    const scopedIds = scope ? getScopedEmployeeIds(scope) : null;
    if (scopedIds && scopedIds.length === 0) return [];

    const db = getDb();
    const conds = [];
    if (employeeId) conds.push(eq(performanceGoals.employeeId, employeeId));
    if (scopedIds) conds.push(inArray(performanceGoals.employeeId, scopedIds));

    const rows = await db
      .select({
        goal: performanceGoals,
        employeeName: employees.fullName,
        employeeCode: employees.employeeCode,
      })
      .from(performanceGoals)
      .innerJoin(employees, eq(performanceGoals.employeeId, employees.id))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(performanceGoals.createdAt));

    return rows.map((r) => ({
      id: r.goal.id,
      employeeId: r.goal.employeeId,
      employeeName: r.employeeName,
      employeeCode: r.employeeCode,
      reviewPeriod: r.goal.reviewPeriod,
      title: r.goal.title,
      targetValue: r.goal.targetValue,
      achievedValue: r.goal.achievedValue,
      unit: r.goal.unit,
      status: r.goal.status,
      dueDate: r.goal.dueDate,
    }));
  },

  async createPerformanceGoal(
    input: CreatePerformanceGoalInput,
    actorUserId: string,
  ): Promise<PerformanceGoalItem> {
    const emp = await this.findEmployeeById(input.employeeId);
    if (!emp) throw new BadRequestError('Employee not found.');

    const db = getDb();
    const [created] = await db
      .insert(performanceGoals)
      .values({
        employeeId: input.employeeId,
        reviewPeriod: input.reviewPeriod.trim(),
        title: input.title.trim(),
        targetValue: String(input.targetValue),
        achievedValue: String(input.achievedValue),
        unit: input.unit.trim(),
        status: input.status,
        dueDate: input.dueDate || null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    if (!created) throw new BadRequestError('Failed to create employee document.');

    return {
      id: created.id,
      employeeId: created.employeeId,
      employeeName: emp.fullName,
      employeeCode: emp.employeeCode,
      reviewPeriod: created.reviewPeriod,
      title: created.title,
      targetValue: created.targetValue,
      achievedValue: created.achievedValue,
      unit: created.unit,
      status: created.status,
      dueDate: created.dueDate,
    };
  },

  async updatePerformanceGoal(
    id: string,
    input: UpdatePerformanceGoalInput,
    actorUserId: string,
  ): Promise<PerformanceGoalItem> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(performanceGoals)
      .where(eq(performanceGoals.id, id))
      .limit(1);
    if (!existing) throw new NotFoundError('Performance goal not found.');

    await db
      .update(performanceGoals)
      .set({
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.reviewPeriod !== undefined ? { reviewPeriod: input.reviewPeriod.trim() } : {}),
        ...(input.targetValue !== undefined ? { targetValue: String(input.targetValue) } : {}),
        ...(input.achievedValue !== undefined
          ? { achievedValue: String(input.achievedValue) }
          : {}),
        ...(input.unit !== undefined ? { unit: input.unit.trim() } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate || null } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(performanceGoals.id, id));

    const list = await this.listPerformanceGoals(existing.employeeId);
    const found = list.find((g) => g.id === id);
    if (!found) throw new NotFoundError('Performance goal not found.');
    return found;
  },
};
