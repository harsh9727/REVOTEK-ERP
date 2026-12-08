import crypto from 'node:crypto';
import { and, desc, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import type {
  AnnouncementCategory,
  AnnouncementItem,
  AnnouncementPriority,
  AnnouncementStatus,
  CreateAnnouncementInput,
  CreateEmployeeRequestInput,
  EmployeeRequestCategory,
  EmployeeRequestCommentItem,
  EmployeeRequestItem,
  EmployeeRequestStatus,
  ListAnnouncementsQuery,
  ListEmployeeRequestsQuery,
  ReviewEmployeeRequestInput,
  UpdateAnnouncementInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  announcementReads,
  companyAnnouncements,
  departments,
  employeeRequestComments,
  employeeRequests,
  employees,
  users,
} from '../../db/schema/index.js';

function generateRequestNumber(): string {
  const now = new Date();
  const ym = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ESS-${ym}-${suffix}`;
}

export const essRepository = {
  async findRequestById(requestId: string): Promise<EmployeeRequestItem | null> {
    const db = getDb();
    const rows = await db
      .select({
        req: employeeRequests,
        employeeCode: employees.employeeCode,
        employeeName: employees.fullName,
        reviewerName: users.fullName,
      })
      .from(employeeRequests)
      .innerJoin(employees, eq(employeeRequests.employeeId, employees.id))
      .leftJoin(users, eq(employeeRequests.reviewedByUserId, users.id))
      .where(eq(employeeRequests.id, requestId))
      .limit(1);

    const row = rows[0];
    if (!row) return null;
    return {
      id: row.req.id,
      requestNumber: row.req.requestNumber,
      employeeId: row.req.employeeId,
      employeeCode: row.employeeCode,
      employeeName: row.employeeName,
      userId: row.req.userId,
      category: row.req.category as EmployeeRequestCategory,
      subject: row.req.subject,
      description: row.req.description,
      requestedDataJson: row.req.requestedDataJson ?? null,
      attachmentMediaId: row.req.attachmentMediaId,
      status: row.req.status as EmployeeRequestStatus,
      reviewedByUserId: row.req.reviewedByUserId,
      reviewedByName: row.reviewerName ?? null,
      reviewedAt: row.req.reviewedAt ? row.req.reviewedAt.toISOString() : null,
      hrRemarks: row.req.hrRemarks,
      createdAt: row.req.createdAt.toISOString(),
      updatedAt: row.req.updatedAt.toISOString(),
    };
  },

  async listRequests(input: {
    query: ListEmployeeRequestsQuery;
    onlyEmployeeId: string | null;
  }): Promise<{ items: EmployeeRequestItem[]; totalItems: number }> {
    const db = getDb();
    const conds = [];
    if (input.onlyEmployeeId) {
      conds.push(eq(employeeRequests.employeeId, input.onlyEmployeeId));
    }
    if (input.query.category !== 'all') {
      conds.push(eq(employeeRequests.category, input.query.category));
    }
    if (input.query.status !== 'all') {
      conds.push(eq(employeeRequests.status, input.query.status));
    }

    const whereClause = conds.length > 0 ? and(...conds) : undefined;
    const offset = (input.query.page - 1) * input.query.pageSize;

    const [rows, countRows] = await Promise.all([
      db
        .select({
          req: employeeRequests,
          employeeCode: employees.employeeCode,
          employeeName: employees.fullName,
          reviewerName: users.fullName,
        })
        .from(employeeRequests)
        .innerJoin(employees, eq(employeeRequests.employeeId, employees.id))
        .leftJoin(users, eq(employeeRequests.reviewedByUserId, users.id))
        .where(whereClause)
        .orderBy(desc(employeeRequests.createdAt))
        .limit(input.query.pageSize)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(employeeRequests)
        .where(whereClause),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.req.id,
        requestNumber: row.req.requestNumber,
        employeeId: row.req.employeeId,
        employeeCode: row.employeeCode,
        employeeName: row.employeeName,
        userId: row.req.userId,
        category: row.req.category as EmployeeRequestCategory,
        subject: row.req.subject,
        description: row.req.description,
        requestedDataJson: row.req.requestedDataJson ?? null,
        attachmentMediaId: row.req.attachmentMediaId,
        status: row.req.status as EmployeeRequestStatus,
        reviewedByUserId: row.req.reviewedByUserId,
        reviewedByName: row.reviewerName ?? null,
        reviewedAt: row.req.reviewedAt ? row.req.reviewedAt.toISOString() : null,
        hrRemarks: row.req.hrRemarks,
        createdAt: row.req.createdAt.toISOString(),
        updatedAt: row.req.updatedAt.toISOString(),
      })),
      totalItems: countRows[0]?.count ?? 0,
    };
  },

  async createRequest(input: {
    employeeId: string;
    userId: string;
    data: CreateEmployeeRequestInput;
  }): Promise<EmployeeRequestItem> {
    const db = getDb();
    const [created] = await db
      .insert(employeeRequests)
      .values({
        requestNumber: generateRequestNumber(),
        employeeId: input.employeeId,
        userId: input.userId,
        category: input.data.category,
        subject: input.data.subject.trim(),
        description: input.data.description.trim(),
        requestedDataJson: input.data.requestedDataJson ?? null,
        attachmentMediaId: input.data.attachmentMediaId ?? null,
        status: 'pending',
        createdBy: input.userId,
        updatedBy: input.userId,
      })
      .returning();

    const full = await this.findRequestById(created!.id);
    return full!;
  },

  async listRequestComments(requestId: string): Promise<EmployeeRequestCommentItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        comment: employeeRequestComments,
        authorName: users.fullName,
      })
      .from(employeeRequestComments)
      .innerJoin(users, eq(employeeRequestComments.authorUserId, users.id))
      .where(eq(employeeRequestComments.requestId, requestId))
      .orderBy(employeeRequestComments.createdAt);

    return rows.map((r) => ({
      id: r.comment.id,
      requestId: r.comment.requestId,
      authorUserId: r.comment.authorUserId,
      authorName: r.authorName,
      message: r.comment.message,
      attachmentMediaId: r.comment.attachmentMediaId,
      createdAt: r.comment.createdAt.toISOString(),
    }));
  },

  async addRequestComment(input: {
    requestId: string;
    authorUserId: string;
    message: string;
    attachmentMediaId: string | null;
  }): Promise<EmployeeRequestCommentItem> {
    const db = getDb();
    const [created] = await db
      .insert(employeeRequestComments)
      .values({
        requestId: input.requestId,
        authorUserId: input.authorUserId,
        message: input.message.trim(),
        attachmentMediaId: input.attachmentMediaId,
      })
      .returning();

    await db
      .update(employeeRequests)
      .set({ updatedBy: input.authorUserId, updatedAt: new Date() })
      .where(eq(employeeRequests.id, input.requestId));

    const comments = await this.listRequestComments(input.requestId);
    return comments.find((c) => c.id === created!.id)!;
  },

  async cancelRequest(requestId: string, actorUserId: string): Promise<EmployeeRequestItem | null> {
    const db = getDb();
    const [updated] = await db
      .update(employeeRequests)
      .set({
        status: 'cancelled',
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(employeeRequests.id, requestId),
          inArray(employeeRequests.status, ['pending', 'in_review']),
        ),
      )
      .returning({ id: employeeRequests.id });

    if (!updated) return null;
    return this.findRequestById(updated.id);
  },

  async reviewRequest(
    requestId: string,
    input: ReviewEmployeeRequestInput,
    actorUserId: string,
  ): Promise<EmployeeRequestItem | null> {
    const db = getDb();
    const [updated] = await db
      .update(employeeRequests)
      .set({
        status: input.status,
        hrRemarks: input.hrRemarks?.trim() || null,
        reviewedByUserId: actorUserId,
        reviewedAt: new Date(),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(employeeRequests.id, requestId))
      .returning({ id: employeeRequests.id });

    if (!updated) return null;
    return this.findRequestById(updated.id);
  },

  async countPendingRequestsForEmployee(employeeId: string): Promise<number> {
    const db = getDb();
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(employeeRequests)
      .where(
        and(
          eq(employeeRequests.employeeId, employeeId),
          inArray(employeeRequests.status, ['pending', 'in_review']),
        ),
      );
    return row?.count ?? 0;
  },

  // -------- Company Announcements --------
  buildFeedVisibilityConditions(userDepartmentId: string | null, roleCodes: string[]) {
    const now = new Date();
    const deptFilter = userDepartmentId
      ? or(
          isNull(companyAnnouncements.targetDepartmentId),
          eq(companyAnnouncements.targetDepartmentId, userDepartmentId),
        )
      : isNull(companyAnnouncements.targetDepartmentId);

    const roleFilter =
      roleCodes.length > 0
        ? or(
            isNull(companyAnnouncements.targetRoleCode),
            inArray(companyAnnouncements.targetRoleCode, roleCodes),
          )
        : isNull(companyAnnouncements.targetRoleCode);

    return and(
      isNull(companyAnnouncements.deletedAt),
      eq(companyAnnouncements.status, 'published'),
      or(
        isNull(companyAnnouncements.publishedAt),
        lte(companyAnnouncements.publishedAt, now),
      ),
      or(isNull(companyAnnouncements.expiresAt), gt(companyAnnouncements.expiresAt, now)),
      deptFilter,
      roleFilter,
    );
  },

  async listAnnouncements(input: {
    query: ListAnnouncementsQuery;
    userId: string;
    userDepartmentId: string | null;
    roleCodes: string[];
    isManageMode: boolean;
  }): Promise<{ items: AnnouncementItem[]; totalItems: number; unreadCount: number }> {
    const db = getDb();
    const conds = [];

    if (input.isManageMode) {
      conds.push(isNull(companyAnnouncements.deletedAt));
      if (input.query.status !== 'all') {
        conds.push(eq(companyAnnouncements.status, input.query.status));
      }
    } else {
      conds.push(this.buildFeedVisibilityConditions(input.userDepartmentId, input.roleCodes)!);
    }

    if (input.query.category !== 'all') {
      conds.push(eq(companyAnnouncements.category, input.query.category));
    }

    if (input.query.unreadOnly) {
      conds.push(
        sql`NOT EXISTS (
          SELECT 1 FROM ${announcementReads} ar
          WHERE ar.announcement_id = ${companyAnnouncements.id}
            AND ar.user_id = ${input.userId}
        )`,
      );
    }

    const whereClause = and(...conds);
    const offset = (input.query.page - 1) * input.query.pageSize;

    const unreadWhere = and(
      this.buildFeedVisibilityConditions(input.userDepartmentId, input.roleCodes)!,
      sql`NOT EXISTS (
        SELECT 1 FROM ${announcementReads} ar
        WHERE ar.announcement_id = ${companyAnnouncements.id}
          AND ar.user_id = ${input.userId}
      )`,
    );

    const [rows, countRows, unreadRows] = await Promise.all([
      db
        .select({
          ann: companyAnnouncements,
          deptName: departments.name,
          authorName: users.fullName,
          readAt: announcementReads.readAt,
        })
        .from(companyAnnouncements)
        .leftJoin(departments, eq(companyAnnouncements.targetDepartmentId, departments.id))
        .leftJoin(users, eq(companyAnnouncements.createdBy, users.id))
        .leftJoin(
          announcementReads,
          and(
            eq(announcementReads.announcementId, companyAnnouncements.id),
            eq(announcementReads.userId, input.userId),
          ),
        )
        .where(whereClause)
        .orderBy(
          desc(companyAnnouncements.isPinned),
          desc(sql`COALESCE(${companyAnnouncements.publishedAt}, ${companyAnnouncements.createdAt})`),
        )
        .limit(input.query.pageSize)
        .offset(offset),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(companyAnnouncements)
        .where(whereClause),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(companyAnnouncements)
        .where(unreadWhere),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.ann.id,
        title: r.ann.title,
        body: r.ann.body,
        category: r.ann.category as AnnouncementCategory,
        priority: r.ann.priority as AnnouncementPriority,
        isPinned: r.ann.isPinned,
        targetDepartmentId: r.ann.targetDepartmentId,
        targetDepartmentName: r.deptName ?? null,
        targetRoleCode: r.ann.targetRoleCode,
        attachmentMediaId: r.ann.attachmentMediaId,
        status: r.ann.status as AnnouncementStatus,
        publishedAt: r.ann.publishedAt ? r.ann.publishedAt.toISOString() : null,
        expiresAt: r.ann.expiresAt ? r.ann.expiresAt.toISOString() : null,
        createdByName: r.authorName ?? null,
        createdAt: r.ann.createdAt.toISOString(),
        updatedAt: r.ann.updatedAt.toISOString(),
        isRead: Boolean(r.readAt),
        readAt: r.readAt ? r.readAt.toISOString() : null,
      })),
      totalItems: countRows[0]?.count ?? 0,
      unreadCount: unreadRows[0]?.count ?? 0,
    };
  },

  async findAnnouncementById(id: string, userId: string): Promise<AnnouncementItem | null> {
    const db = getDb();
    const rows = await db
      .select({
        ann: companyAnnouncements,
        deptName: departments.name,
        authorName: users.fullName,
        readAt: announcementReads.readAt,
      })
      .from(companyAnnouncements)
      .leftJoin(departments, eq(companyAnnouncements.targetDepartmentId, departments.id))
      .leftJoin(users, eq(companyAnnouncements.createdBy, users.id))
      .leftJoin(
        announcementReads,
        and(
          eq(announcementReads.announcementId, companyAnnouncements.id),
          eq(announcementReads.userId, userId),
        ),
      )
      .where(and(eq(companyAnnouncements.id, id), isNull(companyAnnouncements.deletedAt)))
      .limit(1);

    const r = rows[0];
    if (!r) return null;
    return {
      id: r.ann.id,
      title: r.ann.title,
      body: r.ann.body,
      category: r.ann.category as AnnouncementCategory,
      priority: r.ann.priority as AnnouncementPriority,
      isPinned: r.ann.isPinned,
      targetDepartmentId: r.ann.targetDepartmentId,
      targetDepartmentName: r.deptName ?? null,
      targetRoleCode: r.ann.targetRoleCode,
      attachmentMediaId: r.ann.attachmentMediaId,
      status: r.ann.status as AnnouncementStatus,
      publishedAt: r.ann.publishedAt ? r.ann.publishedAt.toISOString() : null,
      expiresAt: r.ann.expiresAt ? r.ann.expiresAt.toISOString() : null,
      createdByName: r.authorName ?? null,
      createdAt: r.ann.createdAt.toISOString(),
      updatedAt: r.ann.updatedAt.toISOString(),
      isRead: Boolean(r.readAt),
      readAt: r.readAt ? r.readAt.toISOString() : null,
    };
  },

  async createAnnouncement(
    input: CreateAnnouncementInput,
    actorUserId: string,
  ): Promise<AnnouncementItem> {
    const db = getDb();
    const now = new Date();
    const [created] = await db
      .insert(companyAnnouncements)
      .values({
        title: input.title.trim(),
        body: input.body.trim(),
        category: input.category,
        priority: input.priority,
        isPinned: Boolean(input.isPinned),
        targetDepartmentId: input.targetDepartmentId ?? null,
        targetRoleCode: input.targetRoleCode?.trim() || null,
        attachmentMediaId: input.attachmentMediaId ?? null,
        status: input.publishNow ? 'published' : 'draft',
        publishedAt: input.publishNow ? now : null,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    return (await this.findAnnouncementById(created!.id, actorUserId))!;
  },

  async updateAnnouncement(
    id: string,
    input: UpdateAnnouncementInput,
    actorUserId: string,
  ): Promise<AnnouncementItem | null> {
    const db = getDb();
    const [updated] = await db
      .update(companyAnnouncements)
      .set({
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.body !== undefined ? { body: input.body.trim() } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.isPinned !== undefined ? { isPinned: input.isPinned } : {}),
        ...(input.targetDepartmentId !== undefined
          ? { targetDepartmentId: input.targetDepartmentId }
          : {}),
        ...(input.targetRoleCode !== undefined
          ? { targetRoleCode: input.targetRoleCode?.trim() || null }
          : {}),
        ...(input.attachmentMediaId !== undefined
          ? { attachmentMediaId: input.attachmentMediaId }
          : {}),
        ...(input.expiresAt !== undefined
          ? { expiresAt: input.expiresAt ? new Date(input.expiresAt) : null }
          : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(and(eq(companyAnnouncements.id, id), isNull(companyAnnouncements.deletedAt)))
      .returning({ id: companyAnnouncements.id });

    if (!updated) return null;
    return this.findAnnouncementById(updated.id, actorUserId);
  },

  async setAnnouncementStatus(
    id: string,
    status: 'published' | 'archived',
    actorUserId: string,
  ): Promise<AnnouncementItem | null> {
    const db = getDb();
    const [updated] = await db
      .update(companyAnnouncements)
      .set({
        status,
        ...(status === 'published' ? { publishedAt: sql`COALESCE(${companyAnnouncements.publishedAt}, now())` } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(and(eq(companyAnnouncements.id, id), isNull(companyAnnouncements.deletedAt)))
      .returning({ id: companyAnnouncements.id });

    if (!updated) return null;
    return this.findAnnouncementById(updated.id, actorUserId);
  },

  async markAnnouncementRead(
    announcementId: string,
    userId: string,
  ): Promise<{ announcementId: string; isRead: true; readAt: string }> {
    const db = getDb();
    const now = new Date();
    const [row] = await db
      .insert(announcementReads)
      .values({
        announcementId,
        userId,
        readAt: now,
      })
      .onConflictDoNothing({
        target: [announcementReads.announcementId, announcementReads.userId],
      })
      .returning();

    if (row) {
      return {
        announcementId,
        isRead: true,
        readAt: row.readAt.toISOString(),
      };
    }

    const [existing] = await db
      .select({ readAt: announcementReads.readAt })
      .from(announcementReads)
      .where(
        and(
          eq(announcementReads.announcementId, announcementId),
          eq(announcementReads.userId, userId),
        ),
      )
      .limit(1);

    return {
      announcementId,
      isRead: true,
      readAt: (existing?.readAt ?? now).toISOString(),
    };
  },
};
