import { and, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { ListUsersQuery, UserListItem, UserStatus } from '@revotek/shared';
import { getDb } from '../../db/index.js';
import { roles, userRoles, userSessions, users } from '../../db/schema/index.js';

const SORT_COLUMN_MAP = {
  fullName: users.fullName,
  email: users.email,
  status: users.status,
  createdAt: users.createdAt,
  lastLoginAt: users.lastLoginAt,
} as const;

export const usersRepository = {
  async list(query: ListUsersQuery): Promise<{ items: UserListItem[]; totalItems: number }> {
    const db = getDb();
    const conditions: SQL[] = [isNull(users.deletedAt)];

    if (query.status !== 'all') {
      conditions.push(eq(users.status, query.status));
    }

    if (query.search) {
      const pattern = `%${query.search}%`;
      const searchCond = or(
        ilike(users.fullName, pattern),
        ilike(users.email, pattern),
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

    const whereClause = and(...conditions);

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
        fullName: users.fullName,
        phone: users.phone,
        status: users.status,
        mustChangePassword: users.mustChangePassword,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(whereClause)
      .orderBy(orderExpr)
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    const userIds = rows.map((r) => r.id);
    const assignedRoles = await db
      .select({
        userId: userRoles.userId,
        id: roles.id,
        code: roles.code,
        name: roles.name,
      })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(inArray(userRoles.userId, userIds));

    const rolesByUser = new Map<string, Array<{ id: string; code: string; name: string }>>();
    for (const row of assignedRoles) {
      const list = rolesByUser.get(row.userId) ?? [];
      list.push({ id: row.id, code: row.code, name: row.name });
      rolesByUser.set(row.userId, list);
    }

    const items: UserListItem[] = rows.map((row) => ({
      id: row.id,
      email: row.email,
      fullName: row.fullName,
      phone: row.phone,
      status: row.status,
      mustChangePassword: row.mustChangePassword,
      lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      roles: rolesByUser.get(row.id) ?? [],
    }));

    return { items, totalItems };
  },

  async findById(userId: string): Promise<UserListItem | null> {
    const db = getDb();
    const [row] = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        status: users.status,
        mustChangePassword: users.mustChangePassword,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);

    if (!row) return null;

    const assignedRoles = await db
      .select({
        id: roles.id,
        code: roles.code,
        name: roles.name,
      })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(eq(userRoles.userId, row.id));

    return {
      id: row.id,
      email: row.email,
      fullName: row.fullName,
      phone: row.phone,
      status: row.status,
      mustChangePassword: row.mustChangePassword,
      lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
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

  async countValidRoles(roleIds: string[]): Promise<number> {
    if (roleIds.length === 0) return 0;
    const db = getDb();
    const rows = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(inArray(roles.id, roleIds), eq(roles.isActive, true)));
    return rows.length;
  },

  async createUserWithRoles(input: {
    email: string;
    fullName: string;
    phone: string | null;
    passwordHash: string;
    status: UserStatus;
    mustChangePassword: boolean;
    roleIds: string[];
    actorUserId: string;
  }): Promise<string> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({
          email: input.email.toLowerCase(),
          fullName: input.fullName,
          phone: input.phone,
          passwordHash: input.passwordHash,
          status: input.status,
          mustChangePassword: input.mustChangePassword,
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

      return created.id;
    });
  },

  async updateUserWithRoles(
    userId: string,
    input: {
      fullName?: string;
      phone?: string | null;
      status?: UserStatus;
      mustChangePassword?: boolean;
      roleIds?: string[];
      actorUserId: string;
      revokeSessions?: boolean;
    },
  ): Promise<void> {
    const db = getDb();
    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({
          ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.mustChangePassword !== undefined
            ? { mustChangePassword: input.mustChangePassword }
            : {}),
          updatedBy: input.actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(users.id, userId));

      if (input.roleIds) {
        await tx.delete(userRoles).where(eq(userRoles.userId, userId));
        await tx.insert(userRoles).values(
          input.roleIds.map((roleId) => ({
            userId,
            roleId,
            assignedBy: input.actorUserId,
          })),
        );
      }

      if (input.revokeSessions) {
        await tx
          .update(userSessions)
          .set({ revokedAt: new Date() })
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
        .set({ revokedAt: now })
        .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));
    });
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
          failedLoginAttempts: 0,
          lockedUntil: null,
          updatedBy: actorUserId,
          updatedAt: now,
        })
        .where(eq(users.id, userId));

      await tx
        .update(userSessions)
        .set({ revokedAt: now })
        .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));
    });
  },
};
