import { and, eq, inArray, isNull } from 'drizzle-orm';
import { getDb } from '../../db/index.js';
import { crmActivityLogs, employees, roles, userRoles, users } from '../../db/schema/index.js';
import { ForbiddenError } from '../../shared/errors/app-error.js';
import { getLogger } from '../../shared/logger/logger.js';
import { isSmtpConfigured, sendMailMessage } from '../../shared/mail/mailer.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { hrScopeRepository } from '../hr/hr.scope.js';
import { notificationsRepository } from '../notifications/notifications.repository.js';

const FULL_CRM_ROLES = new Set([
  'ceo_super_admin',
  'super_admin',
  'system_admin',
  'admin',
  'sales_manager',
  'service_manager',
]);

export interface CrmAccessScope {
  userId: string;
  roleCodes: string[];
  permissions: Set<string>;
  isFullCrmAdmin: boolean;
  isSalesOrCareExecutive: boolean;
  canApproveWon: boolean;
  ownEmployeeId: string | null;
}

export interface CrmScopeCandidate {
  createdBy?: string | null;
  assignedEmployeeId?: string | null;
}

export async function resolveCrmAccessScope(auth: AuthContext): Promise<CrmAccessScope> {
  const roleCodes = auth.roles.map((r) => r.code);
  const permissions = new Set(auth.permissions);

  const isFullCrmAdmin =
    roleCodes.some((r) => FULL_CRM_ROLES.has(r)) ||
    permissions.has('leads.assign') ||
    permissions.has('crm.settings.manage') ||
    permissions.has('estimates.approve');

  const empScope = isFullCrmAdmin
    ? { ownEmployeeId: null }
    : await hrScopeRepository.findUserEmployeeScope(auth.user.id);

  const isSalesOrCareExecutive =
    !isFullCrmAdmin &&
    (roleCodes.includes('sales_executive') || roleCodes.includes('customer_care'));

  const canApproveWon =
    isFullCrmAdmin ||
    roleCodes.includes('sales_manager') ||
    permissions.has('estimates.approve');

  return {
    userId: auth.user.id,
    roleCodes,
    permissions,
    isFullCrmAdmin,
    isSalesOrCareExecutive,
    canApproveWon,
    ownEmployeeId: empScope.ownEmployeeId,
  };
}

export function canAccessCrmRecord(scope: CrmAccessScope, rec: CrmScopeCandidate): boolean {
  if (scope.isFullCrmAdmin) return true;
  if (rec.createdBy && rec.createdBy === scope.userId) return true;
  if (scope.ownEmployeeId && rec.assignedEmployeeId === scope.ownEmployeeId) return true;
  // Unassigned leads/enquiries visible to customer_care or if neither assignedEmployeeId nor restricted
  if (!rec.assignedEmployeeId && scope.roleCodes.includes('customer_care')) return true;
  return false;
}

export function assertCanAccessCrmRecord(scope: CrmAccessScope, rec: CrmScopeCandidate): void {
  if (!canAccessCrmRecord(scope, rec)) {
    throw new ForbiddenError('You do not have permission to access this CRM record.');
  }
}

export async function recordCrmAuditEntry(params: {
  entityType: string;
  entityId: string;
  action: string;
  actorUserId: string | null;
  previousValue?: unknown;
  newValue?: unknown;
  remarks?: string | null;
  requestId?: string | null;
  ipAddress?: string | null;
}): Promise<void> {
  try {
    const db = getDb();
    await db.insert(crmActivityLogs).values({
      entityType: params.entityType,
      entityId: params.entityId,
      action: params.action,
      previousValue: params.previousValue ?? null,
      newValue: params.newValue ?? null,
      remarks: params.remarks ?? null,
      requestId: params.requestId ?? null,
      actorUserId: params.actorUserId,
    });
  } catch (err) {
    getLogger().warn({ err, entityType: params.entityType, action: params.action }, 'CRM activity log insert failed');
  }

  await recordAuditEvent({
    actorUserId: params.actorUserId,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    beforeData: params.previousValue,
    afterData: params.newValue,
    ipAddress: params.ipAddress ?? null,
    requestId: params.requestId ?? null,
  });
}

export async function notifyUsersForCrmEvent(params: {
  employeeIds?: string[];
  roleCodes?: string[];
  severity?: 'info' | 'warning' | 'critical';
  title: string;
  message: string;
  actionPath: string;
  sendEmail?: boolean;
}): Promise<void> {
  try {
    const db = getDb();
    const userIds = new Set<string>();
    const emails = new Set<string>();

    if (params.employeeIds && params.employeeIds.length > 0) {
      const empRows = await db
        .select({ userId: employees.userId, email: employees.email })
        .from(employees)
        .where(and(inArray(employees.id, params.employeeIds), isNull(employees.deletedAt)));
      for (const r of empRows) {
        if (r.userId) userIds.add(r.userId);
        if (params.sendEmail && r.email) emails.add(r.email);
      }
    }

    if (params.roleCodes && params.roleCodes.length > 0) {
      const roleRows = await db
        .select({ userId: users.id, email: users.email })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .innerJoin(users, eq(userRoles.userId, users.id))
        .where(and(inArray(roles.code, params.roleCodes), eq(users.status, 'active')));
      for (const r of roleRows) {
        userIds.add(r.userId);
        if (params.sendEmail && r.email) emails.add(r.email);
      }
    }

    if (userIds.size > 0) {
      await notificationsRepository.emitForUsers({
        userIds: Array.from(userIds),
        category: 'crm',
        module: 'crm',
        severity: params.severity ?? 'info',
        title: params.title,
        message: params.message,
        actionPath: params.actionPath,
        requiredPermission: 'crm.read',
      });
    }

    if (params.sendEmail && emails.size > 0 && isSmtpConfigured()) {
      const safeTitle = params.title.replace(/[<>&]/g, '');
      const safeMsg = params.message.replace(/[<>&]/g, '');
      await sendMailMessage({
        to: Array.from(emails).slice(0, 10).join(','),
        subject: `[Revotek CRM] ${params.title}`,
        text: `${params.message}\n\nOpen CRM: ${params.actionPath}`,
        html: `<p><strong>${safeTitle}</strong></p><p>${safeMsg}</p><p>CRM Path: <code>${params.actionPath}</code></p>`,
      }).catch((err) => {
        getLogger().warn({ err }, 'Optional CRM email notification failed');
      });
    }
  } catch (err) {
    getLogger().warn({ err, title: params.title }, 'CRM notification emission failed');
  }
}
