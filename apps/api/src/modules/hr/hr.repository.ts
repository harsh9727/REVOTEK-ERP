import { and, asc, desc, eq, ilike, isNull, or, sql, type SQL } from 'drizzle-orm';
import type {
  CreateDepartmentInput,
  CreateDesignationInput,
  CreateEmployeeDocumentInput,
  CreateEmployeeInput,
  CreatePerformanceReviewInput,
  DepartmentItem,
  DesignationItem,
  EmployeeDocumentItem,
  EmployeeItem,
  ListEmployeesQuery,
  PerformanceReviewItem,
  UpdateDepartmentInput,
  UpdateDesignationInput,
  UpdateEmployeeDocumentInput,
  UpdateEmployeeInput,
  UpdatePerformanceReviewInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  departments,
  designations,
  employeeDocuments,
  employees,
  mediaAssets,
  performanceReviews,
} from '../../db/schema/index.js';

const EMPLOYEE_SORT_MAP = {
  employeeCode: employees.employeeCode,
  fullName: employees.fullName,
  email: employees.email,
  status: employees.status,
  joiningDate: employees.joiningDate,
  createdAt: employees.createdAt,
} as const;

export const hrRepository = {
  // ---- Departments ----
  async listDepartments(): Promise<DepartmentItem[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(departments)
      .where(isNull(departments.deletedAt))
      .orderBy(asc(departments.name));

    const counts = await db
      .select({
        departmentId: employees.departmentId,
        count: sql<number>`count(*)::int`,
      })
      .from(employees)
      .where(isNull(employees.deletedAt))
      .groupBy(employees.departmentId);

    const countMap = new Map(counts.map((c) => [c.departmentId, c.count]));
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      description: row.description,
      isActive: row.isActive,
      employeeCount: countMap.get(row.id) ?? 0,
      createdAt: row.createdAt.toISOString(),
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

  async departmentConflictExists(code: string, name: string, excludeId?: string): Promise<boolean> {
    const db = getDb();
    const rows = await db
      .select({ id: departments.id })
      .from(departments)
      .where(
        and(
          isNull(departments.deletedAt),
          or(eq(departments.code, code), eq(departments.name, name)),
        ),
      );
    return rows.some((r) => r.id !== excludeId);
  },

  async createDepartment(input: CreateDepartmentInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(departments)
      .values({
        code: input.code,
        name: input.name,
        description: input.description || null,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async updateDepartment(id: string, input: UpdateDepartmentInput, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(departments)
      .set({
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(departments.id, id))
      .returning();
    return updated;
  },

  async countEmployeesInDepartment(departmentId: string): Promise<number> {
    const db = getDb();
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(employees)
      .where(and(eq(employees.departmentId, departmentId), isNull(employees.deletedAt)));
    return row?.count ?? 0;
  },

  async archiveDepartment(id: string, actorUserId: string): Promise<void> {
    const db = getDb();
    await db
      .update(departments)
      .set({ isActive: false, deletedAt: new Date(), updatedBy: actorUserId, updatedAt: new Date() })
      .where(eq(departments.id, id));
  },

  // ---- Designations ----
  async listDesignations(): Promise<DesignationItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: designations.id,
        code: designations.code,
        name: designations.name,
        departmentId: designations.departmentId,
        departmentName: departments.name,
        level: designations.level,
        description: designations.description,
        isActive: designations.isActive,
        createdAt: designations.createdAt,
      })
      .from(designations)
      .leftJoin(departments, eq(designations.departmentId, departments.id))
      .where(isNull(designations.deletedAt))
      .orderBy(asc(designations.level), asc(designations.name));

    return rows.map((row) => ({
      ...row,
      departmentName: row.departmentName ?? null,
      createdAt: row.createdAt.toISOString(),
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

  async designationCodeExists(code: string, excludeId?: string): Promise<boolean> {
    const db = getDb();
    const rows = await db
      .select({ id: designations.id })
      .from(designations)
      .where(and(eq(designations.code, code), isNull(designations.deletedAt)));
    return rows.some((r) => r.id !== excludeId);
  },

  async createDesignation(input: CreateDesignationInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(designations)
      .values({
        code: input.code,
        name: input.name,
        departmentId: input.departmentId ?? null,
        level: input.level,
        description: input.description || null,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async updateDesignation(id: string, input: UpdateDesignationInput, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(designations)
      .set({
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
        ...(input.level !== undefined ? { level: input.level } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(designations.id, id))
      .returning();
    return updated;
  },

  // ---- Employees ----
  async listEmployees(
    query: ListEmployeesQuery,
  ): Promise<{ items: EmployeeItem[]; totalItems: number }> {
    const db = getDb();
    const conditions: SQL[] = [isNull(employees.deletedAt)];

    if (query.status !== 'all') {
      conditions.push(eq(employees.status, query.status));
    }
    if (query.departmentId) {
      conditions.push(eq(employees.departmentId, query.departmentId));
    }
    if (query.search) {
      const pattern = `%${query.search}%`;
      const cond = or(
        ilike(employees.fullName, pattern),
        ilike(employees.employeeCode, pattern),
        ilike(employees.email, pattern),
        ilike(employees.phone, pattern),
      );
      if (cond) conditions.push(cond);
    }

    const whereClause = and(...conditions);

    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(employees)
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) {
      return { items: [], totalItems: 0 };
    }

    const sortCol =
      query.sortBy && query.sortBy in EMPLOYEE_SORT_MAP
        ? EMPLOYEE_SORT_MAP[query.sortBy as keyof typeof EMPLOYEE_SORT_MAP]
        : employees.createdAt;
    const orderExpr = query.sortOrder === 'asc' ? asc(sortCol) : desc(sortCol);

    const rows = await db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        userId: employees.userId,
        fullName: employees.fullName,
        email: employees.email,
        phone: employees.phone,
        alternatePhone: employees.alternatePhone,
        departmentId: employees.departmentId,
        departmentName: departments.name,
        designationId: employees.designationId,
        designationName: designations.name,
        reportingManagerId: employees.reportingManagerId,
        employmentType: employees.employmentType,
        status: employees.status,
        joiningDate: employees.joiningDate,
        exitDate: employees.exitDate,
        dateOfBirth: employees.dateOfBirth,
        gender: employees.gender,
        address: employees.address,
        city: employees.city,
        state: employees.state,
        postalCode: employees.postalCode,
        emergencyContactName: employees.emergencyContactName,
        emergencyContactPhone: employees.emergencyContactPhone,
        profileMediaId: employees.profileMediaId,
        profilePhotoUrl: mediaAssets.secureUrl,
        notes: employees.notes,
        createdAt: employees.createdAt,
      })
      .from(employees)
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .innerJoin(designations, eq(employees.designationId, designations.id))
      .leftJoin(mediaAssets, eq(employees.profileMediaId, mediaAssets.id))
      .where(whereClause)
      .orderBy(orderExpr)
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    return {
      totalItems,
      items: rows.map((r) => ({
        ...r,
        profilePhotoUrl: r.profilePhotoUrl ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  },

  async findEmployeeById(id: string): Promise<EmployeeItem | null> {
    const db = getDb();
    const [r] = await db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        userId: employees.userId,
        fullName: employees.fullName,
        email: employees.email,
        phone: employees.phone,
        alternatePhone: employees.alternatePhone,
        departmentId: employees.departmentId,
        departmentName: departments.name,
        designationId: employees.designationId,
        designationName: designations.name,
        reportingManagerId: employees.reportingManagerId,
        employmentType: employees.employmentType,
        status: employees.status,
        joiningDate: employees.joiningDate,
        exitDate: employees.exitDate,
        dateOfBirth: employees.dateOfBirth,
        gender: employees.gender,
        address: employees.address,
        city: employees.city,
        state: employees.state,
        postalCode: employees.postalCode,
        emergencyContactName: employees.emergencyContactName,
        emergencyContactPhone: employees.emergencyContactPhone,
        profileMediaId: employees.profileMediaId,
        profilePhotoUrl: mediaAssets.secureUrl,
        notes: employees.notes,
        createdAt: employees.createdAt,
      })
      .from(employees)
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .innerJoin(designations, eq(employees.designationId, designations.id))
      .leftJoin(mediaAssets, eq(employees.profileMediaId, mediaAssets.id))
      .where(and(eq(employees.id, id), isNull(employees.deletedAt)))
      .limit(1);

    if (!r) return null;
    return {
      ...r,
      profilePhotoUrl: r.profilePhotoUrl ?? null,
      createdAt: r.createdAt.toISOString(),
    };
  },

  async employeeEmailExists(email: string, excludeId?: string): Promise<boolean> {
    const db = getDb();
    const rows = await db
      .select({ id: employees.id })
      .from(employees)
      .where(eq(employees.email, email.toLowerCase()));
    return rows.some((r) => r.id !== excludeId);
  },

  async createEmployee(input: CreateEmployeeInput, actorUserId: string): Promise<string> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [countRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(employees);
      const nextNum = (countRow?.count ?? 0) + 1;
      const employeeCode = `EMP-${String(nextNum).padStart(4, '0')}`;

      const [created] = await tx
        .insert(employees)
        .values({
          employeeCode,
          userId: input.userId ?? null,
          fullName: input.fullName,
          email: input.email.toLowerCase(),
          phone: input.phone,
          alternatePhone: input.alternatePhone || null,
          departmentId: input.departmentId,
          designationId: input.designationId,
          reportingManagerId: input.reportingManagerId ?? null,
          employmentType: input.employmentType,
          status: input.status,
          joiningDate: input.joiningDate,
          dateOfBirth: input.dateOfBirth || null,
          gender: input.gender || null,
          address: input.address || null,
          city: input.city || null,
          state: input.state || null,
          postalCode: input.postalCode || null,
          emergencyContactName: input.emergencyContactName || null,
          emergencyContactPhone: input.emergencyContactPhone || null,
          notes: input.notes || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning({ id: employees.id });

      if (!created) throw new Error('Failed to create employee');
      return created.id;
    });
  },

  async updateEmployee(id: string, input: UpdateEmployeeInput, actorUserId: string): Promise<void> {
    const db = getDb();
    await db
      .update(employees)
      .set({
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.email !== undefined ? { email: input.email.toLowerCase() } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.alternatePhone !== undefined
          ? { alternatePhone: input.alternatePhone || null }
          : {}),
        ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
        ...(input.designationId !== undefined ? { designationId: input.designationId } : {}),
        ...(input.reportingManagerId !== undefined
          ? { reportingManagerId: input.reportingManagerId }
          : {}),
        ...(input.employmentType !== undefined ? { employmentType: input.employmentType } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.joiningDate !== undefined ? { joiningDate: input.joiningDate } : {}),
        ...(input.dateOfBirth !== undefined ? { dateOfBirth: input.dateOfBirth || null } : {}),
        ...(input.gender !== undefined ? { gender: input.gender || null } : {}),
        ...(input.address !== undefined ? { address: input.address || null } : {}),
        ...(input.city !== undefined ? { city: input.city || null } : {}),
        ...(input.state !== undefined ? { state: input.state || null } : {}),
        ...(input.postalCode !== undefined ? { postalCode: input.postalCode || null } : {}),
        ...(input.emergencyContactName !== undefined
          ? { emergencyContactName: input.emergencyContactName || null }
          : {}),
        ...(input.emergencyContactPhone !== undefined
          ? { emergencyContactPhone: input.emergencyContactPhone || null }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(employees.id, id));
  },

  async archiveEmployee(id: string, actorUserId: string): Promise<void> {
    const db = getDb();
    await db
      .update(employees)
      .set({
        status: 'archived',
        deletedAt: new Date(),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(employees.id, id));
  },

  // ---- Employee Documents ----
  async listDocuments(employeeId?: string): Promise<EmployeeDocumentItem[]> {
    const db = getDb();
    const conditions: SQL[] = [isNull(employeeDocuments.deletedAt)];
    if (employeeId) conditions.push(eq(employeeDocuments.employeeId, employeeId));

    const rows = await db
      .select({
        id: employeeDocuments.id,
        employeeId: employeeDocuments.employeeId,
        employeeName: employees.fullName,
        employeeCode: employees.employeeCode,
        documentType: employeeDocuments.documentType,
        title: employeeDocuments.title,
        documentNumber: employeeDocuments.documentNumber,
        issuedDate: employeeDocuments.issuedDate,
        expiryDate: employeeDocuments.expiryDate,
        mediaAssetId: employeeDocuments.mediaAssetId,
        mediaUrl: mediaAssets.secureUrl,
        verificationStatus: employeeDocuments.verificationStatus,
        notes: employeeDocuments.notes,
        createdAt: employeeDocuments.createdAt,
      })
      .from(employeeDocuments)
      .innerJoin(employees, eq(employeeDocuments.employeeId, employees.id))
      .leftJoin(mediaAssets, eq(employeeDocuments.mediaAssetId, mediaAssets.id))
      .where(and(...conditions))
      .orderBy(desc(employeeDocuments.createdAt));

    return rows.map((r) => ({
      ...r,
      mediaUrl: r.mediaUrl ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async createDocument(input: CreateEmployeeDocumentInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(employeeDocuments)
      .values({
        employeeId: input.employeeId,
        documentType: input.documentType,
        title: input.title,
        documentNumber: input.documentNumber || null,
        issuedDate: input.issuedDate || null,
        expiryDate: input.expiryDate || null,
        mediaAssetId: input.mediaAssetId ?? null,
        verificationStatus: input.verificationStatus,
        notes: input.notes || null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async updateDocument(
    id: string,
    input: UpdateEmployeeDocumentInput,
    actorUserId: string,
  ) {
    const db = getDb();
    const [updated] = await db
      .update(employeeDocuments)
      .set({
        ...(input.documentType !== undefined ? { documentType: input.documentType } : {}),
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.documentNumber !== undefined
          ? { documentNumber: input.documentNumber || null }
          : {}),
        ...(input.issuedDate !== undefined ? { issuedDate: input.issuedDate || null } : {}),
        ...(input.expiryDate !== undefined ? { expiryDate: input.expiryDate || null } : {}),
        ...(input.mediaAssetId !== undefined ? { mediaAssetId: input.mediaAssetId } : {}),
        ...(input.verificationStatus !== undefined
          ? { verificationStatus: input.verificationStatus }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(and(eq(employeeDocuments.id, id), isNull(employeeDocuments.deletedAt)))
      .returning();
    return updated ?? null;
  },

  // ---- Performance Reviews ----
  async listPerformanceReviews(): Promise<PerformanceReviewItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: performanceReviews.id,
        employeeId: performanceReviews.employeeId,
        employeeName: employees.fullName,
        employeeCode: employees.employeeCode,
        reviewerEmployeeId: performanceReviews.reviewerEmployeeId,
        reviewPeriod: performanceReviews.reviewPeriod,
        reviewDate: performanceReviews.reviewDate,
        rating: performanceReviews.rating,
        goalsSummary: performanceReviews.goalsSummary,
        strengths: performanceReviews.strengths,
        areasForImprovement: performanceReviews.areasForImprovement,
        status: performanceReviews.status,
        createdAt: performanceReviews.createdAt,
      })
      .from(performanceReviews)
      .innerJoin(employees, eq(performanceReviews.employeeId, employees.id))
      .orderBy(desc(performanceReviews.reviewDate));

    return rows.map((r) => ({
      ...r,
      reviewerName: null,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async createPerformanceReview(input: CreatePerformanceReviewInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(performanceReviews)
      .values({
        employeeId: input.employeeId,
        reviewerEmployeeId: input.reviewerEmployeeId ?? null,
        reviewPeriod: input.reviewPeriod,
        reviewDate: input.reviewDate,
        rating: input.rating,
        goalsSummary: input.goalsSummary,
        strengths: input.strengths || null,
        areasForImprovement: input.areasForImprovement || null,
        status: input.status,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async updatePerformanceReview(
    id: string,
    input: UpdatePerformanceReviewInput,
    actorUserId: string,
  ) {
    const db = getDb();
    const [updated] = await db
      .update(performanceReviews)
      .set({
        ...(input.reviewerEmployeeId !== undefined
          ? { reviewerEmployeeId: input.reviewerEmployeeId }
          : {}),
        ...(input.reviewPeriod !== undefined ? { reviewPeriod: input.reviewPeriod } : {}),
        ...(input.reviewDate !== undefined ? { reviewDate: input.reviewDate } : {}),
        ...(input.rating !== undefined ? { rating: input.rating } : {}),
        ...(input.goalsSummary !== undefined ? { goalsSummary: input.goalsSummary } : {}),
        ...(input.strengths !== undefined ? { strengths: input.strengths || null } : {}),
        ...(input.areasForImprovement !== undefined
          ? { areasForImprovement: input.areasForImprovement || null }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(performanceReviews.id, id))
      .returning();
    return updated ?? null;
  },
};
