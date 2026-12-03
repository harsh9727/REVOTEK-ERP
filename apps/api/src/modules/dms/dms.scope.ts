import { and, eq, inArray, isNull } from 'drizzle-orm';
import { getDb } from '../../db/index.js';
import {
  dmsActivityLogs,
  dmsDocumentPermissions,
  dmsDocumentShares,
  employees,
} from '../../db/schema/index.js';
import { ForbiddenError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { getTechnicianCustomerIds } from '../customers/customers.scope.js';
import { hrScopeRepository } from '../hr/hr.scope.js';

const FULL_DMS_ADMIN_ROLES = new Set([
  'ceo_super_admin',
  'super_admin',
  'system_admin',
  'admin',
]);

export type DmsActionType =
  | 'view'
  | 'download'
  | 'print'
  | 'edit'
  | 'upload_version'
  | 'approve'
  | 'archive'
  | 'share'
  | 'delete';

export interface DmsAccessScope {
  userId: string;
  userName: string;
  roleCodes: string[];
  permissions: Set<string>;
  isFullDmsAdmin: boolean;
  isHrManager: boolean;
  isAccountant: boolean;
  isSalesManager: boolean;
  isServiceManager: boolean;
  isDepartmentManager: boolean;
  isTechnician: boolean;
  ownEmployeeId: string | null;
  ownDepartmentId: string | null;
  ownDesignationId: string | null;
  managedDepartmentIds: string[];
  technicianCustomerIds: string[];
}

export interface DmsGrantOverlay {
  canView: boolean;
  canDownload: boolean;
  canPrint: boolean;
  canEditMetadata: boolean;
  canUploadVersion: boolean;
  canApprove: boolean;
  canArchive: boolean;
  canShare: boolean;
}

export interface DmsDocumentAccessTarget {
  id: string;
  relatedModule: string;
  customerId: string | null;
  employeeId: string | null;
  departmentId: string | null;
  uploadedByUserId: string | null;
  createdBy: string | null;
  isConfidential: boolean;
  legalHold: boolean;
  status: string;
}

export async function resolveDmsAccessScope(auth: AuthContext): Promise<DmsAccessScope> {
  const roleCodes = auth.roles.map((r) => r.code);
  const permissions = new Set(auth.permissions);

  const isFullDmsAdmin =
    roleCodes.some((r) => FULL_DMS_ADMIN_ROLES.has(r)) ||
    permissions.has('*') ||
    permissions.has('dms.settings.manage') ||
    permissions.has('dms.retention.manage');

  const isHrManager = !isFullDmsAdmin && roleCodes.some((r) => r === 'hr_manager' || r === 'hr_executive');
  const isAccountant = !isFullDmsAdmin && roleCodes.includes('accountant');
  const isSalesManager = !isFullDmsAdmin && roleCodes.includes('sales_manager');
  const isServiceManager = !isFullDmsAdmin && roleCodes.includes('service_manager');
  const isDepartmentManager = !isFullDmsAdmin && roleCodes.includes('department_manager');
  const isTechnician =
    !isFullDmsAdmin &&
    !isHrManager &&
    !isAccountant &&
    !isSalesManager &&
    !isServiceManager &&
    roleCodes.includes('technician');

  const empScope = isFullDmsAdmin
    ? { ownEmployeeId: null, managedDepartmentIds: [], teamEmployeeIds: [] }
    : await hrScopeRepository.findUserEmployeeScope(auth.user.id);

  let ownDepartmentId: string | null = null;
  let ownDesignationId: string | null = null;
  if (empScope.ownEmployeeId) {
    const db = getDb();
    const [emp] = await db
      .select({ departmentId: employees.departmentId, designationId: employees.designationId })
      .from(employees)
      .where(eq(employees.id, empScope.ownEmployeeId))
      .limit(1);
    ownDepartmentId = emp?.departmentId ?? null;
    ownDesignationId = emp?.designationId ?? null;
  }

  const technicianCustomerIds = isTechnician
    ? await getTechnicianCustomerIds(empScope.ownEmployeeId)
    : [];

  return {
    userId: auth.user.id,
    userName: auth.user.fullName,
    roleCodes,
    permissions,
    isFullDmsAdmin,
    isHrManager,
    isAccountant,
    isSalesManager,
    isServiceManager,
    isDepartmentManager,
    isTechnician,
    ownEmployeeId: empScope.ownEmployeeId,
    ownDepartmentId,
    ownDesignationId,
    managedDepartmentIds: empScope.managedDepartmentIds,
    technicianCustomerIds,
  };
}

export async function loadDmsGrantOverlayForDocuments(
  scope: DmsAccessScope,
  documentIds: string[],
): Promise<Map<string, DmsGrantOverlay>> {
  const result = new Map<string, DmsGrantOverlay>();
  if (documentIds.length === 0) return result;

  const db = getDb();
  const now = new Date();
  const [permRows, shareRows] = await Promise.all([
    db
      .select()
      .from(dmsDocumentPermissions)
      .where(and(inArray(dmsDocumentPermissions.documentId, documentIds), eq(dmsDocumentPermissions.isRevoked, false))),
    db
      .select()
      .from(dmsDocumentShares)
      .where(
        and(
          inArray(dmsDocumentShares.documentId, documentIds),
          eq(dmsDocumentShares.isActive, true),
          isNull(dmsDocumentShares.revokedAt),
        ),
      ),
  ]);

  const getOrInit = (docId: string): DmsGrantOverlay => {
    const existing = result.get(docId);
    if (existing) return existing;
    const blank: DmsGrantOverlay = {
      canView: false,
      canDownload: false,
      canPrint: false,
      canEditMetadata: false,
      canUploadVersion: false,
      canApprove: false,
      canArchive: false,
      canShare: false,
    };
    result.set(docId, blank);
    return blank;
  };

  for (const p of permRows) {
    if (p.expiresAt && p.expiresAt < now) continue;
    const matches =
      (p.granteeType === 'user' && p.granteeId === scope.userId) ||
      (p.granteeType === 'employee' && Boolean(scope.ownEmployeeId) && p.granteeId === scope.ownEmployeeId) ||
      (p.granteeType === 'department' && Boolean(scope.ownDepartmentId) && p.granteeId === scope.ownDepartmentId) ||
      (p.granteeType === 'designation' && Boolean(scope.ownDesignationId) && p.granteeId === scope.ownDesignationId) ||
      (p.granteeType === 'role' && Boolean(p.granteeCode) && scope.roleCodes.includes(p.granteeCode!));
    if (!matches) continue;
    const g = getOrInit(p.documentId);
    g.canView = g.canView || p.canView;
    g.canDownload = g.canDownload || p.canDownload;
    g.canPrint = g.canPrint || p.canDownload;
    g.canEditMetadata = g.canEditMetadata || p.canEditMetadata;
    g.canUploadVersion = g.canUploadVersion || p.canUploadVersion;
    g.canApprove = g.canApprove || p.canApprove;
    g.canArchive = g.canArchive || p.canArchive;
    g.canShare = g.canShare || p.canShare;
  }

  for (const s of shareRows) {
    if (s.expiresAt && s.expiresAt < now) continue;
    if (s.shareType !== 'internal') continue;
    const matches =
      s.recipientUserId === scope.userId ||
      (Boolean(scope.ownDepartmentId) && s.recipientDepartmentId === scope.ownDepartmentId) ||
      (Boolean(s.recipientRoleCode) && scope.roleCodes.includes(s.recipientRoleCode!));
    if (!matches) continue;
    const g = getOrInit(s.documentId);
    g.canView = true;
    g.canDownload = g.canDownload || s.canDownload;
    g.canPrint = g.canPrint || s.canPrint;
    g.canEditMetadata = g.canEditMetadata || s.canEditMetadata;
  }

  return result;
}

export function evaluateDmsCapabilities(
  scope: DmsAccessScope,
  doc: DmsDocumentAccessTarget,
  overlay?: DmsGrantOverlay,
) {
  if (scope.isFullDmsAdmin) {
    return {
      canView: true,
      canDownload: true,
      canPrint: true,
      canEditMetadata: true,
      canUploadVersion: true,
      canApprove: true,
      canArchive: true,
      canShare: true,
      canDelete: !doc.legalHold && (scope.permissions.has('dms.delete') || scope.permissions.has('*')),
    };
  }

  const isOwner =
    doc.uploadedByUserId === scope.userId ||
    doc.createdBy === scope.userId ||
    (Boolean(scope.ownEmployeeId) && doc.employeeId === scope.ownEmployeeId);

  const isDeptMatch =
    Boolean(doc.departmentId) &&
    (doc.departmentId === scope.ownDepartmentId || scope.managedDepartmentIds.includes(doc.departmentId!));

  const isModuleScopedMatch = (() => {
    switch (doc.relatedModule) {
      case 'hr':
      case 'employee':
        return scope.isHrManager || isOwner || (scope.isDepartmentManager && isDeptMatch);
      case 'finance':
        return scope.isAccountant || scope.permissions.has('finance.read') || isOwner;
      case 'amc':
      case 'customer':
      case 'site':
      case 'building':
      case 'elevator':
      case 'sales':
      case 'service':
        if (scope.isTechnician) {
          return Boolean(doc.customerId) && scope.technicianCustomerIds.includes(doc.customerId!);
        }
        return (
          scope.isSalesManager ||
          scope.isServiceManager ||
          scope.isAccountant ||
          scope.permissions.has('customers.read') ||
          isOwner
        );
      case 'purchase':
      case 'inventory':
        return scope.permissions.has('purchases.read') || scope.permissions.has('inventory.read') || isOwner;
      case 'legal':
        return !doc.isConfidential ? isOwner || isDeptMatch : isOwner;
      default:
        return doc.isConfidential ? isOwner : scope.permissions.has('dms.read') || isOwner || isDeptMatch;
    }
  })();

  const hasExplicitView = Boolean(overlay?.canView);
  const canView = doc.isConfidential
    ? isOwner || hasExplicitView || (scope.isHrManager && (doc.relatedModule === 'hr' || doc.relatedModule === 'employee')) || (scope.isAccountant && doc.relatedModule === 'finance')
    : isModuleScopedMatch || hasExplicitView;

  if (!canView) {
    return {
      canView: false,
      canDownload: false,
      canPrint: false,
      canEditMetadata: false,
      canUploadVersion: false,
      canApprove: false,
      canArchive: false,
      canShare: false,
      canDelete: false,
    };
  }

  return {
    canView: true,
    canDownload: isOwner || Boolean(overlay?.canDownload) || isModuleScopedMatch,
    canPrint: isOwner || Boolean(overlay?.canPrint) || isModuleScopedMatch,
    canEditMetadata:
      Boolean(overlay?.canEditMetadata) ||
      ((isOwner || scope.isHrManager || scope.isSalesManager || scope.isServiceManager) && scope.permissions.has('dms.update')),
    canUploadVersion:
      Boolean(overlay?.canUploadVersion) ||
      (isOwner && scope.permissions.has('dms.create')) ||
      ((scope.isHrManager || scope.isSalesManager || scope.isServiceManager) && scope.permissions.has('dms.update')),
    canApprove:
      Boolean(overlay?.canApprove) ||
      (scope.permissions.has('dms.approve') && (scope.isHrManager || scope.isAccountant || scope.isSalesManager || scope.isServiceManager || scope.isDepartmentManager)),
    canArchive:
      Boolean(overlay?.canArchive) ||
      (scope.permissions.has('dms.archive') && (scope.isHrManager || scope.isSalesManager || scope.isServiceManager)),
    canShare:
      Boolean(overlay?.canShare) ||
      ((isOwner || scope.isHrManager || scope.isSalesManager || scope.isServiceManager) && scope.permissions.has('dms.share')),
    canDelete: !doc.legalHold && scope.permissions.has('dms.delete') && (isOwner || scope.isHrManager),
  };
}

export function assertCanAccessDmsDocument(
  scope: DmsAccessScope,
  doc: DmsDocumentAccessTarget,
  action: DmsActionType,
  overlay?: DmsGrantOverlay,
) {
  const caps = evaluateDmsCapabilities(scope, doc, overlay);
  const map: Record<DmsActionType, boolean> = {
    view: caps.canView,
    download: caps.canDownload,
    print: caps.canPrint,
    edit: caps.canEditMetadata,
    upload_version: caps.canUploadVersion,
    approve: caps.canApprove,
    archive: caps.canArchive,
    share: caps.canShare,
    delete: caps.canDelete,
  };
  if (!map[action]) {
    throw new ForbiddenError(`You do not have '${action}' permission for this document.`);
  }
  return caps;
}

export async function recordDmsActivity(params: {
  documentId: string;
  versionId?: string | null;
  action: string;
  actorUserId?: string | null;
  actorName?: string | null;
  ipAddress?: string | null;
  requestId?: string;
  remarks?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const db = getDb();
    await db.insert(dmsActivityLogs).values({
      documentId: params.documentId,
      versionId: params.versionId ?? null,
      action: params.action,
      actorUserId: params.actorUserId ?? null,
      actorName: params.actorName ?? null,
      ipAddress: params.ipAddress ?? null,
      remarks: params.remarks ?? null,
      metadata: params.metadata ?? null,
    });
    if (params.actorUserId) {
      await recordAuditEvent({
        actorUserId: params.actorUserId,
        action: `dms.${params.action}`,
        entityType: 'dms_document',
        entityId: params.documentId,
        afterData: params.metadata ?? { remarks: params.remarks ?? null },
        ipAddress: params.ipAddress ?? null,
        requestId: params.requestId ?? 'dms-sys',
      });
    }
  } catch {
    // Preserve core operation if test DB is mocked
  }
}
