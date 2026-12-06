import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import type { ReportDefinitionItem, ReportShareInput, ReportShareItem } from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  departments,
  employees,
  reportDefinitions,
  reportShares,
  roles,
  users,
} from '../../db/schema/index.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { getReportSettingsOnly } from './report-branding.helper.js';
import { reportLibraryRepository } from './report-library.repository.js';
import {
  canAccessReportDefinition,
  isSuperAdminAuth,
} from './report-scope.guard.js';

export interface SharedWithMeItem {
  share: ReportShareItem;
  sharedByName: string | null;
  report: ReportDefinitionItem;
}

async function mapSharesForIds(shareIds: string[]): Promise<ReportShareItem[]> {
  if (shareIds.length === 0) return [];
  const db = getDb();
  const rows = await db
    .select({
      sh: reportShares,
      targetUserName: users.fullName,
      targetDeptName: departments.name,
      targetRoleName: roles.name,
    })
    .from(reportShares)
    .leftJoin(users, eq(reportShares.targetUserId, users.id))
    .leftJoin(departments, eq(reportShares.targetDepartmentId, departments.id))
    .leftJoin(roles, eq(reportShares.targetRoleId, roles.id))
    .where(inArray(reportShares.id, shareIds))
    .orderBy(desc(reportShares.createdAt));

  return rows.map((r) => ({
    id: r.sh.id,
    reportId: r.sh.reportId,
    shareTargetType: r.sh.shareTargetType,
    targetUserId: r.sh.targetUserId,
    targetUserName: r.targetUserName ?? null,
    targetDepartmentId: r.sh.targetDepartmentId,
    targetDepartmentName: r.targetDeptName ?? null,
    targetRoleId: r.sh.targetRoleId,
    targetRoleName: r.targetRoleName ?? null,
    canEdit: r.sh.canEdit,
    canExport: r.sh.canExport,
    sharedByUserId: r.sh.sharedByUserId,
    createdAt: r.sh.createdAt.toISOString(),
  }));
}

export const reportShareService = {
  async assertShareAllowsExport(reportId: string, auth: AuthContext): Promise<void> {
    if (isSuperAdminAuth(auth)) return;
    const db = getDb();
    const [report] = await db
      .select()
      .from(reportDefinitions)
      .where(and(eq(reportDefinitions.id, reportId), isNull(reportDefinitions.deletedAt)))
      .limit(1);
    if (!report || report.isSystem || report.ownerUserId === auth.user.id || report.visibility === 'company') {
      return;
    }

    const roleIds = auth.roles.map((r) => r.id);
    const [emp] = await db
      .select({ departmentId: employees.departmentId })
      .from(employees)
      .where(eq(employees.userId, auth.user.id))
      .limit(1);

    const targetConds = [eq(reportShares.targetUserId, auth.user.id)];
    if (emp?.departmentId) targetConds.push(eq(reportShares.targetDepartmentId, emp.departmentId));
    if (roleIds.length > 0) targetConds.push(inArray(reportShares.targetRoleId, roleIds));

    const grants = await db
      .select()
      .from(reportShares)
      .where(and(eq(reportShares.reportId, reportId), or(...targetConds)));

    if (grants.length > 0 && !grants.some((g) => g.canExport)) {
      throw new ForbiddenError('This report was shared with view-only access (export disabled).');
    }
  },

  async listSharesForReport(reportId: string, auth: AuthContext): Promise<ReportShareItem[]> {
    const report = await reportLibraryRepository.getReportByIdOrCode(reportId, auth);
    if (!isSuperAdminAuth(auth) && report.ownerUserId !== auth.user.id) {
      throw new ForbiddenError('Only the report owner or an administrator can manage shares.');
    }

    const db = getDb();
    const ids = await db
      .select({ id: reportShares.id })
      .from(reportShares)
      .where(eq(reportShares.reportId, report.id))
      .orderBy(desc(reportShares.createdAt));

    return mapSharesForIds(ids.map((r) => r.id));
  },

  async listSharedWithMe(auth: AuthContext): Promise<SharedWithMeItem[]> {
    const db = getDb();
    const [emp] = await db
      .select({ departmentId: employees.departmentId })
      .from(employees)
      .where(eq(employees.userId, auth.user.id))
      .limit(1);

    const roleIds = auth.roles.map((r) => r.id);
    const targetConds = [eq(reportShares.targetUserId, auth.user.id)];
    if (emp?.departmentId) targetConds.push(eq(reportShares.targetDepartmentId, emp.departmentId));
    if (roleIds.length > 0) targetConds.push(inArray(reportShares.targetRoleId, roleIds));

    const grantRows = await db
      .select({
        sh: reportShares,
        sharedByName: users.fullName,
      })
      .from(reportShares)
      .leftJoin(users, eq(reportShares.sharedByUserId, users.id))
      .where(or(...targetConds))
      .orderBy(desc(reportShares.createdAt));

    const mappedShares = await mapSharesForIds(grantRows.map((g) => g.sh.id));
    const shareById = new Map(mappedShares.map((s) => [s.id, s]));

    const results: SharedWithMeItem[] = [];
    const seenReportIds = new Set<string>();

    for (const row of grantRows) {
      if (seenReportIds.has(row.sh.reportId)) continue;
      seenReportIds.add(row.sh.reportId);

      try {
        const report = await reportLibraryRepository.getReportByIdOrCode(row.sh.reportId, auth);
        if (
          !canAccessReportDefinition(
            auth,
            {
              isSystem: report.isSystem,
              ownerUserId: report.ownerUserId,
              visibility: report.visibility,
              departmentId: report.departmentId,
              requiredPermissions: report.requiredPermissions,
              isConfidential: report.isConfidential,
            },
            {
              sharedReportIds: new Set([report.id]),
              reportId: report.id,
              userDepartmentId: emp?.departmentId ?? null,
            },
          )
        ) {
          continue;
        }
        results.push({
          share: shareById.get(row.sh.id)!,
          sharedByName: row.sharedByName ?? null,
          report,
        });
      } catch {
        // Underlying permission denied — omit cleanly
      }
    }

    return results;
  },

  async createShare(
    reportId: string,
    input: ReportShareInput,
    auth: AuthContext,
    auditMeta: { ipAddress: string | null; requestId: string | null },
  ): Promise<ReportShareItem> {
    const settings = await getReportSettingsOnly();
    const superAdmin = isSuperAdminAuth(auth);

    if (!superAdmin && !settings.allowUserReportSharing) {
      throw new ForbiddenError('Report sharing has been disabled by your ERP administrator.');
    }

    const report = await reportLibraryRepository.getReportByIdOrCode(reportId, auth);
    if (!superAdmin && report.ownerUserId !== auth.user.id) {
      throw new ForbiddenError('Only the report owner or an administrator can share this report.');
    }

    if (report.isConfidential && !superAdmin && input.shareTargetType !== 'user') {
      throw new ForbiddenError('Confidential reports can only be shared with named users by administrators.');
    }

    if (input.shareTargetType === 'user' && !input.targetUserId) {
      throw new BadRequestError('targetUserId is required when sharing with a user.');
    }
    if (input.shareTargetType === 'department' && !input.targetDepartmentId) {
      throw new BadRequestError('targetDepartmentId is required when sharing with a department.');
    }
    if (input.shareTargetType === 'role' && !input.targetRoleId) {
      throw new BadRequestError('targetRoleId is required when sharing with a role.');
    }

    const db = getDb();
    const [created] = await db
      .insert(reportShares)
      .values({
        reportId: report.id,
        shareTargetType: input.shareTargetType,
        targetUserId: input.shareTargetType === 'user' ? input.targetUserId! : null,
        targetDepartmentId:
          input.shareTargetType === 'department' ? input.targetDepartmentId! : null,
        targetRoleId: input.shareTargetType === 'role' ? input.targetRoleId! : null,
        canEdit: input.canEdit,
        canExport: input.canExport,
        sharedByUserId: auth.user.id,
      })
      .returning({ id: reportShares.id });

    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: 'reports.share',
      entityType: 'report_share',
      entityId: created!.id,
      ipAddress: auditMeta.ipAddress,
      requestId: auditMeta.requestId,
      afterData: {
        reportCode: report.code,
        shareTargetType: input.shareTargetType,
        canEdit: input.canEdit,
        canExport: input.canExport,
      },
    });

    const [item] = await mapSharesForIds([created!.id]);
    return item!;
  },

  async revokeShare(
    reportId: string,
    shareId: string,
    auth: AuthContext,
    auditMeta: { ipAddress: string | null; requestId: string | null },
  ): Promise<{ revoked: true }> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(reportShares)
      .where(and(eq(reportShares.id, shareId), eq(reportShares.reportId, reportId)))
      .limit(1);
    if (!existing) throw new NotFoundError('Report share grant not found');

    const report = await reportLibraryRepository.getReportByIdOrCode(reportId, auth);
    if (!isSuperAdminAuth(auth) && report.ownerUserId !== auth.user.id) {
      throw new ForbiddenError('Only the report owner or an administrator can revoke shares.');
    }

    await db.delete(reportShares).where(eq(reportShares.id, shareId));

    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: 'reports.share.revoke',
      entityType: 'report_share',
      entityId: shareId,
      ipAddress: auditMeta.ipAddress,
      requestId: auditMeta.requestId,
      beforeData: { reportCode: report.code, shareTargetType: existing.shareTargetType },
    });

    return { revoked: true };
  },
};
