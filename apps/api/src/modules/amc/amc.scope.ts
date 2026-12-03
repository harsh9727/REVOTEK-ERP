import type { AuthContext } from '../auth/auth.context.js';
import { hrScopeRepository } from '../hr/hr.scope.js';

const FULL_AMC_ROLES = new Set([
  'ceo_super_admin',
  'super_admin',
  'system_admin',
  'admin',
  'service_manager',
  'service_coordinator',
  'sales_manager',
  'accountant',
  'customer_care',
  'readonly_user',
]);

export interface AmcAccessScope {
  userId: string;
  roleCodes: string[];
  permissions: Set<string>;
  isFullAmcAccess: boolean;
  isTechnicianOnly: boolean;
  isSalesExecutiveOnly: boolean;
  ownEmployeeId: string | null;
}

export async function resolveAmcAccessScope(auth: AuthContext): Promise<AmcAccessScope> {
  const roleCodes = auth.roles.map((r) => r.code);
  const permissions = new Set(auth.permissions);

  const isFullAmcAccess =
    roleCodes.some((code) => FULL_AMC_ROLES.has(code)) ||
    permissions.has('amc.approve') ||
    permissions.has('amc.settings.manage') ||
    permissions.has('amc.billing.manage') ||
    permissions.has('amc.visits.assign');

  const empScope = isFullAmcAccess
    ? { ownEmployeeId: null }
    : await hrScopeRepository.findUserEmployeeScope(auth.user.id);

  const isTechnicianOnly = !isFullAmcAccess && roleCodes.includes('technician');
  const isSalesExecutiveOnly = !isFullAmcAccess && roleCodes.includes('sales_executive');

  return {
    userId: auth.user.id,
    roleCodes,
    permissions,
    isFullAmcAccess,
    isTechnicianOnly,
    isSalesExecutiveOnly,
    ownEmployeeId: empScope.ownEmployeeId,
  };
}

export interface AmcContractScopeCandidate {
  id: string;
  createdBy?: string | null;
  technicianEmployeeId?: string | null;
  backupTechnicianEmployeeId?: string | null;
  salesOwnerId?: string | null;
}

export function canAccessAmcContract(
  scope: AmcAccessScope,
  contract: AmcContractScopeCandidate,
  assignedVisitContractIds?: Set<string>,
): boolean {
  if (scope.isFullAmcAccess) return true;
  if (contract.createdBy && contract.createdBy === scope.userId) return true;

  if (scope.ownEmployeeId) {
    if (
      contract.technicianEmployeeId === scope.ownEmployeeId ||
      contract.backupTechnicianEmployeeId === scope.ownEmployeeId ||
      contract.salesOwnerId === scope.ownEmployeeId
    ) {
      return true;
    }
    if (assignedVisitContractIds?.has(contract.id)) return true;
  }
  return false;
}

export interface AmcVisitScopeCandidate {
  amcContractId: string;
  assignedEmployeeId?: string | null;
  contractTechnicianId?: string | null;
  backupTechnicianId?: string | null;
  salesOwnerId?: string | null;
  createdBy?: string | null;
}

export function canAccessAmcVisit(scope: AmcAccessScope, visit: AmcVisitScopeCandidate): boolean {
  if (scope.isFullAmcAccess) return true;
  if (visit.createdBy && visit.createdBy === scope.userId) return true;
  if (scope.ownEmployeeId) {
    if (
      visit.assignedEmployeeId === scope.ownEmployeeId ||
      visit.contractTechnicianId === scope.ownEmployeeId ||
      visit.backupTechnicianId === scope.ownEmployeeId ||
      visit.salesOwnerId === scope.ownEmployeeId
    ) {
      return true;
    }
  }
  return false;
}
