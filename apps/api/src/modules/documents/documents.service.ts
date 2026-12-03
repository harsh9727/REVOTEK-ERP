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
import { documentsRepository } from './documents.repository.js';
import { renderCommercialDocumentPdf } from './pdf-generator.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

export const documentsService = {
  async listDocuments(
    query: ListCommercialDocumentsQuery,
  ): Promise<{ items: CommercialDocumentItem[]; pagination: PaginationMeta }> {
    const { items, totalItems } = await documentsRepository.list(query);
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

  async getDocument(id: string): Promise<CommercialDocumentItem> {
    const doc = await documentsRepository.findById(id);
    if (!doc) throw new NotFoundError('Document not found');
    return doc;
  },

  async createDocument(input: CreateCommercialDocumentInput, meta: ActorMeta) {
    if (!(await customersRepository.findCustomerById(input.customerId))) {
      throw new NotFoundError('Customer not found');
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
  ): Promise<CommercialDocumentItem> {
    const existing = await this.getDocument(id);
    if (existing.status !== 'draft') {
      throw new ConflictError('Only draft commercial documents can be edited.');
    }
    if (input.customerId && !(await customersRepository.findCustomerById(input.customerId))) {
      throw new NotFoundError('Customer not found');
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
    const existing = await this.getDocument(id);

    if (existing.status === 'paid' && input.status !== 'paid') {
      throw new ConflictError('Paid invoices/documents cannot be modified');
    }

    const allowedNext = ALLOWED_DOCUMENT_STATUS_TRANSITIONS[existing.status] ?? [];
    if (existing.status !== input.status && !allowedNext.includes(input.status)) {
      throw new ConflictError(
        `Invalid document status transition from '${existing.status}' to '${input.status}'`,
      );
    }

    const isSuperAdmin = auth.roles.some((r) => r.code === 'ceo_super_admin');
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

  async generatePdf(id: string): Promise<{ filename: string; buffer: Buffer }> {
    const docData = await this.getDocument(id);
    const buffer = await renderCommercialDocumentPdf(docData);
    return {
      filename: `${docData.documentNumber}.pdf`,
      buffer,
    };
  },
};
