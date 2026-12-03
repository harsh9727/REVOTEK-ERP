import type { AuthContext } from '../auth/auth.context.js';
import { hrScopeRepository } from '../hr/hr.scope.js';

const FULL_INVENTORY_ROLES = new Set([
  'ceo_super_admin',
  'super_admin',
  'system_admin',
  'admin',
  'inventory_manager',
  'store_manager',
  'service_manager',
  'project_manager',
  'accountant',
  'readonly_user',
]);

export interface InventoryAccessScope {
  userId: string;
  roleCodes: string[];
  permissions: Set<string>;
  isFullInventoryAccess: boolean;
  canViewValuation: boolean;
  ownEmployeeId: string | null;
}

export async function resolveInventoryAccessScope(
  auth: AuthContext,
): Promise<InventoryAccessScope> {
  const roleCodes = auth.roles.map((r) => r.code);
  const permissions = new Set(auth.permissions);

  const isFullInventoryAccess =
    roleCodes.some((r) => FULL_INVENTORY_ROLES.has(r)) ||
    permissions.has('inventory.approve') ||
    permissions.has('inventory.stock.view') ||
    permissions.has('inventory.items.manage') ||
    permissions.has('inventory.write');

  const canViewValuation =
    isFullInventoryAccess ||
    permissions.has('inventory.valuation.view') ||
    permissions.has('finance.read');

  const empScope = isFullInventoryAccess
    ? { ownEmployeeId: null }
    : await hrScopeRepository.findUserEmployeeScope(auth.user.id);

  return {
    userId: auth.user.id,
    roleCodes,
    permissions,
    isFullInventoryAccess,
    canViewValuation,
    ownEmployeeId: empScope.ownEmployeeId,
  };
}

export function canAccessEmployeeInventoryRecord(
  scope: InventoryAccessScope,
  record: { createdBy?: string | null; employeeId?: string | null },
): boolean {
  if (scope.isFullInventoryAccess) return true;
  if (record.createdBy && record.createdBy === scope.userId) return true;
  if (scope.ownEmployeeId && record.employeeId === scope.ownEmployeeId) return true;
  return false;
}
