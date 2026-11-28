import type {
  CreateGoodsReceiptInput,
  CreatePurchaseOrderInput,
  CreatePurchaseRequestInput,
  CreatePurchaseReturnInput,
  CreateSupplierInput,
  CreateSupplierInvoiceInput,
  ListPurchaseOrdersQuery,
  PaginationMeta,
} from '@revotek/shared';
import { recordAuditEvent } from '../audit/audit.service.js';
import { purchasesRepository } from './purchases.repository.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

export const purchasesService = {
  listSuppliers: () => purchasesRepository.listSuppliers(),
  async createSupplier(input: CreateSupplierInput, meta: ActorMeta) {
    const created = await purchasesRepository.createSupplier(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.supplier_create',
      entityType: 'supplier',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  listPurchaseRequests: () => purchasesRepository.listPurchaseRequests(),
  createPurchaseRequest: (input: CreatePurchaseRequestInput, meta: ActorMeta) =>
    purchasesRepository.createPurchaseRequest(input, meta.actorUserId),
  async approvePurchaseRequest(id: string, status: 'approved' | 'rejected', meta: ActorMeta) {
    const updated = await purchasesRepository.approvePurchaseRequest(id, status, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `purchases.pr_${status}`,
      entityType: 'purchase_request',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async listPurchaseOrders(query: ListPurchaseOrdersQuery): Promise<{
    items: Awaited<ReturnType<typeof purchasesRepository.listPurchaseOrders>>['items'];
    pagination: PaginationMeta;
  }> {
    const { items, totalItems } = await purchasesRepository.listPurchaseOrders(query);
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

  async createPurchaseOrder(input: CreatePurchaseOrderInput, meta: ActorMeta) {
    const created = await purchasesRepository.createPurchaseOrder(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.po_create',
      entityType: 'purchase_order',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async approvePurchaseOrder(id: string, meta: ActorMeta) {
    const updated = await purchasesRepository.approvePurchaseOrder(id, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.po_approve',
      entityType: 'purchase_order',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  listGoodsReceipts: () => purchasesRepository.listGoodsReceipts(),
  async createGoodsReceipt(input: CreateGoodsReceiptInput, meta: ActorMeta) {
    const created = await purchasesRepository.createGoodsReceipt(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.grn_create',
      entityType: 'goods_receipt',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  listSupplierInvoices: () => purchasesRepository.listSupplierInvoices(),
  async createSupplierInvoice(input: CreateSupplierInvoiceInput, meta: ActorMeta) {
    const created = await purchasesRepository.createSupplierInvoice(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.supplier_invoice_create',
      entityType: 'supplier_invoice',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  listPurchaseReturns: () => purchasesRepository.listPurchaseReturns(),
  async createPurchaseReturn(input: CreatePurchaseReturnInput, meta: ActorMeta) {
    const created = await purchasesRepository.createPurchaseReturn(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.return_create',
      entityType: 'purchase_return',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
};
