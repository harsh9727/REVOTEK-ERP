import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { getDb } from '../../db/index.js';
import { departments, employees } from '../../db/schema/index.js';
import { ForbiddenError } from '../../shared/errors/app-error.js';
import type { AuthContext } from '../auth/auth.context.js';

const FULL_HR_ROLES = new Set([
  'ceo_super_admin',
  'super_admin',
  'system_admin',
  'admin',
  'hr_manager',
  'hr_executive',
]);
const PAYROLL_ADMIN_ROLES = new Set([
  'ceo_super_admin',
  'super_admin',
  'system_admin',
  'admin',
  'hr_manager',
  'finance_manager',
  'accounts_manager',
  'accountant',
]);
const MANAGER_ROLES = new Set(['department_manager', 'sales_manager', 'service_manager', 'store_manager']);

export interface UserEmployeeScopeData {
  ownEmployeeId: string | null;
  managedDepartmentIds: string[];
  teamEmployeeIds: string[];
}

export interface HrAccessScope {
  userId: string;
  roleCodes: string[];
  permissions: Set<string>;
  isFullHrAdmin: boolean;
  isPayrollAdmin: boolean;
  isManager: boolean;
  canViewSensitiveIdentity: boolean;
  canViewMaskedSalaryBank: boolean;
  ownEmployeeId: string | null;
  managedDepartmentIds: string[];
  teamEmployeeIds: string[];
}

export const hrScopeRepository = {
  async findUserEmployeeScope(userId: string): Promise<UserEmployeeScopeData> {
    const db = getDb();
    const [own] = await db
      .select({ id: employees.id })
      .from(employees)
      .where(and(eq(employees.userId, userId), isNull(employees.deletedAt)))
      .limit(1);

    if (!own) {
      return { ownEmployeeId: null, managedDepartmentIds: [], teamEmployeeIds: [] };
    }

    const headDepts = await db
      .select({ id: departments.id })
      .from(departments)
      .where(eq(departments.headEmployeeId, own.id));
    const managedDepartmentIds = headDepts.map((d) => d.id);

    const teamCondition =
      managedDepartmentIds.length > 0
        ? or(eq(employees.reportingManagerId, own.id), inArray(employees.departmentId, managedDepartmentIds))
        : eq(employees.reportingManagerId, own.id);

    const teamRows = await db
      .select({ id: employees.id })
      .from(employees)
      .where(and(teamCondition, isNull(employees.deletedAt)));

    const teamEmployeeIds = Array.from(new Set(teamRows.map((row) => row.id).filter((id) => id !== own.id)));

    return {
      ownEmployeeId: own.id,
      managedDepartmentIds,
      teamEmployeeIds,
    };
  },
};

export async function resolveHrAccessScope(
  auth: AuthContext,
  options?: { requireEmployeeLookup?: boolean },
): Promise<HrAccessScope> {
  const roleCodes = auth.roles.map((r) => r.code);
  const permissions = new Set(auth.permissions);

  const isFullHrAdmin =
    roleCodes.some((r) => FULL_HR_ROLES.has(r)) ||
    permissions.has('employees.create') ||
    permissions.has('employees.update') ||
    permissions.has('employees.delete') ||
    permissions.has('hr.settings.update') ||
    permissions.has('employee_documents.verify');

  const isPayrollAdmin =
    roleCodes.some((r) => PAYROLL_ADMIN_ROLES.has(r)) ||
    permissions.has('payroll.create') ||
    permissions.has('payroll.approve') ||
    permissions.has('payroll.run');

  const hasManagerRole = roleCodes.some((r) => MANAGER_ROLES.has(r));

  let scopeData: UserEmployeeScopeData = {
    ownEmployeeId: null,
    managedDepartmentIds: [],
    teamEmployeeIds: [],
  };

  if ((!isFullHrAdmin && !isPayrollAdmin) || options?.requireEmployeeLookup) {
    scopeData = await hrScopeRepository.findUserEmployeeScope(auth.user.id);
  }

  const isManager =
    hasManagerRole || scopeData.teamEmployeeIds.length > 0 || scopeData.managedDepartmentIds.length > 0;

  const canViewSensitiveIdentity =
    roleCodes.some(
      (r) =>
        FULL_HR_ROLES.has(r) ||
        r === 'accounts_manager' ||
        r === 'finance_manager' ||
        r === 'accountant',
    ) ||
    permissions.has('employee_documents.verify') ||
    permissions.has('employees.update');

  const canViewMaskedSalaryBank = isPayrollAdmin || isFullHrAdmin;

  return {
    userId: auth.user.id,
    roleCodes,
    permissions,
    isFullHrAdmin,
    isPayrollAdmin,
    isManager,
    canViewSensitiveIdentity,
    canViewMaskedSalaryBank,
    ownEmployeeId: scopeData.ownEmployeeId,
    managedDepartmentIds: scopeData.managedDepartmentIds,
    teamEmployeeIds: scopeData.teamEmployeeIds,
  };
}

export function getScopedEmployeeIds(scope: HrAccessScope): string[] | null {
  if (scope.isFullHrAdmin || scope.isPayrollAdmin) {
    return null;
  }
  const allowed = new Set<string>(scope.teamEmployeeIds);
  if (scope.ownEmployeeId) {
    allowed.add(scope.ownEmployeeId);
  }
  return Array.from(allowed);
}

export function canAccessEmployee(scope: HrAccessScope, targetEmployeeId: string): boolean {
  if (scope.isFullHrAdmin || scope.isPayrollAdmin) {
    return true;
  }
  if (scope.ownEmployeeId && targetEmployeeId === scope.ownEmployeeId) {
    return true;
  }
  return scope.teamEmployeeIds.includes(targetEmployeeId);
}

export function assertReadableEmployee(scope: HrAccessScope, targetEmployeeId: string): void {
  if (!canAccessEmployee(scope, targetEmployeeId)) {
    throw new ForbiddenError('You do not have permission to access this employee record.');
  }
}

export function assertSelfOrHr(scope: HrAccessScope, targetEmployeeId: string): void {
  if (scope.isFullHrAdmin) {
    return;
  }
  if (!scope.ownEmployeeId || scope.ownEmployeeId !== targetEmployeeId) {
    throw new ForbiddenError('You can only perform this action for your own employee record.');
  }
}

export function assertNotSelfApproval(
  auth: AuthContext,
  targetEmployeeUserId: string | null | undefined,
  actionLabel = 'request',
): void {
  if (targetEmployeeUserId && targetEmployeeUserId === auth.user.id) {
    throw new ForbiddenError(`You cannot approve or decide your own ${actionLabel}.`);
  }
}

export function maskTail(value: string | null | undefined, visibleChars = 4): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length <= visibleChars) {
    return '*'.repeat(trimmed.length);
  }
  return `${'*'.repeat(Math.max(4, trimmed.length - visibleChars))}${trimmed.slice(-visibleChars)}`;
}

export function maskDocumentNumber(value: string | null | undefined, allowFull = false): string | null {
  if (!value) return null;
  if (allowFull) return value;
  return maskTail(value, 4);
}

export function maskBankAccount(value: string | null | undefined, allowFull = false): string | null {
  if (!value) return null;
  if (allowFull) return value;
  return maskTail(value, 4);
}

export function maskStatutoryId(value: string | null | undefined, allowFull = false): string | null {
  if (!value) return null;
  if (allowFull) return value;
  return maskTail(value, 4);
}
