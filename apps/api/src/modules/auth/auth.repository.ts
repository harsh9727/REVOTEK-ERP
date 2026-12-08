import { and, desc, eq, gt, inArray, isNull, lt } from 'drizzle-orm';
import { getDb } from '../../db/index.js';
import {
  loginEvents,
  passwordResetTokens,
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
      .where(and(eq(userRoles.userId, userId), eq(roles.isActive, true), isNull(roles.deletedAt)));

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
        sessionCreatedAt: userSessions.createdAt,
        sessionLastSeenAt: userSessions.lastSeenAt,
        csrfToken: userSessions.csrfToken,
        userId: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        status: users.status,
        mustChangePassword: users.mustChangePassword,
        lastLoginAt: users.lastLoginAt,
        passwordChangedAt: users.passwordChangedAt,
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
    if (
      row.passwordChangedAt &&
      row.sessionCreatedAt &&
      row.sessionCreatedAt < row.passwordChangedAt
    ) {
      return null;
    }

    const { roles: userRoleRows, permissions: userPerms } =
      await this.getUserRolesAndPermissions(row.userId);

    return {
      sessionId: row.sessionId,
      sessionLastSeenAt: row.sessionLastSeenAt,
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

  async touchSessionLastSeen(sessionId: string): Promise<void> {
    const db = getDb();
    await db
      .update(userSessions)
      .set({ lastSeenAt: new Date() })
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
    const now = new Date();
    await db
      .update(users)
      .set({
        passwordHash,
        mustChangePassword: false,
        passwordChangedAt: now,
        updatedAt: now,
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

  async createPasswordResetOtp(input: {
    userId: string;
    tokenHash: string;
    requestedIp: string | null;
    expiresAt: Date;
    purpose?: string;
  }): Promise<string> {
    const db = getDb();
    const purpose = input.purpose ?? 'password_reset';
    return db.transaction(async (tx) => {
      const now = new Date();
      await tx
        .update(passwordResetTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(passwordResetTokens.userId, input.userId),
            eq(passwordResetTokens.purpose, purpose),
            isNull(passwordResetTokens.usedAt),
          ),
        );

      const [inserted] = await tx
        .insert(passwordResetTokens)
        .values({
          userId: input.userId,
          purpose,
          tokenType: 'otp',
          tokenHash: input.tokenHash,
          attempts: 0,
          requestedIp: input.requestedIp,
          expiresAt: input.expiresAt,
        })
        .returning({ id: passwordResetTokens.id });

      if (!inserted) {
        throw new Error('Failed to create password reset OTP record');
      }

      return inserted.id;
    });
  },

  async deletePasswordResetTokenById(tokenId: string): Promise<void> {
    const db = getDb();
    await db.delete(passwordResetTokens).where(eq(passwordResetTokens.id, tokenId));
  },

  async purgeExpiredPasswordResetTokens(): Promise<void> {
    const db = getDb();
    const cutoff = new Date(Date.now() - 24 * 60 * 60_000);
    await db.delete(passwordResetTokens).where(lt(passwordResetTokens.expiresAt, cutoff));
  },

  async findActivePasswordResetOtpByEmail(
    email: string,
    purpose = 'password_reset',
  ): Promise<{
    tokenId: string;
    userId: string;
    email: string;
    tokenHash: string;
    attempts: number;
  } | null> {
    const db = getDb();
    const now = new Date();
    const [row] = await db
      .select({
        tokenId: passwordResetTokens.id,
        userId: users.id,
        email: users.email,
        tokenHash: passwordResetTokens.tokenHash,
        attempts: passwordResetTokens.attempts,
      })
      .from(passwordResetTokens)
      .innerJoin(users, eq(passwordResetTokens.userId, users.id))
      .where(
        and(
          eq(users.email, email.toLowerCase()),
          isNull(users.deletedAt),
          eq(users.status, 'active'),
          eq(passwordResetTokens.purpose, purpose),
          eq(passwordResetTokens.tokenType, 'otp'),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, now),
        ),
      )
      .orderBy(desc(passwordResetTokens.createdAt))
      .limit(1);

    return row ?? null;
  },

  async recordOtpAttemptFailure(
    tokenId: string,
    nextAttempts: number,
    invalidate: boolean,
  ): Promise<void> {
    const db = getDb();
    await db
      .update(passwordResetTokens)
      .set({
        attempts: nextAttempts,
        ...(invalidate ? { usedAt: new Date() } : {}),
      })
      .where(eq(passwordResetTokens.id, tokenId));
  },

  async consumeOtpAndCreateResetGrant(input: {
    otpTokenId: string;
    userId: string;
    grantTokenHash: string;
    requestedIp: string | null;
    expiresAt: Date;
    purpose?: string;
  }): Promise<boolean> {
    const db = getDb();
    const purpose = input.purpose ?? 'password_reset';
    return db.transaction(async (tx) => {
      const now = new Date();
      const consumed = await tx
        .update(passwordResetTokens)
        .set({ verifiedAt: now, usedAt: now })
        .where(
          and(eq(passwordResetTokens.id, input.otpTokenId), isNull(passwordResetTokens.usedAt)),
        )
        .returning({ id: passwordResetTokens.id });

      if (consumed.length === 0) {
        return false;
      }

      await tx.insert(passwordResetTokens).values({
        userId: input.userId,
        purpose,
        tokenType: 'reset_grant',
        tokenHash: input.grantTokenHash,
        attempts: 0,
        requestedIp: input.requestedIp,
        verifiedAt: now,
        expiresAt: input.expiresAt,
      });

      return true;
    });
  },

  async findActivePasswordResetToken(
    tokenHash: string,
    purpose = 'password_reset',
  ): Promise<{
    tokenId: string;
    userId: string;
    email: string;
    fullName: string;
    expiresAt: Date;
  } | null> {
    const db = getDb();
    const now = new Date();
    const [row] = await db
      .select({
        tokenId: passwordResetTokens.id,
        userId: users.id,
        email: users.email,
        fullName: users.fullName,
        expiresAt: passwordResetTokens.expiresAt,
      })
      .from(passwordResetTokens)
      .innerJoin(users, eq(passwordResetTokens.userId, users.id))
      .where(
        and(
          eq(passwordResetTokens.purpose, purpose),
          eq(passwordResetTokens.tokenType, 'reset_grant'),
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, now),
          isNull(users.deletedAt),
          eq(users.status, 'active'),
        ),
      )
      .limit(1);

    return row ?? null;
  },

  async completePasswordReset(input: {
    tokenId: string;
    userId: string;
    passwordHash: string;
    purpose?: string;
  }): Promise<boolean> {
    const db = getDb();
    const purpose = input.purpose ?? 'password_reset';
    return db.transaction(async (tx) => {
      const now = new Date();
      const consumed = await tx
        .update(passwordResetTokens)
        .set({ usedAt: now })
        .where(and(eq(passwordResetTokens.id, input.tokenId), isNull(passwordResetTokens.usedAt)))
        .returning({ id: passwordResetTokens.id });

      if (consumed.length === 0) {
        return false;
      }

      await tx
        .update(passwordResetTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(passwordResetTokens.userId, input.userId),
            eq(passwordResetTokens.purpose, purpose),
            isNull(passwordResetTokens.usedAt),
          ),
        );

      await tx
        .update(users)
        .set({
          passwordHash: input.passwordHash,
          mustChangePassword: false,
          passwordChangedAt: now,
          failedLoginAttempts: 0,
          lockedUntil: null,
          updatedAt: now,
        })
        .where(eq(users.id, input.userId));

      await tx
        .update(userSessions)
        .set({ revokedAt: now })
        .where(and(eq(userSessions.userId, input.userId), isNull(userSessions.revokedAt)));

      return true;
    });
  },
};
