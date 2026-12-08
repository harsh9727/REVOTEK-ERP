import { inArray, isNull, and, eq } from 'drizzle-orm';
import { getDb } from '../../db/index.js';
import { employees, roles, taskAuditLogs, userRoles, users } from '../../db/schema/index.js';
import { ForbiddenError } from '../../shared/errors/app-error.js';
import { getLogger } from '../../shared/logger/logger.js';
import { isSmtpConfigured, sendMailMessage } from '../../shared/mail/mailer.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { hrScopeRepository } from '../hr/hr.scope.js';
import { dispatchDomainEvent } from '../notifications/notification-dispatcher.service.js';
import { notificationsRepository } from '../notifications/notifications.repository.js';

const FULL_TASK_ADMIN_ROLES = new Set([
  'ceo_super_admin',
  'super_admin',
  'system_admin',
  'admin',
  'service_manager',
  'service_coordinator',
]);

export interface TaskAccessScope {
  userId: string;
  roleCodes: string[];
  permissions: Set<string>;
  isFullTaskAdmin: boolean;
  isDepartmentManager: boolean;
  canApproveTasks: boolean;
  ownEmployeeId: string | null;
  managedDepartmentIds: string[];
  teamEmployeeIds: string[];
}

export interface TaskScopeCandidate {
  id: string;
  createdBy: string | null;
  departmentId: string | null;
  teamLeaderEmployeeId: string | null;
  supervisorEmployeeId: string | null;
  assigneeEmployeeIds: string[];
}

export async function resolveTaskAccessScope(auth: AuthContext): Promise<TaskAccessScope> {
  const roleCodes = auth.roles.map((r) => r.code);
  const permissions = new Set(auth.permissions);

  const isFullTaskAdmin =
    roleCodes.some((r) => FULL_TASK_ADMIN_ROLES.has(r)) ||
    permissions.has('tasks.assign') ||
    permissions.has('tasks.dispatch') ||
    permissions.has('tasks.delete');

  const empScope = isFullTaskAdmin
    ? { ownEmployeeId: null, managedDepartmentIds: [], teamEmployeeIds: [] }
    : await hrScopeRepository.findUserEmployeeScope(auth.user.id);
  const isDepartmentManager =
    roleCodes.includes('department_manager') ||
    empScope.managedDepartmentIds.length > 0 ||
    empScope.teamEmployeeIds.length > 0;

  const canApproveTasks =
    roleCodes.includes('ceo_super_admin') ||
    roleCodes.includes('super_admin') ||
    roleCodes.includes('service_manager') ||
    roleCodes.includes('department_manager') ||
    permissions.has('tasks.approve');

  return {
    userId: auth.user.id,
    roleCodes,
    permissions,
    isFullTaskAdmin,
    isDepartmentManager,
    canApproveTasks,
    ownEmployeeId: empScope.ownEmployeeId,
    managedDepartmentIds: empScope.managedDepartmentIds,
    teamEmployeeIds: empScope.teamEmployeeIds,
  };
}

export function canAccessTaskRecord(scope: TaskAccessScope, task: TaskScopeCandidate): boolean {
  if (scope.isFullTaskAdmin || scope.permissions.has('tasks.materials.approve')) {
    return true;
  }
  if (task.createdBy === scope.userId) {
    return true;
  }
  if (scope.ownEmployeeId) {
    if (
      task.teamLeaderEmployeeId === scope.ownEmployeeId ||
      task.supervisorEmployeeId === scope.ownEmployeeId ||
      task.assigneeEmployeeIds.includes(scope.ownEmployeeId)
    ) {
      return true;
    }
  }
  if (scope.isDepartmentManager) {
    if (task.departmentId && scope.managedDepartmentIds.includes(task.departmentId)) {
      return true;
    }
    const visibleTeamSet = new Set(scope.teamEmployeeIds);
    if (
      (task.teamLeaderEmployeeId && visibleTeamSet.has(task.teamLeaderEmployeeId)) ||
      task.assigneeEmployeeIds.some((id) => visibleTeamSet.has(id))
    ) {
      return true;
    }
  }
  return false;
}

export function assertCanAccessTaskRecord(scope: TaskAccessScope, task: TaskScopeCandidate): void {
  if (!canAccessTaskRecord(scope, task)) {
    throw new ForbiddenError('You do not have permission to access this task.');
  }
}

export function assertAssigneeOrSupervisor(
  scope: TaskAccessScope,
  task: TaskScopeCandidate,
): void {
  if (scope.isFullTaskAdmin) return;
  if (
    scope.ownEmployeeId &&
    (task.assigneeEmployeeIds.includes(scope.ownEmployeeId) ||
      task.teamLeaderEmployeeId === scope.ownEmployeeId ||
      task.supervisorEmployeeId === scope.ownEmployeeId)
  ) {
    return;
  }
  if (scope.isDepartmentManager && canAccessTaskRecord(scope, task)) {
    return;
  }
  throw new ForbiddenError('Only assigned employees or authorized supervisors can perform this action.');
}

export async function recordTaskAuditEntry(params: {
  taskId: string;
  actorUserId: string | null;
  action: string;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string | null;
  requestId?: string | null;
  ipAddress?: string | null;
  locationLat?: number | null;
  locationLng?: number | null;
}): Promise<void> {
  try {
    const db = getDb();
    await db.insert(taskAuditLogs).values({
      taskId: params.taskId,
      actorUserId: params.actorUserId,
      action: params.action,
      previousValue: params.previousValue ?? null,
      newValue: params.newValue ?? null,
      reason: params.reason ?? null,
      requestId: params.requestId ?? null,
      locationLat: params.locationLat != null ? String(params.locationLat) : null,
      locationLng: params.locationLng != null ? String(params.locationLng) : null,
    });
  } catch (err) {
    getLogger().warn({ err, taskId: params.taskId, action: params.action }, 'Task audit insert failed');
  }

  await recordAuditEvent({
    actorUserId: params.actorUserId,
    action: params.action,
    entityType: 'task',
    entityId: params.taskId,
    beforeData: params.previousValue,
    afterData: params.newValue,
    ipAddress: params.ipAddress ?? null,
    requestId: params.requestId ?? null,
  });
}

export async function notifyUsersForTaskEvent(params: {
  employeeIds?: string[];
  roleCodes?: string[];
  userIds?: string[];
  severity?: 'info' | 'warning' | 'critical';
  eventType?: string;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  title: string;
  message: string;
  actionPath: string;
  sendEmailForCritical?: boolean;
}): Promise<void> {
  try {
    const db = getDb();
    const targetUserIds = new Set<string>((params.userIds ?? []).filter(Boolean));
    const emailTargets = new Set<string>();

    if (params.employeeIds && params.employeeIds.length > 0) {
      const empUsers = await db
        .select({ userId: employees.userId, email: employees.email })
        .from(employees)
        .where(and(inArray(employees.id, params.employeeIds), isNull(employees.deletedAt)));
      for (const row of empUsers) {
        if (row.userId) targetUserIds.add(row.userId);
        if (params.sendEmailForCritical && row.email) emailTargets.add(row.email);
      }
    }

    if (params.roleCodes && params.roleCodes.length > 0) {
      const roleUsers = await db
        .select({ userId: users.id, email: users.email })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .innerJoin(users, eq(userRoles.userId, users.id))
        .where(and(inArray(roles.code, params.roleCodes), eq(users.status, 'active')));
      for (const row of roleUsers) {
        targetUserIds.add(row.userId);
        if (params.sendEmailForCritical && row.email) emailTargets.add(row.email);
      }
    }

    if (targetUserIds.size > 0) {
      let dispatched = false;
      try {
        await dispatchDomainEvent({
          module: 'task',
          eventType: params.eventType ?? 'task.event',
          priority:
            params.severity === 'critical'
              ? 'critical'
              : params.severity === 'warning'
                ? 'high'
                : 'normal',
          channels: ['in_app', 'mobile_push'],
          title: params.title,
          message: params.message,
          actionPath: params.actionPath,
          relatedEntityType: params.relatedEntityType ?? 'task',
          relatedEntityId: params.relatedEntityId ?? null,
          requiredPermission: 'tasks.read',
          recipients: {
            specificUserIds: Array.from(targetUserIds),
          },
        });
        dispatched = true;
      } catch {
        dispatched = false;
      }

      if (!dispatched) {
        await notificationsRepository.emitForUsers({
          userIds: Array.from(targetUserIds),
          category: 'task',
          severity: params.severity ?? 'info',
          title: params.title,
          message: params.message,
          actionPath: params.actionPath,
          relatedEntityType: params.relatedEntityType ?? 'task',
          relatedEntityId: params.relatedEntityId ?? null,
        });
      }
    }

    if (params.sendEmailForCritical && emailTargets.size > 0 && isSmtpConfigured()) {
      const safeTitle = params.title.replace(/[<>&]/g, '');
      const safeMsg = params.message.replace(/[<>&]/g, '');
      await sendMailMessage({
        to: Array.from(emailTargets).slice(0, 10).join(','),
        subject: `[Revotek ERP] ${params.title}`,
        text: `${params.message}\n\nOpen ERP: ${params.actionPath}`,
        html: `<p><strong>${safeTitle}</strong></p><p>${safeMsg}</p><p>ERP Path: <code>${params.actionPath}</code></p>`,
      }).catch((err) => {
        getLogger().warn({ err }, 'Optional task email alert failed');
      });
    }
  } catch (err) {
    getLogger().warn({ err, title: params.title }, 'Best-effort task notification failed');
  }
}
