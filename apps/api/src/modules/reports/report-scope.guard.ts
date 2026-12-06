import { ForbiddenError } from '../../shared/errors/app-error.js';
import type { AuthContext } from '../auth/auth.context.js';
import { resolveHrAccessScope, type HrAccessScope } from '../hr/hr.scope.js';

export function isSuperAdminAuth(auth: AuthContext): boolean {
  return (
    auth.roles.some((r) => r.code === 'ceo_super_admin' || r.code === 'super_admin') ||
    auth.permissions.includes('*')
  );
}

export function getAuthPermissionSet(auth: AuthContext): Set<string> {
  return new Set(auth.permissions);
}

export function canAccessReportDefinition(
  auth: AuthContext,
  report: {
    isSystem: boolean;
    ownerUserId: string | null;
    visibility: string;
    departmentId: string | null;
    requiredPermissions: string[];
    isConfidential?: boolean;
  },
  options?: {
    sharedReportIds?: Set<string>;
    reportId?: string;
    userDepartmentId?: string | null;
  },
): boolean {
  if (isSuperAdminAuth(auth)) {
    return true;
  }

  const perms = getAuthPermissionSet(auth);

  // Underlying module permissions must ALWAYS be satisfied (sharing never bypasses module RBAC)
  if (report.requiredPermissions.length > 0) {
    const hasUnderlying = report.requiredPermissions.every((code) => perms.has(code));
    if (!hasUnderlying) {
      return false;
    }
  }

  if (report.isSystem) {
    return (
      perms.has('reports.read') ||
      perms.has('reports.list.view') ||
      perms.has('reports.module.view') ||
      perms.has('reports.dashboard.view') ||
      report.requiredPermissions.some((code) => perms.has(code))
    );
  }

  // Custom reports: owner, shared user/dept/role, department match, or company visibility
  if (report.ownerUserId && report.ownerUserId === auth.user.id) {
    return true;
  }
  if (options?.reportId && options.sharedReportIds?.has(options.reportId)) {
    return true;
  }
  if (report.visibility === 'company') {
    return perms.has('reports.list.view') || perms.has('reports.read');
  }
  if (
    report.visibility === 'department' &&
    report.departmentId &&
    options?.userDepartmentId &&
    report.departmentId === options.userDepartmentId
  ) {
    return true;
  }

  return false;
}

export function assertCanAccessReportDefinition(
  auth: AuthContext,
  report: Parameters<typeof canAccessReportDefinition>[1],
  options?: Parameters<typeof canAccessReportDefinition>[2],
): void {
  if (!canAccessReportDefinition(auth, report, options)) {
    throw new ForbiddenError('You do not have permission to access this report.');
  }
}

export interface ReportExecutionSecurityContext {
  auth: AuthContext;
  isSuperAdmin: boolean;
  hrScope: HrAccessScope;
  canExportFormat: (format: 'pdf' | 'xlsx' | 'csv') => boolean;
}

export async function buildReportSecurityContext(
  auth: AuthContext,
): Promise<ReportExecutionSecurityContext> {
  const hrScope = await resolveHrAccessScope(auth, { requireEmployeeLookup: true });
  const perms = getAuthPermissionSet(auth);
  const superAdmin = isSuperAdminAuth(auth);

  return {
    auth,
    isSuperAdmin: superAdmin,
    hrScope,
    canExportFormat: (format) => {
      if (superAdmin) return true;
      if (format === 'pdf') return perms.has('reports.export.pdf') || perms.has('reports.read');
      if (format === 'xlsx') return perms.has('reports.export.excel') || perms.has('reports.read');
      return perms.has('reports.export.csv') || perms.has('reports.read');
    },
  };
}
