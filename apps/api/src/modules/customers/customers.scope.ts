import { and, eq, isNull } from 'drizzle-orm';
import type { CustomerItem } from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  amcVisits,
  customerActivityLogs,
  customers,
  leads,
  serviceComplaints,
  taskAssignments,
  tasks,
} from '../../db/schema/index.js';
import { ForbiddenError } from '../../shared/errors/app-error.js';
import type { AuthContext } from '../auth/auth.context.js';
import { hrScopeRepository } from '../hr/hr.scope.js';

const FULL_CUSTOMER_ADMIN_ROLES = new Set([
  'ceo_super_admin',
  'super_admin',
  'system_admin',
  'admin',
  'sales_manager',
  'service_manager',
]);

export interface CustomerAccessScope {
  userId: string;
  roleCodes: string[];
  permissions: Set<string>;
  isFullCustomerAdmin: boolean;
  isSalesExecutive: boolean;
  isCustomerCare: boolean;
  isTechnician: boolean;
  isAccountant: boolean;
  canViewFinance: boolean;
  canViewTaxIdentity: boolean;
  canViewConfidentialDocs: boolean;
  canBlacklist: boolean;
  ownEmployeeId: string | null;
  technicianCustomerIds: string[] | null;
  salesAllowedLeadCustomerIds: string[] | null;
}

export async function resolveCustomerAccessScope(auth: AuthContext): Promise<CustomerAccessScope> {
  const roleCodes = auth.roles.map((r) => r.code);
  const permissions = new Set(auth.permissions);

  const isFullCustomerAdmin =
    roleCodes.some((r) => FULL_CUSTOMER_ADMIN_ROLES.has(r)) ||
    permissions.has('*') ||
    permissions.has('customers.settings.manage') ||
    permissions.has('customers.bulk');

  const isAccountant = !isFullCustomerAdmin && roleCodes.includes('accountant');
  const isCustomerCare = !isFullCustomerAdmin && roleCodes.includes('customer_care');
  const isSalesExecutive = !isFullCustomerAdmin && roleCodes.includes('sales_executive');
  const isTechnician =
    !isFullCustomerAdmin &&
    !isSalesExecutive &&
    !isCustomerCare &&
    !isAccountant &&
    roleCodes.includes('technician');

  const empScope =
    isFullCustomerAdmin || isAccountant || isCustomerCare
      ? { ownEmployeeId: null }
      : await hrScopeRepository.findUserEmployeeScope(auth.user.id);

  let technicianCustomerIds: string[] | null = null;
  if (isTechnician) {
    technicianCustomerIds = await getTechnicianCustomerIds(empScope.ownEmployeeId);
  }

  let salesAllowedLeadCustomerIds: string[] | null = null;
  if (isSalesExecutive && empScope.ownEmployeeId) {
    const db = getDb();
    const leadCusts = await db
      .select({ id: leads.convertedCustomerId })
      .from(leads)
      .where(and(eq(leads.assignedEmployeeId, empScope.ownEmployeeId), isNull(leads.deletedAt)));
    salesAllowedLeadCustomerIds = leadCusts
      .map((l) => l.id)
      .filter((id): id is string => Boolean(id));
  }

  const canViewFinance =
    isFullCustomerAdmin ||
    isAccountant ||
    permissions.has('customer_finance.read') ||
    permissions.has('finance.read') ||
    permissions.has('payments.read') ||
    permissions.has('invoices.read');

  const canViewTaxIdentity =
    isFullCustomerAdmin || isAccountant || isSalesExecutive || permissions.has('customer_finance.read');

  const canViewConfidentialDocs =
    isFullCustomerAdmin || isAccountant || permissions.has('customer_documents.manage');

  const canBlacklist =
    isFullCustomerAdmin ||
    permissions.has('customers.delete') ||
    permissions.has('customers.settings.manage');

  return {
    userId: auth.user.id,
    roleCodes,
    permissions,
    isFullCustomerAdmin,
    isSalesExecutive,
    isCustomerCare,
    isTechnician,
    isAccountant,
    canViewFinance,
    canViewTaxIdentity,
    canViewConfidentialDocs,
    canBlacklist,
    ownEmployeeId: empScope.ownEmployeeId,
    technicianCustomerIds,
    salesAllowedLeadCustomerIds,
  };
}

export async function getTechnicianCustomerIds(employeeId: string | null): Promise<string[]> {
  if (!employeeId) return [];
  const db = getDb();
  const [taskRows, visitRows, directComplaintTaskRows] = await Promise.all([
    db
      .select({ customerId: tasks.customerId })
      .from(taskAssignments)
      .innerJoin(tasks, eq(taskAssignments.taskId, tasks.id))
      .where(and(eq(taskAssignments.employeeId, employeeId), isNull(tasks.deletedAt))),
    db
      .select({ customerId: amcContracts.customerId })
      .from(amcVisits)
      .innerJoin(amcContracts, eq(amcVisits.amcContractId, amcContracts.id))
      .where(and(eq(amcVisits.assignedEmployeeId, employeeId), isNull(amcContracts.deletedAt))),
    db
      .select({ customerId: serviceComplaints.customerId })
      .from(serviceComplaints)
      .innerJoin(tasks, eq(serviceComplaints.linkedTaskId, tasks.id))
      .innerJoin(taskAssignments, eq(taskAssignments.taskId, tasks.id))
      .where(eq(taskAssignments.employeeId, employeeId)),
  ]);

  const set = new Set<string>();
  for (const r of taskRows) if (r.customerId) set.add(r.customerId);
  for (const r of visitRows) if (r.customerId) set.add(r.customerId);
  for (const r of directComplaintTaskRows) if (r.customerId) set.add(r.customerId);
  return Array.from(set);
}

export function canAccessCustomerRecord(
  scope: CustomerAccessScope,
  rec: {
    id: string;
    createdBy?: string | null;
    accountManagerEmployeeId?: string | null;
  },
): boolean {
  if (scope.isFullCustomerAdmin || scope.isAccountant || scope.isCustomerCare) return true;
  if (scope.isTechnician) {
    return (scope.technicianCustomerIds ?? []).includes(rec.id);
  }
  if (scope.isSalesExecutive) {
    if (rec.createdBy && rec.createdBy === scope.userId) return true;
    if (scope.ownEmployeeId && rec.accountManagerEmployeeId === scope.ownEmployeeId) return true;
    if ((scope.salesAllowedLeadCustomerIds ?? []).includes(rec.id)) return true;
    return false;
  }
  return true;
}

export function assertCanAccessCustomerRecord(
  scope: CustomerAccessScope,
  rec: {
    id: string;
    createdBy?: string | null;
    accountManagerEmployeeId?: string | null;
  },
): void {
  if (!canAccessCustomerRecord(scope, rec)) {
    throw new ForbiddenError('You do not have permission to access this customer record.');
  }
}

export async function assertCanAccessCustomerId(
  scope: CustomerAccessScope,
  customerId: string,
): Promise<void> {
  if (scope.isFullCustomerAdmin || scope.isAccountant || scope.isCustomerCare) return;
  const db = getDb();
  const [cust] = await db
    .select({
      id: customers.id,
      createdBy: customers.createdBy,
      accountManagerEmployeeId: customers.accountManagerEmployeeId,
    })
    .from(customers)
    .where(and(eq(customers.id, customerId), isNull(customers.deletedAt)))
    .limit(1);
  if (!cust) return;
  assertCanAccessCustomerRecord(scope, cust);
}

export function maskCustomerItem(scope: CustomerAccessScope, item: CustomerItem): CustomerItem {
  if (scope.canViewTaxIdentity) return item;
  return {
    ...item,
    gstin: item.gstin ? `****${item.gstin.slice(-4)}` : null,
    pan: item.pan ? `****${item.pan.slice(-3)}` : null,
    businessRegDetails: item.businessRegDetails ? 'RESTRICTED' : null,
  };
}

export async function recordCustomerActivity(params: {
  customerId: string;
  entityType: string;
  entityId?: string | null;
  action: string;
  previousValue?: unknown;
  newValue?: unknown;
  remarks?: string | null;
  actorUserId?: string | null;
}): Promise<void> {
  try {
    const db = getDb();
    await db.insert(customerActivityLogs).values({
      customerId: params.customerId,
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      action: params.action,
      previousValue: (params.previousValue as Record<string, unknown> | null) ?? null,
      newValue: (params.newValue as Record<string, unknown> | null) ?? null,
      remarks: params.remarks ?? null,
      actorUserId: params.actorUserId ?? null,
    });
  } catch {
    // Do not fail primary transaction if log helper is invoked outside mocked unit DBs
  }
}

export function getAccessibleCustomerIdsFilter(scope: CustomerAccessScope): string[] | null {
  if (scope.isFullCustomerAdmin || scope.isAccountant || scope.isCustomerCare) return null;
  if (scope.isTechnician) return scope.technicianCustomerIds ?? [];
  return null;
}
