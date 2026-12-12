import {
  ALLOWED_DOCUMENT_STATUS_TRANSITIONS,
  type CommercialDocumentItem,
  type CreateCommercialDocumentInput,
  type ListCommercialDocumentsQuery,
  type PaginationMeta,
  type UpdateCommercialDocumentInput,
  type UpdateCommercialDocumentStatusInput,
} from '@revotek/shared';
import { ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { customersRepository } from '../customers/customers.repository.js';
import { assertCanAccessCustomerId, resolveCustomerAccessScope } from '../customers/customers.scope.js';
import { documentsRepository, type CommercialDocumentRecord, type DocumentListScopeFilter } from './documents.repository.js';
import { renderCommercialDocumentPdf } from './pdf-generator.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

const FULL_COMMERCIAL_DOCUMENT_ROLES = new Set([
  'ceo_super_admin',
  'super_admin',
  'system_admin',
  'admin',
  'sales_manager',
  'service_manager',
  'service_coordinator',
  'finance_manager',
  'accountant',
  'customer_care',
  'inventory_manager',
  'purchase_manager',
  'readonly_user',
]);

const TECHNICIAN_ALLOWED_DOC_TYPES = new Set(['work_order', 'service_report']);

function hasFullDocumentAccess(auth: AuthContext, mode: 'read' | 'write'): boolean {
  const roleCodes = auth.roles.map((r) => r.code);
  const perms = new Set(auth.permissions);
  if (perms.has('*')) return true;
  if (
    perms.has('documents.approve') ||
    perms.has('invoices.approve') ||
    perms.has('estimates.approve') ||
    perms.has('customers.settings.manage')
  ) {
    return true;
  }
  return roleCodes.some(
    (code) => FULL_COMMERCIAL_DOCUMENT_ROLES.has(code) && (mode === 'read' || code !== 'readonly_user'),
  );
}

export async function resolveDocumentListScope(auth: AuthContext): Promise<DocumentListScopeFilter> {
  if (hasFullDocumentAccess(auth, 'read')) {
    return {
      userId: auth.user.id,
      isFullAccess: true,
      isTechnicianOnly: false,
      ownEmployeeId: null,
      allowedCustomerIds: null,
    };
  }
  const custScope = await resolveCustomerAccessScope(auth);
  return {
    userId: auth.user.id,
    isFullAccess: false,
    isTechnicianOnly: custScope.isTechnician,
    ownEmployeeId: custScope.ownEmployeeId,
    allowedCustomerIds: custScope.isTechnician
      ? custScope.technicianCustomerIds
      : custScope.salesAllowedLeadCustomerIds,
  };
}

export async function assertCanAccessCommercialDocument(
  auth: AuthContext,
  doc: {
    customerId: string;
    documentType: string;
    salesEmployeeId?: string | null;
    createdBy?: string | null;
  },
  mode: 'read' | 'write' = 'read',
): Promise<void> {
  if (hasFullDocumentAccess(auth, mode)) {
    return;
  }

  const roleCodes = new Set(auth.roles.map((r) => r.code));
  const isTechnician = roleCodes.has('technician') && !roleCodes.has('sales_executive');
  if (isTechnician && !TECHNICIAN_ALLOWED_DOC_TYPES.has(doc.documentType)) {
    throw new ForbiddenError('Technicians can only access service reports and work orders.');
  }

  if (doc.createdBy && doc.createdBy === auth.user.id) {
    return;
  }

  const custScope = await resolveCustomerAccessScope(auth);
  if (custScope.isFullCustomerAdmin || custScope.isAccountant || custScope.isCustomerCare) {
    return;
  }
  if (custScope.ownEmployeeId && doc.salesEmployeeId === custScope.ownEmployeeId) {
    return;
  }
  if (custScope.isTechnician || custScope.isSalesExecutive) {
    await assertCanAccessCustomerId(custScope, doc.customerId);
    return;
  }

  throw new ForbiddenError('You do not have permission to access this commercial document.');
}

export const documentsService = {
  async listDocuments(
    query: ListCommercialDocumentsQuery,
    auth?: AuthContext,
  ): Promise<{ items: CommercialDocumentItem[]; pagination: PaginationMeta }> {
    const scope = auth ? await resolveDocumentListScope(auth) : undefined;
    const { items, totalItems } = await documentsRepository.list(query, scope);
    return {
      items,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
      },
    };
  },

  async getDocument(id: string, auth?: AuthContext): Promise<CommercialDocumentRecord> {
    const doc = await documentsRepository.findById(id);
    if (!doc) throw new NotFoundError('Document not found');
    if (auth) {
      await assertCanAccessCommercialDocument(auth, doc, 'read');
    }
    return doc;
  },

  async createDocument(
    input: CreateCommercialDocumentInput,
    meta: ActorMeta,
    auth?: AuthContext,
  ) {
    if (!(await customersRepository.findCustomerById(input.customerId))) {
      throw new NotFoundError('Customer not found');
    }
    if (auth && !hasFullDocumentAccess(auth, 'write')) {
      const custScope = await resolveCustomerAccessScope(auth);
      await assertCanAccessCustomerId(custScope, input.customerId);
    }
    const createdId = await documentsRepository.createDocumentTransaction(input, meta.actorUserId);
    const created = await this.getDocument(createdId);

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'documents.create',
      entityType: 'commercial_document',
      entityId: createdId,
      afterData: {
        documentNumber: created.documentNumber,
        documentType: created.documentType,
        totalAmount: created.totalAmount,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateDraftDocument(
    id: string,
    input: UpdateCommercialDocumentInput,
    meta: ActorMeta,
    auth?: AuthContext,
  ): Promise<CommercialDocumentItem> {
    const existing = await this.getDocument(id, auth);
    if (auth) {
      await assertCanAccessCommercialDocument(auth, existing, 'write');
    }
    if (existing.status !== 'draft') {
      throw new ConflictError('Only draft commercial documents can be edited.');
    }
    if (input.customerId && !(await customersRepository.findCustomerById(input.customerId))) {
      throw new NotFoundError('Customer not found');
    }
    if (input.customerId && auth && !hasFullDocumentAccess(auth, 'write')) {
      const custScope = await resolveCustomerAccessScope(auth);
      await assertCanAccessCustomerId(custScope, input.customerId);
    }
    await documentsRepository.updateDraftTransaction(id, input, meta.actorUserId);
    const updated = await this.getDocument(id);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'documents.update',
      entityType: 'commercial_document',
      entityId: id,
      beforeData: { subject: existing.subject, totalAmount: existing.totalAmount },
      afterData: { subject: updated.subject, totalAmount: updated.totalAmount },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async updateStatus(
    id: string,
    input: UpdateCommercialDocumentStatusInput,
    auth: AuthContext,
    meta: ActorMeta,
  ) {
    const existing = await this.getDocument(id, auth);
    await assertCanAccessCommercialDocument(auth, existing, 'write');

    if (existing.status === 'paid' && input.status !== 'paid') {
      throw new ConflictError('Paid invoices/documents cannot be modified');
    }

    // Paid states follow from recorded payments; setting them here would leave no payment behind them.
    if (
      existing.status !== input.status &&
      (input.status === 'paid' || input.status === 'partially_paid')
    ) {
      throw new ConflictError(
        'Record the payment under Finance > Customer Payments. The paid status is then set automatically.',
      );
    }

    const allowedNext = ALLOWED_DOCUMENT_STATUS_TRANSITIONS[existing.status] ?? [];
    if (existing.status !== input.status && !allowedNext.includes(input.status)) {
      throw new ConflictError(
        `Invalid document status transition from '${existing.status}' to '${input.status}'`,
      );
    }

    const isSuperAdmin = auth.roles.some((r) => r.code === 'ceo_super_admin' || r.code === 'super_admin') || auth.permissions.includes('*');
    if (
      (input.status === 'approved' || input.status === 'issued') &&
      existing.documentType === 'invoice' &&
      !isSuperAdmin &&
      !auth.permissions.includes('invoices.approve')
    ) {
      throw new ForbiddenError('Only users with invoices.approve permission can issue an invoice');
    }

    if (
      (input.status === 'approved' || input.status === 'issued') &&
      existing.documentType === 'estimate' &&
      !isSuperAdmin &&
      !auth.permissions.includes('estimates.approve')
    ) {
      throw new ForbiddenError('Only users with estimates.approve permission can approve an estimate');
    }

    await documentsRepository.updateStatus(id, input.status, meta.actorUserId);
    const updated = await this.getDocument(id);

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'documents.status_update',
      entityType: 'commercial_document',
      entityId: id,
      beforeData: { status: existing.status },
      afterData: { status: updated.status, remarks: input.remarks },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async generatePdf(id: string, auth?: AuthContext): Promise<{ filename: string; buffer: Buffer }> {
    const docData = await this.getDocument(id, auth);
    const buffer = await renderCommercialDocumentPdf(docData);
    return {
      filename: `${docData.documentNumber}.pdf`,
      buffer,
    };
  },
};
