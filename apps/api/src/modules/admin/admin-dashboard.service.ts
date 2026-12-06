import { and, desc, eq, gte, gt, isNull, sql } from 'drizzle-orm';
import type { AdminDashboardSummary } from '@revotek/shared';
import { getEnv } from '../../config/env.js';
import { getDb } from '../../db/index.js';
import {
  accessRequests,
  auditLogs,
  departments,
  employees,
  loginEvents,
  roles,
  securityEvents,
  userInvitations,
  userRoles,
  userSessions,
  users,
} from '../../db/schema/index.js';
import { isSmtpConfigured } from '../../shared/mail/mailer.js';
import { adminRepository } from './admin.repository.js';

export const adminDashboardService = {
  async getDashboardSummary(): Promise<AdminDashboardSummary> {
    const db = getDb();
    const now = new Date();
    const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const since14d = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    const [
      allUsers,
      pendingInvRow,
      roleCountRow,
      deptCountRow,
      activeSessRow,
      failed24hRow,
      pendingAccReqRow,
      openSecAlertsRow,
      deptDistRows,
      roleDistRows,
      recentLogins,
      recentAudits,
      recentSecRows,
      sysConfig,
    ] = await Promise.all([
      db
        .select({
          id: users.id,
          status: users.status,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(isNull(users.deletedAt)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(userInvitations)
        .where(eq(userInvitations.status, 'pending')),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(roles)
        .where(and(eq(roles.isActive, true), isNull(roles.deletedAt))),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(departments)
        .where(and(eq(departments.isActive, true), isNull(departments.deletedAt))),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(userSessions)
        .where(and(isNull(userSessions.revokedAt), gt(userSessions.expiresAt, now))),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(loginEvents)
        .where(and(eq(loginEvents.eventType, 'login_failed'), gte(loginEvents.createdAt, since24h))),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(accessRequests)
        .where(
          sql`${accessRequests.status} IN ('submitted', 'pending_manager', 'pending_admin', 'pending_ceo')`,
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(securityEvents)
        .where(eq(securityEvents.isResolved, false)),
      db
        .select({
          departmentName: departments.name,
          userCount: sql<number>`count(distinct ${employees.userId})::int`,
        })
        .from(departments)
        .leftJoin(
          employees,
          and(
            eq(employees.departmentId, departments.id),
            isNull(employees.deletedAt),
          ),
        )
        .where(isNull(departments.deletedAt))
        .groupBy(departments.id, departments.name),
      db
        .select({
          roleName: roles.name,
          userCount: sql<number>`count(${userRoles.userId})::int`,
        })
        .from(roles)
        .leftJoin(userRoles, eq(roles.id, userRoles.roleId))
        .where(and(eq(roles.isActive, true), isNull(roles.deletedAt)))
        .groupBy(roles.id, roles.name),
      db
        .select({
          eventType: loginEvents.eventType,
          createdAt: loginEvents.createdAt,
        })
        .from(loginEvents)
        .where(gte(loginEvents.createdAt, since14d)),
      db
        .select({
          log: auditLogs,
          actorName: users.fullName,
          actorEmail: users.email,
        })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorUserId, users.id))
        .orderBy(desc(auditLogs.createdAt))
        .limit(10),
      db
        .select()
        .from(securityEvents)
        .orderBy(desc(securityEvents.createdAt))
        .limit(10),
      adminRepository.getSystemConfig(),
    ]);

    const activeUsers = allUsers.filter((u) => u.status === 'active').length;
    const inactiveUsers = allUsers.filter((u) => u.status === 'inactive').length;
    const lockedOrSuspendedUsers = allUsers.filter(
      (u) => u.status === 'locked' || u.status === 'suspended',
    ).length;

    // Monthly user growth (cumulative across creation months)
    const growthMap = new Map<string, number>();
    for (const u of allUsers) {
      const m = u.createdAt.toISOString().slice(0, 7);
      growthMap.set(m, (growthMap.get(m) ?? 0) + 1);
    }
    let cumulative = 0;
    const monthlyUserGrowth = Array.from(growthMap.entries())
      .sort()
      .map(([month, newUsers]) => {
        cumulative += newUsers;
        return { month, newUsers, totalUsers: cumulative };
      });

    // 14-day login trend
    const trendMap = new Map<string, { success: number; failed: number }>();
    for (const ev of recentLogins) {
      const d = ev.createdAt.toISOString().slice(0, 10);
      const cur = trendMap.get(d) ?? { success: 0, failed: 0 };
      if (ev.eventType === 'login_success') cur.success += 1;
      if (ev.eventType === 'login_failed') cur.failed += 1;
      trendMap.set(d, cur);
    }
    const loginTrends = Array.from(trendMap.entries())
      .sort()
      .map(([date, v]) => ({ date, success: v.success, failed: v.failed }));

    const env = getEnv();
    const cloudinaryConfigured = Boolean(
      env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET,
    );
    const smtpConfigured = isSmtpConfigured();

    return {
      kpis: {
        totalUsers: allUsers.length,
        activeUsers,
        inactiveUsers,
        lockedOrSuspendedUsers,
        pendingInvitations: pendingInvRow[0]?.count ?? 0,
        totalRoles: roleCountRow[0]?.count ?? 0,
        totalDepartments: deptCountRow[0]?.count ?? 0,
        activeSessions: activeSessRow[0]?.count ?? 0,
        failedLogins24h: failed24hRow[0]?.count ?? 0,
        pendingAccessRequests: pendingAccReqRow[0]?.count ?? 0,
        securityAlertsOpen: openSecAlertsRow[0]?.count ?? 0,
      },
      monthlyUserGrowth,
      departmentDistribution: deptDistRows.filter((d) => d.userCount > 0),
      roleDistribution: roleDistRows.filter((r) => r.userCount > 0),
      loginTrends,
      recentAdminActivities: recentAudits.map((r) => ({
        id: r.log.id,
        actorUserId: r.log.actorUserId,
        actorName: r.actorName ?? 'System',
        actorEmail: r.actorEmail ?? null,
        module: r.log.module ?? null,
        action: r.log.action,
        entityType: r.log.entityType,
        entityId: r.log.entityId,
        ipAddress: r.log.ipAddress,
        requestId: r.log.requestId,
        createdAt: r.log.createdAt.toISOString(),
      })),
      recentSecurityEvents: recentSecRows.map((s) => ({
        id: s.id,
        eventType: s.eventType,
        severity: s.severity,
        description: s.description,
        ipAddress: s.ipAddress,
        isResolved: s.isResolved,
        createdAt: s.createdAt.toISOString(),
      })),
      healthSummary: {
        apiStatus: 'healthy',
        databaseStatus: 'healthy',
        smtpConfigured,
        cloudinaryConfigured,
        maintenanceMode: Boolean((sysConfig as { maintenanceMode?: boolean }).maintenanceMode),
      },
    };
  },
};
