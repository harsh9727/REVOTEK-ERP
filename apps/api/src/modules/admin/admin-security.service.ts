import { and, desc, eq, gte, ilike, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import type {
  AdminSecurityPolicy,
  LoginEventItem,
  SecurityEventItem,
  UserSessionItem,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  loginEvents,
  mobileIdempotencyKeys,
  passwordResetTokens,
  roles,
  securityEvents,
  userRefreshTokens,
  userRoles,
  userSessions,
  users,
} from '../../db/schema/index.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { adminRepository } from './admin.repository.js';

export const DEFAULT_SECURITY_POLICY: AdminSecurityPolicy = {
  minPasswordLength: 8,
  requireSpecialChar: true,
  passwordExpiryDays: 90,
  maxFailedLoginAttempts: 5,
  lockoutDurationMinutes: 30,
  sessionTimeoutMinutes: 480,
  enforceMustChangePassword: true,
  otpExpiryMinutes: 10,
  sendLoginAlertEmail: false,
  mfaReadinessEnabled: true,
};

interface SecurityActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

function parseDeviceLabel(userAgent: string | null): string {
  if (!userAgent) return 'Unknown Client';
  if (/mobile|android|iphone|ipad/i.test(userAgent)) return 'Mobile Browser / Client';
  if (/postman|insomnia|curl/i.test(userAgent)) return 'API Client';
  if (/chrome|edg|firefox|safari/i.test(userAgent)) return 'Desktop Web Browser';
  return userAgent.slice(0, 80);
}

let cachedSecurityPolicy: { value: AdminSecurityPolicy; expiresAt: number } | null = null;
const SECURITY_POLICY_TTL_MS = 30_000;

export const adminSecurityService = {
  async getSecurityPolicy(): Promise<AdminSecurityPolicy> {
    if (cachedSecurityPolicy && cachedSecurityPolicy.expiresAt > Date.now()) {
      return cachedSecurityPolicy.value;
    }
    const raw = await adminRepository.getSetting('security_policy', DEFAULT_SECURITY_POLICY);
    const merged = { ...DEFAULT_SECURITY_POLICY, ...raw };
    cachedSecurityPolicy = { value: merged, expiresAt: Date.now() + SECURITY_POLICY_TTL_MS };
    return merged;
  },

  async updateSecurityPolicy(
    input: AdminSecurityPolicy,
    meta: SecurityActorMeta,
  ): Promise<AdminSecurityPolicy> {
    cachedSecurityPolicy = null;
    const before = await this.getSecurityPolicy();
    const updated = await adminRepository.upsertSetting(
      'security_policy',
      input,
      'Revotek ERP authentication, lockout, and password policy settings',
      meta.actorUserId,
    );
    cachedSecurityPolicy = {
      value: { ...DEFAULT_SECURITY_POLICY, ...updated },
      expiresAt: Date.now() + SECURITY_POLICY_TTL_MS,
    };

    const sysConfig = await adminRepository.getSystemConfig();
    if (sysConfig.sessionTimeoutMinutes !== input.sessionTimeoutMinutes) {
      await adminRepository.updateSystemConfig(
        {
          ...sysConfig,
          sessionTimeoutMinutes: input.sessionTimeoutMinutes,
        },
        meta.actorUserId,
      );
    }

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'admin.security_policy_update',
      entityType: 'system_setting',
      entityId: 'security_policy',
      beforeData: before,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return updated;
  },

  async assertPasswordMeetsPolicy(password: string): Promise<void> {
    const policy = await this.getSecurityPolicy().catch(() => DEFAULT_SECURITY_POLICY);
    if (password.length < policy.minPasswordLength) {
      throw new BadRequestError(
        `Password must be at least ${policy.minPasswordLength} characters per security policy`,
      );
    }
    if (policy.requireSpecialChar && !/[^A-Za-z0-9]/.test(password)) {
      throw new BadRequestError(
        'Password must contain at least one special character per security policy',
      );
    }
  },

  async recordSecurityEvent(input: {
    eventType: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    userId?: string | null;
    userEmail?: string | null;
    ipAddress?: string | null;
    description: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    const db = getDb();
    await db.insert(securityEvents).values({
      eventType: input.eventType,
      severity: input.severity,
      userId: input.userId ?? null,
      ipAddress: input.ipAddress ?? null,
      description: input.description,
      metadataJson: input.metadata
        ? { ...input.metadata, ...(input.userEmail ? { userEmail: input.userEmail } : {}) }
        : input.userEmail
          ? { userEmail: input.userEmail }
          : null,
    });
  },

  async listLoginEvents(query: {
    page: number;
    pageSize: number;
    eventType?: string;
    search?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<{ items: LoginEventItem[]; totalItems: number }> {
    const db = getDb();
    const conds = [];
    if (
      query.eventType === 'login_success' ||
      query.eventType === 'login_failed' ||
      query.eventType === 'logout' ||
      query.eventType === 'session_revoked'
    ) {
      conds.push(eq(loginEvents.eventType, query.eventType));
    }
    if (query.search) {
      const pat = `%${query.search}%`;
      conds.push(
        or(
          ilike(loginEvents.email, pat),
          ilike(users.fullName, pat),
          ilike(loginEvents.ipAddress, pat),
          ilike(loginEvents.failureReason, pat),
        ),
      );
    }
    if (query.fromDate) {
      conds.push(gte(loginEvents.createdAt, new Date(query.fromDate)));
    }
    if (query.toDate) {
      const end = new Date(query.toDate);
      end.setUTCHours(23, 59, 59, 999);
      conds.push(lte(loginEvents.createdAt, end));
    }

    const whereClause = conds.length > 0 ? and(...conds) : undefined;

    const [countRow, rows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(loginEvents)
        .leftJoin(users, eq(loginEvents.userId, users.id))
        .where(whereClause),
      db
        .select({
          id: loginEvents.id,
          userId: loginEvents.userId,
          userName: users.fullName,
          email: loginEvents.email,
          eventType: loginEvents.eventType,
          ipAddress: loginEvents.ipAddress,
          userAgent: loginEvents.userAgent,
          failureReason: loginEvents.failureReason,
          requestId: loginEvents.requestId,
          createdAt: loginEvents.createdAt,
        })
        .from(loginEvents)
        .leftJoin(users, eq(loginEvents.userId, users.id))
        .where(whereClause)
        .orderBy(desc(loginEvents.createdAt))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
    ]);

    return {
      items: rows.map((r) => ({
        ...r,
        eventType: r.eventType as LoginEventItem['eventType'],
        createdAt: r.createdAt.toISOString(),
      })),
      totalItems: countRow[0]?.count ?? 0,
    };
  },

  async listSecurityEvents(query: {
    page: number;
    pageSize: number;
    severity?: string;
    isResolved?: string;
  }): Promise<{ items: SecurityEventItem[]; totalItems: number }> {
    const db = getDb();
    const conds = [];
    if (
      query.severity === 'low' ||
      query.severity === 'medium' ||
      query.severity === 'high' ||
      query.severity === 'critical'
    ) {
      conds.push(eq(securityEvents.severity, query.severity));
    }
    if (query.isResolved === 'true') {
      conds.push(eq(securityEvents.isResolved, true));
    } else if (query.isResolved === 'false') {
      conds.push(eq(securityEvents.isResolved, false));
    }
    const whereClause = conds.length > 0 ? and(...conds) : undefined;

    const [countRow, rows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(securityEvents)
        .where(whereClause),
      db
        .select({
          id: securityEvents.id,
          eventType: securityEvents.eventType,
          severity: securityEvents.severity,
          userId: securityEvents.userId,
          userEmail: users.email,
          ipAddress: securityEvents.ipAddress,
          description: securityEvents.description,
          metadataJson: securityEvents.metadataJson,
          isResolved: securityEvents.isResolved,
          resolvedAt: securityEvents.resolvedAt,
          createdAt: securityEvents.createdAt,
        })
        .from(securityEvents)
        .leftJoin(users, eq(securityEvents.userId, users.id))
        .where(whereClause)
        .orderBy(desc(securityEvents.createdAt))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.id,
        eventType: r.eventType,
        severity: r.severity as SecurityEventItem['severity'],
        userId: r.userId,
        userEmail:
          r.userEmail ??
          ((r.metadataJson as { userEmail?: string } | null)?.userEmail ?? null),
        ipAddress: r.ipAddress,
        description: r.description,
        isResolved: r.isResolved,
        resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      })),
      totalItems: countRow[0]?.count ?? 0,
    };
  },

  async resolveSecurityEvent(eventId: string, meta: SecurityActorMeta): Promise<SecurityEventItem> {
    const db = getDb();
    const [updated] = await db
      .update(securityEvents)
      .set({
        isResolved: true,
        resolvedByUserId: meta.actorUserId,
        resolvedAt: new Date(),
      })
      .where(eq(securityEvents.id, eventId))
      .returning();

    if (!updated) throw new NotFoundError('Security event not found');

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'admin.security_event_resolved',
      entityType: 'security_event',
      entityId: eventId,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return {
      id: updated.id,
      eventType: updated.eventType,
      severity: updated.severity as SecurityEventItem['severity'],
      userId: updated.userId,
      userEmail:
        (updated.metadataJson as { userEmail?: string } | null)?.userEmail ?? null,
      ipAddress: updated.ipAddress,
      description: updated.description,
      isResolved: updated.isResolved,
      resolvedAt: updated.resolvedAt ? updated.resolvedAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
    };
  },

  async listSessions(
    query: {
      page: number;
      pageSize: number;
      includeRevoked?: boolean;
      search?: string;
    },
    currentSessionId?: string,
  ): Promise<{ items: UserSessionItem[]; totalItems: number }> {
    const db = getDb();
    const now = new Date();
    const conds = [];
    if (!query.includeRevoked) {
      conds.push(isNull(userSessions.revokedAt));
      conds.push(gte(userSessions.expiresAt, now));
    }
    if (query.search) {
      const pat = `%${query.search}%`;
      conds.push(
        or(
          ilike(users.fullName, pat),
          ilike(users.email, pat),
          ilike(userSessions.ipAddress, pat),
        ),
      );
    }

    const whereClause = conds.length > 0 ? and(...conds) : undefined;

    const [countRow, rows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(userSessions)
        .innerJoin(users, eq(userSessions.userId, users.id))
        .where(whereClause),
      db
        .select({
          id: userSessions.id,
          userId: userSessions.userId,
          userName: users.fullName,
          userEmail: users.email,
          ipAddress: userSessions.ipAddress,
          userAgent: userSessions.userAgent,
          deviceType: userSessions.deviceType,
          deviceLabel: userSessions.deviceLabel,
          expiresAt: userSessions.expiresAt,
          revokedAt: userSessions.revokedAt,
          revokeReason: userSessions.revokeReason,
          lastSeenAt: userSessions.lastSeenAt,
          createdAt: userSessions.createdAt,
        })
        .from(userSessions)
        .innerJoin(users, eq(userSessions.userId, users.id))
        .where(whereClause)
        .orderBy(desc(userSessions.lastSeenAt))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.id,
        userId: r.userId,
        userName: r.userName,
        userEmail: r.userEmail,
        ipAddress: r.ipAddress,
        userAgent: r.userAgent,
        deviceType: r.deviceType,
        deviceLabel: r.deviceLabel ?? parseDeviceLabel(r.userAgent),
        expiresAt: r.expiresAt.toISOString(),
        revokedAt: r.revokedAt ? r.revokedAt.toISOString() : null,
        revokeReason: r.revokeReason,
        lastSeenAt: r.lastSeenAt.toISOString(),
        createdAt: r.createdAt.toISOString(),
        isCurrent: Boolean(currentSessionId && r.id === currentSessionId),
      })),
      totalItems: countRow[0]?.count ?? 0,
    };
  },

  async revokeSession(
    sessionId: string,
    meta: SecurityActorMeta,
    actorRoleCodes: string[],
  ): Promise<void> {
    const db = getDb();
    const [target] = await db
      .select({
        id: userSessions.id,
        userId: userSessions.userId,
        email: users.email,
        revokedAt: userSessions.revokedAt,
      })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .where(eq(userSessions.id, sessionId))
      .limit(1);

    if (!target) throw new NotFoundError('Session not found');
    if (target.revokedAt) return;

    const targetRoles = await db
      .select({ code: roles.code })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(eq(userRoles.userId, target.userId));
    const isTargetSuperAdmin = targetRoles.some((r) => r.code === 'ceo_super_admin');
    const isActorSuperAdmin = actorRoleCodes.includes('ceo_super_admin');

    if (isTargetSuperAdmin && !isActorSuperAdmin && target.userId !== meta.actorUserId) {
      throw new ForbiddenError('Only CEO / Super Admin can revoke a Super Admin session');
    }

    const now = new Date();
    await db.transaction(async (tx) => {
      await tx
        .update(userSessions)
        .set({
          revokedAt: now,
          revokedByUserId: meta.actorUserId,
          revokeReason: 'Revoked by administrator',
        })
        .where(eq(userSessions.id, sessionId));

      await tx
        .update(userRefreshTokens)
        .set({ revokedAt: now })
        .where(and(eq(userRefreshTokens.sessionId, sessionId), isNull(userRefreshTokens.revokedAt)));
    });

    await db.insert(loginEvents).values({
      userId: target.userId,
      email: target.email,
      eventType: 'session_revoked',
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      failureReason: 'admin_session_revoke',
    });

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'admin.session_revoke',
      entityType: 'session',
      entityId: sessionId,
      afterData: { targetUserId: target.userId },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  },

  async cleanupExpiredAuthRecords(): Promise<void> {
    const db = getDb();
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    await db.transaction(async (tx) => {
      const revokedSessions = await tx
        .update(userSessions)
        .set({
          revokedAt: now,
          revokeReason: 'Expired automatically',
        })
        .where(
          and(
            isNull(userSessions.revokedAt),
            or(
              and(isNull(userSessions.refreshExpiresAt), lt(userSessions.expiresAt, now)),
              lt(userSessions.refreshExpiresAt, now),
            ),
          ),
        )
        .returning({ id: userSessions.id });

      if (revokedSessions.length > 0) {
        await tx
          .update(userRefreshTokens)
          .set({ revokedAt: now })
          .where(
            and(
              inArray(
                userRefreshTokens.sessionId,
                revokedSessions.map((row) => row.id),
              ),
              isNull(userRefreshTokens.revokedAt),
            ),
          );
      }
    });

    await db
      .delete(userRefreshTokens)
      .where(lt(userRefreshTokens.expiresAt, sevenDaysAgo));

    await db
      .delete(passwordResetTokens)
      .where(lt(passwordResetTokens.expiresAt, sevenDaysAgo));

    // MEDIUM-05: Batched cleanup of expired mobile idempotency keys to bound table growth safely
    for (let batch = 0; batch < 20; batch += 1) {
      const expiredKeys = await db
        .select({ id: mobileIdempotencyKeys.id })
        .from(mobileIdempotencyKeys)
        .where(lt(mobileIdempotencyKeys.expiresAt, now))
        .limit(500);

      if (expiredKeys.length === 0) break;

      await db
        .delete(mobileIdempotencyKeys)
        .where(inArray(mobileIdempotencyKeys.id, expiredKeys.map((k) => k.id)));

      if (expiredKeys.length < 500) break;
    }
  },
};
