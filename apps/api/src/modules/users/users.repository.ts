import crypto from 'node:crypto';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNull,
  ne,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type {
  ListUsersQuery,
  LoginEventItem,
  UserListItem,
  UserSessionItem,
  UserStatus,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  auditLogs,
  departments,
  designations,
  employees,
  loginEvents,
  permissions,
  rolePermissions,
  roles,
  securityEvents,
  userInvitations,
  userRoles,
  userSessions,
  users,
} from '../../db/schema/index.js';
import { ConflictError } from '../../shared/errors/app-error.js';

const SORT_COLUMN_MAP = {
  fullName: users.fullName,
  email: users.email,
  username: users.username,
  status: users.status,
  createdAt: users.createdAt,
  lastLoginAt: users.lastLoginAt,
} as const;

export const usersRepository = {
  async list(query: ListUsersQuery): Promise<{ items: UserListItem[]; totalItems: number }> {
    const db = getDb();
    const conditions: SQL[] = [];

    if (!query.includeArchived) {
      conditions.push(isNull(users.deletedAt));
    }

    if (query.status !== 'all') {
      conditions.push(eq(users.status, query.status));
    }

    if (query.search) {
      const pattern = `%${query.search}%`;
      const searchCond = or(
        ilike(users.fullName, pattern),
        ilike(users.email, pattern),
        ilike(users.username, pattern),
        ilike(users.phone, pattern),
      );
      if (searchCond) conditions.push(searchCond);
    }

    if (query.roleId) {
      const roleUserRows = await db
        .select({ userId: userRoles.userId })
        .from(userRoles)
        .where(eq(userRoles.roleId, query.roleId));
      const matchingIds = roleUserRows.map((r) => r.userId);
      if (matchingIds.length === 0) {
        return { items: [], totalItems: 0 };
      }
      conditions.push(inArray(users.id, matchingIds));
    }

    if (query.departmentId) {
      const deptEmpRows = await db
        .select({ userId: employees.userId })
        .from(employees)
        .where(
          and(
            eq(employees.departmentId, query.departmentId),
            isNull(employees.deletedAt),
          ),
        );
      const deptUserIds = deptEmpRows
        .map((e) => e.userId)
        .filter((id): id is string => Boolean(id));
      if (deptUserIds.length === 0) {
        return { items: [], totalItems: 0 };
      }
      conditions.push(inArray(users.id, deptUserIds));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) {
      return { items: [], totalItems: 0 };
    }

    const sortCol =
      query.sortBy && query.sortBy in SORT_COLUMN_MAP
        ? SORT_COLUMN_MAP[query.sortBy as keyof typeof SORT_COLUMN_MAP]
        : users.createdAt;
    const orderExpr = query.sortOrder === 'asc' ? asc(sortCol) : desc(sortCol);

    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        username: users.username,
        fullName: users.fullName,
        phone: users.phone,
        status: users.status,
        mustChangePassword: users.mustChangePassword,
        lastLoginAt: users.lastLoginAt,
        failedLoginAttempts: users.failedLoginAttempts,
        lockedUntil: users.lockedUntil,
        lockedReason: users.lockedReason,
        suspendedReason: users.suspendedReason,
        invitedAt: users.invitedAt,
        createdBy: users.createdBy,
        deletedAt: users.deletedAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(whereClause)
      .orderBy(orderExpr)
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    const userIds = rows.map((r) => r.id);
    const now = new Date();

    const [assignedRoles, empLinks, activeSessionCounts, invRows, creatorRows] =
      await Promise.all([
        db
          .select({
            userId: userRoles.userId,
            id: roles.id,
            code: roles.code,
            name: roles.name,
          })
          .from(userRoles)
          .innerJoin(roles, eq(userRoles.roleId, roles.id))
          .where(inArray(userRoles.userId, userIds)),
        db
          .select({
            userId: employees.userId,
            empId: employees.id,
            empCode: employees.employeeCode,
            deptId: employees.departmentId,
            deptName: departments.name,
            desigId: employees.designationId,
            desigName: designations.name,
            reportingManagerId: employees.reportingManagerId,
          })
          .from(employees)
          .leftJoin(departments, eq(employees.departmentId, departments.id))
          .leftJoin(designations, eq(employees.designationId, designations.id))
          .where(and(inArray(employees.userId, userIds), isNull(employees.deletedAt))),
        db
          .select({
            userId: userSessions.userId,
            count: sql<number>`count(*)::int`,
          })
          .from(userSessions)
          .where(
            and(
              inArray(userSessions.userId, userIds),
              isNull(userSessions.revokedAt),
              gt(userSessions.expiresAt, now),
            ),
          )
          .groupBy(userSessions.userId),
        db
          .select()
          .from(userInvitations)
          .where(inArray(userInvitations.userId, userIds))
          .orderBy(desc(userInvitations.createdAt)),
        rows.some((r) => Boolean(r.createdBy))
          ? db
              .select({ id: users.id, fullName: users.fullName })
              .from(users)
              .where(
                inArray(
                  users.id,
                  rows.map((r) => r.createdBy).filter((id): id is string => Boolean(id)),
                ),
              )
          : Promise.resolve([]),
      ]);

    // Fetch reporting manager names for linked employees
    const managerIds = Array.from(
      new Set(
        empLinks
          .map((e) => e.reportingManagerId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const managerMap = new Map<string, string>();
    if (managerIds.length > 0) {
      const mRows = await db
        .select({ id: employees.id, fullName: employees.fullName })
        .from(employees)
        .where(inArray(employees.id, managerIds));
      for (const m of mRows) managerMap.set(m.id, m.fullName);
    }

    const rolesByUser = new Map<string, Array<{ id: string; code: string; name: string }>>();
    for (const row of assignedRoles) {
      const list = rolesByUser.get(row.userId) ?? [];
      list.push({ id: row.id, code: row.code, name: row.name });
      rolesByUser.set(row.userId, list);
    }

    const empByUser = new Map<string, (typeof empLinks)[number]>();
    for (const e of empLinks) {
      if (e.userId) empByUser.set(e.userId, e);
    }

    const sessionsByUser = new Map(activeSessionCounts.map((s) => [s.userId, s.count]));
    const latestInvByUser = new Map<string, (typeof invRows)[number]>();
    for (const inv of invRows) {
      if (!latestInvByUser.has(inv.userId)) latestInvByUser.set(inv.userId, inv);
    }
    const creatorMap = new Map(creatorRows.map((c) => [c.id, c.fullName]));

    const items: UserListItem[] = rows.map((row) => {
      const emp = empByUser.get(row.id);
      const inv = latestInvByUser.get(row.id);
      return {
        id: row.id,
        email: row.email,
        username: row.username ?? null,
        fullName: row.fullName,
        phone: row.phone,
        status: row.status,
        mustChangePassword: row.mustChangePassword,
        lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
        createdAt: row.createdAt.toISOString(),
        createdByName: row.createdBy ? creatorMap.get(row.createdBy) ?? null : null,
        employeeId: emp?.empId ?? null,
        employeeCode: emp?.empCode ?? null,
        departmentId: emp?.deptId ?? null,
        departmentName: emp?.deptName ?? null,
        designationId: emp?.desigId ?? null,
        designationName: emp?.desigName ?? null,
        reportingManagerName: emp?.reportingManagerId
          ? managerMap.get(emp.reportingManagerId) ?? null
          : null,
        activeSessionCount: sessionsByUser.get(row.id) ?? 0,
        failedLoginAttempts: row.failedLoginAttempts,
        lockedUntil: row.lockedUntil ? row.lockedUntil.toISOString() : null,
        lockedReason: row.lockedReason ?? null,
        suspendedReason: row.suspendedReason ?? null,
        invitedAt: row.invitedAt ? row.invitedAt.toISOString() : null,
        invitationStatus: inv?.status ?? null,
        deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
        roles: rolesByUser.get(row.id) ?? [],
      };
    });

    return { items, totalItems };
  },

  async findById(userId: string, includeArchived = false): Promise<UserListItem | null> {
    const db = getDb();
    const conds = [eq(users.id, userId)];
    if (!includeArchived) conds.push(isNull(users.deletedAt));

    const [row] = await db
      .select({
        id: users.id,
        email: users.email,
        username: users.username,
        fullName: users.fullName,
        phone: users.phone,
        status: users.status,
        mustChangePassword: users.mustChangePassword,
        lastLoginAt: users.lastLoginAt,
        failedLoginAttempts: users.failedLoginAttempts,
        lockedUntil: users.lockedUntil,
        lockedReason: users.lockedReason,
        suspendedReason: users.suspendedReason,
        invitedAt: users.invitedAt,
        deletedAt: users.deletedAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(and(...conds))
      .limit(1);

    if (!row) return null;

    const [assignedRoles, empLink, activeSessions, invRows] = await Promise.all([
      db
        .select({
          id: roles.id,
          code: roles.code,
          name: roles.name,
        })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .where(eq(userRoles.userId, row.id)),
      db
        .select({
          empId: employees.id,
          empCode: employees.employeeCode,
          deptId: employees.departmentId,
          deptName: departments.name,
          desigId: employees.designationId,
          desigName: designations.name,
        })
        .from(employees)
        .leftJoin(departments, eq(employees.departmentId, departments.id))
        .leftJoin(designations, eq(employees.designationId, designations.id))
        .where(and(eq(employees.userId, row.id), isNull(employees.deletedAt)))
        .limit(1),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(userSessions)
        .where(
          and(
            eq(userSessions.userId, row.id),
            isNull(userSessions.revokedAt),
            gt(userSessions.expiresAt, new Date()),
          ),
        ),
      db
        .select({ status: userInvitations.status })
        .from(userInvitations)
        .where(eq(userInvitations.userId, row.id))
        .orderBy(desc(userInvitations.createdAt))
        .limit(1),
    ]);

    const emp = empLink[0];
    return {
      id: row.id,
      email: row.email,
      username: row.username ?? null,
      fullName: row.fullName,
      phone: row.phone,
      status: row.status,
      mustChangePassword: row.mustChangePassword,
      lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      employeeId: emp?.empId ?? null,
      employeeCode: emp?.empCode ?? null,
      departmentId: emp?.deptId ?? null,
      departmentName: emp?.deptName ?? null,
      designationId: emp?.desigId ?? null,
      designationName: emp?.desigName ?? null,
      activeSessionCount: activeSessions[0]?.count ?? 0,
      failedLoginAttempts: row.failedLoginAttempts,
      lockedUntil: row.lockedUntil ? row.lockedUntil.toISOString() : null,
      lockedReason: row.lockedReason ?? null,
      suspendedReason: row.suspendedReason ?? null,
      invitedAt: row.invitedAt ? row.invitedAt.toISOString() : null,
      invitationStatus: invRows[0]?.status ?? null,
      deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
      roles: assignedRoles,
    };
  },

  async emailExists(email: string): Promise<boolean> {
    const db = getDb();
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email.toLowerCase()))
      .limit(1);
    return Boolean(existing);
  },

  async usernameExists(username: string, excludeUserId?: string): Promise<boolean> {
    const db = getDb();
    const conds = [eq(users.username, username.toLowerCase())];
    if (excludeUserId) conds.push(ne(users.id, excludeUserId));
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(...conds))
      .limit(1);
    return Boolean(existing);
  },

  async countValidRoles(roleIds: string[]): Promise<number> {
    if (roleIds.length === 0) return 0;
    const db = getDb();
    const rows = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(inArray(roles.id, roleIds), eq(roles.isActive, true), isNull(roles.deletedAt)));
    return rows.length;
  },

  async getRoleCodesByIds(roleIds: string[]): Promise<string[]> {
    if (roleIds.length === 0) return [];
    const db = getDb();
    const rows = await db
      .select({ code: roles.code })
      .from(roles)
      .where(inArray(roles.id, roleIds));
    return rows.map((r) => r.code);
  },

  async getSensitivePermissionCodesByRoleIds(roleIds: string[]): Promise<string[]> {
    if (roleIds.length === 0) return [];
    const db = getDb();
    const rows = await db
      .selectDistinct({ code: permissions.code })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(and(inArray(rolePermissions.roleId, roleIds), eq(permissions.isSensitive, true)))
      .orderBy(permissions.code);
    return rows.map((r) => r.code);
  },

  async countActiveSuperAdmins(excludeUserId?: string): Promise<number> {
    const db = getDb();
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .innerJoin(userRoles, eq(users.id, userRoles.userId))
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(
        and(
          eq(roles.code, 'ceo_super_admin'),
          eq(users.status, 'active'),
          isNull(users.deletedAt),
          ...(excludeUserId ? [ne(users.id, excludeUserId)] : []),
        ),
      );
    return rows.length;
  },

  async listUnlinkedEmployees() {
    const db = getDb();
    const rows = await db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        email: employees.email,
        userId: employees.userId,
        departmentName: departments.name,
        designationName: designations.name,
      })
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .leftJoin(designations, eq(employees.designationId, designations.id))
      .where(isNull(employees.deletedAt))
      .orderBy(asc(employees.fullName));
    return rows;
  },

  async createUserWithRoles(input: {
    email: string;
    username?: string | null;
    fullName: string;
    phone: string | null;
    passwordHash: string;
    status: UserStatus;
    mustChangePassword: boolean;
    roleIds: string[];
    employeeId?: string | null;
    invitedAt?: Date | null;
    invitedByUserId?: string | null;
    actorUserId: string;
  }): Promise<string> {
    const db = getDb();
    return db.transaction(async (tx) => {
      if (input.employeeId) {
        const [emp] = await tx
          .select({ id: employees.id, userId: employees.userId })
          .from(employees)
          .where(and(eq(employees.id, input.employeeId), isNull(employees.deletedAt)))
          .limit(1);
        if (emp?.userId) {
          throw new ConflictError('Selected employee is already linked to another ERP user account.');
        }
      }

      const [created] = await tx
        .insert(users)
        .values({
          email: input.email.toLowerCase(),
          username: input.username ? input.username.toLowerCase() : null,
          fullName: input.fullName,
          phone: input.phone,
          passwordHash: input.passwordHash,
          status: input.status,
          mustChangePassword: input.mustChangePassword,
          invitedAt: input.invitedAt ?? null,
          invitedByUserId: input.invitedByUserId ?? null,
          passwordChangedAt: new Date(),
          createdBy: input.actorUserId,
          updatedBy: input.actorUserId,
        })
        .returning({ id: users.id });

      if (!created) {
        throw new Error('Failed to insert user');
      }

      await tx.insert(userRoles).values(
        input.roleIds.map((roleId) => ({
          userId: created.id,
          roleId,
          assignedBy: input.actorUserId,
        })),
      );

      if (input.employeeId) {
        await tx
          .update(employees)
          .set({ userId: created.id, updatedBy: input.actorUserId, updatedAt: new Date() })
          .where(eq(employees.id, input.employeeId));
      }

      return created.id;
    });
  },

  async updateUserWithRoles(
    userId: string,
    input: {
      fullName?: string;
      username?: string | null;
      phone?: string | null;
      status?: UserStatus;
      mustChangePassword?: boolean;
      roleIds?: string[];
      employeeId?: string | null;
      suspendedReason?: string | null;
      lockedReason?: string | null;
      clearLockout?: boolean;
      actorUserId: string;
      revokeSessions?: boolean;
      revokeReason?: string;
    },
  ): Promise<void> {
    const db = getDb();
    await db.transaction(async (tx) => {
      if (input.employeeId !== undefined) {
        if (input.employeeId) {
          const [targetEmp] = await tx
            .select({ id: employees.id, userId: employees.userId })
            .from(employees)
            .where(and(eq(employees.id, input.employeeId), isNull(employees.deletedAt)))
            .limit(1);
          if (targetEmp?.userId && targetEmp.userId !== userId) {
            throw new ConflictError('Selected employee is already linked to another ERP user account.');
          }
        }
        await tx
          .update(employees)
          .set({ userId: null, updatedBy: input.actorUserId, updatedAt: new Date() })
          .where(eq(employees.userId, userId));

        if (input.employeeId) {
          await tx
            .update(employees)
            .set({ userId, updatedBy: input.actorUserId, updatedAt: new Date() })
            .where(eq(employees.id, input.employeeId));
        }
      }

      await tx
        .update(users)
        .set({
          ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
          ...(input.username !== undefined
            ? { username: input.username ? input.username.toLowerCase() : null }
            : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.mustChangePassword !== undefined
            ? { mustChangePassword: input.mustChangePassword }
            : {}),
          ...(input.suspendedReason !== undefined
            ? { suspendedReason: input.suspendedReason }
            : {}),
          ...(input.lockedReason !== undefined ? { lockedReason: input.lockedReason } : {}),
          ...(input.clearLockout
            ? { failedLoginAttempts: 0, lockedUntil: null, lockedReason: null }
            : {}),
          updatedBy: input.actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));

      if (input.roleIds) {
        // Unchanged roles keep their row: its assignment time tells a permanent role from a temporary grant.
        await tx
          .delete(userRoles)
          .where(and(eq(userRoles.userId, userId), notInArray(userRoles.roleId, input.roleIds)));
        await tx
          .insert(userRoles)
          .values(
            input.roleIds.map((roleId) => ({
              userId,
              roleId,
              assignedBy: input.actorUserId,
            })),
          )
          .onConflictDoNothing();
      }

      if (input.revokeSessions) {
        await tx
          .update(userSessions)
          .set({
            revokedAt: new Date(),
            revokedByUserId: input.actorUserId,
            revokeReason: input.revokeReason ?? 'Account security update',
          })
          .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));
      }
    });
  },

  async archiveUser(userId: string, actorUserId: string): Promise<void> {
    const db = getDb();
    await db.transaction(async (tx) => {
      const now = new Date();
      await tx
        .update(users)
        .set({
          status: 'inactive',
          deletedAt: now,
          updatedBy: actorUserId,
          updatedAt: now,
        })
        .where(eq(users.id, userId));

      await tx
        .update(userSessions)
        .set({
          revokedAt: now,
          revokedByUserId: actorUserId,
          revokeReason: 'Account archived',
        })
        .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));
    });
  },

  async restoreUser(userId: string, actorUserId: string): Promise<void> {
    const db = getDb();
    await db
      .update(users)
      .set({
        deletedAt: null,
        status: 'active',
        suspendedReason: null,
        lockedReason: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));
  },

  async resetPassword(
    userId: string,
    passwordHash: string,
    mustChangePassword: boolean,
    actorUserId: string,
  ): Promise<void> {
    const db = getDb();
    await db.transaction(async (tx) => {
      const now = new Date();
      await tx
        .update(users)
        .set({
          passwordHash,
          mustChangePassword,
          passwordChangedAt: now,
          failedLoginAttempts: 0,
          lockedUntil: null,
          lockedReason: null,
          updatedBy: actorUserId,
          updatedAt: now,
        })
        .where(eq(users.id, userId));

      await tx
        .update(userSessions)
        .set({
          revokedAt: now,
          revokedByUserId: actorUserId,
          revokeReason: 'Admin password reset',
        })
        .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));
    });
  },

  async createInvitationRecord(
    userId: string,
    email: string,
    tokenHash: string,
    expiresAt: Date,
    actorUserId: string,
  ): Promise<void> {
    const db = getDb();
    await db.transaction(async (tx) => {
      const now = new Date();
      await tx
        .update(userInvitations)
        .set({ status: 'revoked', revokedAt: now })
        .where(and(eq(userInvitations.userId, userId), eq(userInvitations.status, 'pending')));

      await tx.insert(userInvitations).values({
        userId,
        email: email.toLowerCase(),
        tokenHash,
        status: 'pending',
        expiresAt,
        invitedByUserId: actorUserId,
      });

      await tx
        .update(users)
        .set({
          invitedAt: now,
          invitedByUserId: actorUserId,
          updatedBy: actorUserId,
          updatedAt: now,
        })
        .where(eq(users.id, userId));
    });
  },

  async revokePendingInvitations(userId: string): Promise<number> {
    const db = getDb();
    const updated = await db
      .update(userInvitations)
      .set({ status: 'revoked', revokedAt: new Date() })
      .where(and(eq(userInvitations.userId, userId), eq(userInvitations.status, 'pending')))
      .returning({ id: userInvitations.id });
    return updated.length;
  },

  async revokeAllUserSessions(
    userId: string,
    actorUserId: string,
    reason: string,
    userEmail?: string,
  ): Promise<number> {
    const db = getDb();
    const now = new Date();
    const revoked = await db
      .update(userSessions)
      .set({
        revokedAt: now,
        revokedByUserId: actorUserId,
        revokeReason: reason,
      })
      .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)))
      .returning({ id: userSessions.id });

    if (revoked.length > 0 && userEmail) {
      await db.insert(loginEvents).values({
        userId,
        email: userEmail,
        eventType: 'session_revoked',
        failureReason: `${reason} (${revoked.length} session(s) revoked)`,
      });
    }
    return revoked.length;
  },

  async listUserSessions(userId: string): Promise<UserSessionItem[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(userSessions)
      .where(eq(userSessions.userId, userId))
      .orderBy(desc(userSessions.createdAt))
      .limit(25);

    return rows.map((s) => ({
      id: s.id,
      userId: s.userId,
      ipAddress: s.ipAddress,
      userAgent: s.userAgent,
      deviceType: s.deviceType,
      deviceLabel: s.deviceLabel,
      expiresAt: s.expiresAt.toISOString(),
      revokedAt: s.revokedAt ? s.revokedAt.toISOString() : null,
      revokeReason: s.revokeReason,
      lastSeenAt: s.lastSeenAt.toISOString(),
      createdAt: s.createdAt.toISOString(),
    }));
  },

  async listUserLoginHistory(userId: string): Promise<LoginEventItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        ev: loginEvents,
        userName: users.fullName,
      })
      .from(loginEvents)
      .leftJoin(users, eq(loginEvents.userId, users.id))
      .where(eq(loginEvents.userId, userId))
      .orderBy(desc(loginEvents.createdAt))
      .limit(50);

    return rows.map((r) => ({
      id: r.ev.id,
      userId: r.ev.userId,
      userName: r.userName ?? null,
      email: r.ev.email,
      eventType: r.ev.eventType,
      ipAddress: r.ev.ipAddress,
      userAgent: r.ev.userAgent,
      failureReason: r.ev.failureReason,
      requestId: r.ev.requestId,
      createdAt: r.ev.createdAt.toISOString(),
    }));
  },

  async listUserActivity(userId: string) {
    const db = getDb();
    const rows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.actorUserId, userId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(50);

    return rows.map((a) => ({
      id: a.id,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId,
      ipAddress: a.ipAddress,
      requestId: a.requestId,
      createdAt: a.createdAt.toISOString(),
    }));
  },

  async logSecurityEvent(input: {
    eventType: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    userId?: string | null;
    ipAddress?: string | null;
    description: string;
    metadataJson?: unknown;
  }): Promise<void> {
    const db = getDb();
    await db
      .insert(securityEvents)
      .values({
        eventType: input.eventType,
        severity: input.severity,
        userId: input.userId ?? null,
        ipAddress: input.ipAddress ?? null,
        description: input.description,
        metadataJson: input.metadataJson ?? null,
      })
      .catch(() => {});
  },

  generateInviteToken(): { rawToken: string; tokenHash: string } {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    return { rawToken, tokenHash };
  },
};
