import type {
  AmendPurchaseOrderInput,
  CreateGoodsReceiptInput,
  CreatePurchaseBudgetInput,
  CreatePurchaseOrderInput,
  CreatePurchaseRequestInput,
  CreatePurchaseReturnInput,
  CreateQuotationComparisonInput,
  CreateQuotationInput,
  CreateRfqInput,
  CreateSupplierEvaluationInput,
  CreateSupplierInput,
  CreateSupplierInvoiceInput,
  DecidePurchaseApprovalInput,
  ListPurchaseOrdersQuery,
  ListPurchaseRequestsQuery,
  PaginationMeta,
  PurchaseReportQuery,
  PurchaseSettingsInput,
  TransitionPurchaseReturnInput,
  VerifySupplierInvoiceInput,
} from '@revotek/shared';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { dispatchDomainEvent } from '../notifications/notification-dispatcher.service.js';
import { purchasesAnalyticsRepository } from './purchases-analytics.repository.js';
import { purchasesOpsRepository } from './purchases-ops.repository.js';
import { getPurchaseSettings, savePurchaseSettings } from './purchases-seed.helper.js';
import { purchasesRepository } from './purchases.repository.js';
import { resolvePurchaseAccessScope } from './purchases.scope.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
  auth?: AuthContext;
}

export const purchasesService = {
  // Suppliers
  async listSuppliers(auth?: AuthContext) {
    const scope = auth ? await resolvePurchaseAccessScope(auth) : undefined;
    return purchasesRepository.listSuppliers(scope);
  },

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

  // Purchase Requests
  async listPurchaseRequests(query?: Partial<ListPurchaseRequestsQuery>, auth?: AuthContext) {
    const scope = auth ? await resolvePurchaseAccessScope(auth) : undefined;
    return purchasesRepository.listPurchaseRequests(query, scope);
  },

  async getPurchaseRequestDetail(id: string, auth?: AuthContext) {
    const scope = auth ? await resolvePurchaseAccessScope(auth) : undefined;
    return purchasesRepository.getPurchaseRequestDetail(id, scope);
  },

  async createPurchaseRequest(input: CreatePurchaseRequestInput, meta: ActorMeta) {
    const created = await purchasesRepository.createPurchaseRequest(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.pr_create',
      entityType: 'purchase_request',
      entityId: created?.id ?? null,
      afterData: { requestNumber: created?.requestNumber, status: created?.status },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async submitPurchaseRequest(id: string, meta: ActorMeta) {
    const updated = await purchasesRepository.submitPurchaseRequest(id, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.pr_submit',
      entityType: 'purchase_request',
      entityId: id,
      afterData: { status: updated?.status },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async approvePurchaseRequest(
    id: string,
    status: 'approved' | 'rejected' | 'sent_back',
    meta: ActorMeta,
    input?: Partial<DecidePurchaseApprovalInput>,
  ) {
    const scope = meta.auth ? await resolvePurchaseAccessScope(meta.auth) : undefined;
    const updated = await purchasesRepository.approvePurchaseRequest(
      id,
      status,
      meta.actorUserId,
      input,
      scope,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `purchases.pr_${status}`,
      entityType: 'purchase_request',
      entityId: id,
      afterData: { status, comments: input?.comments },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    void dispatchDomainEvent({
      module: 'purchases',
      eventType: `purchases.pr_${status}`,
      priority: status === 'rejected' ? 'high' : 'normal',
      title: `Purchase Request ${status.toUpperCase()}: ${updated?.requestNumber ?? id.slice(0, 8)}`,
      message: `Purchase request decision recorded: ${status}.`,
      actionPath: '/purchases/requests',
      relatedEntityType: 'purchase_request',
      relatedEntityId: id,
      requiredPermission: 'purchases.read',
      recipients: { roleCodes: ['purchase_manager', 'purchase_executive'] },
      createdByUserId: meta.actorUserId,
    }).catch(() => {});
    return updated;
  },

  // Approvals Queue
  async listApprovals(query?: { decision?: string; entityType?: string }) {
    return purchasesRepository.listApprovals(query);
  },

  async decideApproval(
    approvalId: string,
    input: { decision: 'approved' | 'rejected' | 'sent_back'; comments?: string },
    meta: ActorMeta,
  ) {
    const scope = await resolvePurchaseAccessScope(meta.auth!);
    const res = await purchasesRepository.decideApprovalById(
      approvalId,
      input.decision,
      input.comments,
      meta.actorUserId,
      scope,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `purchases.approval_${input.decision}`,
      entityType: 'purchase_approval',
      entityId: approvalId,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return res;
  },

  // RFQs
  listRfqs: () => purchasesOpsRepository.listRfqs(),
  async createRfq(input: CreateRfqInput, meta: ActorMeta) {
    const created = await purchasesOpsRepository.createRfq(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.rfq_create',
      entityType: 'purchase_rfq',
      entityId: created.id,
      afterData: { rfqNumber: created.rfqNumber, supplierCount: input.supplierIds.length },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async sendRfq(id: string, meta: ActorMeta) {
    const result = await purchasesOpsRepository.sendRfq(id, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.rfq_send',
      entityType: 'purchase_rfq',
      entityId: id,
      afterData: result,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return result;
  },
  async closeRfq(id: string, meta: ActorMeta) {
    const result = await purchasesOpsRepository.closeRfq(id, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.rfq_close',
      entityType: 'purchase_rfq',
      entityId: id,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return result;
  },

  // Quotations & Comparisons
  listQuotations: (filters?: { rfqId?: string; supplierId?: string }) =>
    purchasesOpsRepository.listQuotations(filters),
  async createQuotation(input: CreateQuotationInput, meta: ActorMeta) {
    const created = await purchasesOpsRepository.createQuotation(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.quotation_create',
      entityType: 'supplier_quotation',
      entityId: created?.id ?? null,
      afterData: { quotationCode: created?.quotationCode, supplierId: input.supplierId },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  listComparisons: () => purchasesOpsRepository.listComparisons(),
  async createComparison(input: CreateQuotationComparisonInput, meta: ActorMeta) {
    const created = await purchasesOpsRepository.createComparison(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.comparison_select',
      entityType: 'quotation_comparison',
      entityId: created?.id ?? null,
      afterData: { comparisonNumber: created?.comparisonNumber, selectionCount: input.selections.length },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  // Purchase Orders
  async listPurchaseOrders(
    query: ListPurchaseOrdersQuery,
    auth?: AuthContext,
  ): Promise<{
    items: Awaited<ReturnType<typeof purchasesRepository.listPurchaseOrders>>['items'];
    pagination: PaginationMeta;
  }> {
    const scope = auth ? await resolvePurchaseAccessScope(auth) : undefined;
    const { items, totalItems } = await purchasesRepository.listPurchaseOrders(query, scope);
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

  getPurchaseOrderDetail: (id: string) => purchasesRepository.getPurchaseOrderDetail(id),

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

  async approvePurchaseOrder(id: string, meta: ActorMeta, comments?: string) {
    const scope = meta.auth ? await resolvePurchaseAccessScope(meta.auth) : undefined;
    const updated = await purchasesRepository.approvePurchaseOrder(
      id,
      meta.actorUserId,
      scope,
      comments,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.po_approve',
      entityType: 'purchase_order',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    void dispatchDomainEvent({
      module: 'purchases',
      eventType: 'purchases.po_approved',
      priority: 'normal',
      title: `Purchase Order Approved: ${updated?.poNumber ?? id.slice(0, 8)}`,
      message: `PO has been approved and is ready to dispatch to supplier.`,
      actionPath: '/purchases/orders',
      relatedEntityType: 'purchase_order',
      relatedEntityId: id,
      requiredPermission: 'purchases.read',
      recipients: { roleCodes: ['purchase_manager', 'purchase_executive', 'store_manager'] },
      createdByUserId: meta.actorUserId,
    }).catch(() => {});
    return updated;
  },

  async sendPurchaseOrder(id: string, meta: ActorMeta) {
    const res = await purchasesRepository.sendPurchaseOrderToSupplier(id, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.po_send',
      entityType: 'purchase_order',
      entityId: id,
      afterData: { emailSent: res.emailSent, emailWarning: res.emailWarning },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return res;
  },

  async acknowledgePurchaseOrder(id: string, meta: ActorMeta) {
    const updated = await purchasesRepository.acknowledgePurchaseOrder(id, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.po_acknowledge',
      entityType: 'purchase_order',
      entityId: id,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async amendPurchaseOrder(id: string, input: AmendPurchaseOrderInput, meta: ActorMeta) {
    const updated = await purchasesRepository.amendPurchaseOrder(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.po_amend',
      entityType: 'purchase_order',
      entityId: id,
      afterData: { revision: updated?.currentRevision, reason: input.amendmentReason },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async cancelPurchaseOrder(id: string, reason: string, meta: ActorMeta) {
    const updated = await purchasesRepository.cancelPurchaseOrder(id, reason, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.po_cancel',
      entityType: 'purchase_order',
      entityId: id,
      afterData: { reason },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  // GRN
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

  // Invoices & Returns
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
  async verifySupplierInvoice(id: string, input: VerifySupplierInvoiceInput, meta: ActorMeta) {
    const updated = await purchasesRepository.verifySupplierInvoice(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.supplier_invoice_verify',
      entityType: 'supplier_invoice',
      entityId: id,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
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
  async transitionPurchaseReturn(id: string, input: TransitionPurchaseReturnInput, meta: ActorMeta) {
    const updated = await purchasesRepository.transitionPurchaseReturn(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `purchases.return_${input.nextStatus}`,
      entityType: 'purchase_return',
      entityId: id,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  // Budgets & Supplier Performance
  listBudgets: (fy?: string) => purchasesOpsRepository.listBudgets(fy),
  async createBudget(input: CreatePurchaseBudgetInput, meta: ActorMeta) {
    const created = await purchasesOpsRepository.createBudget(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.budget_create',
      entityType: 'purchase_budget',
      entityId: created?.id ?? null,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async decideBudget(
    id: string,
    input: { decision: 'approved' | 'rejected' | 'revise'; revisedAmount?: number; remarks?: string },
    meta: ActorMeta,
  ) {
    const updated = await purchasesOpsRepository.decideBudget(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `purchases.budget_${input.decision}`,
      entityType: 'purchase_budget',
      entityId: id,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  listSupplierPerformance: () => purchasesOpsRepository.listSupplierPerformance(),
  async createSupplierEvaluation(input: CreateSupplierEvaluationInput, meta: ActorMeta) {
    const created = await purchasesOpsRepository.createSupplierEvaluation(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.supplier_evaluation_create',
      entityType: 'supplier_evaluation',
      entityId: created?.id ?? null,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  // Analytics, Reports & Settings
  getDashboard: (filters?: {
    fromDate?: string;
    toDate?: string;
    supplierId?: string;
    departmentId?: string;
  }) => purchasesAnalyticsRepository.getDashboardSummary(filters),
  generateReport: (query: PurchaseReportQuery) => purchasesAnalyticsRepository.generateReport(query),
  getSettings: () => getPurchaseSettings(),
  async updateSettings(input: PurchaseSettingsInput, meta: ActorMeta) {
    const saved = await savePurchaseSettings(
      { ...input, defaultWarehouseId: input.defaultWarehouseId ?? null },
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'purchases.settings_update',
      entityType: 'purchase_settings',
      entityId: null,
      afterData: saved,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return saved;
  },
};
