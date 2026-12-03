import { and, desc, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import type {
  CreateGoodsReceiptInput,
  CreatePurchaseOrderInput,
  CreatePurchaseRequestInput,
  CreatePurchaseReturnInput,
  CreateSupplierInput,
  CreateSupplierInvoiceInput,
  GoodsReceiptItemRecord,
  ListPurchaseOrdersQuery,
  PurchaseOrderItem,
  PurchaseOrderLineView,
  PurchaseRequestItem,
  PurchaseReturnItem,
  SupplierInvoiceItem,
  SupplierItem,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  departments,
  goodsReceiptItems,
  goodsReceipts,
  items,
  purchaseOrderItems,
  purchaseOrders,
  purchaseRequests,
  purchaseReturns,
  supplierInvoices,
  suppliers,
  warehouses,
} from '../../db/schema/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { applyStockMovementInTx } from '../inventory/inventory.repository.js';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export const purchasesRepository = {
  async listSuppliers(): Promise<SupplierItem[]> {
    const db = getDb();
    return db
      .select({
        id: suppliers.id,
        supplierCode: suppliers.supplierCode,
        name: suppliers.name,
        contactPerson: suppliers.contactPerson,
        email: suppliers.email,
        phone: suppliers.phone,
        gstin: suppliers.gstin,
        address: suppliers.address,
        isActive: suppliers.isActive,
      })
      .from(suppliers)
      .where(isNull(suppliers.deletedAt))
      .orderBy(desc(suppliers.createdAt));
  },

  async createSupplier(input: CreateSupplierInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [c] = await tx.select({ count: sql<number>`count(*)::int` }).from(suppliers);
      const supplierCode = `SUP-${String((c?.count ?? 0) + 1).padStart(4, '0')}`;
      const [created] = await tx
        .insert(suppliers)
        .values({
          supplierCode,
          name: input.name,
          contactPerson: input.contactPerson || null,
          email: input.email || null,
          phone: input.phone,
          gstin: input.gstin || null,
          address: input.address || null,
          isActive: input.isActive,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async listPurchaseRequests(): Promise<PurchaseRequestItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: purchaseRequests.id,
        requestNumber: purchaseRequests.requestNumber,
        requestedDate: purchaseRequests.requestedDate,
        requiredByDate: purchaseRequests.requiredByDate,
        departmentName: departments.name,
        status: purchaseRequests.status,
        notes: purchaseRequests.notes,
        createdAt: purchaseRequests.createdAt,
      })
      .from(purchaseRequests)
      .leftJoin(departments, eq(purchaseRequests.departmentId, departments.id))
      .where(isNull(purchaseRequests.deletedAt))
      .orderBy(desc(purchaseRequests.createdAt));

    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },

  async createPurchaseRequest(input: CreatePurchaseRequestInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [c] = await tx.select({ count: sql<number>`count(*)::int` }).from(purchaseRequests);
      const requestNumber = `PR-${String((c?.count ?? 0) + 1).padStart(4, '0')}`;
      const [created] = await tx
        .insert(purchaseRequests)
        .values({
          requestNumber,
          requestedDate: input.requestedDate,
          requiredByDate: input.requiredByDate,
          departmentId: input.departmentId ?? null,
          status: 'pending_approval',
          notes: input.notes,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async approvePurchaseRequest(id: string, status: 'approved' | 'rejected', actorUserId: string) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(purchaseRequests)
      .where(and(eq(purchaseRequests.id, id), isNull(purchaseRequests.deletedAt)))
      .limit(1);
    if (!existing) throw new NotFoundError('Purchase request not found');
    if (existing.status === 'converted') {
      throw new ConflictError('Converted purchase request cannot be changed');
    }

    const [updated] = await db
      .update(purchaseRequests)
      .set({
        status,
        approvedBy: actorUserId,
        approvedAt: new Date(),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(purchaseRequests.id, id))
      .returning();
    return updated;
  },

  async listPurchaseOrders(
    query: ListPurchaseOrdersQuery,
  ): Promise<{ items: PurchaseOrderItem[]; totalItems: number }> {
    const db = getDb();
    const conds = [isNull(purchaseOrders.deletedAt)];
    if (query.status) conds.push(eq(purchaseOrders.status, query.status));
    if (query.supplierId) conds.push(eq(purchaseOrders.supplierId, query.supplierId));
    if (query.orderFrom) conds.push(gte(purchaseOrders.orderDate, query.orderFrom));
    if (query.orderTo) conds.push(lte(purchaseOrders.orderDate, query.orderTo));
    if (query.search) {
      const pat = `%${query.search.toLowerCase()}%`;
      conds.push(
        sql`(lower(${purchaseOrders.poNumber}) LIKE ${pat} OR lower(${suppliers.name}) LIKE ${pat})`,
      );
    }

    const rows = await db
      .select({
        id: purchaseOrders.id,
        poNumber: purchaseOrders.poNumber,
        supplierId: purchaseOrders.supplierId,
        supplierName: suppliers.name,
        orderDate: purchaseOrders.orderDate,
        expectedDate: purchaseOrders.expectedDate,
        status: purchaseOrders.status,
        subtotalAmount: purchaseOrders.subtotalAmount,
        taxAmount: purchaseOrders.taxAmount,
        totalAmount: purchaseOrders.totalAmount,
        notes: purchaseOrders.notes,
        createdAt: purchaseOrders.createdAt,
      })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .where(and(...conds))
      .orderBy(desc(purchaseOrders.createdAt));

    const totalItems = rows.length;
    const start = (query.page - 1) * query.pageSize;
    const paged = rows.slice(start, start + query.pageSize);
    const poIds = paged.map((p) => p.id);

    const lineMap = new Map<string, PurchaseOrderLineView[]>();
    if (poIds.length > 0) {
      const lineRows = await db
        .select({
          id: purchaseOrderItems.id,
          purchaseOrderId: purchaseOrderItems.purchaseOrderId,
          itemId: purchaseOrderItems.itemId,
          itemSku: items.sku,
          itemName: items.name,
          orderedQuantity: purchaseOrderItems.orderedQuantity,
          receivedQuantity: purchaseOrderItems.receivedQuantity,
          unitCost: purchaseOrderItems.unitCost,
          taxRate: purchaseOrderItems.taxRate,
          lineTotal: purchaseOrderItems.lineTotal,
        })
        .from(purchaseOrderItems)
        .innerJoin(items, eq(purchaseOrderItems.itemId, items.id))
        .where(inArray(purchaseOrderItems.purchaseOrderId, poIds));

      for (const l of lineRows) {
        const arr = lineMap.get(l.purchaseOrderId) ?? [];
        arr.push({
          id: l.id,
          itemId: l.itemId,
          itemSku: l.itemSku,
          itemName: l.itemName,
          orderedQuantity: l.orderedQuantity,
          receivedQuantity: l.receivedQuantity,
          unitCost: l.unitCost,
          taxRate: l.taxRate,
          lineTotal: l.lineTotal,
        });
        lineMap.set(l.purchaseOrderId, arr);
      }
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

  async createPurchaseOrder(input: CreatePurchaseOrderInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      if (input.purchaseRequestId) {
        const [pr] = await tx
          .select()
          .from(purchaseRequests)
          .where(and(eq(purchaseRequests.id, input.purchaseRequestId), isNull(purchaseRequests.deletedAt)))
          .limit(1);
        if (!pr) throw new NotFoundError('Purchase request not found');
        if (pr.status !== 'approved') {
          throw new BadRequestError(
            `Purchase request ${pr.requestNumber} must be approved before conversion (current: ${pr.status})`,
          );
        }
      }

      await tx.execute(sql`SELECT pg_advisory_xact_lock(73011)`);
      const [c] = await tx.select({ count: sql<number>`count(*)::int` }).from(purchaseOrders);
      const poNumber = `PO-${String((c?.count ?? 0) + 1).padStart(4, '0')}`;

      let subtotal = 0;
      let taxTotal = 0;
      const computedLines = input.items.map((line) => {
        const lineBase = round2(line.orderedQuantity * line.unitCost);
        const lineTax = round2((lineBase * line.taxRate) / 100);
        const lineTotal = round2(lineBase + lineTax);
        subtotal += lineBase;
        taxTotal += lineTax;
        return {
          ...line,
          lineTotal: lineTotal.toFixed(2),
        };
      });

      const grandTotal = round2(subtotal + taxTotal);

      const [po] = await tx
        .insert(purchaseOrders)
        .values({
          poNumber,
          supplierId: input.supplierId,
          purchaseRequestId: input.purchaseRequestId ?? null,
          orderDate: input.orderDate,
          expectedDate: input.expectedDate ?? null,
          status: 'pending_approval',
          subtotalAmount: round2(subtotal).toFixed(2),
          taxAmount: round2(taxTotal).toFixed(2),
          totalAmount: grandTotal.toFixed(2),
          notes: input.notes || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      await tx.insert(purchaseOrderItems).values(
        computedLines.map((l) => ({
          purchaseOrderId: po!.id,
          itemId: l.itemId,
          orderedQuantity: l.orderedQuantity.toFixed(2),
          receivedQuantity: '0.00',
          unitCost: l.unitCost.toFixed(2),
          taxRate: l.taxRate.toFixed(2),
          lineTotal: l.lineTotal,
        })),
      );

      if (input.purchaseRequestId) {
        await tx
          .update(purchaseRequests)
          .set({ status: 'converted', updatedBy: actorUserId, updatedAt: new Date() })
          .where(eq(purchaseRequests.id, input.purchaseRequestId));
      }

      return po;
    });
  },

  async approvePurchaseOrder(id: string, actorUserId: string) {
    const db = getDb();
    const [po] = await db
      .select()
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.id, id), isNull(purchaseOrders.deletedAt)))
      .limit(1);
    if (!po) throw new NotFoundError('Purchase order not found');
    if (po.status !== 'draft' && po.status !== 'pending_approval') {
      throw new ConflictError(`Purchase order in status '${po.status}' cannot be approved`);
    }

    const [updated] = await db
      .update(purchaseOrders)
      .set({
        status: 'approved',
        approvedBy: actorUserId,
        approvedAt: new Date(),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(purchaseOrders.id, id))
      .returning();
    return updated;
  },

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
        createdAt: goodsReceipts.createdAt,
      })
      .from(goodsReceipts)
      .innerJoin(purchaseOrders, eq(goodsReceipts.purchaseOrderId, purchaseOrders.id))
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .innerJoin(warehouses, eq(goodsReceipts.warehouseId, warehouses.id))
      .orderBy(desc(goodsReceipts.createdAt));

    const sums = await db
      .select({
        grnId: goodsReceiptItems.goodsReceiptId,
        totalQty: sql<string>`COALESCE(SUM(${goodsReceiptItems.receivedQuantity}), 0)::text`,
      })
      .from(goodsReceiptItems)
      .groupBy(goodsReceiptItems.goodsReceiptId);
    const sumMap = new Map(sums.map((s) => [s.grnId, Number(s.totalQty)]));

    return rows.map((r) => ({
      ...r,
      totalQuantity: sumMap.get(r.id) ?? 0,
      createdAt: r.createdAt.toISOString(),
    }));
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
      if (po.status !== 'approved' && po.status !== 'partially_received') {
        throw new BadRequestError('Purchase order must be approved before receiving goods');
      }

      const poLines = await tx
        .select()
        .from(purchaseOrderItems)
        .where(eq(purchaseOrderItems.purchaseOrderId, po.id))
        .for('update');
      const lineById = new Map(poLines.map((l) => [l.id, l]));

      await tx.execute(sql`SELECT pg_advisory_xact_lock(73012)`);
      const [c] = await tx.select({ count: sql<number>`count(*)::int` }).from(goodsReceipts);
      const grnNumber = `GRN-${String((c?.count ?? 0) + 1).padStart(4, '0')}`;

      const [grn] = await tx
        .insert(goodsReceipts)
        .values({
          grnNumber,
          purchaseOrderId: po.id,
          warehouseId: input.warehouseId,
          receivedDate: input.receivedDate,
          challanNumber: input.challanNumber || null,
          notes: input.notes || null,
          receivedBy: actorUserId,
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
          receivedQuantity: reqItem.receivedQuantity.toFixed(2),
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

  async listSupplierInvoices(): Promise<SupplierInvoiceItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: supplierInvoices.id,
        invoiceNumber: supplierInvoices.invoiceNumber,
        supplierId: supplierInvoices.supplierId,
        supplierName: suppliers.name,
        poNumber: purchaseOrders.poNumber,
        supplierBillNo: supplierInvoices.supplierBillNo,
        invoiceDate: supplierInvoices.invoiceDate,
        dueDate: supplierInvoices.dueDate,
        subtotalAmount: supplierInvoices.subtotalAmount,
        taxAmount: supplierInvoices.taxAmount,
        totalAmount: supplierInvoices.totalAmount,
        paidAmount: supplierInvoices.paidAmount,
        status: supplierInvoices.status,
        createdAt: supplierInvoices.createdAt,
      })
      .from(supplierInvoices)
      .innerJoin(suppliers, eq(supplierInvoices.supplierId, suppliers.id))
      .leftJoin(purchaseOrders, eq(supplierInvoices.purchaseOrderId, purchaseOrders.id))
      .where(isNull(supplierInvoices.deletedAt))
      .orderBy(desc(supplierInvoices.createdAt));

    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },

  async createSupplierInvoice(input: CreateSupplierInvoiceInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [c] = await tx.select({ count: sql<number>`count(*)::int` }).from(supplierInvoices);
      const invoiceNumber = `PINV-${String((c?.count ?? 0) + 1).padStart(4, '0')}`;
      const totalAmount = round2(input.subtotalAmount + input.taxAmount);

      const [created] = await tx
        .insert(supplierInvoices)
        .values({
          invoiceNumber,
          supplierId: input.supplierId,
          purchaseOrderId: input.purchaseOrderId ?? null,
          supplierBillNo: input.supplierBillNo,
          invoiceDate: input.invoiceDate,
          dueDate: input.dueDate,
          subtotalAmount: input.subtotalAmount.toFixed(2),
          taxAmount: input.taxAmount.toFixed(2),
          totalAmount: totalAmount.toFixed(2),
          paidAmount: '0.00',
          status: 'pending',
          notes: input.notes || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async listPurchaseReturns(): Promise<PurchaseReturnItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: purchaseReturns.id,
        returnNumber: purchaseReturns.returnNumber,
        supplierName: suppliers.name,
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
      .innerJoin(suppliers, eq(purchaseReturns.supplierId, suppliers.id))
      .innerJoin(warehouses, eq(purchaseReturns.warehouseId, warehouses.id))
      .innerJoin(items, eq(purchaseReturns.itemId, items.id))
      .orderBy(desc(purchaseReturns.createdAt));

    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },

  async createPurchaseReturn(input: CreatePurchaseReturnInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [c] = await tx.select({ count: sql<number>`count(*)::int` }).from(purchaseReturns);
      const returnNumber = `PRET-${String((c?.count ?? 0) + 1).padStart(4, '0')}`;
      const returnAmount = round2(input.quantity * input.unitCost);

      await applyStockMovementInTx(
        tx,
        {
          movementType: 'stock_out',
          itemId: input.itemId,
          warehouseId: input.warehouseId,
          quantity: input.quantity,
          unitCost: input.unitCost,
          referenceNo: returnNumber,
          reason: `Purchase Return ${returnNumber}: ${input.reason}`,
        },
        actorUserId,
      );

      const [created] = await tx
        .insert(purchaseReturns)
        .values({
          returnNumber,
          supplierId: input.supplierId,
          warehouseId: input.warehouseId,
          purchaseOrderId: input.purchaseOrderId ?? null,
          returnDate: input.returnDate,
          itemId: input.itemId,
          quantity: input.quantity.toFixed(2),
          unitCost: input.unitCost.toFixed(2),
          returnAmount: returnAmount.toFixed(2),
          reason: input.reason,
          status: 'recorded',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },
};
