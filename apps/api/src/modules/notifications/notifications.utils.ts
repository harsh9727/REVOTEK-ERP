import {
  priorityToSeverity,
  severityToPriority,
  type NotificationCategory,
  type NotificationPriority,
  type NotificationPreferenceItem,
  type NotificationSeverity,
} from '@revotek/shared';

export const PRIVILEGED_ADMIN_ROLES = ['ceo_super_admin', 'system_admin'] as const;

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferenceItem = {
  amcExpiryAlerts: true,
  amcVisitAlerts: true,
  overdueTaskAlerts: true,
  lowStockAlerts: true,
  inventoryWorkflowAlerts: true,
  purchaseWorkflowAlerts: true,
  paymentDueAlerts: true,
  hrLeaveAlerts: true,
  hrExpiryAlerts: true,
  payrollAlerts: true,
  documentAlerts: true,
  emailDigestEnabled: false,
  inAppEnabled: true,
  emailEnabled: true,
  whatsappEnabled: false,
  smsEnabled: false,
  pushEnabled: false,
  weeklySummaryEnabled: false,
  reminderAlertsEnabled: true,
  soundEnabled: true,
  quietHoursEnabled: false,
  quietHoursStart: '22:00',
  quietHoursEnd: '08:00',
  dndUntil: null,
  modulePreferences: {},
  eventPreferences: {},
  priorityPreferences: {},
};

const ACTION_PATH_PERMISSION_RULES: Array<{ prefix: string; permissions: string[] }> = [
  { prefix: '/amc', permissions: ['amc.read'] },
  { prefix: '/customers', permissions: ['customers.read'] },
  { prefix: '/crm', permissions: ['crm.read', 'leads.read'] },
  { prefix: '/documents', permissions: ['dms.read', 'documents.read'] },
  { prefix: '/tasks', permissions: ['tasks.read', 'complaints.read'] },
  { prefix: '/complaints', permissions: ['complaints.read', 'tasks.read'] },
  { prefix: '/inventory', permissions: ['inventory.read', 'inventory.view'] },
  { prefix: '/purchases', permissions: ['purchases.read', 'purchase.view'] },
  { prefix: '/finance', permissions: ['finance.read', 'expenses.read', 'payments.read', 'invoices.read'] },
  { prefix: '/payroll', permissions: ['payroll.read', 'payslips.read'] },
  { prefix: '/hr/leave', permissions: ['leave.read', 'hr.read'] },
  { prefix: '/hr/attendance', permissions: ['attendance.read', 'hr.read'] },
  { prefix: '/hr/documents', permissions: ['employee_documents.read', 'hr.read'] },
  { prefix: '/hr/training', permissions: ['training.read', 'hr.read'] },
  { prefix: '/hr/recruitment', permissions: ['recruitment.read', 'hr.read'] },
  { prefix: '/hr', permissions: ['employees.read', 'hr.read'] },
  { prefix: '/admin', permissions: ['admin.read', 'users.read', 'audit_logs.read'] },
];

export function isPrivilegedAdmin(roleCodes: string[]): boolean {
  return roleCodes.some((code) => code === 'ceo_super_admin' || code === 'system_admin');
}

export function getAllowedNotificationCategories(
  permissions: string[],
  roleCodes: string[],
): Set<NotificationCategory> {
  if (isPrivilegedAdmin(roleCodes)) {
    return new Set<NotificationCategory>([
      'amc',
      'customer',
      'documents',
      'task',
      'complaints',
      'inventory',
      'purchases',
      'finance',
      'hr',
      'payroll',
      'crm',
      'system',
    ]);
  }

  const allowed = new Set<NotificationCategory>(['system']);
  const p = new Set(permissions);

  if (p.has('*')) {
    return new Set<NotificationCategory>([
      'amc',
      'customer',
      'documents',
      'task',
      'complaints',
      'inventory',
      'purchases',
      'finance',
      'hr',
      'payroll',
      'crm',
      'system',
    ]);
  }

  if (p.has('amc.read')) allowed.add('amc');
  if (p.has('customers.read')) allowed.add('customer');
  if (p.has('dms.read') || p.has('documents.read')) allowed.add('documents');
  if (p.has('tasks.read')) allowed.add('task');
  if (p.has('complaints.read') || p.has('tasks.read')) allowed.add('complaints');
  if (p.has('inventory.read') || p.has('inventory.view')) allowed.add('inventory');
  if (p.has('purchases.read') || p.has('purchase.view')) allowed.add('purchases');
  if (p.has('finance.read') || p.has('expenses.read') || p.has('payments.read') || p.has('invoices.read')) {
    allowed.add('finance');
  }
  if (
    p.has('hr.read') ||
    p.has('employees.read') ||
    p.has('leave.read') ||
    p.has('attendance.read') ||
    p.has('employee_documents.read')
  ) {
    allowed.add('hr');
  }
  if (p.has('payroll.read') || p.has('payslips.read')) allowed.add('payroll');
  if (p.has('crm.read') || p.has('leads.read')) allowed.add('crm');

  return allowed;
}

export function isSafeRelativeActionPath(path: string | null | undefined): boolean {
  if (!path) return false;
  const trimmed = path.trim();
  if (!trimmed.startsWith('/')) return false;
  if (trimmed.startsWith('//')) return false;
  if (/[\r\n]/.test(trimmed)) return false;
  return true;
}

export function canAccessNotificationTarget(params: {
  actionPath: string | null | undefined;
  requiredPermission?: string | null;
  permissions: string[];
  roleCodes: string[];
}): boolean {
  const { actionPath, requiredPermission, permissions, roleCodes } = params;
  if (!isSafeRelativeActionPath(actionPath)) return false;
  if (isPrivilegedAdmin(roleCodes) || permissions.includes('*')) return true;

  const permSet = new Set(permissions);
  if (requiredPermission && !permSet.has(requiredPermission)) {
    return false;
  }

  const normalizedPath = actionPath!.trim();
  if (normalizedPath.startsWith('/notifications')) return true;

  for (const rule of ACTION_PATH_PERMISSION_RULES) {
    if (normalizedPath.startsWith(rule.prefix)) {
      return rule.permissions.some((reqPerm) => permSet.has(reqPerm));
    }
  }
  return true;
}

export function normalizePriorityAndSeverity(params: {
  priority?: NotificationPriority | null;
  severity?: NotificationSeverity | null;
}): { priority: NotificationPriority; severity: NotificationSeverity } {
  if (params.priority) {
    return {
      priority: params.priority,
      severity: params.severity ?? priorityToSeverity(params.priority),
    };
  }
  const severity = params.severity ?? 'info';
  return {
    priority: severityToPriority(severity),
    severity,
  };
}

/**
 * Resolves the tightest configured lead-day bucket covering `daysLeft` so daily syncs
 * do not skip thresholds like 60d when run on day 59.
 */
export function resolveAmcLeadBucket(daysLeft: number, configuredLeadDays: number[]): number | null {
  if (daysLeft < 0) return null;
  const sortedAsc = Array.from(new Set([...configuredLeadDays.filter((d) => d >= 0), 0])).sort(
    (a, b) => a - b,
  );
  for (const bucket of sortedAsc) {
    if (daysLeft <= bucket) {
      return bucket;
    }
  }
  return null;
}

/**
 * Builds deterministic time-bucket keys respecting module cooldown hours (e.g. Inventory low stock).
 */
export function resolveCooldownBucketKey(now: Date, cooldownHours: number): string {
  const safeHours = Math.max(1, Math.min(720, Math.round(cooldownHours || 24)));
  const bucketIndex = Math.floor(now.getTime() / (safeHours * 3_600_000));
  return `${safeHours}h_${bucketIndex}`;
}
