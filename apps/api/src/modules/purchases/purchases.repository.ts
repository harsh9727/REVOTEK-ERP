import { and, desc, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import type {
  AmendPurchaseOrderInput,
  CreateGoodsReceiptInput,
  CreatePurchaseOrderInput,
  CreatePurchaseRequestInput,
  CreatePurchaseReturnInput,
  CreateSupplierInput,
  CreateSupplierInvoiceInput,
  DecidePurchaseApprovalInput,
  GoodsReceiptItemRecord,
  ListPurchaseOrdersQuery,
  ListPurchaseRequestsQuery,
  PurchaseApprovalRecord,
  PurchaseOrderDetail,
  PurchaseOrderItem,
  PurchaseOrderLineView,
  PurchaseRequestDetail,
  PurchaseRequestItem,
  PurchaseReturnItem,
  SupplierInvoiceItem,
  SupplierItem,
  TransitionPurchaseReturnInput,
  VerifySupplierInvoiceInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  approvalWorkflows,
  auditLogs,
  customers,
  departments,
  elevators,
  goodsReceiptItems,
  goodsReceipts,
  items,
  purchaseApprovals,
  purchaseBudgets,
  purchaseOrderItems,
  purchaseOrderRevisions,
  purchaseOrders,
  purchaseRequestItems,
  purchaseRequests,
  purchaseReturns,
  purchaseRfqs,
  sites,
  supplierInvoices,
  suppliers,
  tasks,
  units,
  users,
  warehouses,
} from '../../db/schema/index.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { isSmtpConfigured, sendMailMessage } from '../../shared/mail/mailer.js';
import { applyStockMovementInTx, type DbTx } from '../inventory/inventory.repository.js';
import {
  assertCanApproveEntity,
  canAccessDepartmentPurchaseRecord,
  redactSupplierBankDetails,
  type PurchaseAccessScope,
} from './purchases.scope.js';
import { generateNextPurchaseDocNumber, getPurchaseSettings } from './purchases-seed.helper.js';
import {
  calculatePoTotals,
  evaluateBudgetUtilization,
  evaluatePrLineConversion,
  evaluateThreeWayMatch,
  round2,
} from './purchases.utils.js';

async function createWorkflowApprovalsInTx(
  tx: DbTx,
  params: {
    entityType: string;
    entityId: string;
    referenceNumber: string;
    departmentId?: string | null;
    amount: number;
    isEmergency?: boolean;
  },
) {
  const settings = await getPurchaseSettings();
  const wfRows = await tx
    .select()
    .from(approvalWorkflows)
    .where(and(eq(approvalWorkflows.moduleName, 'Purchase Management'), eq(approvalWorkflows.isActive, true)));

  const matched = wfRows
    .filter((w) => params.amount >= Number(w.minAmountThreshold ?? 0))
    .sort((a, b) => Number(a.minAmountThreshold) - Number(b.minAmountThreshold));

  const rolesToAssign =
    matched.length > 0
      ? matched.map((w) => w.approverRoleCode)
      : [params.isEmergency ? settings.emergencyAutoEscalateRole : 'purchase_manager'];

  for (let i = 0; i < rolesToAssign.length; i += 1) {
    await tx.insert(purchaseApprovals).values({
      entityType: params.entityType,
      entityId: params.entityId,
      referenceNumber: params.referenceNumber,
      level: i + 1,
      approverRoleCode: rolesToAssign[i]!,
      departmentId: params.departmentId ?? null,
      amount: params.amount.toFixed(2),
      decision: 'pending',
    });
  }
}

async function computeBudgetUsageInTx(tx: DbTx, budgetId: string) {
  const [poSumRow] = await tx
    .select({
      committed: sql<string>`COALESCE(SUM(${purchaseOrders.totalAmount}), 0)::text`,
    })
    .from(purchaseOrders)
    .where(
      and(
        eq(purchaseOrders.budgetId, budgetId),
        isNull(purchaseOrders.deletedAt),
        inArray(purchaseOrders.status, [
          'pending_approval',
          'approved',
          'sent_to_supplier',
          'acknowledged',
          'in_progress',
          'partially_received',
        ]),
      ),
    );

  // Invoices linked to POs carrying this budgetId count toward Actual; subtract from Committed to avoid double-count
  const [invSumRow] = await tx
    .select({
      actual: sql<string>`COALESCE(SUM(${supplierInvoices.totalAmount}), 0)::text`,
    })
    .from(supplierInvoices)
    .innerJoin(purchaseOrders, eq(supplierInvoices.purchaseOrderId, purchaseOrders.id))
    .where(and(eq(purchaseOrders.budgetId, budgetId), isNull(supplierInvoices.deletedAt)));

  const actual = Number(invSumRow?.actual ?? 0);
  const rawCommitted = Number(poSumRow?.committed ?? 0);
  const committed = Math.max(0, round2(rawCommitted - actual));
  return { committed, actual };
}

export const purchasesRepository = {
  // ---------------- SUPPLIERS ----------------
  async listSuppliers(scope?: PurchaseAccessScope): Promise<SupplierItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: suppliers.id,
        supplierCode: suppliers.supplierCode,
        name: suppliers.name,
        companyName: suppliers.companyName,
        contactPerson: suppliers.contactPerson,
        email: suppliers.email,
        phone: suppliers.phone,
        alternatePhone: suppliers.alternatePhone,
        gstin: suppliers.gstin,
        panNumber: suppliers.panNumber,
        address: suppliers.address,
        billingAddress: suppliers.billingAddress,
        shippingAddress: suppliers.shippingAddress,
        state: suppliers.state,
        city: suppliers.city,
        pinCode: suppliers.pinCode,
        paymentTerms: suppliers.paymentTerms,
        creditPeriodDays: suppliers.creditPeriodDays,
        bankName: suppliers.bankName,
        bankAccountNumber: suppliers.bankAccountNumber,
        bankIfscCode: suppliers.bankIfscCode,
        bankBranch: suppliers.bankBranch,
        supplierCategory: suppliers.supplierCategory,
        suppliedProductsSummary: suppliers.suppliedProductsSummary,
        rating: suppliers.rating,
        isActive: suppliers.isActive,
      })
      .from(suppliers)
      .where(isNull(suppliers.deletedAt))
      .orderBy(desc(suppliers.createdAt));

    const canBank = scope?.canViewBankDetails ?? false;
    return rows.map((r) => redactSupplierBankDetails(r, canBank));
  },

  async createSupplier(input: CreateSupplierInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const supplierCode = await generateNextPurchaseDocNumber(
        tx,
        73010,
        'suppliers',
        'supplier_code',
        'SUP',
      );
      const [created] = await tx
        .insert(suppliers)
        .values({
          supplierCode,
          name: input.name,
          companyName: input.companyName || input.name,
          contactPerson: input.contactPerson || null,
          email: input.email || null,
          phone: input.phone,
          alternatePhone: input.alternatePhone || null,
          gstin: input.gstin || null,
          panNumber: input.panNumber || null,
          address: input.address || input.billingAddress || null,
          billingAddress: input.billingAddress || input.address || null,
          shippingAddress: input.shippingAddress || input.address || null,
          state: input.state || null,
          city: input.city || null,
          pinCode: input.pinCode || null,
          paymentTerms: input.paymentTerms || null,
          creditPeriodDays: input.creditPeriodDays ?? 30,
          bankName: input.bankName || null,
          bankAccountNumber: input.bankAccountNumber || null,
          bankIfscCode: input.bankIfscCode || null,
          bankBranch: input.bankBranch || null,
          supplierCategory: input.supplierCategory || null,
          suppliedProductsSummary: input.suppliedProductsSummary || null,
          notes: input.notes || null,
          isActive: input.isActive,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  // ---------------- PURCHASE REQUESTS ----------------
  async listPurchaseRequests(
    query?: Partial<ListPurchaseRequestsQuery>,
    scope?: PurchaseAccessScope,
  ): Promise<PurchaseRequestItem[]> {
    const db = getDb();
    const conds = [isNull(purchaseRequests.deletedAt)];
    if (query?.status && query.status !== 'all') {
      conds.push(eq(purchaseRequests.status, query.status));
    }
    if (query?.requestType && query.requestType !== 'all') {
      conds.push(eq(purchaseRequests.requestType, query.requestType));
    }
    if (query?.departmentId) {
      conds.push(eq(purchaseRequests.departmentId, query.departmentId));
    }
    if (query?.fromDate) {
      conds.push(gte(purchaseRequests.requestedDate, query.fromDate));
    }
    if (query?.toDate) {
      conds.push(lte(purchaseRequests.requestedDate, query.toDate));
    }

    const rows = await db
      .select({
        id: purchaseRequests.id,
        requestNumber: purchaseRequests.requestNumber,
        requestedDate: purchaseRequests.requestedDate,
        requiredByDate: purchaseRequests.requiredByDate,
        departmentId: purchaseRequests.departmentId,
        departmentName: departments.name,
        requestType: purchaseRequests.requestType,
        priority: purchaseRequests.priority,
        projectCode: purchaseRequests.projectCode,
        projectName: purchaseRequests.projectName,
        customerName: customers.companyName,
        siteName: sites.siteName,
        elevatorCode: elevators.elevatorCode,
        taskNumber: tasks.taskNumber,
        amcContractNumber: amcContracts.contractNumber,
        estimatedBudget: purchaseRequests.estimatedBudget,
        justification: purchaseRequests.justification,
        status: purchaseRequests.status,
        notes: purchaseRequests.notes,
        createdBy: purchaseRequests.createdBy,
        createdAt: purchaseRequests.createdAt,
      })
      .from(purchaseRequests)
      .leftJoin(departments, eq(purchaseRequests.departmentId, departments.id))
      .leftJoin(customers, eq(purchaseRequests.customerId, customers.id))
      .leftJoin(sites, eq(purchaseRequests.siteId, sites.id))
      .leftJoin(elevators, eq(purchaseRequests.elevatorId, elevators.id))
      .leftJoin(tasks, eq(purchaseRequests.taskId, tasks.id))
      .leftJoin(amcContracts, eq(purchaseRequests.amcContractId, amcContracts.id))
      .where(and(...conds))
      .orderBy(desc(purchaseRequests.createdAt));

    const scopedRows = scope
      ? rows.filter((r) => canAccessDepartmentPurchaseRecord(scope, r))
      : rows;

    const search = query?.search?.trim().toLowerCase();
    const filtered = search
      ? scopedRows.filter(
          (r) =>
            r.requestNumber.toLowerCase().includes(search) ||
            (r.departmentName ?? '').toLowerCase().includes(search) ||
            r.notes.toLowerCase().includes(search),
        )
      : scopedRows;

    const prIds = filtered.map((r) => r.id);
    const prLines =
      prIds.length > 0
        ? await db
            .select({
              id: purchaseRequestItems.id,
              purchaseRequestId: purchaseRequestItems.purchaseRequestId,
              itemId: purchaseRequestItems.itemId,
              itemSku: items.sku,
              itemName: purchaseRequestItems.itemName,
              description: purchaseRequestItems.description,
              unitId: purchaseRequestItems.unitId,
              unitCode: units.code,
              requestedQuantity: purchaseRequestItems.requestedQuantity,
              approvedQuantity: purchaseRequestItems.approvedQuantity,
              orderedQuantity: purchaseRequestItems.orderedQuantity,
              estimatedUnitCost: purchaseRequestItems.estimatedUnitCost,
              remarks: purchaseRequestItems.remarks,
            })
            .from(purchaseRequestItems)
            .leftJoin(items, eq(purchaseRequestItems.itemId, items.id))
            .leftJoin(units, eq(purchaseRequestItems.unitId, units.id))
            .where(inArray(purchaseRequestItems.purchaseRequestId, prIds))
        : [];

    const lineMap = new Map<string, PurchaseRequestItem['items']>();
    for (const l of prLines) {
      const list = lineMap.get(l.purchaseRequestId) ?? [];
      const rem = round2(Math.max(0, Number(l.approvedQuantity || l.requestedQuantity) - Number(l.orderedQuantity)));
      list.push({
        id: l.id,
        itemId: l.itemId,
        itemSku: l.itemSku ?? null,
        itemName: l.itemName,
        description: l.description,
        unitId: l.unitId,
        unitCode: l.unitCode ?? null,
        requestedQuantity: l.requestedQuantity,
        approvedQuantity: l.approvedQuantity,
        orderedQuantity: l.orderedQuantity,
        remainingQuantity: rem.toFixed(2),
        estimatedUnitCost: l.estimatedUnitCost,
        remarks: l.remarks,
      });
      lineMap.set(l.purchaseRequestId, list);
    }

    return filtered.map((r) => ({
      ...r,
      items: lineMap.get(r.id) ?? [],
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async getPurchaseRequestDetail(id: string, scope?: PurchaseAccessScope): Promise<PurchaseRequestDetail> {
    const all = await this.listPurchaseRequests({}, scope);
    const base = all.find((p) => p.id === id);
    if (!base) throw new NotFoundError('Purchase request not found');

    const db = getDb();
    const [prRow] = await db
      .select({ warehouseName: warehouses.name })
      .from(purchaseRequests)
      .leftJoin(warehouses, eq(purchaseRequests.warehouseId, warehouses.id))
      .where(eq(purchaseRequests.id, id))
      .limit(1);

    const [apprRows, rfqRows, poRows, auditRows] = await Promise.all([
      db
        .select({
          id: purchaseApprovals.id,
          entityType: purchaseApprovals.entityType,
          entityId: purchaseApprovals.entityId,
          referenceNumber: purchaseApprovals.referenceNumber,
          level: purchaseApprovals.level,
          approverRoleCode: purchaseApprovals.approverRoleCode,
          approverUserName: users.fullName,
          decision: purchaseApprovals.decision,
          comments: purchaseApprovals.comments,
          amount: purchaseApprovals.amount,
          departmentName: departments.name,
          decidedAt: purchaseApprovals.decidedAt,
          createdAt: purchaseApprovals.createdAt,
        })
        .from(purchaseApprovals)
        .leftJoin(users, eq(purchaseApprovals.approverUserId, users.id))
        .leftJoin(departments, eq(purchaseApprovals.departmentId, departments.id))
        .where(and(eq(purchaseApprovals.entityType, 'purchase_request'), eq(purchaseApprovals.entityId, id))),
      db
        .select({ id: purchaseRfqs.id, rfqNumber: purchaseRfqs.rfqNumber, status: purchaseRfqs.status, rfqDate: purchaseRfqs.rfqDate })
        .from(purchaseRfqs)
        .where(eq(purchaseRfqs.purchaseRequestId, id)),
      db
        .select({
          id: purchaseOrders.id,
          poNumber: purchaseOrders.poNumber,
          supplierName: suppliers.name,
          totalAmount: purchaseOrders.totalAmount,
          status: purchaseOrders.status,
        })
        .from(purchaseOrders)
        .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
        .where(and(eq(purchaseOrders.purchaseRequestId, id), isNull(purchaseOrders.deletedAt))),
      db
        .select({
          action: auditLogs.action,
          createdAt: auditLogs.createdAt,
          actorName: users.fullName,
        })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorUserId, users.id))
        .where(and(eq(auditLogs.entityType, 'purchase_request'), eq(auditLogs.entityId, id)))
        .orderBy(desc(auditLogs.createdAt))
        .limit(30),
    ]);

    return {
      ...base,
      warehouseName: prRow?.warehouseName ?? null,
      approvals: apprRows.map((a) => ({
        ...a,
        delegatedToUserName: null,
        decidedAt: a.decidedAt ? a.decidedAt.toISOString() : null,
        createdAt: a.createdAt.toISOString(),
      })),
      rfqs: rfqRows,
      purchaseOrders: poRows,
      activityTimeline: auditRows.map((a) => ({
        timestamp: a.createdAt.toISOString(),
        actor: a.actorName ?? 'System',
        action: a.action,
        details: a.action.replace('purchases.', '').replace(/_/g, ' '),
      })),
    };
  },

  async createPurchaseRequest(input: CreatePurchaseRequestInput, actorUserId: string) {
    const db = getDb();
    const settings = await getPurchaseSettings();
    return db.transaction(async (tx) => {
      const requestNumber = await generateNextPurchaseDocNumber(
        tx,
        73009,
        'purchase_requests',
        'request_number',
        settings.prPrefix,
      );
      const status = input.saveAsDraft ? 'draft' : 'pending_approval';
      const lineEstBudget = (input.items ?? []).reduce(
        (sum, l) => sum + round2(l.requestedQuantity * (l.estimatedUnitCost ?? 0)),
        0,
      );
      const estBudget = input.estimatedBudget && input.estimatedBudget > 0 ? input.estimatedBudget : round2(lineEstBudget);

      const [created] = await tx
        .insert(purchaseRequests)
        .values({
          requestNumber,
          departmentId: input.departmentId ?? null,
          requestType: input.requestType ?? 'general_purchase',
          priority: input.priority ?? 'medium',
          warehouseId: input.warehouseId ?? settings.defaultWarehouseId ?? null,
          projectCode: input.projectCode || null,
          projectName: input.projectName || null,
          customerId: input.customerId || null,
          siteId: input.siteId || null,
          buildingName: input.buildingName || null,
          elevatorId: input.elevatorId || null,
          taskId: input.taskId || null,
          amcContractId: input.amcContractId || null,
          complaintId: input.complaintId || null,
          requestedDate: input.requestedDate,
          requiredByDate: input.requiredByDate,
          estimatedBudget: estBudget.toFixed(2),
          justification: input.justification || null,
          attachmentMediaId: input.attachmentMediaId || null,
          status,
          notes: input.notes,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      if (input.items && input.items.length > 0) {
        await tx.insert(purchaseRequestItems).values(
          input.items.map((l) => ({
            purchaseRequestId: created!.id,
            itemId: l.itemId || null,
            itemName: l.itemName,
            description: l.description || null,
            unitId: l.unitId || null,
            requestedQuantity: l.requestedQuantity.toFixed(2),
            approvedQuantity: status === 'draft' ? '0.00' : l.requestedQuantity.toFixed(2),
            orderedQuantity: '0.00',
            estimatedUnitCost: (l.estimatedUnitCost ?? 0).toFixed(2),
            remarks: l.remarks || null,
          })),
        );
      }

      if (!input.saveAsDraft && settings.autoCreateApprovalOnPrSubmit) {
        await createWorkflowApprovalsInTx(tx, {
          entityType: 'purchase_request',
          entityId: created!.id,
          referenceNumber: requestNumber,
          departmentId: input.departmentId ?? null,
          amount: estBudget,
          isEmergency: input.requestType === 'emergency_purchase' || input.priority === 'urgent',
        });
      }

      return created;
    });
  },

  async submitPurchaseRequest(id: string, actorUserId: string) {
    const db = getDb();
    const settings = await getPurchaseSettings();
    return db.transaction(async (tx) => {
      const [pr] = await tx
        .select()
        .from(purchaseRequests)
        .where(and(eq(purchaseRequests.id, id), isNull(purchaseRequests.deletedAt)))
        .limit(1);
      if (!pr) throw new NotFoundError('Purchase request not found');
      if (pr.status !== 'draft') {
        throw new BadRequestError(`Only draft PRs can be submitted (current: ${pr.status})`);
      }

      const [updated] = await tx
        .update(purchaseRequests)
        .set({ status: 'pending_approval', updatedBy: actorUserId, updatedAt: new Date() })
        .where(eq(purchaseRequests.id, id))
        .returning();

      if (settings.autoCreateApprovalOnPrSubmit) {
        await createWorkflowApprovalsInTx(tx, {
          entityType: 'purchase_request',
          entityId: id,
          referenceNumber: pr.requestNumber,
          departmentId: pr.departmentId,
          amount: Number(pr.estimatedBudget ?? 0),
          isEmergency: pr.requestType === 'emergency_purchase' || pr.priority === 'urgent',
        });
      }
      return updated;
    });
  },

  async approvePurchaseRequest(
    id: string,
    decision: 'approved' | 'rejected' | 'sent_back',
    actorUserId: string,
    input?: Partial<DecidePurchaseApprovalInput>,
    scope?: PurchaseAccessScope,
  ) {
    const db = getDb();
    const settings = await getPurchaseSettings();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(purchaseRequests)
        .where(and(eq(purchaseRequests.id, id), isNull(purchaseRequests.deletedAt)))
        .for('update')
        .limit(1);
      if (!existing) throw new NotFoundError('Purchase request not found');
      if (!['pending_approval', 'submitted'].includes(existing.status)) {
        throw new BadRequestError(`Cannot decide purchase request from status '${existing.status}'`);
      }

      if (scope) {
        const check = assertCanApproveEntity(scope, {
          creatorUserId: existing.createdBy,
          allowSelfApproval: settings.allowSelfApproval,
          requiredPermission: 'purchase.request.approve',
        });
        if (!check.allowed) throw new ForbiddenError(check.reason!);
      }

      const nextStatus = decision === 'sent_back' ? 'draft' : decision;
      const now = new Date();
      const [updated] = await tx
        .update(purchaseRequests)
        .set({
          status: nextStatus,
          approvedBy: decision === 'approved' ? actorUserId : null,
          approvedAt: decision === 'approved' ? now : null,
          approvalRemarks: input?.comments || existing.approvalRemarks,
          revisionComments: decision === 'sent_back' ? input?.comments || 'Returned for revision' : existing.revisionComments,
          updatedBy: actorUserId,
          updatedAt: now,
        })
        .where(eq(purchaseRequests.id, id))
        .returning();

      if (decision === 'approved') {
        const existingItems = await tx
          .select()
          .from(purchaseRequestItems)
          .where(eq(purchaseRequestItems.purchaseRequestId, id));
        const overrideMap = new Map((input?.approvedItems ?? []).map((x) => [x.prItemId, x.approvedQuantity]));
        for (const line of existingItems) {
          const apprQty = overrideMap.get(line.id) ?? Number(line.requestedQuantity);
          await tx
            .update(purchaseRequestItems)
            .set({ approvedQuantity: apprQty.toFixed(2) })
            .where(eq(purchaseRequestItems.id, line.id));
        }
      }

      await tx
        .update(purchaseApprovals)
        .set({
          decision,
          approverUserId: actorUserId,
          comments: input?.comments || null,
          decidedAt: now,
        })
        .where(
          and(
            eq(purchaseApprovals.entityType, 'purchase_request'),
            eq(purchaseApprovals.entityId, id),
            eq(purchaseApprovals.decision, 'pending'),
          ),
        );

      return updated;
    });
  },

  // ---------------- APPROVALS QUEUE ----------------
  async listApprovals(query?: { decision?: string; entityType?: string }): Promise<PurchaseApprovalRecord[]> {
    const db = getDb();
    const conds = [];
    if (query?.decision && query.decision !== 'all') {
      conds.push(eq(purchaseApprovals.decision, query.decision as 'pending' | 'approved' | 'rejected' | 'sent_back'));
    }
    if (query?.entityType && query.entityType !== 'all') {
      conds.push(eq(purchaseApprovals.entityType, query.entityType));
    }

    const rows = await db
      .select({
        id: purchaseApprovals.id,
        entityType: purchaseApprovals.entityType,
        entityId: purchaseApprovals.entityId,
        referenceNumber: purchaseApprovals.referenceNumber,
        level: purchaseApprovals.level,
        approverRoleCode: purchaseApprovals.approverRoleCode,
        approverUserName: users.fullName,
        decision: purchaseApprovals.decision,
        comments: purchaseApprovals.comments,
        amount: purchaseApprovals.amount,
        departmentName: departments.name,
        decidedAt: purchaseApprovals.decidedAt,
        createdAt: purchaseApprovals.createdAt,
      })
      .from(purchaseApprovals)
      .leftJoin(users, eq(purchaseApprovals.approverUserId, users.id))
      .leftJoin(departments, eq(purchaseApprovals.departmentId, departments.id))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(purchaseApprovals.createdAt))
      .limit(200);

    return rows.map((r) => ({
      ...r,
      delegatedToUserName: null,
      decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async decideApprovalById(
    approvalId: string,
    decision: 'approved' | 'rejected' | 'sent_back',
    comments: string | undefined,
    actorUserId: string,
    scope: PurchaseAccessScope,
  ) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(purchaseApprovals)
      .where(eq(purchaseApprovals.id, approvalId))
      .limit(1);
    if (!row) throw new NotFoundError('Approval task not found');

    if (row.entityType === 'purchase_request') {
      return this.approvePurchaseRequest(row.entityId, decision, actorUserId, { comments }, scope);
    }
    if (row.entityType === 'purchase_order') {
      if (decision === 'approved') {
        return this.approvePurchaseOrder(row.entityId, actorUserId, scope, comments);
      }
      return this.cancelPurchaseOrder(row.entityId, comments || `Approval ${decision}`, actorUserId);
    }

    const [updated] = await db
      .update(purchaseApprovals)
      .set({
        decision,
        approverUserId: actorUserId,
        comments: comments || null,
        decidedAt: new Date(),
      })
      .where(eq(purchaseApprovals.id, approvalId))
      .returning();
    return updated;
  },

  // ---------------- PURCHASE ORDERS ----------------
  async listPurchaseOrders(
    query: ListPurchaseOrdersQuery,
    scope?: PurchaseAccessScope,
  ): Promise<{ items: PurchaseOrderItem[]; totalItems: number }> {
    const db = getDb();
    const conds = [isNull(purchaseOrders.deletedAt)];
    if (query.status) conds.push(eq(purchaseOrders.status, query.status));
    if (query.supplierId) conds.push(eq(purchaseOrders.supplierId, query.supplierId));
    if (query.departmentId) conds.push(eq(purchaseOrders.departmentId, query.departmentId));
    if (query.orderFrom) conds.push(gte(purchaseOrders.orderDate, query.orderFrom));
    if (query.orderTo) conds.push(lte(purchaseOrders.orderDate, query.orderTo));
    if (query.search?.trim()) {
      const q = `%${query.search.trim()}%`;
      conds.push(
        or(
          sql`${purchaseOrders.poNumber} ILIKE ${q}`,
          sql`${suppliers.name} ILIKE ${q}`,
          sql`COALESCE(${purchaseOrders.projectName}, '') ILIKE ${q}`,
        )!,
      );
    }

    if (scope && !scope.isFullPurchaseAccess && !scope.permissions.has('purchase.dashboard.view')) {
      if (scope.ownDepartmentId) {
        conds.push(
          or(
            eq(purchaseOrders.createdBy, scope.userId),
            eq(purchaseOrders.departmentId, scope.ownDepartmentId),
          )!,
        );
      } else {
        conds.push(eq(purchaseOrders.createdBy, scope.userId));
      }
    }

    const whereClause = and(...conds);
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    const offset = (query.page - 1) * query.pageSize;

    const paged = await db
      .select({
        id: purchaseOrders.id,
        poNumber: purchaseOrders.poNumber,
        supplierId: purchaseOrders.supplierId,
        supplierName: suppliers.name,
        prNumber: purchaseRequests.requestNumber,
        rfqNumber: purchaseRfqs.rfqNumber,
        warehouseName: warehouses.name,
        departmentName: departments.name,
        projectCode: purchaseOrders.projectCode,
        projectName: purchaseOrders.projectName,
        orderDate: purchaseOrders.orderDate,
        expectedDate: purchaseOrders.expectedDate,
        status: purchaseOrders.status,
        subtotalAmount: purchaseOrders.subtotalAmount,
        discountAmount: purchaseOrders.discountAmount,
        taxAmount: purchaseOrders.taxAmount,
        shippingCharges: purchaseOrders.shippingCharges,
        otherCharges: purchaseOrders.otherCharges,
        totalAmount: purchaseOrders.totalAmount,
        currentRevision: purchaseOrders.currentRevision,
        notes: purchaseOrders.notes,
        createdAt: purchaseOrders.createdAt,
      })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .leftJoin(purchaseRequests, eq(purchaseOrders.purchaseRequestId, purchaseRequests.id))
      .leftJoin(purchaseRfqs, eq(purchaseOrders.rfqId, purchaseRfqs.id))
      .leftJoin(warehouses, eq(purchaseOrders.warehouseId, warehouses.id))
      .leftJoin(departments, eq(purchaseOrders.departmentId, departments.id))
      .where(whereClause)
      .orderBy(desc(purchaseOrders.createdAt))
      .limit(query.pageSize)
      .offset(offset);

    const poIds = paged.map((p) => p.id);
    const lineRows =
      poIds.length > 0
        ? await db
            .select({
              id: purchaseOrderItems.id,
              purchaseOrderId: purchaseOrderItems.purchaseOrderId,
              itemId: purchaseOrderItems.itemId,
              itemSku: items.sku,
              itemName: items.name,
              description: purchaseOrderItems.description,
              hsnCode: purchaseOrderItems.hsnCode,
              orderedQuantity: purchaseOrderItems.orderedQuantity,
              receivedQuantity: purchaseOrderItems.receivedQuantity,
              unitCost: purchaseOrderItems.unitCost,
              discountPercent: purchaseOrderItems.discountPercent,
              taxRate: purchaseOrderItems.taxRate,
              lineTotal: purchaseOrderItems.lineTotal,
            })
            .from(purchaseOrderItems)
            .innerJoin(items, eq(purchaseOrderItems.itemId, items.id))
            .where(inArray(purchaseOrderItems.purchaseOrderId, poIds))
        : [];

    const lineMap = new Map<string, PurchaseOrderLineView[]>();
    for (const line of lineRows) {
      const list = lineMap.get(line.purchaseOrderId) ?? [];
      list.push({
        id: line.id,
        itemId: line.itemId,
        itemSku: line.itemSku,
        itemName: line.itemName,
        description: line.description,
        hsnCode: line.hsnCode,
        orderedQuantity: line.orderedQuantity,
        receivedQuantity: line.receivedQuantity,
        unitCost: line.unitCost,
        discountPercent: line.discountPercent,
        taxRate: line.taxRate,
        lineTotal: line.lineTotal,
      });
      lineMap.set(line.purchaseOrderId, list);
    }

    return {
      totalItems,
      items: paged.map((r) => ({
        ...r,
        items: lineMap.get(r.id) ?? [],
        createdAt: r.createdAt.toISOString(),
      })),
    };
  },

  async getPurchaseOrderDetail(id: string): Promise<PurchaseOrderDetail> {
    const db = getDb();
    const [poRow] = await db
      .select({
        id: purchaseOrders.id,
        poNumber: purchaseOrders.poNumber,
        supplierId: purchaseOrders.supplierId,
        supplierName: suppliers.name,
        supplierEmail: suppliers.email,
        supplierPhone: suppliers.phone,
        supplierGstin: suppliers.gstin,
        prNumber: purchaseRequests.requestNumber,
        rfqNumber: purchaseRfqs.rfqNumber,
        warehouseName: warehouses.name,
        departmentName: departments.name,
        projectCode: purchaseOrders.projectCode,
        projectName: purchaseOrders.projectName,
        orderDate: purchaseOrders.orderDate,
        expectedDate: purchaseOrders.expectedDate,
        billingAddress: purchaseOrders.billingAddress,
        deliveryAddress: purchaseOrders.deliveryAddress,
        paymentTerms: purchaseOrders.paymentTerms,
        deliveryTerms: purchaseOrders.deliveryTerms,
        warrantyTerms: purchaseOrders.warrantyTerms,
        sentAt: purchaseOrders.sentAt,
        acknowledgedAt: purchaseOrders.acknowledgedAt,
        cancellationReason: purchaseOrders.cancellationReason,
        status: purchaseOrders.status,
        subtotalAmount: purchaseOrders.subtotalAmount,
        discountAmount: purchaseOrders.discountAmount,
        taxAmount: purchaseOrders.taxAmount,
        shippingCharges: purchaseOrders.shippingCharges,
        otherCharges: purchaseOrders.otherCharges,
        totalAmount: purchaseOrders.totalAmount,
        currentRevision: purchaseOrders.currentRevision,
        notes: purchaseOrders.notes,
        createdAt: purchaseOrders.createdAt,
      })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .leftJoin(purchaseRequests, eq(purchaseOrders.purchaseRequestId, purchaseRequests.id))
      .leftJoin(purchaseRfqs, eq(purchaseOrders.rfqId, purchaseRfqs.id))
      .leftJoin(warehouses, eq(purchaseOrders.warehouseId, warehouses.id))
      .leftJoin(departments, eq(purchaseOrders.departmentId, departments.id))
      .where(and(eq(purchaseOrders.id, id), isNull(purchaseOrders.deletedAt)))
      .limit(1);

    if (!poRow) throw new NotFoundError('Purchase order not found');

    const [lineRows, revRows, apprRows, grnRows, invRows, retRows, auditRows] = await Promise.all([
      db
        .select({
          id: purchaseOrderItems.id,
          itemId: purchaseOrderItems.itemId,
          itemSku: items.sku,
          itemName: items.name,
          description: purchaseOrderItems.description,
          hsnCode: purchaseOrderItems.hsnCode,
          orderedQuantity: purchaseOrderItems.orderedQuantity,
          receivedQuantity: purchaseOrderItems.receivedQuantity,
          unitCost: purchaseOrderItems.unitCost,
          discountPercent: purchaseOrderItems.discountPercent,
          taxRate: purchaseOrderItems.taxRate,
          lineTotal: purchaseOrderItems.lineTotal,
        })
        .from(purchaseOrderItems)
        .innerJoin(items, eq(purchaseOrderItems.itemId, items.id))
        .where(eq(purchaseOrderItems.purchaseOrderId, id)),
      db
        .select({
          revisionNumber: purchaseOrderRevisions.revisionNumber,
          amendmentReason: purchaseOrderRevisions.amendmentReason,
          previousTotal: purchaseOrderRevisions.previousTotal,
          newTotal: purchaseOrderRevisions.newTotal,
          changedByName: users.fullName,
          createdAt: purchaseOrderRevisions.createdAt,
        })
        .from(purchaseOrderRevisions)
        .leftJoin(users, eq(purchaseOrderRevisions.changedBy, users.id))
        .where(eq(purchaseOrderRevisions.purchaseOrderId, id))
        .orderBy(desc(purchaseOrderRevisions.revisionNumber)),
      db
        .select({
          id: purchaseApprovals.id,
          entityType: purchaseApprovals.entityType,
          entityId: purchaseApprovals.entityId,
          referenceNumber: purchaseApprovals.referenceNumber,
          level: purchaseApprovals.level,
          approverRoleCode: purchaseApprovals.approverRoleCode,
          approverUserName: users.fullName,
          decision: purchaseApprovals.decision,
          comments: purchaseApprovals.comments,
          amount: purchaseApprovals.amount,
          departmentName: departments.name,
          decidedAt: purchaseApprovals.decidedAt,
          createdAt: purchaseApprovals.createdAt,
        })
        .from(purchaseApprovals)
        .leftJoin(users, eq(purchaseApprovals.approverUserId, users.id))
        .leftJoin(departments, eq(purchaseApprovals.departmentId, departments.id))
        .where(and(eq(purchaseApprovals.entityType, 'purchase_order'), eq(purchaseApprovals.entityId, id))),
      db
        .select({
          id: goodsReceipts.id,
          grnNumber: goodsReceipts.grnNumber,
          purchaseOrderId: goodsReceipts.purchaseOrderId,
          warehouseName: warehouses.name,
          receivedDate: goodsReceipts.receivedDate,
          challanNumber: goodsReceipts.challanNumber,
          status: goodsReceipts.status,
          createdAt: goodsReceipts.createdAt,
        })
        .from(goodsReceipts)
        .innerJoin(warehouses, eq(goodsReceipts.warehouseId, warehouses.id))
        .where(eq(goodsReceipts.purchaseOrderId, id))
        .orderBy(desc(goodsReceipts.createdAt)),
      db
        .select()
        .from(supplierInvoices)
        .where(and(eq(supplierInvoices.purchaseOrderId, id), isNull(supplierInvoices.deletedAt))),
      db
        .select({
          id: purchaseReturns.id,
          returnNumber: purchaseReturns.returnNumber,
          warehouseName: warehouses.name,
          itemSku: items.sku,
          itemName: items.name,
          returnDate: purchaseReturns.returnDate,
          quantity: purchaseReturns.quantity,
          returnAmount: purchaseReturns.returnAmount,
          reason: purchaseReturns.reason,
          status: purchaseReturns.status,
          createdAt: purchaseReturns.createdAt,
        })
        .from(purchaseReturns)
        .innerJoin(warehouses, eq(purchaseReturns.warehouseId, warehouses.id))
        .innerJoin(items, eq(purchaseReturns.itemId, items.id))
        .where(eq(purchaseReturns.purchaseOrderId, id)),
      db
        .select({
          action: auditLogs.action,
          createdAt: auditLogs.createdAt,
          actorName: users.fullName,
        })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorUserId, users.id))
        .where(and(eq(auditLogs.entityType, 'purchase_order'), eq(auditLogs.entityId, id)))
        .orderBy(desc(auditLogs.createdAt))
        .limit(30),
    ]);

    return {
      ...poRow,
      sentAt: poRow.sentAt ? poRow.sentAt.toISOString() : null,
      acknowledgedAt: poRow.acknowledgedAt ? poRow.acknowledgedAt.toISOString() : null,
      createdAt: poRow.createdAt.toISOString(),
      items: lineRows,
      revisions: revRows.map((r) => ({
        ...r,
        changedByName: r.changedByName ?? 'System',
        createdAt: r.createdAt.toISOString(),
      })),
      approvals: apprRows.map((a) => ({
        ...a,
        delegatedToUserName: null,
        decidedAt: a.decidedAt ? a.decidedAt.toISOString() : null,
        createdAt: a.createdAt.toISOString(),
      })),
      grns: grnRows.map((g) => ({
        ...g,
        poNumber: poRow.poNumber,
        supplierName: poRow.supplierName,
        totalQuantity: 0,
        createdAt: g.createdAt.toISOString(),
      })),
      invoices: invRows.map((inv) => ({
        ...inv,
        supplierName: poRow.supplierName,
        poNumber: poRow.poNumber,
        createdAt: inv.createdAt.toISOString(),
      })),
      returns: retRows.map((ret) => ({
        ...ret,
        supplierName: poRow.supplierName,
        createdAt: ret.createdAt.toISOString(),
      })),
      activityTimeline: auditRows.map((a) => ({
        timestamp: a.createdAt.toISOString(),
        actor: a.actorName ?? 'System',
        action: a.action,
        details: a.action.replace('purchases.', '').replace(/_/g, ' '),
      })),
    };
  },

  async createPurchaseOrder(input: CreatePurchaseOrderInput, actorUserId: string) {
    const db = getDb();
    const settings = await getPurchaseSettings();
    return db.transaction(async (tx) => {
      const [sup] = await tx
        .select()
        .from(suppliers)
        .where(and(eq(suppliers.id, input.supplierId), isNull(suppliers.deletedAt)))
        .limit(1);
      if (!sup) throw new NotFoundError('Supplier not found');
      if (!sup.isActive) throw new ConflictError(`Supplier '${sup.name}' is inactive`);

      if (input.purchaseRequestId) {
        const [pr] = await tx
          .select()
          .from(purchaseRequests)
          .where(and(eq(purchaseRequests.id, input.purchaseRequestId), isNull(purchaseRequests.deletedAt)))
          .for('update')
          .limit(1);
        if (!pr) throw new NotFoundError('Purchase request not found');
        if (!['approved', 'partially_converted'].includes(pr.status)) {
          throw new BadRequestError(
            `Purchase request ${pr.requestNumber} must be approved before conversion (current: ${pr.status})`,
          );
        }
      }

      const totals = calculatePoTotals({
        items: input.items,
        shippingCharges: input.shippingCharges,
        otherCharges: input.otherCharges,
        isInterstateTax: input.isInterstateTax,
      });

      if (input.budgetId) {
        const [budget] = await tx
          .select()
          .from(purchaseBudgets)
          .where(eq(purchaseBudgets.id, input.budgetId))
          .for('update')
          .limit(1);
        if (!budget) throw new NotFoundError('Purchase budget not found');
        if (budget.status !== 'approved' && budget.status !== 'revised') {
          throw new BadRequestError('Budget must be approved before linking a Purchase Order');
        }
        const usage = await computeBudgetUsageInTx(tx, budget.id);
        const evalRes = evaluateBudgetUtilization({
          allocatedAmount: Number(budget.allocatedAmount),
          committedAmount: usage.committed + totals.grandTotal,
          actualAmount: usage.actual,
          warningPercent: settings.budgetWarningPercent,
          criticalPercent: settings.budgetCriticalPercent,
        });
        if (settings.enforceBudgetLimit && evalRes.alertLevel === 'exceeded_100' && !input.budgetOverrideReason?.trim()) {
          throw new BadRequestError(
            `PO exceeds remaining purchase budget (${evalRes.utilizationPercent}%). Provide budget override justification.`,
          );
        }
      }

      const poNumber = await generateNextPurchaseDocNumber(
        tx,
        73011,
        'purchase_orders',
        'po_number',
        settings.poPrefix,
      );

      const status = input.saveAsDraft ? 'draft' : 'pending_approval';
      const [po] = await tx
        .insert(purchaseOrders)
        .values({
          poNumber,
          supplierId: input.supplierId,
          purchaseRequestId: input.purchaseRequestId || null,
          rfqId: input.rfqId || null,
          quotationId: input.quotationId || null,
          warehouseId: input.warehouseId || settings.defaultWarehouseId || null,
          departmentId: input.departmentId || null,
          budgetId: input.budgetId || null,
          budgetOverrideReason: input.budgetOverrideReason || null,
          projectCode: input.projectCode || null,
          projectName: input.projectName || null,
          orderDate: input.orderDate,
          expectedDate: input.expectedDate || null,
          supplierContact: input.supplierContact || sup.contactPerson || sup.phone,
          billingAddress: input.billingAddress || null,
          deliveryAddress: input.deliveryAddress || null,
          status,
          subtotalAmount: totals.subtotalAmount.toFixed(2),
          discountAmount: totals.discountAmount.toFixed(2),
          taxAmount: totals.taxAmount.toFixed(2),
          cgstAmount: totals.cgstAmount.toFixed(2),
          sgstAmount: totals.sgstAmount.toFixed(2),
          igstAmount: totals.igstAmount.toFixed(2),
          shippingCharges: totals.shippingCharges.toFixed(2),
          otherCharges: totals.otherCharges.toFixed(2),
          roundOffAmount: totals.roundOffAmount.toFixed(2),
          totalAmount: totals.grandTotal.toFixed(2),
          paymentTerms: input.paymentTerms || sup.paymentTerms || settings.defaultPaymentTerms,
          deliveryTerms: input.deliveryTerms || settings.defaultDeliveryTerms,
          warrantyTerms: input.warrantyTerms || null,
          qualityRequirements: input.qualityRequirements || null,
          cancellationTerms: input.cancellationTerms || null,
          notes: input.notes || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      await tx.insert(purchaseOrderItems).values(
        totals.computedLines.map((l) => ({
          purchaseOrderId: po!.id,
          itemId: l.itemId,
          prItemId: l.prItemId ?? null,
          description: l.description ?? null,
          hsnCode: l.hsnCode ?? null,
          orderedQuantity: l.orderedQuantity.toFixed(2),
          receivedQuantity: '0.00',
          unitCost: l.unitCost.toFixed(2),
          discountPercent: l.discountPercent.toFixed(2),
          discountAmount: l.discountAmount.toFixed(2),
          taxableAmount: l.taxableAmount.toFixed(2),
          taxRate: l.taxRate.toFixed(2),
          gstAmount: l.gstAmount.toFixed(2),
          additionalCharges: l.additionalCharges.toFixed(2),
          lineTotal: l.lineTotal.toFixed(2),
        })),
      );

      // Update PR line conversion quantities & status
      if (input.purchaseRequestId) {
        const prLines = await tx
          .select()
          .from(purchaseRequestItems)
          .where(eq(purchaseRequestItems.purchaseRequestId, input.purchaseRequestId))
          .for('update');

        if (prLines.length > 0) {
          const prLineMap = new Map(prLines.map((l) => [l.id, l]));
          for (const poLine of totals.computedLines) {
            if (poLine.prItemId) {
              const targetPrLine = prLineMap.get(poLine.prItemId);
              if (targetPrLine) {
                const check = evaluatePrLineConversion({
                  approvedQuantity: Number(targetPrLine.approvedQuantity || targetPrLine.requestedQuantity),
                  alreadyOrderedQuantity: Number(targetPrLine.orderedQuantity),
                  incomingOrderQuantity: poLine.orderedQuantity,
                });
                if (!check.valid) throw new BadRequestError(check.message);
                const nextOrdered = Number(targetPrLine.orderedQuantity) + poLine.orderedQuantity;
                await tx
                  .update(purchaseRequestItems)
                  .set({ orderedQuantity: nextOrdered.toFixed(2) })
                  .where(eq(purchaseRequestItems.id, targetPrLine.id));
              }
            }
          }
          const refreshedPrLines = await tx
            .select()
            .from(purchaseRequestItems)
            .where(eq(purchaseRequestItems.purchaseRequestId, input.purchaseRequestId));
          const allConverted = refreshedPrLines.every(
            (l) => Number(l.orderedQuantity) >= Number(l.approvedQuantity || l.requestedQuantity) - 0.001,
          );
          await tx
            .update(purchaseRequests)
            .set({
              status: allConverted ? 'converted' : 'partially_converted',
              updatedBy: actorUserId,
              updatedAt: new Date(),
            })
            .where(eq(purchaseRequests.id, input.purchaseRequestId));
        } else {
          await tx
            .update(purchaseRequests)
            .set({ status: 'converted', updatedBy: actorUserId, updatedAt: new Date() })
            .where(eq(purchaseRequests.id, input.purchaseRequestId));
        }
      }

      if (!input.saveAsDraft && settings.autoCreateApprovalOnPoCreate) {
        await createWorkflowApprovalsInTx(tx, {
          entityType: 'purchase_order',
          entityId: po!.id,
          referenceNumber: poNumber,
          departmentId: input.departmentId ?? null,
          amount: totals.grandTotal,
        });
      }

      return po;
    });
  },

  async approvePurchaseOrder(
    id: string,
    actorUserId: string,
    scope?: PurchaseAccessScope,
    comments?: string,
  ) {
    const db = getDb();
    const settings = await getPurchaseSettings();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(purchaseOrders)
        .where(and(eq(purchaseOrders.id, id), isNull(purchaseOrders.deletedAt)))
        .for('update')
        .limit(1);
      if (!existing) throw new NotFoundError('Purchase order not found');
      if (!['draft', 'pending_approval'].includes(existing.status)) {
        throw new BadRequestError(`Purchase order ${existing.poNumber} cannot be approved from '${existing.status}'`);
      }

      if (scope) {
        const check = assertCanApproveEntity(scope, {
          creatorUserId: existing.createdBy,
          allowSelfApproval: settings.allowSelfApproval,
          requiredPermission: 'purchase.order.approve',
        });
        if (!check.allowed) throw new ForbiddenError(check.reason!);
      }

      const now = new Date();
      const [updated] = await tx
        .update(purchaseOrders)
        .set({
          status: 'approved',
          approvedBy: actorUserId,
          approvedAt: now,
          updatedBy: actorUserId,
          updatedAt: now,
        })
        .where(eq(purchaseOrders.id, id))
        .returning();

      await tx
        .update(purchaseApprovals)
        .set({
          decision: 'approved',
          approverUserId: actorUserId,
          comments: comments || null,
          decidedAt: now,
        })
        .where(
          and(
            eq(purchaseApprovals.entityType, 'purchase_order'),
            eq(purchaseApprovals.entityId, id),
            eq(purchaseApprovals.decision, 'pending'),
          ),
        );

      return updated;
    });
  },

  async sendPurchaseOrderToSupplier(id: string, actorUserId: string) {
    const db = getDb();
    const detail = await this.getPurchaseOrderDetail(id);
    if (!['approved', 'sent_to_supplier'].includes(detail.status)) {
      throw new BadRequestError('Only approved Purchase Orders can be sent to suppliers');
    }

    let emailSent = false;
    let emailWarning: string | null = null;
    const settings = await getPurchaseSettings();

    if (detail.supplierEmail && settings.sendEmailOnPoApproval) {
      if (!isSmtpConfigured()) {
        emailWarning = 'SMTP is not configured on this server; PO marked as Sent without email transmission.';
      } else {
        try {
          const subject = settings.poEmailTemplateSubject.replace('{{poNumber}}', detail.poNumber);
          await sendMailMessage({
            to: detail.supplierEmail,
            subject,
            text: `Purchase Order ${detail.poNumber} for INR ${detail.totalAmount} has been issued by Revotek Elevators. Expected delivery: ${detail.expectedDate || 'TBD'}.`,
            html: `<p>Dear ${detail.supplierName},</p><p>Please find issued Purchase Order <strong>${detail.poNumber}</strong> totaling <strong>INR ${detail.totalAmount}</strong>.</p><p>Expected delivery: ${detail.expectedDate || 'TBD'}</p>`,
          });
          emailSent = true;
        } catch (err) {
          emailWarning = (err as Error).message;
        }
      }
    } else if (!detail.supplierEmail) {
      emailWarning = 'Supplier does not have an email address on record.';
    }

    const [updated] = await db
      .update(purchaseOrders)
      .set({
        status: 'sent_to_supplier',
        sentAt: new Date(),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(purchaseOrders.id, id))
      .returning();

    return { po: updated, emailSent, emailWarning };
  },

  async acknowledgePurchaseOrder(id: string, actorUserId: string) {
    const db = getDb();
    const [po] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)).limit(1);
    if (!po || po.deletedAt) throw new NotFoundError('Purchase order not found');
    if (!['approved', 'sent_to_supplier'].includes(po.status)) {
      throw new BadRequestError(`Cannot mark PO acknowledged from '${po.status}'`);
    }
    const [updated] = await db
      .update(purchaseOrders)
      .set({
        status: 'acknowledged',
        acknowledgedAt: new Date(),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(purchaseOrders.id, id))
      .returning();
    return updated;
  },

  async amendPurchaseOrder(id: string, input: AmendPurchaseOrderInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [po] = await tx
        .select()
        .from(purchaseOrders)
        .where(and(eq(purchaseOrders.id, id), isNull(purchaseOrders.deletedAt)))
        .for('update')
        .limit(1);
      if (!po) throw new NotFoundError('Purchase order not found');
      if (['received', 'closed', 'cancelled'].includes(po.status)) {
        throw new BadRequestError(`Cannot amend a ${po.status} Purchase Order`);
      }

      const prevTotal = po.totalAmount;
      let nextTotal = Number(po.totalAmount);
      const nextRev = (po.currentRevision ?? 1) + 1;

      if (input.items && input.items.length > 0) {
        const totals = calculatePoTotals({
          items: input.items,
          shippingCharges: input.shippingCharges ?? Number(po.shippingCharges),
          otherCharges: input.otherCharges ?? Number(po.otherCharges),
        });
        nextTotal = totals.grandTotal;
        await tx.delete(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, id));
        await tx.insert(purchaseOrderItems).values(
          totals.computedLines.map((l) => ({
            purchaseOrderId: id,
            itemId: l.itemId,
            prItemId: l.prItemId ?? null,
            description: l.description ?? null,
            hsnCode: l.hsnCode ?? null,
            orderedQuantity: l.orderedQuantity.toFixed(2),
            receivedQuantity: '0.00',
            unitCost: l.unitCost.toFixed(2),
            discountPercent: l.discountPercent.toFixed(2),
            discountAmount: l.discountAmount.toFixed(2),
            taxableAmount: l.taxableAmount.toFixed(2),
            taxRate: l.taxRate.toFixed(2),
            gstAmount: l.gstAmount.toFixed(2),
            additionalCharges: l.additionalCharges.toFixed(2),
            lineTotal: l.lineTotal.toFixed(2),
          })),
        );

        await tx
          .update(purchaseOrders)
          .set({
            subtotalAmount: totals.subtotalAmount.toFixed(2),
            discountAmount: totals.discountAmount.toFixed(2),
            taxAmount: totals.taxAmount.toFixed(2),
            shippingCharges: totals.shippingCharges.toFixed(2),
            otherCharges: totals.otherCharges.toFixed(2),
            totalAmount: totals.grandTotal.toFixed(2),
          })
          .where(eq(purchaseOrders.id, id));
      }

      await tx.insert(purchaseOrderRevisions).values({
        purchaseOrderId: id,
        revisionNumber: nextRev,
        amendmentReason: input.amendmentReason,
        previousTotal: prevTotal,
        newTotal: nextTotal.toFixed(2),
        changedBy: actorUserId,
      });

      const [updated] = await tx
        .update(purchaseOrders)
        .set({
          expectedDate: input.expectedDate !== undefined ? input.expectedDate || null : po.expectedDate,
          notes: input.notes !== undefined ? input.notes : po.notes,
          currentRevision: nextRev,
          status: 'pending_approval',
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, id))
        .returning();

      return updated;
    });
  },

  async cancelPurchaseOrder(id: string, reason: string, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [po] = await tx
        .select()
        .from(purchaseOrders)
        .where(and(eq(purchaseOrders.id, id), isNull(purchaseOrders.deletedAt)))
        .for('update')
        .limit(1);
      if (!po) throw new NotFoundError('Purchase order not found');
      if (['partially_received', 'received', 'closed', 'cancelled'].includes(po.status)) {
        throw new BadRequestError(`Cannot cancel PO in status '${po.status}'`);
      }

      const grnCheck = await tx
        .select({ id: goodsReceipts.id })
        .from(goodsReceipts)
        .where(eq(goodsReceipts.purchaseOrderId, id))
        .limit(1);
      if (grnCheck.length > 0) {
        throw new ConflictError('Cannot cancel Purchase Order that already has Goods Receipts linked.');
      }

      const [updated] = await tx
        .update(purchaseOrders)
        .set({
          status: 'cancelled',
          cancellationReason: reason,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, id))
        .returning();
      return updated;
    });
  },

  // ---------------- GRN RECEIPTS (Unified Read & Compatible Legacy Entry) ----------------
  async listGoodsReceipts(): Promise<GoodsReceiptItemRecord[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: goodsReceipts.id,
        grnNumber: goodsReceipts.grnNumber,
        purchaseOrderId: goodsReceipts.purchaseOrderId,
        poNumber: purchaseOrders.poNumber,
        supplierName: suppliers.name,
        warehouseName: warehouses.name,
        receivedDate: goodsReceipts.receivedDate,
        challanNumber: goodsReceipts.challanNumber,
        status: goodsReceipts.status,
        createdAt: goodsReceipts.createdAt,
      })
      .from(goodsReceipts)
      .innerJoin(purchaseOrders, eq(goodsReceipts.purchaseOrderId, purchaseOrders.id))
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .innerJoin(warehouses, eq(goodsReceipts.warehouseId, warehouses.id))
      .orderBy(desc(goodsReceipts.createdAt));

    const grnIds = rows.map((r) => r.id);
    const grnLines =
      grnIds.length > 0
        ? await db
            .select()
            .from(goodsReceiptItems)
            .where(inArray(goodsReceiptItems.goodsReceiptId, grnIds))
        : [];
    const qtyMap = new Map<string, { total: number; accepted: number; rejected: number; damaged: number }>();
    for (const l of grnLines) {
      const cur = qtyMap.get(l.goodsReceiptId) ?? { total: 0, accepted: 0, rejected: 0, damaged: 0 };
      cur.total += Number(l.receivedQuantity);
      cur.accepted += Number(l.acceptedQuantity);
      cur.rejected += Number(l.rejectedQuantity);
      cur.damaged += Number(l.damagedQuantity);
      qtyMap.set(l.goodsReceiptId, cur);
    }

    return rows.map((r) => {
      const stats = qtyMap.get(r.id) ?? { total: 0, accepted: 0, rejected: 0, damaged: 0 };
      return {
        ...r,
        totalQuantity: round2(stats.total),
        acceptedQuantity: round2(stats.accepted),
        rejectedQuantity: round2(stats.rejected),
        damagedQuantity: round2(stats.damaged),
        createdAt: r.createdAt.toISOString(),
      };
    });
  },

  async createGoodsReceipt(input: CreateGoodsReceiptInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [po] = await tx
        .select()
        .from(purchaseOrders)
        .where(and(eq(purchaseOrders.id, input.purchaseOrderId), isNull(purchaseOrders.deletedAt)))
        .limit(1);
      if (!po) throw new NotFoundError('Purchase order not found');
      if (!['approved', 'sent_to_supplier', 'acknowledged', 'in_progress', 'partially_received'].includes(po.status)) {
        throw new BadRequestError('Purchase order must be approved before receiving goods');
      }

      const poLines = await tx
        .select()
        .from(purchaseOrderItems)
        .where(eq(purchaseOrderItems.purchaseOrderId, po.id))
        .for('update');
      const lineById = new Map(poLines.map((l) => [l.id, l]));

      const grnNumber = await generateNextPurchaseDocNumber(tx, 73012, 'goods_receipts', 'grn_number', 'GRN');

      const [grn] = await tx
        .insert(goodsReceipts)
        .values({
          grnNumber,
          purchaseOrderId: po.id,
          supplierId: po.supplierId,
          warehouseId: input.warehouseId,
          receivedDate: input.receivedDate,
          challanNumber: input.challanNumber || null,
          status: 'completed',
          notes: input.notes || null,
          receivedBy: actorUserId,
          verifiedByUserId: actorUserId,
          verifiedAt: new Date(),
        })
        .returning();

      for (const reqItem of input.items) {
        const line = lineById.get(reqItem.purchaseOrderItemId);
        if (!line) throw new NotFoundError('PO line item not found');
        const remaining = Number(line.orderedQuantity) - Number(line.receivedQuantity);
        if (reqItem.receivedQuantity > remaining + 0.001) {
          throw new BadRequestError(
            `Received quantity (${reqItem.receivedQuantity}) exceeds remaining PO quantity (${remaining})`,
          );
        }

        const updatedReceived = Number(line.receivedQuantity) + reqItem.receivedQuantity;
        await tx
          .update(purchaseOrderItems)
          .set({ receivedQuantity: updatedReceived.toFixed(2) })
          .where(eq(purchaseOrderItems.id, line.id));

        await tx.insert(goodsReceiptItems).values({
          goodsReceiptId: grn!.id,
          purchaseOrderItemId: line.id,
          itemId: line.itemId,
          orderedQuantity: line.orderedQuantity,
          receivedQuantity: reqItem.receivedQuantity.toFixed(2),
          acceptedQuantity: reqItem.receivedQuantity.toFixed(2),
          rejectedQuantity: '0.00',
          damagedQuantity: '0.00',
          pendingQuantity: Math.max(0, Number(line.orderedQuantity) - updatedReceived).toFixed(2),
          unitCost: line.unitCost,
        });

        await applyStockMovementInTx(
          tx,
          {
            movementType: 'stock_in',
            itemId: line.itemId,
            warehouseId: input.warehouseId,
            quantity: reqItem.receivedQuantity,
            unitCost: Number(line.unitCost),
            referenceNo: grnNumber,
            reason: `Goods Receipt ${grnNumber} against ${po.poNumber}`,
          },
          actorUserId,
        );
      }

      const refreshedLines = await tx
        .select()
        .from(purchaseOrderItems)
        .where(eq(purchaseOrderItems.purchaseOrderId, po.id));
      const allReceived = refreshedLines.every(
        (l) => Number(l.receivedQuantity) >= Number(l.orderedQuantity) - 0.001,
      );

      await tx
        .update(purchaseOrders)
        .set({
          status: allReceived ? 'received' : 'partially_received',
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrders.id, po.id));

      return grn;
    });
  },

  // ---------------- SUPPLIER INVOICES (3-Way Matching & Finance Sync) ----------------
  async listSupplierInvoices(): Promise<SupplierInvoiceItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: supplierInvoices.id,
        invoiceNumber: supplierInvoices.invoiceNumber,
        supplierId: supplierInvoices.supplierId,
        supplierName: suppliers.name,
        poNumber: purchaseOrders.poNumber,
        grnNumber: goodsReceipts.grnNumber,
        supplierBillNo: supplierInvoices.supplierBillNo,
        invoiceDate: supplierInvoices.invoiceDate,
        dueDate: supplierInvoices.dueDate,
        subtotalAmount: supplierInvoices.subtotalAmount,
        discountAmount: supplierInvoices.discountAmount,
        taxAmount: supplierInvoices.taxAmount,
        totalAmount: supplierInvoices.totalAmount,
        paidAmount: supplierInvoices.paidAmount,
        status: supplierInvoices.status,
        verificationStatus: supplierInvoices.verificationStatus,
        discrepancyNotes: supplierInvoices.discrepancyNotes,
        createdAt: supplierInvoices.createdAt,
      })
      .from(supplierInvoices)
      .innerJoin(suppliers, eq(supplierInvoices.supplierId, suppliers.id))
      .leftJoin(purchaseOrders, eq(supplierInvoices.purchaseOrderId, purchaseOrders.id))
      .leftJoin(goodsReceipts, eq(supplierInvoices.grnId, goodsReceipts.id))
      .where(isNull(supplierInvoices.deletedAt))
      .orderBy(desc(supplierInvoices.createdAt));

    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },

  async createSupplierInvoice(input: CreateSupplierInvoiceInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [dupBill] = await tx
        .select({ id: supplierInvoices.id })
        .from(supplierInvoices)
        .where(
          and(
            eq(supplierInvoices.supplierId, input.supplierId),
            eq(supplierInvoices.supplierBillNo, input.supplierBillNo),
            isNull(supplierInvoices.deletedAt),
          ),
        )
        .limit(1);
      if (dupBill) {
        throw new ConflictError(`Supplier bill number '${input.supplierBillNo}' is already recorded for this supplier`);
      }

      const invoiceNumber = await generateNextPurchaseDocNumber(
        tx,
        73013,
        'supplier_invoices',
        'invoice_number',
        'PINV',
      );
      const totalAmount = round2(
        input.subtotalAmount - (input.discountAmount ?? 0) + input.taxAmount + (input.otherCharges ?? 0),
      );

      let poSubtotal: number | null = null;
      let poTax: number | null = null;
      let poTotal: number | null = null;
      if (input.purchaseOrderId) {
        const [po] = await tx
          .select()
          .from(purchaseOrders)
          .where(eq(purchaseOrders.id, input.purchaseOrderId))
          .limit(1);
        if (po) {
          poSubtotal = Number(po.subtotalAmount);
          poTax = Number(po.taxAmount);
          poTotal = Number(po.totalAmount);
        }
      }

      let hasVerifiedGrn = false;
      let grnAcceptedValue: number | null = null;
      if (input.grnId || input.purchaseOrderId) {
        const grnConds = input.grnId
          ? eq(goodsReceipts.id, input.grnId)
          : eq(goodsReceipts.purchaseOrderId, input.purchaseOrderId!);
        const grnLines = await tx
          .select({
            status: goodsReceipts.status,
            acceptedQty: goodsReceiptItems.acceptedQuantity,
            unitCost: goodsReceiptItems.unitCost,
          })
          .from(goodsReceipts)
          .innerJoin(goodsReceiptItems, eq(goodsReceiptItems.goodsReceiptId, goodsReceipts.id))
          .where(grnConds);

        const validLines = grnLines.filter((g) => g.status === 'completed' || g.status === 'fully_received' || g.status === 'partially_received');
        if (validLines.length > 0) {
          hasVerifiedGrn = true;
          grnAcceptedValue = round2(
            validLines.reduce((acc, g) => acc + Number(g.acceptedQty) * Number(g.unitCost), 0),
          );
        }
      }

      const matchResult = evaluateThreeWayMatch({
        poTotalAmount: poTotal,
        poSubtotalAmount: poSubtotal,
        poTaxAmount: poTax,
        grnAcceptedValue,
        hasVerifiedGrn,
        invoiceSubtotal: input.subtotalAmount - (input.discountAmount ?? 0),
        invoiceTax: input.taxAmount,
        invoiceTotal: totalAmount,
      });

      const [created] = await tx
        .insert(supplierInvoices)
        .values({
          invoiceNumber,
          supplierId: input.supplierId,
          purchaseOrderId: input.purchaseOrderId || null,
          grnId: input.grnId || null,
          supplierBillNo: input.supplierBillNo,
          invoiceDate: input.invoiceDate,
          dueDate: input.dueDate,
          subtotalAmount: input.subtotalAmount.toFixed(2),
          discountAmount: (input.discountAmount ?? 0).toFixed(2),
          taxAmount: input.taxAmount.toFixed(2),
          otherCharges: (input.otherCharges ?? 0).toFixed(2),
          totalAmount: totalAmount.toFixed(2),
          paidAmount: '0.00',
          status: 'pending',
          verificationStatus: input.purchaseOrderId ? matchResult.status : 'pending_verification',
          discrepancyNotes: matchResult.discrepancyNotes,
          attachmentMediaId: input.attachmentMediaId || null,
          notes: input.notes || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async verifySupplierInvoice(id: string, input: VerifySupplierInvoiceInput, actorUserId: string) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(supplierInvoices)
      .where(and(eq(supplierInvoices.id, id), isNull(supplierInvoices.deletedAt)))
      .limit(1);
    if (!existing) throw new NotFoundError('Supplier invoice not found');

    const [updated] = await db
      .update(supplierInvoices)
      .set({
        verificationStatus: input.verificationStatus,
        discrepancyNotes: input.discrepancyNotes || existing.discrepancyNotes,
        verifiedBy: actorUserId,
        verifiedAt: new Date(),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(supplierInvoices.id, id))
      .returning();
    return updated;
  },

  // ---------------- PURCHASE RETURNS ----------------
  async listPurchaseReturns(): Promise<PurchaseReturnItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: purchaseReturns.id,
        returnNumber: purchaseReturns.returnNumber,
        supplierId: purchaseReturns.supplierId,
        supplierName: suppliers.name,
        warehouseName: warehouses.name,
        poNumber: purchaseOrders.poNumber,
        grnNumber: goodsReceipts.grnNumber,
        supplierInvoiceNumber: supplierInvoices.invoiceNumber,
        itemSku: items.sku,
        itemName: items.name,
        returnDate: purchaseReturns.returnDate,
        quantity: purchaseReturns.quantity,
        returnAmount: purchaseReturns.returnAmount,
        reasonCode: purchaseReturns.reasonCode,
        returnCondition: purchaseReturns.returnCondition,
        challanNumber: purchaseReturns.challanNumber,
        creditNoteReference: purchaseReturns.creditNoteReference,
        reason: purchaseReturns.reason,
        status: purchaseReturns.status,
        createdAt: purchaseReturns.createdAt,
      })
      .from(purchaseReturns)
      .innerJoin(suppliers, eq(purchaseReturns.supplierId, suppliers.id))
      .innerJoin(warehouses, eq(purchaseReturns.warehouseId, warehouses.id))
      .innerJoin(items, eq(purchaseReturns.itemId, items.id))
      .leftJoin(purchaseOrders, eq(purchaseReturns.purchaseOrderId, purchaseOrders.id))
      .leftJoin(goodsReceipts, eq(purchaseReturns.grnId, goodsReceipts.id))
      .leftJoin(supplierInvoices, eq(purchaseReturns.supplierInvoiceId, supplierInvoices.id))
      .orderBy(desc(purchaseReturns.createdAt));

    return rows.map((r) => ({
      ...r,
      reasonCode: r.reasonCode as PurchaseReturnItem['reasonCode'],
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async createPurchaseReturn(input: CreatePurchaseReturnInput, actorUserId: string) {
    const db = getDb();
    const settings = await getPurchaseSettings();
    return db.transaction(async (tx) => {
      const returnNumber = await generateNextPurchaseDocNumber(
        tx,
        73014,
        'purchase_returns',
        'return_number',
        settings.returnPrefix,
      );
      const returnAmount = round2(input.quantity * input.unitCost);

      // Direct creation (legacy / store dispatch) posts stock_out via Inventory engine; if submitForApproval=true, defer stock deduction until approved/dispatched!
      let stockMovementId: string | null = null;
      if (!input.submitForApproval) {
        const mov = await applyStockMovementInTx(
          tx,
          {
            movementType: 'stock_out',
            subType: 'purchase_return',
            itemId: input.itemId,
            warehouseId: input.warehouseId,
            quantity: input.quantity,
            unitCost: input.unitCost,
            entityType: 'purchase_return',
            referenceNo: returnNumber,
            idempotencyKey: `pret:${returnNumber}`,
            reason: `Purchase Return ${returnNumber}: ${input.reason}`,
          },
          actorUserId,
        );
        stockMovementId = mov?.id ?? null;
      }

      const [created] = await tx
        .insert(purchaseReturns)
        .values({
          returnNumber,
          supplierId: input.supplierId,
          warehouseId: input.warehouseId,
          purchaseOrderId: input.purchaseOrderId || null,
          grnId: input.grnId || null,
          supplierInvoiceId: input.supplierInvoiceId || null,
          returnDate: input.returnDate,
          itemId: input.itemId,
          quantity: input.quantity.toFixed(2),
          unitCost: input.unitCost.toFixed(2),
          returnAmount: returnAmount.toFixed(2),
          reasonCode: input.reasonCode ?? 'damaged_material',
          returnCondition: input.returnCondition || null,
          challanNumber: input.challanNumber || null,
          creditNoteReference: input.creditNoteReference || null,
          supportingMediaId: input.supportingMediaId || null,
          stockMovementId,
          reason: input.reason,
          status: input.submitForApproval ? 'pending_approval' : 'recorded',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      if (input.submitForApproval) {
        await createWorkflowApprovalsInTx(tx, {
          entityType: 'purchase_return',
          entityId: created!.id,
          referenceNumber: returnNumber,
          amount: returnAmount,
        });
      }

      return created;
    });
  },

  async transitionPurchaseReturn(
    id: string,
    input: TransitionPurchaseReturnInput,
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [ret] = await tx
        .select()
        .from(purchaseReturns)
        .where(eq(purchaseReturns.id, id))
        .for('update')
        .limit(1);
      if (!ret) throw new NotFoundError('Purchase return not found');

      let stockMovementId = ret.stockMovementId;
      if (
        !stockMovementId &&
        ['approved', 'dispatched', 'supplier_received', 'completed'].includes(input.nextStatus)
      ) {
        const mov = await applyStockMovementInTx(
          tx,
          {
            movementType: 'stock_out',
            subType: 'purchase_return',
            itemId: ret.itemId,
            warehouseId: ret.warehouseId,
            quantity: Number(ret.quantity),
            unitCost: Number(ret.unitCost),
            entityType: 'purchase_return',
            entityId: ret.id,
            referenceNo: ret.returnNumber,
            idempotencyKey: `pret:${ret.returnNumber}`,
            reason: `Purchase Return ${ret.returnNumber}: ${ret.reason}`,
          },
          actorUserId,
        );
        stockMovementId = mov?.id ?? null;
      }

      const [updated] = await tx
        .update(purchaseReturns)
        .set({
          status: input.nextStatus,
          challanNumber: input.challanNumber || ret.challanNumber,
          creditNoteReference: input.creditNoteReference || ret.creditNoteReference,
          stockMovementId,
          approvedBy: input.nextStatus === 'approved' ? actorUserId : ret.approvedBy,
          approvedAt: input.nextStatus === 'approved' ? new Date() : ret.approvedAt,
          approvalRemarks: input.remarks || ret.approvalRemarks,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(purchaseReturns.id, id))
        .returning();

      return updated;
    });
  },
};
