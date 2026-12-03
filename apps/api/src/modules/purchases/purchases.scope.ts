import type { AuthContext } from '../auth/auth.context.js';
import { hrScopeRepository } from '../hr/hr.scope.js';

const FULL_PURCHASE_ROLES = new Set([
  'ceo_super_admin',
  'super_admin',
  'system_admin',
  'admin',
  'purchase_manager',
  'inventory_manager',
]);

const FINANCE_OR_BANK_ROLES = new Set([
  'ceo_super_admin',
  'super_admin',
  'system_admin',
  'admin',
  'purchase_manager',
  'accountant',
]);

export interface PurchaseAccessScope {
  userId: string;
  roleCodes: string[];
  permissions: Set<string>;
  isFullPurchaseAccess: boolean;
  canApproveRequests: boolean;
  canApproveOrders: boolean;
  canViewBankDetails: boolean;
  ownEmployeeId: string | null;
  ownDepartmentId: string | null;
}

export async function resolvePurchaseAccessScope(auth: AuthContext): Promise<PurchaseAccessScope> {
  const roleCodes = auth.roles.map((r) => r.code);
  const permissions = new Set(auth.permissions);

  const isFullPurchaseAccess =
    roleCodes.some((r) => FULL_PURCHASE_ROLES.has(r)) ||
    permissions.has('purchase.order.approve') ||
    permissions.has('purchase.settings.manage') ||
    permissions.has('purchases.approve');

  const canApproveRequests =
    isFullPurchaseAccess ||
    permissions.has('purchase.request.approve') ||
    roleCodes.includes('department_manager');

  const canApproveOrders =
    isFullPurchaseAccess || permissions.has('purchase.order.approve') || permissions.has('purchases.approve');

  const canViewBankDetails =
    roleCodes.some((r) => FINANCE_OR_BANK_ROLES.has(r)) ||
    permissions.has('expenses.approve') ||
    permissions.has('purchase.order.approve') ||
    permissions.has('purchases.approve') ||
    permissions.has('purchase.settings.manage');

  const empScope = isFullPurchaseAccess
    ? { ownEmployeeId: null, managedDepartmentIds: [] as string[] }
    : await hrScopeRepository.findUserEmployeeScope(auth.user.id);

  return {
    userId: auth.user.id,
    roleCodes,
    permissions,
    isFullPurchaseAccess,
    canApproveRequests,
    canApproveOrders,
    canViewBankDetails,
    ownEmployeeId: empScope.ownEmployeeId,
    ownDepartmentId: empScope.managedDepartmentIds[0] ?? null,
  };
}

export function canAccessDepartmentPurchaseRecord(
  scope: PurchaseAccessScope,
  record: { createdBy?: string | null; departmentId?: string | null },
): boolean {
  if (scope.isFullPurchaseAccess || scope.permissions.has('purchase.dashboard.view')) {
    return true;
  }
  if (record.createdBy && record.createdBy === scope.userId) return true;
  if (scope.ownDepartmentId && record.departmentId && record.departmentId === scope.ownDepartmentId) {
    return true;
  }
  return false;
}

export function assertCanApproveEntity(
  scope: PurchaseAccessScope,
  opts: {
    creatorUserId?: string | null;
    allowSelfApproval: boolean;
    requiredPermission: 'purchase.request.approve' | 'purchase.order.approve';
  },
): { allowed: boolean; reason?: string } {
  const isCeo = scope.roleCodes.includes('ceo_super_admin') || scope.roleCodes.includes('super_admin');
  if (!isCeo && !scope.permissions.has(opts.requiredPermission) && !scope.permissions.has('purchases.approve')) {
    return { allowed: false, reason: `Missing approval permission: ${opts.requiredPermission}` };
  }
  if (!opts.allowSelfApproval && !isCeo && opts.creatorUserId && opts.creatorUserId === scope.userId) {
    return {
      allowed: false,
      reason: 'Self-approval is disabled by Purchase policy: another authorized approver must review this record.',
    };
  }
  return { allowed: true };
}

export function redactSupplierBankDetails<
  T extends {
    bankName?: string | null;
    bankAccountNumber?: string | null;
    bankIfscCode?: string | null;
    bankBranch?: string | null;
  },
>(supplier: T, canViewBank: boolean): T {
  if (canViewBank) return supplier;
  return {
    ...supplier,
    bankName: null,
    bankAccountNumber: null,
    bankIfscCode: null,
    bankBranch: null,
  };
}
