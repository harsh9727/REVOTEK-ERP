import { and, eq, gt, inArray, isNull } from 'drizzle-orm';
import { getDb } from '../../db/index.js';
import {
  loginEvents,
  permissions,
  rolePermissions,
  roles,
  userRoles,
  userSessions,
  users,
} from '../../db/schema/index.js';
import type { AuthContext } from './auth.context.js';

export const authRepository = {
  async findUserByEmail(email: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(users)
      .where(and(eq(users.email, email.toLowerCase()), isNull(users.deletedAt)))
      .limit(1);
    return row ?? null;
  },

  async findUserById(userId: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);
    return row ?? null;
  },

  async getUserRolesAndPermissions(userId: string) {
    const db = getDb();
    const userRoleRows = await db
      .select({
        id: roles.id,
        code: roles.code,
        name: roles.name,
      })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(and(eq(userRoles.userId, userId), eq(roles.isActive, true)));

    if (userRoleRows.length === 0) {
      return { roles: [], permissions: [] as string[] };
    }

    const roleIds = userRoleRows.map((r) => r.id);
    const permRows = await db
      .select({ code: permissions.code })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(inArray(rolePermissions.roleId, roleIds));

    const uniquePermissions = Array.from(new Set(permRows.map((p) => p.code)));
    return { roles: userRoleRows, permissions: uniquePermissions };
  },

  async createSession(input: {
    userId: string;
    tokenHash: string;
    csrfToken: string;
    ipAddress: string | null;
    userAgent: string | null;
    expiresAt: Date;
  }) {
    const db = getDb();
    const [session] = await db
      .insert(userSessions)
      .values(input)
      .returning();
    return session;
  },

  async findActiveSessionContext(
    tokenHash: string,
  ): Promise<Omit<AuthContext, 'authScheme'> | null> {
    const db = getDb();
    const now = new Date();
    const [row] = await db
      .select({
        sessionId: userSessions.id,
        csrfToken: userSessions.csrfToken,
        userId: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        status: users.status,
        mustChangePassword: users.mustChangePassword,
        lastLoginAt: users.lastLoginAt,
      })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .where(
        and(
          eq(userSessions.tokenHash, tokenHash),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, now),
          isNull(users.deletedAt),
        ),
      )
      .limit(1);

    if (!row) return null;

    const { roles: userRoleRows, permissions: userPerms } =
      await this.getUserRolesAndPermissions(row.userId);

    return {
      sessionId: row.sessionId,
      csrfToken: row.csrfToken,
      user: {
        id: row.userId,
        email: row.email,
        fullName: row.fullName,
        phone: row.phone,
        status: row.status,
        mustChangePassword: row.mustChangePassword,
        lastLoginAt: row.lastLoginAt ? row.lastLoginAt.toISOString() : null,
      },
      roles: userRoleRows,
      permissions: userPerms,
    };
  },

  async revokeSessionById(sessionId: string): Promise<void> {
    const db = getDb();
    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(eq(userSessions.id, sessionId));
  },

  async revokeAllUserSessions(userId: string): Promise<void> {
    const db = getDb();
    await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));
  },

  async recordLoginSuccess(userId: string): Promise<void> {
    const db = getDb();
    await db
      .update(users)
      .set({
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));
  },

  async recordLoginFailure(userId: string, attempts: number, lockedUntil: Date | null): Promise<void> {
    const db = getDb();
    await db
      .update(users)
      .set({
        failedLoginAttempts: attempts,
        lockedUntil,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));
  },

  async updateUserPassword(userId: string, passwordHash: string): Promise<void> {
    const db = getDb();
    await db
      .update(users)
      .set({
        passwordHash,
        mustChangePassword: false,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));
  },

  async insertLoginEvent(input: {
    userId: string | null;
    email: string;
    eventType: 'login_success' | 'login_failed' | 'logout' | 'session_revoked';
    ipAddress: string | null;
    userAgent: string | null;
    failureReason?: string | null;
    requestId?: string | null;
  }): Promise<void> {
    const db = getDb();
    await db.insert(loginEvents).values({
      userId: input.userId,
      email: input.email,
      eventType: input.eventType,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
      failureReason: input.failureReason ?? null,
      requestId: input.requestId ?? null,
    });
  },
};
