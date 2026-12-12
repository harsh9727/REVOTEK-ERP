import crypto from 'node:crypto';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import { and, desc, eq, isNull, or } from 'drizzle-orm';
import {
  isImageUpload,
  MAX_DOCUMENT_UPLOAD_BYTES,
  MAX_IMAGE_UPLOAD_BYTES,
  type ConfirmMediaUploadInput,
  type MediaAssetItem,
  type MediaCategory,
  type MediaSignatureRequest,
  type MediaSignatureResponse,
  type MediaSignedUrlResponse,
} from '@revotek/shared';
import { getEnv } from '../../config/env.js';
import { getDb } from '../../db/index.js';
import {
  companyAnnouncements,
  customers,
  dmsDocuments,
  dmsDocumentVersions,
  elevators,
  employeeRequests,
  expenses,
  leaveRequests,
  mediaAssets,
  sites,
  taskAssignments,
  tasks,
} from '../../db/schema/index.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import { getLogger } from '../../shared/logger/logger.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import {
  canAccessCustomerRecord,
  resolveCustomerAccessScope,
  type CustomerAccessScope,
} from '../customers/customers.scope.js';
import {
  evaluateDmsCapabilities,
  loadDmsGrantOverlayForDocuments,
  resolveDmsAccessScope,
  type DmsAccessScope,
} from '../dms/dms.scope.js';
import { resolveFinanceScope } from '../finance/finance.scope.js';
import {
  hrScopeRepository,
  resolveHrAccessScope,
  type HrAccessScope,
} from '../hr/hr.scope.js';
import {
  canAccessTaskRecord,
  resolveTaskAccessScope,
  type TaskAccessScope,
  type TaskScopeCandidate,
} from '../tasks/tasks.scope.js';

const CONFIDENTIAL_CATEGORIES = new Set<string>([
  'employee_document',
  'candidate_resume',
  'training_certificate',
  'leave_supporting_doc',
  'task_document',
  'customer_signature',
  'customer_document',
  'site_document',
  'elevator_document',
  'service_report_pdf',
  'hr_policy_document',
  'amc_document',
  'sales_document',
  'finance_document',
  'purchase_document',
  'inventory_document',
  'legal_document',
  'company_document',
  'general_document',
]);

const DOCUMENT_ALLOWED_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'application/csv',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const IMAGE_ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const BLOCKED_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.msi',
  '.dll',
  '.vbs',
  '.js',
  '.mjs',
  '.cjs',
  '.php',
  '.py',
  '.html',
  '.htm',
  '.svg',
  '.jar',
  '.com',
  '.scr',
]);

const MAX_IMAGE_BYTES = MAX_IMAGE_UPLOAD_BYTES;
const MAX_DOCUMENT_BYTES = MAX_DOCUMENT_UPLOAD_BYTES;

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

function getValidatedCloudinaryConfig() {
  const env = getEnv();
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    throw new BadRequestError('Cloudinary upload credentials are not configured on the server.');
  }
  return {
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    apiSecret: env.CLOUDINARY_API_SECRET,
    rootFolder: env.CLOUDINARY_UPLOAD_FOLDER || 'revotek-erp',
  };
}

function validateUploadSecurity(input: {
  category: MediaCategory;
  filename: string;
  mimeType: string;
  bytes: number;
}): void {
  const ext = path.extname(input.filename).toLowerCase();
  if (ext && BLOCKED_EXTENSIONS.has(ext)) {
    throw new BadRequestError(`Executable or active script file extension '${ext}' is blocked.`);
  }

  const isDocCategory = CONFIDENTIAL_CATEGORIES.has(input.category);
  const allowedMimes = isDocCategory ? DOCUMENT_ALLOWED_MIMES : IMAGE_ALLOWED_MIMES;
  if (!allowedMimes.has(input.mimeType)) {
    throw new BadRequestError(
      `Unsupported MIME type '${input.mimeType}' for category '${input.category}'.`,
    );
  }

  if (isImageUpload(input.mimeType, input.filename)) {
    if (input.bytes >= MAX_IMAGE_BYTES) {
      throw new BadRequestError('Image size must be less than 500 KB.');
    }
    return;
  }

  if (input.bytes > MAX_DOCUMENT_BYTES) {
    throw new BadRequestError(
      `File exceeds the maximum allowed size (${Math.round(MAX_DOCUMENT_BYTES / (1024 * 1024))} MB).`,
    );
  }
}

function sanitizeSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'general';
}

function signCloudinaryParams(params: Record<string, string | number>, apiSecret: string): string {
  const sorted = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${sorted}${apiSecret}`).digest('hex');
}

function isAssetConfidential(row: typeof mediaAssets.$inferSelect): boolean {
  return (
    CONFIDENTIAL_CATEGORIES.has(row.category) ||
    row.deliveryType === 'authenticated' ||
    row.deliveryType === 'private'
  );
}

function mapMediaAsset(row: typeof mediaAssets.$inferSelect): MediaAssetItem {
  return {
    id: row.id,
    provider: row.provider,
    publicId: row.publicId,
    resourceType: row.resourceType,
    deliveryType: row.deliveryType,
    secureUrl: isAssetConfidential(row) ? null : row.secureUrl,
    format: row.format,
    bytes: row.bytes,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    category: row.category,
    createdAt: row.createdAt.toISOString(),
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DRAFT_PLACEHOLDER_ID = '00000000-0000-4000-8000-000000000000';

const HR_ENTITY_CATEGORIES = new Set([
  'employee_profile',
  'employee_document',
  'training_certificate',
  'leave_supporting_doc',
  'hr_policy_document',
]);

interface MediaScopeCache {
  hrScope?: HrAccessScope;
  taskScope?: TaskAccessScope;
  custScope?: CustomerAccessScope;
  dmsScope?: DmsAccessScope;
  hrOwnEmployeeIdResolved?: boolean;
  hrOwnEmployeeId?: string | null;
}

async function loadTaskCandidate(taskId: string): Promise<TaskScopeCandidate | null> {
  if (!UUID_REGEX.test(taskId)) return null;
  const db = getDb();
  const [task] = await db
    .select({
      id: tasks.id,
      createdBy: tasks.createdBy,
      departmentId: tasks.departmentId,
      teamLeaderEmployeeId: tasks.teamLeaderEmployeeId,
      supervisorEmployeeId: tasks.supervisorEmployeeId,
    })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), isNull(tasks.deletedAt)))
    .limit(1);
  if (!task) return null;

  const assigns = await db
    .select({ employeeId: taskAssignments.employeeId })
    .from(taskAssignments)
    .where(eq(taskAssignments.taskId, taskId));
  return {
    ...task,
    assigneeEmployeeIds: assigns.map((a) => a.employeeId),
  };
}

async function resolveCustomerIdForMediaEntity(
  relatedEntityType: string,
  relatedEntityId: string,
): Promise<string | null> {
  if (!UUID_REGEX.test(relatedEntityId)) return null;
  const db = getDb();
  if (relatedEntityType === 'customer') {
    const [cust] = await db
      .select({ id: customers.id })
      .from(customers)
      .where(and(eq(customers.id, relatedEntityId), isNull(customers.deletedAt)))
      .limit(1);
    return cust?.id ?? null;
  }
  if (relatedEntityType === 'site') {
    const [site] = await db
      .select({ customerId: sites.customerId })
      .from(sites)
      .where(and(eq(sites.id, relatedEntityId), isNull(sites.deletedAt)))
      .limit(1);
    return site?.customerId ?? null;
  }
  if (relatedEntityType === 'elevator') {
    const [elev] = await db
      .select({ customerId: sites.customerId })
      .from(elevators)
      .innerJoin(sites, eq(elevators.siteId, sites.id))
      .where(and(eq(elevators.id, relatedEntityId), isNull(elevators.deletedAt), isNull(sites.deletedAt)))
      .limit(1);
    return elev?.customerId ?? null;
  }
  return null;
}

async function canAccessCustomerEntityById(
  custScope: CustomerAccessScope,
  customerId: string,
): Promise<boolean> {
  if (custScope.isFullCustomerAdmin || custScope.isAccountant || custScope.isCustomerCare) {
    return true;
  }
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
  if (!cust) return false;
  return canAccessCustomerRecord(custScope, cust);
}

/** Applies the DMS rules of the document a stored file belongs to. Null when no document uses the file. */
async function resolveDmsFileCapabilities(
  auth: AuthContext,
  mediaAssetId: string,
  cache: MediaScopeCache,
): Promise<{ canDownload: boolean; canDelete: boolean } | null> {
  const db = getDb();
  const docs = await db
    .selectDistinct({
      id: dmsDocuments.id,
      relatedModule: dmsDocuments.relatedModule,
      customerId: dmsDocuments.customerId,
      employeeId: dmsDocuments.employeeId,
      departmentId: dmsDocuments.departmentId,
      uploadedByUserId: dmsDocuments.uploadedByUserId,
      createdBy: dmsDocuments.createdBy,
      isConfidential: dmsDocuments.isConfidential,
      legalHold: dmsDocuments.legalHold,
      status: dmsDocuments.status,
      deletedAt: dmsDocuments.deletedAt,
    })
    .from(dmsDocuments)
    .leftJoin(dmsDocumentVersions, eq(dmsDocumentVersions.documentId, dmsDocuments.id))
    .where(
      or(
        eq(dmsDocuments.currentMediaAssetId, mediaAssetId),
        eq(dmsDocumentVersions.mediaAssetId, mediaAssetId),
      ),
    );
  if (docs.length === 0) return null;

  cache.dmsScope ??= await resolveDmsAccessScope(auth);
  const scope = cache.dmsScope;
  const overlays = await loadDmsGrantOverlayForDocuments(
    scope,
    docs.map((d) => d.id),
  );
  const caps = docs
    .filter((d) => !d.deletedAt)
    .map((d) => evaluateDmsCapabilities(scope, d, overlays.get(d.id)));
  return {
    canDownload: caps.some((c) => c.canDownload),
    canDelete: caps.length > 0 && caps.every((c) => c.canDelete),
  };
}

function isCategoryCompatibleWithEntity(category: string, relatedEntityType: string): boolean {
  if (category === 'finance_document') {
    return ['finance', 'expense', 'finance_income', 'supplier_invoice', 'customer_payment', 'supplier_payment'].includes(
      relatedEntityType,
    );
  }
  if (category === 'candidate_resume') {
    return relatedEntityType === 'candidate';
  }
  if (HR_ENTITY_CATEGORIES.has(category)) {
    return [
      'employee',
      'leave_request',
      'employee_request',
      'training',
      'hr_policy',
      'company_announcement',
      'dms_upload',
      'dms_document',
    ].includes(relatedEntityType);
  }
  if (category === 'company_logo') {
    return relatedEntityType === 'system_setting' || relatedEntityType === 'company';
  }
  if (category === 'company_document' || category === 'general_document') {
    return true;
  }
  return true;
}

async function canAccessMediaEntity(
  auth: AuthContext,
  target: {
    category: string;
    relatedEntityType: string;
    relatedEntityId: string;
    /** Set when the file is already stored, so DMS files can be checked against their document. */
    mediaAssetId?: string;
  },
  mode: 'read' | 'write',
  ownerUserId?: string | null,
  cache: MediaScopeCache = {},
): Promise<boolean> {
  const perms = new Set(auth.permissions);
  const roleCodes = new Set(auth.roles.map((r) => r.code));
  if (
    perms.has('*') ||
    roleCodes.has('ceo_super_admin') ||
    roleCodes.has('system_admin') ||
    roleCodes.has('super_admin') ||
    roleCodes.has('admin')
  ) {
    return true;
  }

  if (mode === 'write' && !isCategoryCompatibleWithEntity(target.category, target.relatedEntityType)) {
    return false;
  }

  if (target.category === 'company_logo' || target.relatedEntityType === 'system_setting') {
    return mode === 'read' ? true : perms.has('settings.update');
  }

  if (mode === 'read' && ownerUserId && ownerUserId === auth.user.id) {
    return true;
  }

  const getHrScope = async () => {
    if (!cache.hrScope) {
      cache.hrScope = await resolveHrAccessScope(auth);
    }
    return cache.hrScope;
  };

  if (
    target.relatedEntityType === 'employee' ||
    target.relatedEntityType === 'leave_request' ||
    target.relatedEntityType === 'employee_request' ||
    target.relatedEntityType === 'company_announcement' ||
    target.relatedEntityType === 'hr_policy'
  ) {
    if (
      mode === 'read' &&
      (target.category === 'hr_policy_document' || target.category === 'company_document')
    ) {
      return perms.has('hr.read') || perms.has('employees.read') || perms.has('dms.read');
    }
    const hrScope = await getHrScope();
    if (hrScope.isFullHrAdmin || perms.has('employee_documents.verify')) {
      return true;
    }

    if (target.relatedEntityType === 'company_announcement') {
      if (mode === 'write') {
        return (
          perms.has('employees.update') ||
          perms.has('hr.settings.update') ||
          perms.has('notifications.manage')
        );
      }
      if (UUID_REGEX.test(target.relatedEntityId)) {
        const db = getDb();
        const [ann] = await db
          .select({ status: companyAnnouncements.status, deletedAt: companyAnnouncements.deletedAt })
          .from(companyAnnouncements)
          .where(eq(companyAnnouncements.id, target.relatedEntityId))
          .limit(1);
        return Boolean(ann && !ann.deletedAt && ann.status === 'published');
      }
      return false;
    }

    let ownEmpId = hrScope.ownEmployeeId;
    if (!ownEmpId && !cache.hrOwnEmployeeIdResolved) {
      const empData = await hrScopeRepository.findUserEmployeeScope(auth.user.id);
      cache.hrOwnEmployeeId = empData.ownEmployeeId;
      cache.hrOwnEmployeeIdResolved = true;
      ownEmpId = cache.hrOwnEmployeeId;
    } else if (!ownEmpId && cache.hrOwnEmployeeIdResolved) {
      ownEmpId = cache.hrOwnEmployeeId ?? null;
    }

    if (target.relatedEntityType === 'employee') {
      if (mode === 'write') {
        return ownEmpId !== null && target.relatedEntityId === ownEmpId;
      }
      return (
        (ownEmpId !== null && target.relatedEntityId === ownEmpId) ||
        hrScope.teamEmployeeIds.includes(target.relatedEntityId)
      );
    }

    if (target.relatedEntityType === 'leave_request') {
      if (
        mode === 'write' &&
        ownEmpId !== null &&
        (target.relatedEntityId === DRAFT_PLACEHOLDER_ID || target.relatedEntityId === ownEmpId)
      ) {
        return true;
      }
      if (UUID_REGEX.test(target.relatedEntityId)) {
        const db = getDb();
        const [leaveRow] = await db
          .select({ employeeId: leaveRequests.employeeId })
          .from(leaveRequests)
          .where(eq(leaveRequests.id, target.relatedEntityId))
          .limit(1);
        if (!leaveRow) return false;
        if (mode === 'write') {
          return ownEmpId !== null && leaveRow.employeeId === ownEmpId;
        }
        return (
          (ownEmpId !== null && leaveRow.employeeId === ownEmpId) ||
          hrScope.teamEmployeeIds.includes(leaveRow.employeeId)
        );
      }
      return false;
    }

    if (target.relatedEntityType === 'employee_request') {
      if (
        mode === 'write' &&
        ownEmpId !== null &&
        (target.relatedEntityId === DRAFT_PLACEHOLDER_ID || target.relatedEntityId === ownEmpId)
      ) {
        return true;
      }
      if (UUID_REGEX.test(target.relatedEntityId)) {
        const db = getDb();
        const [reqRow] = await db
          .select({ employeeId: employeeRequests.employeeId, userId: employeeRequests.userId })
          .from(employeeRequests)
          .where(eq(employeeRequests.id, target.relatedEntityId))
          .limit(1);
        if (!reqRow) return false;
        if (mode === 'write') {
          return (ownEmpId !== null && reqRow.employeeId === ownEmpId) || reqRow.userId === auth.user.id;
        }
        return (
          (ownEmpId !== null && reqRow.employeeId === ownEmpId) ||
          reqRow.userId === auth.user.id ||
          perms.has('employees.update')
        );
      }
      return false;
    }

    return false;
  }

  if (target.relatedEntityType === 'candidate') {
    const hrScope = await getHrScope();
    if (hrScope.isFullHrAdmin) return true;
    return mode === 'read'
      ? perms.has('recruitment.read')
      : perms.has('recruitment.create') || perms.has('recruitment.update');
  }

  if (target.relatedEntityType === 'task') {
    const hasPerm =
      mode === 'read'
        ? perms.has('tasks.read')
        : perms.has('tasks.update') || perms.has('tasks.field_execute') || perms.has('tasks.create');
    if (!hasPerm) return false;
    if (!cache.taskScope) {
      cache.taskScope = await resolveTaskAccessScope(auth);
    }
    if (cache.taskScope.isFullTaskAdmin) return true;
    const candidate = await loadTaskCandidate(target.relatedEntityId);
    if (!candidate) return false;
    if (mode === 'read') {
      return canAccessTaskRecord(cache.taskScope, candidate);
    }
    if (!canAccessTaskRecord(cache.taskScope, candidate)) return false;
    if (
      cache.taskScope.ownEmployeeId &&
      (candidate.assigneeEmployeeIds.includes(cache.taskScope.ownEmployeeId) ||
        candidate.teamLeaderEmployeeId === cache.taskScope.ownEmployeeId ||
        candidate.supervisorEmployeeId === cache.taskScope.ownEmployeeId)
    ) {
      return true;
    }
    return cache.taskScope.isDepartmentManager;
  }

  if (
    target.relatedEntityType === 'customer' ||
    target.relatedEntityType === 'site' ||
    target.relatedEntityType === 'elevator'
  ) {
    const hasPerm =
      mode === 'read'
        ? perms.has('customer_documents.manage') ||
          perms.has('customer_documents.read') ||
          perms.has('customers.read') ||
          perms.has('sites.read') ||
          perms.has('elevators.read') ||
          perms.has('amc.read')
        : perms.has('customer_documents.manage') ||
          perms.has('customers.update') ||
          perms.has('customers.create') ||
          perms.has('sites.update') ||
          perms.has('elevators.update') ||
          perms.has('elevators.create') ||
          perms.has('amc.update') ||
          perms.has('amc.create') ||
          perms.has('tasks.update') ||
          perms.has('tasks.field_execute');
    if (!hasPerm) return false;

    if (!cache.custScope) {
      cache.custScope = await resolveCustomerAccessScope(auth);
    }
    if (
      cache.custScope.isFullCustomerAdmin ||
      cache.custScope.isAccountant ||
      cache.custScope.isCustomerCare
    ) {
      return true;
    }
    const customerId = await resolveCustomerIdForMediaEntity(
      target.relatedEntityType,
      target.relatedEntityId,
    );
    if (!customerId) return false;
    return canAccessCustomerEntityById(cache.custScope, customerId);
  }

  if (
    target.category === 'finance_document' ||
    ['finance', 'expense', 'finance_income', 'supplier_invoice', 'customer_payment', 'supplier_payment'].includes(
      target.relatedEntityType,
    )
  ) {
    const finScope = resolveFinanceScope(auth);
    if (
      finScope.isSuperAdmin ||
      finScope.canApprove ||
      roleCodes.has('accountant') ||
      roleCodes.has('finance_manager') ||
      perms.has('finance.read')
    ) {
      return true;
    }
    if (mode === 'write') {
      if (target.relatedEntityType === 'expense') {
        if (!perms.has('finance.expense.submit') && !perms.has('expenses.approve')) return false;
        if (target.relatedEntityId === DRAFT_PLACEHOLDER_ID) return true;
        if (!UUID_REGEX.test(target.relatedEntityId)) return false;
        const db = getDb();
        const [exp] = await db
          .select({ createdBy: expenses.createdBy, employeeId: expenses.employeeId })
          .from(expenses)
          .where(and(eq(expenses.id, target.relatedEntityId), isNull(expenses.deletedAt)))
          .limit(1);
        if (!exp) return false;
        if (exp.createdBy === auth.user.id) return true;
        const hrScope = await getHrScope();
        return Boolean(hrScope.ownEmployeeId && exp.employeeId === hrScope.ownEmployeeId);
      }
      return perms.has('finance.income.manage') || perms.has('finance.payment.manage') || perms.has('finance.invoice.manage');
    }
    if (target.relatedEntityType === 'expense' && perms.has('expenses.read')) {
      if (!UUID_REGEX.test(target.relatedEntityId)) return false;
      const db = getDb();
      const [exp] = await db
        .select({ createdBy: expenses.createdBy, employeeId: expenses.employeeId })
        .from(expenses)
        .where(and(eq(expenses.id, target.relatedEntityId), isNull(expenses.deletedAt)))
        .limit(1);
      if (!exp) return false;
      if (exp.createdBy === auth.user.id) return true;
      const hrScope = await getHrScope();
      return Boolean(hrScope.ownEmployeeId && exp.employeeId === hrScope.ownEmployeeId);
    }
    return (
      perms.has('payments.read') ||
      perms.has('finance.income.read') ||
      perms.has('invoices.read')
    );
  }

  if (target.relatedEntityType === 'dms_upload' || target.relatedEntityType === 'dms_document') {
    if (target.mediaAssetId) {
      const caps = await resolveDmsFileCapabilities(auth, target.mediaAssetId, cache);
      if (caps) return mode === 'read' ? caps.canDownload : caps.canDelete;
    }
    // A file no document uses yet is visible only to its uploader, who was allowed above.
    return mode === 'write' && (perms.has('dms.create') || perms.has('dms.update'));
  }

  if (target.relatedEntityType === 'amc_contract' || target.relatedEntityType === 'amc') {
    return mode === 'read' ? perms.has('amc.read') : perms.has('amc.create') || perms.has('amc.update');
  }

  if (
    target.relatedEntityType === 'purchase_order' ||
    target.relatedEntityType === 'purchase_request' ||
    target.relatedEntityType === 'supplier'
  ) {
    return mode === 'read'
      ? perms.has('purchases.read') || perms.has('purchase.view')
      : perms.has('purchases.approve') ||
          perms.has('purchase.order.create') ||
          perms.has('purchase.order.update') ||
          perms.has('purchase.request.create') ||
          perms.has('purchase.request.update');
  }

  return false;
}

export const mediaService = {
  async createUploadSignature(
    input: MediaSignatureRequest,
    auth?: AuthContext,
  ): Promise<MediaSignatureResponse> {
    if (auth) {
      const allowed = await canAccessMediaEntity(auth, input, 'write');
      if (!allowed) {
        throw new ForbiddenError('You do not have permission to upload media for this entity.');
      }
    }
    const cfg = getValidatedCloudinaryConfig();
    validateUploadSecurity(input);

    const deliveryType = CONFIDENTIAL_CATEGORIES.has(input.category) ? 'authenticated' : 'upload';
    const folder = `${cfg.rootFolder}/${input.category}/${sanitizeSegment(input.relatedEntityId)}`;
    const baseName = path
      .basename(input.filename, path.extname(input.filename))
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 40);
    const publicId = `${baseName || 'file'}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const timestamp = Math.floor(Date.now() / 1000);

    const isDocCategory = CONFIDENTIAL_CATEGORIES.has(input.category);
    const allowedFormats = isDocCategory
      ? 'pdf,doc,docx,xls,xlsx,csv,jpg,jpeg,png,webp'
      : 'jpg,jpeg,png,webp';

    const signature = signCloudinaryParams(
      {
        allowed_formats: allowedFormats,
        folder,
        public_id: publicId,
        timestamp,
        type: deliveryType,
      },
      cfg.apiSecret,
    );

    return {
      cloudName: cfg.cloudName,
      apiKey: cfg.apiKey,
      timestamp,
      signature,
      folder,
      publicId: `${folder}/${publicId}`,
      deliveryType,
      uploadUrl: `https://api.cloudinary.com/v1_1/${cfg.cloudName}/auto/upload`,
      allowedFormats,
    };
  },

  async registerUploadedAsset(
    input: ConfirmMediaUploadInput,
    meta: ActorMeta,
    auth?: AuthContext,
  ): Promise<MediaAssetItem> {
    if (auth) {
      const allowed = await canAccessMediaEntity(auth, input, 'write');
      if (!allowed) {
        throw new ForbiddenError('You do not have permission to register media for this entity.');
      }
    }
    validateUploadSecurity({
      category: input.category,
      filename: input.originalFilename,
      mimeType: input.mimeType,
      bytes: input.bytes,
    });

    const confidential = CONFIDENTIAL_CATEGORIES.has(input.category);
    const deliveryType = confidential ? 'authenticated' : input.deliveryType;
    const env = getEnv();
    const expectedFolder = `${env.CLOUDINARY_UPLOAD_FOLDER || 'revotek-erp'}/${input.category}/${sanitizeSegment(input.relatedEntityId)}`;
    if (
      input.publicId.includes('..') ||
      input.publicId.includes('\\') ||
      !input.publicId.startsWith(`${expectedFolder}/`)
    ) {
      throw new BadRequestError('Uploaded asset publicId does not match the signed entity folder.');
    }

    if (input.secureUrl) {
      const expectedPrefix = env.CLOUDINARY_CLOUD_NAME
        ? `https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME}/`
        : 'https://res.cloudinary.com/';
      if (!input.secureUrl.startsWith(expectedPrefix)) {
        throw new BadRequestError('Uploaded asset URL must originate from the configured Cloudinary cloud.');
      }
    }

    const db = getDb();
    const [created] = await db
      .insert(mediaAssets)
      .values({
        category: input.category,
        relatedEntityType: input.relatedEntityType,
        relatedEntityId: input.relatedEntityId,
        provider: 'cloudinary',
        publicId: input.publicId,
        secureUrl: confidential ? null : input.secureUrl ?? null,
        resourceType: input.resourceType,
        format: input.format ?? null,
        mimeType: input.mimeType,
        bytes: input.bytes,
        width: input.width ?? null,
        height: input.height ?? null,
        originalFilename: input.originalFilename,
        ownerUserId: meta.actorUserId,
        deliveryType,
      })
      .returning();

    if (!created) {
      throw new BadRequestError('Failed to register media asset.');
    }

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'media.register',
      entityType: 'media_asset',
      entityId: created.id,
      afterData: {
        category: created.category,
        relatedEntityType: created.relatedEntityType,
        relatedEntityId: created.relatedEntityId,
        deliveryType: created.deliveryType,
        isConfidential: confidential,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return mapMediaAsset(created);
  },

  async listMediaAssets(
    query: { relatedEntityType?: string; relatedEntityId?: string; category?: MediaCategory },
    auth: AuthContext,
  ): Promise<MediaAssetItem[]> {
    const db = getDb();
    const conds = [isNull(mediaAssets.deletedAt)];
    if (query.relatedEntityType) {
      conds.push(eq(mediaAssets.relatedEntityType, query.relatedEntityType));
    }
    if (query.relatedEntityId) {
      conds.push(eq(mediaAssets.relatedEntityId, query.relatedEntityId));
    }
    if (query.category) {
      conds.push(eq(mediaAssets.category, query.category));
    }

    const rows = await db
      .select()
      .from(mediaAssets)
      .where(and(...conds))
      .orderBy(desc(mediaAssets.createdAt))
      .limit(100);

    const cache: MediaScopeCache = {};
    const filtered: (typeof mediaAssets.$inferSelect)[] = [];
    for (const row of rows) {
      const allowed = await canAccessMediaEntity(
        auth,
        {
          category: row.category,
          relatedEntityType: row.relatedEntityType,
          relatedEntityId: row.relatedEntityId,
          mediaAssetId: row.id,
        },
        'read',
        row.ownerUserId,
        cache,
      );
      if (allowed) {
        filtered.push(row);
      }
    }

    return filtered.map(mapMediaAsset);
  },

  async issueAuthorizedDownloadUrl(
    mediaId: string,
    meta: ActorMeta,
  ): Promise<MediaSignedUrlResponse> {
    const db = getDb();
    const [asset] = await db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.id, mediaId), isNull(mediaAssets.deletedAt)))
      .limit(1);
    if (!asset) {
      throw new NotFoundError('Media asset not found.');
    }

    if (isAssetConfidential(asset)) {
      const cfg = getValidatedCloudinaryConfig();
      cloudinary.config({
        cloud_name: cfg.cloudName,
        api_key: cfg.apiKey,
        api_secret: cfg.apiSecret,
        secure: true,
      });

      const expiresAtSeconds = Math.floor(Date.now() / 1000) + 300;
      const deliveryType = asset.deliveryType === 'private' ? 'private' : 'authenticated';
      const signedUrl = cloudinary.utils.private_download_url(
        asset.publicId,
        asset.format ?? '',
        {
          resource_type: asset.resourceType,
          type: deliveryType,
          expires_at: expiresAtSeconds,
        },
      );

      await recordAuditEvent({
        actorUserId: meta.actorUserId,
        action: 'media.signed_url_issued',
        entityType: 'media_asset',
        entityId: asset.id,
        afterData: {
          category: asset.category,
          relatedEntityType: asset.relatedEntityType,
          relatedEntityId: asset.relatedEntityId,
          expiresAt: new Date(expiresAtSeconds * 1000).toISOString(),
        },
        ipAddress: meta.ipAddress,
        requestId: meta.requestId,
      });

      return {
        mediaId: asset.id,
        signedUrl,
        expiresAt: new Date(expiresAtSeconds * 1000).toISOString(),
      };
    }

    if (!asset.secureUrl) {
      throw new BadRequestError('Media asset does not have a downloadable URL.');
    }

    return {
      mediaId: asset.id,
      signedUrl: asset.secureUrl,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    };
  },

  async getSignedDownloadUrl(
    mediaId: string,
    auth: AuthContext,
    meta: ActorMeta,
  ): Promise<MediaSignedUrlResponse> {
    const db = getDb();
    const [asset] = await db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.id, mediaId), isNull(mediaAssets.deletedAt)))
      .limit(1);
    if (!asset) {
      throw new NotFoundError('Media asset not found.');
    }

    const allowed = await canAccessMediaEntity(
      auth,
      {
        category: asset.category,
        relatedEntityType: asset.relatedEntityType,
        relatedEntityId: asset.relatedEntityId,
        mediaAssetId: asset.id,
      },
      'read',
      asset.ownerUserId,
    );

    if (!allowed) {
      throw new ForbiddenError('You do not have permission to access this media asset.');
    }

    if (isAssetConfidential(asset)) {

      const cfg = getValidatedCloudinaryConfig();
      cloudinary.config({
        cloud_name: cfg.cloudName,
        api_key: cfg.apiKey,
        api_secret: cfg.apiSecret,
        secure: true,
      });

      const expiresAtSeconds = Math.floor(Date.now() / 1000) + 300;
      const signedUrl = cloudinary.utils.private_download_url(
        asset.publicId,
        asset.format ?? '',
        {
          resource_type: asset.resourceType,
          type: asset.deliveryType === 'private' ? 'private' : 'authenticated',
          expires_at: expiresAtSeconds,
        },
      );

      await recordAuditEvent({
        actorUserId: meta.actorUserId,
        action: 'media.signed_url_issued',
        entityType: 'media_asset',
        entityId: asset.id,
        afterData: {
          category: asset.category,
          relatedEntityType: asset.relatedEntityType,
          relatedEntityId: asset.relatedEntityId,
          expiresAt: new Date(expiresAtSeconds * 1000).toISOString(),
        },
        ipAddress: meta.ipAddress,
        requestId: meta.requestId,
      });

      return {
        mediaId: asset.id,
        signedUrl,
        expiresAt: new Date(expiresAtSeconds * 1000).toISOString(),
      };
    }

    if (!asset.secureUrl) {
      throw new BadRequestError('Media asset does not have a downloadable URL.');
    }

    return {
      mediaId: asset.id,
      signedUrl: asset.secureUrl,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    };
  },

  async deleteMediaAsset(mediaId: string, meta: ActorMeta, auth?: AuthContext): Promise<void> {
    const db = getDb();
    const [asset] = await db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.id, mediaId), isNull(mediaAssets.deletedAt)))
      .limit(1);
    if (!asset) {
      throw new NotFoundError('Media asset not found.');
    }

    if (auth) {
      const hrScope = await resolveHrAccessScope(auth);
      const isSuperAdmin =
        auth.permissions.includes('*') ||
        auth.roles.some((r) => ['ceo_super_admin', 'system_admin', 'super_admin', 'admin'].includes(r.code));
      const isEmployeeAsset =
        asset.relatedEntityType === 'employee' || HR_ENTITY_CATEGORIES.has(asset.category);
      const hasHrDelete =
        isEmployeeAsset &&
        (hrScope.isFullHrAdmin ||
          auth.permissions.includes('employees.delete') ||
          auth.permissions.includes('employee_documents.verify'));
      const hasEntityWrite = await canAccessMediaEntity(
        auth,
        {
          category: asset.category,
          relatedEntityType: asset.relatedEntityType,
          relatedEntityId: asset.relatedEntityId,
          mediaAssetId: asset.id,
        },
        'write',
        asset.ownerUserId,
        { hrScope },
      );
      const canDelete =
        isSuperAdmin ||
        hasHrDelete ||
        (auth.permissions.includes('media.delete') && hasEntityWrite) ||
        asset.ownerUserId === auth.user.id;
      if (!canDelete) {
        throw new ForbiddenError('You do not have permission to delete this media asset.');
      }
    }

    const env = getEnv();
    if (env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET) {
      try {
        cloudinary.config({
          cloud_name: env.CLOUDINARY_CLOUD_NAME,
          api_key: env.CLOUDINARY_API_KEY,
          api_secret: env.CLOUDINARY_API_SECRET,
          secure: true,
        });
        await cloudinary.uploader.destroy(asset.publicId, {
          resource_type: asset.resourceType as 'image' | 'raw' | 'video',
          type: asset.deliveryType as 'upload' | 'private' | 'authenticated',
        });
      } catch (err) {
        getLogger().warn({ err, mediaId: asset.id }, 'Best-effort Cloudinary asset destroy failed');
      }
    }

    await db.update(mediaAssets).set({ deletedAt: new Date() }).where(eq(mediaAssets.id, mediaId));

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'media.delete',
      entityType: 'media_asset',
      entityId: mediaId,
      beforeData: {
        category: asset.category,
        relatedEntityType: asset.relatedEntityType,
        relatedEntityId: asset.relatedEntityId,
        publicId: asset.publicId,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  },
};
