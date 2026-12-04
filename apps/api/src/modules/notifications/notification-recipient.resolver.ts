import { and, eq, inArray, isNull } from 'drizzle-orm';
import type {
  NotificationCategory,
  NotificationChannel,
  NotificationPriority,
  NotificationRecipientType,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  departments,
  employees,
  notificationPreferences,
  roles,
  userRoles,
  users,
} from '../../db/schema/index.js';

export interface RecipientResolutionContext {
  recipientTypes?: NotificationRecipientType[];
  roleCodes?: string[];
  departmentIds?: string[];
  specificEmployeeIds?: string[];
  specificUserIds?: string[];
  assignedEmployeeIds?: string[];
  excludeUserIds?: string[];
}

export interface ResolvedRecipientTarget {
  userId: string;
  fullName: string;
  email: string;
  phone: string | null;
  allowedChannels: Set<NotificationChannel>;
  isInQuietHours: boolean;
}

const ROLE_BY_RECIPIENT_TYPE: Partial<Record<NotificationRecipientType, string>> = {
  hr_manager: 'hr_manager',
  finance_manager: 'finance_manager',
  purchase_manager: 'purchase_manager',
  service_manager: 'service_manager',
  ceo: 'ceo_super_admin',
  system_admin: 'system_admin',
  department_manager: 'department_manager',
};

export function isWithinQuietHours(
  now: Date,
  startHHmm: string,
  endHHmm: string,
): boolean {
  const [sh, sm] = startHHmm.split(':').map(Number);
  const [eh, em] = endHHmm.split(':').map(Number);
  if (
    sh === undefined ||
    sm === undefined ||
    eh === undefined ||
    em === undefined ||
    Number.isNaN(sh) ||
    Number.isNaN(sm) ||
    Number.isNaN(eh) ||
    Number.isNaN(em)
  ) {
    return false;
  }
  const currentMin = now.getHours() * 60 + now.getMinutes();
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;
  if (startMin === endMin) return false;
  if (startMin < endMin) {
    return currentMin >= startMin && currentMin < endMin;
  }
  // Overnight quiet window (e.g., 22:00 - 08:00)
  return currentMin >= startMin || currentMin < endMin;
}

export async function resolveDynamicRecipients(params: {
  context: RecipientResolutionContext;
  module: NotificationCategory;
  eventType: string;
  priority: NotificationPriority;
  requestedChannels: NotificationChannel[];
  enforceCriticalBypass?: boolean;
}): Promise<ResolvedRecipientTarget[]> {
  const db = getDb();
  const userIds = new Set<string>(params.context.specificUserIds ?? []);
  const roleCodes = new Set<string>(params.context.roleCodes ?? []);
  const employeeIds = new Set<string>([
    ...(params.context.specificEmployeeIds ?? []),
    ...(params.context.assignedEmployeeIds ?? []),
  ]);

  for (const rType of params.context.recipientTypes ?? []) {
    const mappedRole = ROLE_BY_RECIPIENT_TYPE[rType];
    if (mappedRole) roleCodes.add(mappedRole);
  }

  // Resolve department heads + employees in selected departments
  if (params.context.departmentIds && params.context.departmentIds.length > 0) {
    const [deptRows, deptEmps] = await Promise.all([
      db
        .select({ headEmployeeId: departments.headEmployeeId })
        .from(departments)
        .where(inArray(departments.id, params.context.departmentIds)),
      db
        .select({ userId: employees.userId })
        .from(employees)
        .where(
          and(
            inArray(employees.departmentId, params.context.departmentIds),
            isNull(employees.deletedAt),
          ),
        ),
    ]);

    if ((params.context.recipientTypes ?? []).includes('department_manager')) {
      for (const d of deptRows) {
        if (d.headEmployeeId) employeeIds.add(d.headEmployeeId);
      }
    }
    if ((params.context.recipientTypes ?? []).includes('department')) {
      for (const e of deptEmps) {
        if (e.userId) userIds.add(e.userId);
      }
    }
  }

  // Resolve employee IDs -> user IDs
  if (employeeIds.size > 0) {
    const empUsers = await db
      .select({ userId: employees.userId })
      .from(employees)
      .where(and(inArray(employees.id, Array.from(employeeIds)), isNull(employees.deletedAt)));
    for (const row of empUsers) {
      if (row.userId) userIds.add(row.userId);
    }
  }

  // Resolve role codes -> user IDs
  if (roleCodes.size > 0) {
    const roleRows = await db
      .select({ userId: users.id })
      .from(users)
      .innerJoin(userRoles, eq(users.id, userRoles.userId))
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(
        and(
          inArray(roles.code, Array.from(roleCodes)),
          eq(users.status, 'active'),
          isNull(users.deletedAt),
        ),
      );
    for (const row of roleRows) {
      userIds.add(row.userId);
    }
  }

  for (const excluded of params.context.excludeUserIds ?? []) {
    userIds.delete(excluded);
  }

  if (userIds.size === 0) return [];

  const targetIds = Array.from(userIds);
  const [userRows, prefRows] = await Promise.all([
    db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        status: users.status,
      })
      .from(users)
      .where(and(inArray(users.id, targetIds), eq(users.status, 'active'), isNull(users.deletedAt))),
    db
      .select()
      .from(notificationPreferences)
      .where(inArray(notificationPreferences.userId, targetIds)),
  ]);

  const prefMap = new Map(prefRows.map((p) => [p.userId, p]));
  const isCriticalSecurity =
    Boolean(params.enforceCriticalBypass) &&
    params.priority === 'critical' &&
    (params.module === 'system' || params.module === 'complaints');

  const now = new Date();
  const resolved: ResolvedRecipientTarget[] = [];

  for (const user of userRows) {
    const pref = prefMap.get(user.id);

    if (pref && !isCriticalSecurity) {
      if (pref.modulePreferences && pref.modulePreferences[params.module] === false) {
        continue;
      }
      if (pref.eventPreferences && pref.eventPreferences[params.eventType] === false) {
        continue;
      }
      if (pref.priorityPreferences && pref.priorityPreferences[params.priority] === false) {
        continue;
      }
    }

    const inDnd =
      !isCriticalSecurity &&
      Boolean(pref?.dndUntil && pref.dndUntil.getTime() > now.getTime());
    const inQuiet =
      !isCriticalSecurity &&
      Boolean(
        pref?.quietHoursEnabled &&
          isWithinQuietHours(now, pref.quietHoursStart, pref.quietHoursEnd),
      );

    const allowedChannels = new Set<NotificationChannel>();
    for (const ch of params.requestedChannels) {
      if (isCriticalSecurity) {
        allowedChannels.add(ch);
        continue;
      }
      if (ch === 'in_app' && (pref?.inAppEnabled ?? true)) allowedChannels.add('in_app');
      if (ch === 'email' && (pref?.emailEnabled ?? true)) allowedChannels.add('email');
      if (ch === 'whatsapp' && Boolean(pref?.whatsappEnabled)) allowedChannels.add('whatsapp');
      if (ch === 'sms' && Boolean(pref?.smsEnabled)) allowedChannels.add('sms');
      if ((ch === 'browser_push' || ch === 'mobile_push') && Boolean(pref?.pushEnabled)) {
        allowedChannels.add(ch);
      }
    }

    if (allowedChannels.size === 0 && !isCriticalSecurity) {
      continue;
    }

    resolved.push({
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      allowedChannels,
      isInQuietHours: inDnd || inQuiet,
    });
  }

  return resolved;
}
