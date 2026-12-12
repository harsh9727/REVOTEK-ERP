import { and, desc, eq, exists, gt, ilike, inArray, isNull, lt, or } from 'drizzle-orm';
import type { AuthEmployeeSummary, UserDeviceSessionItem } from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  departments,
  designations,
  employees,
  loginEvents,
  passwordResetTokens,
  permissions,
  rolePermissions,
  roles,
  userInvitations,
  userRefreshTokens,
  userRoles,
  userSessions,
  users,
} from '../../db/schema/index.js';
import type { AuthContext } from './auth.context.js';

/** Active users, and invited users whose invitation is still open, may sign in or set a password. */
function mayUseAccount(now: Date) {
  return or(
    eq(users.status, 'active'),
    and(
      eq(users.status, 'invited'),
      exists(
        getDb()
          .select({ id: userInvitations.id })
          .from(userInvitations)
          .where(
            and(
              eq(userInvitations.userId, users.id),
              eq(userInvitations.status, 'pending'),
              gt(userInvitations.expiresAt, now),
            ),
          ),
      ),
    ),
  );
}

export const authRepository = {
  async hasOpenInvitation(userId: string): Promise<boolean> {
    const db = getDb();
    const [row] = await db
      .select({ id: userInvitations.id })
      .from(userInvitations)
      .where(
        and(
          eq(userInvitations.userId, userId),
          eq(userInvitations.status, 'pending'),
          gt(userInvitations.expiresAt, new Date()),
        ),
      )
      .limit(1);
    return Boolean(row);
  },

  /** Activates an invited user on their first successful sign-in. False when the invitation is gone. */
  async acceptInvitation(userId: string): Promise<boolean> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const now = new Date();
      const accepted = await tx
        .update(userInvitations)
        .set({ status: 'accepted', acceptedAt: now })
        .where(
          and(
            eq(userInvitations.userId, userId),
            eq(userInvitations.status, 'pending'),
            gt(userInvitations.expiresAt, now),
          ),
        )
        .returning({ id: userInvitations.id });
      if (accepted.length === 0) return false;
      const activated = await tx
        .update(users)
        .set({ status: 'active', updatedAt: now })
        .where(and(eq(users.id, userId), eq(users.status, 'invited')))
        .returning({ id: users.id });
      return activated.length > 0;
    });
  },

  async findUserByEmail(email: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(users)
      .where(and(eq(users.email, email.toLowerCase()), isNull(users.deletedAt)))
      .limit(1);
    return row ?? null;
  },

  async findUserByLoginIdentifier(identifier: string) {
    const clean = identifier.trim();
    if (!clean) return null;
    if (clean.includes('@')) {
      return this.findUserByEmail(clean.toLowerCase());
    }

    const db = getDb();
    const digitsOnly = clean.replace(/\D/g, '');
    const phoneConds = [eq(users.phone, clean)];
    if (digitsOnly.length >= 10) {
      const tail10 = digitsOnly.slice(-10);
      phoneConds.push(eq(users.phone, tail10));
      phoneConds.push(eq(users.phone, `+91${tail10}`));
    }

    const [byPhone] = await db
      .select()
      .from(users)
      .where(and(or(...phoneConds)!, isNull(users.deletedAt)))
      .limit(1);
    if (byPhone) return byPhone;

    const [byEmp] = await db
      .select({ user: users })
      .from(employees)
      .innerJoin(users, eq(employees.userId, users.id))
      .where(
        and(
          ilike(employees.employeeCode, clean),
          isNull(employees.deletedAt),
          isNull(users.deletedAt),
        ),
      )
      .limit(1);
    return byEmp?.user ?? null;
  },

  async findEmployeeSummaryByUserId(userId: string): Promise<AuthEmployeeSummary | null> {
    const db = getDb();
    const [row] = await db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        departmentId: employees.departmentId,
        departmentName: departments.name,
        designationId: employees.designationId,
        designationName: designations.name,
        status: employees.status,
        profileMediaId: employees.profileMediaId,
      })
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .leftJoin(designations, eq(employees.designationId, designations.id))
      .where(and(eq(employees.userId, userId), isNull(employees.deletedAt)))
      .limit(1);

    if (!row) return null;
    return {
      id: row.id,
      employeeCode: row.employeeCode,
      fullName: row.fullName,
      departmentId: row.departmentId ?? null,
      departmentName: row.departmentName ?? null,
      designationId: row.designationId ?? null,
      designationName: row.designationName ?? null,
      status: row.status,
      profileMediaId: row.profileMediaId ?? null,
    };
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
    deviceType?: string;
    deviceLabel?: string | null;
    deviceId?: string | null;
    refreshTokenHash?: string | null;
    refreshExpiresAt?: Date | null;
  }) {
    const db = getDb();
    if (input.refreshTokenHash && input.refreshExpiresAt) {
      return db.transaction(async (tx) => {
        const [session] = await tx
          .insert(userSessions)
          .values({
            userId: input.userId,
            tokenHash: input.tokenHash,
            csrfToken: input.csrfToken,
            ipAddress: input.ipAddress,
            userAgent: input.userAgent,
            expiresAt: input.expiresAt,
            ...(input.deviceType ? { deviceType: input.deviceType } : {}),
            ...(input.deviceLabel !== undefined ? { deviceLabel: input.deviceLabel } : {}),
            ...(input.deviceId !== undefined ? { deviceId: input.deviceId } : {}),
            refreshTokenHash: input.refreshTokenHash,
            refreshExpiresAt: input.refreshExpiresAt,
          })
          .returning();

        await tx.insert(userRefreshTokens).values({
          sessionId: session!.id,
          userId: input.userId,
          tokenHash: input.refreshTokenHash!,
          expiresAt: input.refreshExpiresAt!,
        });

        return session;
      });
    }

    const [session] = await db
      .insert(userSessions)
      .values({
        userId: input.userId,
        tokenHash: input.tokenHash,
        csrfToken: input.csrfToken,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        expiresAt: input.expiresAt,
        ...(input.deviceType ? { deviceType: input.deviceType } : {}),
        ...(input.deviceLabel !== undefined ? { deviceLabel: input.deviceLabel } : {}),
        ...(input.deviceId !== undefined ? { deviceId: input.deviceId } : {}),
        ...(input.refreshTokenHash !== undefined ? { refreshTokenHash: input.refreshTokenHash } : {}),
        ...(input.refreshExpiresAt !== undefined ? { refreshExpiresAt: input.refreshExpiresAt } : {}),
      })
      .returning();
    return session;
  },

  async findSessionByRefreshTokenHash(refreshTokenHash: string) {
    const db = getDb();
    const [tokenRow] = await db
      .select({
        refreshTokenRecord: userRefreshTokens,
        session: userSessions,
        user: users,
      })
      .from(userRefreshTokens)
      .innerJoin(userSessions, eq(userRefreshTokens.sessionId, userSessions.id))
      .innerJoin(users, eq(userSessions.userId, users.id))
      .where(and(eq(userRefreshTokens.tokenHash, refreshTokenHash), isNull(users.deletedAt)))
      .limit(1);

    if (tokenRow) {
      return tokenRow;
    }

    const [legacyRow] = await db
      .select({
        session: userSessions,
        user: users,
      })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .where(and(eq(userSessions.refreshTokenHash, refreshTokenHash), isNull(users.deletedAt)))
      .limit(1);

    return legacyRow ? { ...legacyRow, refreshTokenRecord: null } : null;
  },

  async rotateMobileSessionToken(input: {
    sessionId: string;
    userId: string;
    presentedRefreshTokenId?: string | null;
    expectedRefreshTokenHash: string;
    nextTokenHash: string;
    nextExpiresAt: Date;
    nextRefreshTokenHash: string;
    nextRefreshExpiresAt: Date;
    ipAddress: string | null;
    userAgent: string | null;
    deviceLabel?: string | null;
  }): Promise<{ status: 'rotated'; sessionId: string } | { status: 'reuse_detected' | 'session_revoked' }> {
    const db = getDb();
    const now = new Date();
    try {
      return await db.transaction(async (tx) => {
        if (input.presentedRefreshTokenId) {
          const [consumed] = await tx
            .update(userRefreshTokens)
            .set({ consumedAt: now })
            .where(
              and(
                eq(userRefreshTokens.id, input.presentedRefreshTokenId),
                isNull(userRefreshTokens.consumedAt),
                isNull(userRefreshTokens.revokedAt),
              ),
            )
            .returning({ id: userRefreshTokens.id });

          if (!consumed) {
            const [existingToken] = await tx
              .select({
                consumedAt: userRefreshTokens.consumedAt,
                revokedAt: userRefreshTokens.revokedAt,
              })
              .from(userRefreshTokens)
              .where(eq(userRefreshTokens.id, input.presentedRefreshTokenId))
              .limit(1);

            if (existingToken?.revokedAt && !existingToken.consumedAt) {
              return { status: 'session_revoked' as const };
            }
            return { status: 'reuse_detected' as const };
          }
        }

        const [updatedSession] = await tx
          .update(userSessions)
          .set({
            tokenHash: input.nextTokenHash,
            expiresAt: input.nextExpiresAt,
            refreshTokenHash: input.nextRefreshTokenHash,
            refreshExpiresAt: input.nextRefreshExpiresAt,
            lastRefreshedAt: now,
            lastSeenAt: now,
            ipAddress: input.ipAddress,
            userAgent: input.userAgent,
            ...(input.deviceLabel !== undefined ? { deviceLabel: input.deviceLabel } : {}),
          })
          .where(
            and(
              eq(userSessions.id, input.sessionId),
              eq(userSessions.refreshTokenHash, input.expectedRefreshTokenHash),
              isNull(userSessions.revokedAt),
            ),
          )
          .returning({ id: userSessions.id });

        if (!updatedSession) {
          throw new Error('REFRESH_SESSION_CAS_CONFLICT');
        }

        const [replacement] = await tx
          .insert(userRefreshTokens)
          .values({
            sessionId: input.sessionId,
            userId: input.userId,
            tokenHash: input.nextRefreshTokenHash,
            expiresAt: input.nextRefreshExpiresAt,
          })
          .returning({ id: userRefreshTokens.id });

        if (input.presentedRefreshTokenId && replacement) {
          await tx
            .update(userRefreshTokens)
            .set({ replacedById: replacement.id })
            .where(eq(userRefreshTokens.id, input.presentedRefreshTokenId));
        }

        return { status: 'rotated' as const, sessionId: updatedSession.id };
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'REFRESH_SESSION_CAS_CONFLICT') {
        return { status: 'reuse_detected' as const };
      }
      throw err;
    }
  },

  async listActiveUserSessions(
    userId: string,
    currentSessionId: string,
  ): Promise<UserDeviceSessionItem[]> {
    const db = getDb();
    const now = new Date();
    const rows = await db
      .select()
      .from(userSessions)
      .where(
        and(
          eq(userSessions.userId, userId),
          isNull(userSessions.revokedAt),
          or(
            and(isNull(userSessions.refreshExpiresAt), gt(userSessions.expiresAt, now)),
            gt(userSessions.refreshExpiresAt, now),
          ),
        ),
      )
      .orderBy(desc(userSessions.lastSeenAt));

    return rows.map((s) => ({
      id: s.id,
      deviceType: s.deviceType,
      deviceLabel: s.deviceLabel ?? null,
      deviceId: s.deviceId ?? null,
      ipAddress: s.ipAddress ?? null,
      lastSeenAt: s.lastSeenAt.toISOString(),
      lastRefreshedAt: s.lastRefreshedAt ? s.lastRefreshedAt.toISOString() : null,
      expiresAt: s.expiresAt.toISOString(),
      refreshExpiresAt: s.refreshExpiresAt ? s.refreshExpiresAt.toISOString() : null,
      createdAt: s.createdAt.toISOString(),
      isCurrent: s.id === currentSessionId,
    }));
  },

  async revokeUserSessionOwned(
    sessionId: string,
    userId: string,
    reason = 'user_revoked',
  ): Promise<boolean> {
    const db = getDb();
    const now = new Date();
    return db.transaction(async (tx) => {
      const updated = await tx
        .update(userSessions)
        .set({
          revokedAt: now,
          revokedByUserId: userId,
          revokeReason: reason,
        })
        .where(
          and(
            eq(userSessions.id, sessionId),
            eq(userSessions.userId, userId),
            isNull(userSessions.revokedAt),
          ),
        )
        .returning({ id: userSessions.id });

      if (updated.length > 0) {
        await tx
          .update(userRefreshTokens)
          .set({ revokedAt: now })
          .where(and(eq(userRefreshTokens.sessionId, sessionId), isNull(userRefreshTokens.revokedAt)));
      }

      return updated.length > 0;
    });
  },

  async revokeSessionFamily(
    sessionId: string,
    reason = 'refresh_token_reuse_detected',
  ): Promise<void> {
    const db = getDb();
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(userSessions)
        .set({ revokedAt: now, revokeReason: reason })
        .where(and(eq(userSessions.id, sessionId), isNull(userSessions.revokedAt)));

      await tx
        .update(userRefreshTokens)
        .set({ revokedAt: now })
        .where(and(eq(userRefreshTokens.sessionId, sessionId), isNull(userRefreshTokens.revokedAt)));
    });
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
        sessionRefreshExpiresAt: userSessions.refreshExpiresAt,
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
      sessionRefreshExpiresAt: row.sessionRefreshExpiresAt,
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

  async revokeSessionById(sessionId: string, reason = 'logout'): Promise<void> {
    const db = getDb();
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(userSessions)
        .set({ revokedAt: now, revokeReason: reason })
        .where(and(eq(userSessions.id, sessionId), isNull(userSessions.revokedAt)));

      await tx
        .update(userRefreshTokens)
        .set({ revokedAt: now })
        .where(and(eq(userRefreshTokens.sessionId, sessionId), isNull(userRefreshTokens.revokedAt)));
    });
  },

  async touchSessionLastSeen(sessionId: string): Promise<void> {
    const db = getDb();
    await db
      .update(userSessions)
      .set({ lastSeenAt: new Date() })
      .where(eq(userSessions.id, sessionId));
  },

  async revokeAllUserSessions(userId: string, reason = 'revoke_all'): Promise<void> {
    const db = getDb();
    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(userSessions)
        .set({ revokedAt: now, revokeReason: reason })
        .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));

      await tx
        .update(userRefreshTokens)
        .set({ revokedAt: now })
        .where(and(eq(userRefreshTokens.userId, userId), isNull(userRefreshTokens.revokedAt)));
    });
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
          mayUseAccount(now),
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
          mayUseAccount(now),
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
        .set({ revokedAt: now, revokeReason: 'password_reset' })
        .where(and(eq(userSessions.userId, input.userId), isNull(userSessions.revokedAt)));

      await tx
        .update(userRefreshTokens)
        .set({ revokedAt: now })
        .where(and(eq(userRefreshTokens.userId, input.userId), isNull(userRefreshTokens.revokedAt)));

      return true;
    });
  },
};
