import {
  and,
  desc,
  eq,
  inArray,
  isNull,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type {
  AssignToolInput,
  CreateGrnDraftOrPostInput,
  CreateInventoryToolInput,
  CreateMaterialIssueInput,
  CreateMaterialReservationInput,
  CreateMaterialReturnInput,
  CreateSerialBatchInput,
  CreateStockAdjustmentInput,
  CreateStockTransferInput,
  DecideMaterialIssueInput,
  DecideStockAdjustmentInput,
  GrnDetailRecord,
  InventoryToolRecord,
  ListInventoryOperationsQuery,
  MaterialIssueRecord,
  MaterialReservationRecord,
  MaterialReturnRecord,
  ReceiveStockTransferInput,
  ReturnToolInput,
  SerialBatchRecord,
  StockAdjustmentRecord,
  StockTransferRecord,
  UpdateSerialBatchStatusInput,
  VerifyGrnInput,
  VerifyMaterialReturnInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  customers,
  elevators,
  employees,
  goodsReceiptItems,
  goodsReceipts,
  inventoryMaterialIssueItems,
  inventoryMaterialIssues,
  inventoryMaterialReturnItems,
  inventoryMaterialReturns,
  inventoryReservationItems,
  inventoryReservations,
  inventorySerialBatches,
  inventoryStockAdjustments,
  inventoryStockTransferItems,
  inventoryStockTransfers,
  inventoryToolAssignments,
  inventoryTools,
  items,
  purchaseOrderItems,
  purchaseOrders,
  sites,
  stockBalances,
  suppliers,
  tasks,
  units,
  warehouses,
} from '../../db/schema/index.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import {
  applyStockMovementInTx,
  type DbTx,
  lockOrCreateBalance,
} from './inventory.repository.js';
import { type InventoryAccessScope, canAccessEmployeeInventoryRecord } from './inventory.scope.js';
import {
  computeAvailableStock,
  evaluatePurchaseReceiptOverrun,
  evaluateReturnAccounting,
  evaluateTransferReceipt,
} from './inventory.utils.js';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

async function generateSeqNumber(
  tx: DbTx,
  lockKey: number,
  prefix: string,
  countQuery: Promise<{ count: number }[]>,
): Promise<string> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${lockKey})`);
  const year = new Date().getUTCFullYear();
  const [row] = await countQuery;
  return `${prefix}-${year}-${String((row?.count ?? 0) + 1).padStart(4, '0')}`;
}

export const inventoryOpsRepository = {
  // =========================================================================
  // 1. GRN MANAGEMENT (WITH VERIFICATION & QUARANTINE)
  // =========================================================================
  async listGrns(
    query?: Partial<ListInventoryOperationsQuery>,
  ): Promise<{ items: GrnDetailRecord[]; totalItems: number }> {
    const db = getDb();
    const page = query?.page ?? 1;
    const pageSize = query?.pageSize ?? 25;
    const conditions: SQL[] = [];
    if (query?.status && query.status !== 'all') {
      conditions.push(eq(goodsReceipts.status, query.status as never));
    }
    if (query?.warehouseId) {
      conditions.push(eq(goodsReceipts.warehouseId, query.warehouseId));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(goodsReceipts)
      .where(whereClause);
    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const rows = await db
      .select({
        grn: goodsReceipts,
        poNumber: purchaseOrders.poNumber,
        supplierId: purchaseOrders.supplierId,
        supplierName: suppliers.name,
        warehouseName: warehouses.name,
      })
      .from(goodsReceipts)
      .innerJoin(purchaseOrders, eq(goodsReceipts.purchaseOrderId, purchaseOrders.id))
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .innerJoin(warehouses, eq(goodsReceipts.warehouseId, warehouses.id))
      .where(whereClause)
      .orderBy(desc(goodsReceipts.receivedDate), desc(goodsReceipts.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const grnIds = rows.map((r) => r.grn.id);
    const lineRows = await db
      .select({
        line: goodsReceiptItems,
        itemSku: items.sku,
        itemName: items.name,
        unitCode: units.code,
      })
      .from(goodsReceiptItems)
      .innerJoin(items, eq(goodsReceiptItems.itemId, items.id))
      .innerJoin(units, eq(items.unitId, units.id))
      .where(inArray(goodsReceiptItems.goodsReceiptId, grnIds));

    const lineMap = new Map<string, GrnDetailRecord['items']>();
    for (const lr of lineRows) {
      const list = lineMap.get(lr.line.goodsReceiptId) ?? [];
      list.push({
        id: lr.line.id,
        purchaseOrderItemId: lr.line.purchaseOrderItemId,
        itemId: lr.line.itemId,
        itemSku: lr.itemSku,
        itemName: lr.itemName,
        unitCode: lr.unitCode,
        orderedQuantity: lr.line.orderedQuantity,
        receivedQuantity: lr.line.receivedQuantity,
        acceptedQuantity: lr.line.acceptedQuantity,
        rejectedQuantity: lr.line.rejectedQuantity,
        damagedQuantity: lr.line.damagedQuantity,
        pendingQuantity: lr.line.pendingQuantity,
        batchNumber: lr.line.batchNumber,
        unitCost: lr.line.unitCost,
      });
      lineMap.set(lr.line.goodsReceiptId, list);
    }

    return {
      totalItems,
      items: rows.map((r) => ({
        id: r.grn.id,
        grnNumber: r.grn.grnNumber,
        purchaseOrderId: r.grn.purchaseOrderId,
        poNumber: r.poNumber,
        supplierId: r.grn.supplierId ?? r.supplierId,
        supplierName: r.supplierName,
        warehouseId: r.grn.warehouseId,
        warehouseName: r.warehouseName,
        receivedDate: r.grn.receivedDate,
        challanNumber: r.grn.challanNumber,
        invoiceReference: r.grn.invoiceReference,
        warrantySummary: r.grn.warrantySummary,
        status: r.grn.status,
        notes: r.grn.notes,
        verifiedAt: r.grn.verifiedAt ? r.grn.verifiedAt.toISOString() : null,
        items: lineMap.get(r.grn.id) ?? [],
        createdAt: r.grn.createdAt.toISOString(),
      })),
    };
  },

  async createGrn(input: CreateGrnDraftOrPostInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [po] = await tx
        .select()
        .from(purchaseOrders)
        .where(and(eq(purchaseOrders.id, input.purchaseOrderId), isNull(purchaseOrders.deletedAt)))
        .limit(1);
      if (!po) throw new NotFoundError('Purchase order not found');
      if (!['approved', 'partially_received'].includes(po.status)) {
        throw new ConflictError(`PO in status '${po.status}' cannot receive goods`);
      }

      const [wh] = await tx
        .select()
        .from(warehouses)
        .where(eq(warehouses.id, input.warehouseId))
        .limit(1);
      if (!wh || !wh.isActive) throw new NotFoundError('Receiving warehouse not found or inactive');

      const grnNumber = await generateSeqNumber(
        tx,
        73003,
        'GRN',
        tx.select({ count: sql<number>`count(*)::int` }).from(goodsReceipts),
      );

      const initialStatus = input.verifyImmediately ? 'completed' : 'pending_verification';

      const [grn] = await tx
        .insert(goodsReceipts)
        .values({
          grnNumber,
          purchaseOrderId: po.id,
          supplierId: po.supplierId,
          warehouseId: input.warehouseId,
          receivedDate: input.receivedDate,
          challanNumber: input.challanNumber || null,
          invoiceReference: input.invoiceReference || null,
          warrantySummary: input.warrantySummary || null,
          attachmentMediaId: input.attachmentMediaId || null,
          status: initialStatus,
          notes: input.notes || null,
          receivedBy: actorUserId,
          verifiedByUserId: input.verifyImmediately ? actorUserId : null,
          verifiedAt: input.verifyImmediately ? new Date() : null,
        })
        .returning();

      for (const reqLine of input.items) {
        const lineRes = await tx.execute(sql`
          SELECT id, purchase_order_id, item_id, ordered_quantity, received_quantity, unit_cost
          FROM purchase_order_items
          WHERE id = ${reqLine.purchaseOrderItemId} AND purchase_order_id = ${po.id}
          FOR UPDATE
        `);
        const poItem = lineRes.rows[0] as
          | {
              id: string;
              item_id: string;
              ordered_quantity: string;
              received_quantity: string;
              unit_cost: string;
            }
          | undefined;
        if (!poItem) throw new NotFoundError('Purchase order item not found on PO');

        const overrun = evaluatePurchaseReceiptOverrun({
          orderedQty: Number(poItem.ordered_quantity),
          alreadyReceivedQty: Number(poItem.received_quantity),
          incomingReceivedQty: reqLine.receivedQuantity,
          allowException: input.allowOverReceiptException,
        });
        if (!overrun.valid) throw new BadRequestError(overrun.message);

        const acceptedQty =
          reqLine.acceptedQuantity !== undefined
            ? reqLine.acceptedQuantity
            : round2(
                Math.max(
                  0,
                  reqLine.receivedQuantity - reqLine.rejectedQuantity - reqLine.damagedQuantity,
                ),
              );

        if (
          round2(acceptedQty + reqLine.rejectedQuantity + reqLine.damagedQuantity) >
          reqLine.receivedQuantity + 0.001
        ) {
          throw new BadRequestError(
            'Accepted + rejected + damaged quantity cannot exceed received quantity',
          );
        }

        const [createdLine] = await tx
          .insert(goodsReceiptItems)
          .values({
            goodsReceiptId: grn!.id,
            purchaseOrderItemId: poItem.id,
            itemId: poItem.item_id,
            orderedQuantity: poItem.ordered_quantity,
            receivedQuantity: reqLine.receivedQuantity.toFixed(2),
            acceptedQuantity: acceptedQty.toFixed(2),
            rejectedQuantity: reqLine.rejectedQuantity.toFixed(2),
            damagedQuantity: reqLine.damagedQuantity.toFixed(2),
            pendingQuantity: overrun.pendingAfter.toFixed(2),
            batchNumber: reqLine.batchNumber || null,
            serialNumbers: reqLine.serialNumbers ?? [],
            unitCost: poItem.unit_cost,
            remarks: reqLine.remarks || null,
          })
          .returning();

        if (input.verifyImmediately) {
          await this.postVerifiedGrnLineInTx(tx, {
            grn: grn!,
            grnItem: createdLine!,
            po,
            actorUserId,
          });
        }
      }

      if (input.verifyImmediately) {
        await this.syncPoStatusInTx(tx, po.id, actorUserId);
      }

      return grn;
    });
  },

  async postVerifiedGrnLineInTx(
    tx: DbTx,
    params: {
      grn: typeof goodsReceipts.$inferSelect;
      grnItem: typeof goodsReceiptItems.$inferSelect;
      po: typeof purchaseOrders.$inferSelect;
      actorUserId: string;
    },
  ) {
    const { grn, grnItem, po, actorUserId } = params;
    const accepted = Number(grnItem.acceptedQuantity);
    const damaged = Number(grnItem.damagedQuantity);

    if (accepted > 0) {
      await applyStockMovementInTx(
        tx,
        {
          movementType: 'stock_in',
          subType: 'purchase_receipt',
          idempotencyKey: `grn:${grn.id}:${grnItem.id}`,
          itemId: grnItem.itemId,
          warehouseId: grn.warehouseId,
          quantity: accepted,
          unitCost: Number(grnItem.unitCost),
          batchNumber: grnItem.batchNumber || undefined,
          referenceNo: grn.grnNumber,
          reason: `Verified GRN from ${po.poNumber}`,
          entityType: 'goods_receipt',
          entityId: grn.id,
        },
        actorUserId,
      );
    }

    if (damaged > 0) {
      const bal = await lockOrCreateBalance(tx, grnItem.itemId, grn.warehouseId);
      await tx
        .update(stockBalances)
        .set({ damagedQty: round2(bal.damagedQty + damaged).toFixed(2), updatedAt: new Date() })
        .where(eq(stockBalances.id, bal.id));
    }

    const serials = Array.isArray(grnItem.serialNumbers) ? grnItem.serialNumbers : [];
    for (const sn of serials) {
      if (!sn.trim()) continue;
      await tx
        .insert(inventorySerialBatches)
        .values({
          itemId: grnItem.itemId,
          serialNumber: sn.trim(),
          batchNumber: grnItem.batchNumber || null,
          warehouseId: grn.warehouseId,
          supplierId: po.supplierId,
          purchaseDate: grn.receivedDate,
          status: 'in_stock',
          lifecycleHistory: [
            {
              date: grn.receivedDate,
              event: `Received via ${grn.grnNumber} (${po.poNumber})`,
              actor: actorUserId,
            },
          ],
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .onConflictDoNothing();
    }

    const poLineRes = await tx.execute(sql`
      SELECT id, received_quantity
      FROM purchase_order_items
      WHERE id = ${grnItem.purchaseOrderItemId}
      FOR UPDATE
    `);
    const poLine = poLineRes.rows[0] as { id: string; received_quantity: string } | undefined;
    if (poLine) {
      const nextRec = round2(Number(poLine.received_quantity) + Number(grnItem.receivedQuantity));
      await tx
        .update(purchaseOrderItems)
        .set({ receivedQuantity: nextRec.toFixed(2) })
        .where(eq(purchaseOrderItems.id, poLine.id));
    }
  },

  async syncPoStatusInTx(tx: DbTx, poId: string, actorUserId: string) {
    const allLines = await tx
      .select()
      .from(purchaseOrderItems)
      .where(eq(purchaseOrderItems.purchaseOrderId, poId));
    const allDone = allLines.every((l) => Number(l.receivedQuantity) >= Number(l.orderedQuantity));
    await tx
      .update(purchaseOrders)
      .set({
        status: allDone ? 'received' : 'partially_received',
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(purchaseOrders.id, poId));
  },

  async verifyGrn(grnId: string, input: VerifyGrnInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [grn] = await tx
        .select()
        .from(goodsReceipts)
        .where(eq(goodsReceipts.id, grnId))
        .limit(1);
      if (!grn) throw new NotFoundError('GRN not found');
      if (!['draft', 'pending_verification'].includes(grn.status)) {
        throw new ConflictError(`GRN in status '${grn.status}' has already been finalized`);
      }

      if (input.decision === 'reject') {
        const [updated] = await tx
          .update(goodsReceipts)
          .set({
            status: 'rejected',
            rejectionReason: input.remarks || 'Rejected during store verification',
            verifiedByUserId: actorUserId,
            verifiedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(goodsReceipts.id, grnId))
          .returning();
        return updated;
      }

      const [po] = await tx
        .select()
        .from(purchaseOrders)
        .where(eq(purchaseOrders.id, grn.purchaseOrderId))
        .limit(1);
      if (!po) throw new NotFoundError('Linked Purchase Order not found');

      const lines = await tx
        .select()
        .from(goodsReceiptItems)
        .where(eq(goodsReceiptItems.goodsReceiptId, grnId));

      const overrideMap = new Map((input.items ?? []).map((x) => [x.grnItemId, x]));
      for (const line of lines) {
        const ov = overrideMap.get(line.id);
        let activeLine = line;
        if (ov) {
          if (
            round2(ov.acceptedQuantity + ov.rejectedQuantity + ov.damagedQuantity) >
            Number(line.receivedQuantity) + 0.001
          ) {
            throw new BadRequestError('Accepted + rejected + damaged cannot exceed received quantity');
          }
          const [updLine] = await tx
            .update(goodsReceiptItems)
            .set({
              acceptedQuantity: ov.acceptedQuantity.toFixed(2),
              rejectedQuantity: ov.rejectedQuantity.toFixed(2),
              damagedQuantity: ov.damagedQuantity.toFixed(2),
            })
            .where(eq(goodsReceiptItems.id, line.id))
            .returning();
          if (updLine) activeLine = updLine;
        }
        await this.postVerifiedGrnLineInTx(tx, { grn, grnItem: activeLine, po, actorUserId });
      }

      await this.syncPoStatusInTx(tx, po.id, actorUserId);

      const [completedGrn] = await tx
        .update(goodsReceipts)
        .set({
          status: 'completed',
          verifiedByUserId: actorUserId,
          verifiedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(goodsReceipts.id, grnId))
        .returning();
      return completedGrn;
    });
  },

  // =========================================================================
  // 2. MATERIAL ISSUES & RETURNS
  // =========================================================================
  async listMaterialIssues(
    query?: Partial<ListInventoryOperationsQuery>,
    scope?: InventoryAccessScope,
  ): Promise<{ items: MaterialIssueRecord[]; totalItems: number }> {
    const db = getDb();
    const page = query?.page ?? 1;
    const pageSize = query?.pageSize ?? 25;
    const conditions: SQL[] = [];

    if (scope && !scope.isFullInventoryAccess) {
      if (scope.ownEmployeeId) {
        conditions.push(
          or(
            eq(inventoryMaterialIssues.employeeId, scope.ownEmployeeId),
            eq(inventoryMaterialIssues.createdBy, scope.userId),
          )!,
        );
      } else {
        conditions.push(eq(inventoryMaterialIssues.createdBy, scope.userId));
      }
    }
    if (query?.status && query.status !== 'all') {
      conditions.push(eq(inventoryMaterialIssues.status, query.status as never));
    }
    if (query?.warehouseId) conditions.push(eq(inventoryMaterialIssues.warehouseId, query.warehouseId));
    if (query?.employeeId) conditions.push(eq(inventoryMaterialIssues.employeeId, query.employeeId));

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(inventoryMaterialIssues)
      .where(whereClause);
    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const rows = await db
      .select({
        issue: inventoryMaterialIssues,
        warehouseName: warehouses.name,
        employeeName: employees.fullName,
        customerName: customers.companyName,
        siteName: sites.siteName,
        elevatorCode: elevators.elevatorCode,
        taskNumber: tasks.taskNumber,
        amcContractNumber: amcContracts.contractNumber,
      })
      .from(inventoryMaterialIssues)
      .innerJoin(warehouses, eq(inventoryMaterialIssues.warehouseId, warehouses.id))
      .leftJoin(employees, eq(inventoryMaterialIssues.employeeId, employees.id))
      .leftJoin(customers, eq(inventoryMaterialIssues.customerId, customers.id))
      .leftJoin(sites, eq(inventoryMaterialIssues.siteId, sites.id))
      .leftJoin(elevators, eq(inventoryMaterialIssues.elevatorId, elevators.id))
      .leftJoin(tasks, eq(inventoryMaterialIssues.taskId, tasks.id))
      .leftJoin(amcContracts, eq(inventoryMaterialIssues.amcContractId, amcContracts.id))
      .where(whereClause)
      .orderBy(desc(inventoryMaterialIssues.issueDate), desc(inventoryMaterialIssues.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const issueIds = rows.map((r) => r.issue.id);
    const lineRows = await db
      .select({
        line: inventoryMaterialIssueItems,
        itemSku: items.sku,
        itemName: items.name,
        unitCode: units.code,
      })
      .from(inventoryMaterialIssueItems)
      .innerJoin(items, eq(inventoryMaterialIssueItems.itemId, items.id))
      .innerJoin(units, eq(items.unitId, units.id))
      .where(inArray(inventoryMaterialIssueItems.materialIssueId, issueIds));

    const lineMap = new Map<string, MaterialIssueRecord['items']>();
    for (const lr of lineRows) {
      const list = lineMap.get(lr.line.materialIssueId) ?? [];
      list.push({
        id: lr.line.id,
        itemId: lr.line.itemId,
        itemSku: lr.itemSku,
        itemName: lr.itemName,
        unitCode: lr.unitCode,
        requestedQuantity: lr.line.requestedQuantity,
        approvedQuantity: lr.line.approvedQuantity,
        issuedQuantity: lr.line.issuedQuantity,
        usedQuantity: lr.line.usedQuantity,
        returnedQuantity: lr.line.returnedQuantity,
        damagedQuantity: lr.line.damagedQuantity,
        serialNumber: lr.line.serialNumber,
      });
      lineMap.set(lr.line.materialIssueId, list);
    }

    return {
      totalItems,
      items: rows.map((r) => ({
        id: r.issue.id,
        issueNumber: r.issue.issueNumber,
        issueType: r.issue.issueType,
        issueDate: r.issue.issueDate,
        warehouseId: r.issue.warehouseId,
        warehouseName: r.warehouseName,
        employeeId: r.issue.employeeId,
        employeeName: r.employeeName ?? null,
        customerId: r.issue.customerId,
        customerName: r.customerName ?? null,
        siteId: r.issue.siteId,
        siteName: r.siteName ?? null,
        elevatorId: r.issue.elevatorId,
        elevatorCode: r.elevatorCode ?? null,
        taskId: r.issue.taskId,
        taskNumber: r.taskNumber ?? null,
        amcContractId: r.issue.amcContractId,
        amcContractNumber: r.amcContractNumber ?? null,
        purpose: r.issue.purpose,
        status: r.issue.status,
        acknowledgedAt: r.issue.acknowledgedAt ? r.issue.acknowledgedAt.toISOString() : null,
        items: lineMap.get(r.issue.id) ?? [],
        createdAt: r.issue.createdAt.toISOString(),
      })),
    };
  },

  async createMaterialIssue(
    input: CreateMaterialIssueInput,
    actorUserId: string,
    canIssueDirect: boolean,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      if (input.siteId && input.customerId) {
        const [siteRow] = await tx
          .select({ customerId: sites.customerId })
          .from(sites)
          .where(eq(sites.id, input.siteId))
          .limit(1);
        if (!siteRow || siteRow.customerId !== input.customerId) {
          throw new BadRequestError('Selected site does not belong to the chosen customer');
        }
      }
      if (input.elevatorId && input.siteId) {
        const [elvRow] = await tx
          .select({ siteId: elevators.siteId })
          .from(elevators)
          .where(eq(elevators.id, input.elevatorId))
          .limit(1);
        if (!elvRow || elvRow.siteId !== input.siteId) {
          throw new BadRequestError('Selected elevator does not belong to the chosen site');
        }
      }

      const issueNumber = await generateSeqNumber(
        tx,
        73004,
        'MI',
        tx.select({ count: sql<number>`count(*)::int` }).from(inventoryMaterialIssues),
      );
      const willIssueNow = Boolean(input.autoIssueNow && canIssueDirect);

      const [created] = await tx
        .insert(inventoryMaterialIssues)
        .values({
          issueNumber,
          issueType: input.issueType,
          issueDate: input.issueDate,
          warehouseId: input.warehouseId,
          employeeId: input.employeeId || null,
          departmentId: input.departmentId || null,
          customerId: input.customerId || null,
          siteId: input.siteId || null,
          buildingName: input.buildingName || null,
          elevatorId: input.elevatorId || null,
          taskId: input.taskId || null,
          amcContractId: input.amcContractId || null,
          complaintId: input.complaintId || null,
          purpose: input.purpose,
          remarks: input.remarks || null,
          attachmentMediaId: input.attachmentMediaId || null,
          status: willIssueNow ? 'issued' : 'requested',
          approvedByUserId: willIssueNow ? actorUserId : null,
          approvedAt: willIssueNow ? new Date() : null,
          issuedByUserId: willIssueNow ? actorUserId : null,
          issuedAt: willIssueNow ? new Date() : null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      for (const line of input.items) {
        const [itemRow] = await tx
          .select({ unitCost: items.unitCost })
          .from(items)
          .where(eq(items.id, line.itemId))
          .limit(1);
        if (!itemRow) throw new NotFoundError('Referenced item not found');

        const [issueLine] = await tx
          .insert(inventoryMaterialIssueItems)
          .values({
            materialIssueId: created!.id,
            itemId: line.itemId,
            requestedQuantity: line.requestedQuantity.toFixed(2),
            approvedQuantity: willIssueNow ? line.requestedQuantity.toFixed(2) : '0.00',
            issuedQuantity: willIssueNow ? line.requestedQuantity.toFixed(2) : '0.00',
            unitCost: itemRow.unitCost,
            serialNumber: line.serialNumber || null,
            batchNumber: line.batchNumber || null,
            remarks: line.remarks || null,
          })
          .returning();

        if (willIssueNow) {
          const mov = await applyStockMovementInTx(
            tx,
            {
              movementType: 'allocation',
              subType: 'material_issue',
              idempotencyKey: `mi:${created!.id}:${issueLine!.id}`,
              itemId: line.itemId,
              warehouseId: input.warehouseId,
              taskId: input.taskId || null,
              employeeId: input.employeeId || null,
              customerId: input.customerId || null,
              siteId: input.siteId || null,
              elevatorId: input.elevatorId || null,
              amcContractId: input.amcContractId || null,
              quantity: line.requestedQuantity,
              unitCost: Number(itemRow.unitCost),
              serialNumber: line.serialNumber || undefined,
              batchNumber: line.batchNumber || undefined,
              referenceNo: issueNumber,
              reason: input.purpose,
              entityType: 'material_issue',
              entityId: created!.id,
            },
            actorUserId,
          );
          await tx
            .update(inventoryMaterialIssueItems)
            .set({ movementId: mov?.id ?? null })
            .where(eq(inventoryMaterialIssueItems.id, issueLine!.id));

          if (line.serialNumber) {
            await tx
              .update(inventorySerialBatches)
              .set({
                status: 'issued',
                assignedEmployeeId: input.employeeId || null,
                customerId: input.customerId || null,
                siteId: input.siteId || null,
                elevatorId: input.elevatorId || null,
                updatedBy: actorUserId,
                updatedAt: new Date(),
              })
              .where(
                and(
                  eq(inventorySerialBatches.itemId, line.itemId),
                  eq(inventorySerialBatches.serialNumber, line.serialNumber),
                ),
              );
          }
        }
      }

      return created;
    });
  },

  async decideMaterialIssue(issueId: string, input: DecideMaterialIssueInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [issue] = await tx
        .select()
        .from(inventoryMaterialIssues)
        .where(eq(inventoryMaterialIssues.id, issueId))
        .limit(1);
      if (!issue) throw new NotFoundError('Material issue not found');

      if (input.decision === 'rejected') {
        if (!['requested', 'approved'].includes(issue.status)) {
          throw new ConflictError(`Cannot reject issue in status '${issue.status}'`);
        }
        const [upd] = await tx
          .update(inventoryMaterialIssues)
          .set({
            status: 'rejected',
            remarks: input.remarks || issue.remarks,
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(eq(inventoryMaterialIssues.id, issueId))
          .returning();
        return upd;
      }

      const lines = await tx
        .select()
        .from(inventoryMaterialIssueItems)
        .where(eq(inventoryMaterialIssueItems.materialIssueId, issueId));
      const overrideMap = new Map((input.items ?? []).map((i) => [i.issueItemId, i]));

      if (input.decision === 'approved') {
        if (issue.status !== 'requested') {
          throw new ConflictError(`Only 'requested' issues can be approved`);
        }
        for (const l of lines) {
          const ov = overrideMap.get(l.id);
          const qty = ov ? ov.quantity : Number(l.requestedQuantity);
          await tx
            .update(inventoryMaterialIssueItems)
            .set({ approvedQuantity: qty.toFixed(2) })
            .where(eq(inventoryMaterialIssueItems.id, l.id));
        }
        const [upd] = await tx
          .update(inventoryMaterialIssues)
          .set({
            status: 'approved',
            approvedByUserId: actorUserId,
            approvedAt: new Date(),
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(eq(inventoryMaterialIssues.id, issueId))
          .returning();
        return upd;
      }

      // Issue physical stock
      if (!['requested', 'approved', 'partially_issued'].includes(issue.status)) {
        throw new ConflictError(`Material issue in status '${issue.status}' cannot be issued`);
      }

      let anyPartial = false;
      for (const l of lines) {
        const ov = overrideMap.get(l.id);
        const targetTotal =
          Number(l.approvedQuantity) > 0 ? Number(l.approvedQuantity) : Number(l.requestedQuantity);
        const alreadyIssued = Number(l.issuedQuantity);
        const issueNow = ov ? ov.quantity : round2(Math.max(0, targetTotal - alreadyIssued));
        if (issueNow <= 0) continue;
        if (round2(alreadyIssued + issueNow) > Number(l.requestedQuantity) + 0.001) {
          throw new BadRequestError('Issued quantity cannot exceed requested quantity');
        }

        const mov = await applyStockMovementInTx(
          tx,
          {
            movementType: 'allocation',
            subType: 'material_issue',
            idempotencyKey: `mi:${issue.id}:${l.id}:${alreadyIssued + issueNow}`,
            itemId: l.itemId,
            warehouseId: issue.warehouseId,
            taskId: issue.taskId,
            employeeId: issue.employeeId,
            customerId: issue.customerId,
            siteId: issue.siteId,
            elevatorId: issue.elevatorId,
            amcContractId: issue.amcContractId,
            quantity: issueNow,
            unitCost: Number(l.unitCost),
            serialNumber: ov?.serialNumber || l.serialNumber || undefined,
            batchNumber: l.batchNumber || undefined,
            referenceNo: issue.issueNumber,
            reason: issue.purpose,
            entityType: 'material_issue',
            entityId: issue.id,
          },
          actorUserId,
        );

        const nextIssued = round2(alreadyIssued + issueNow);
        if (nextIssued < targetTotal) anyPartial = true;
        await tx
          .update(inventoryMaterialIssueItems)
          .set({
            approvedQuantity: targetTotal.toFixed(2),
            issuedQuantity: nextIssued.toFixed(2),
            serialNumber: ov?.serialNumber || l.serialNumber,
            movementId: mov?.id ?? l.movementId,
          })
          .where(eq(inventoryMaterialIssueItems.id, l.id));
      }

      const [updated] = await tx
        .update(inventoryMaterialIssues)
        .set({
          status: anyPartial ? 'partially_issued' : 'issued',
          approvedByUserId: issue.approvedByUserId ?? actorUserId,
          approvedAt: issue.approvedAt ?? new Date(),
          issuedByUserId: actorUserId,
          issuedAt: new Date(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(inventoryMaterialIssues.id, issueId))
        .returning();
      return updated;
    });
  },

  async acknowledgeMaterialIssue(
    issueId: string,
    remarks: string | undefined,
    scope: InventoryAccessScope,
  ) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(inventoryMaterialIssues)
      .where(eq(inventoryMaterialIssues.id, issueId))
      .limit(1);
    if (!existing) throw new NotFoundError('Material issue not found');
    if (!canAccessEmployeeInventoryRecord(scope, existing)) {
      throw new ForbiddenError('Not authorized to acknowledge this material issue');
    }
    const [updated] = await db
      .update(inventoryMaterialIssues)
      .set({
        status: 'acknowledged',
        acknowledgedByEmployeeId: scope.ownEmployeeId,
        acknowledgedAt: new Date(),
        acknowledgementRemarks: remarks || null,
        updatedBy: scope.userId,
        updatedAt: new Date(),
      })
      .where(eq(inventoryMaterialIssues.id, issueId))
      .returning();
    return updated;
  },

  async listMaterialReturns(
    query?: Partial<ListInventoryOperationsQuery>,
    scope?: InventoryAccessScope,
  ): Promise<{ items: MaterialReturnRecord[]; totalItems: number }> {
    const db = getDb();
    const page = query?.page ?? 1;
    const pageSize = query?.pageSize ?? 25;
    const conditions: SQL[] = [];
    if (scope && !scope.isFullInventoryAccess && scope.ownEmployeeId) {
      conditions.push(eq(inventoryMaterialReturns.employeeId, scope.ownEmployeeId));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(inventoryMaterialReturns)
      .where(whereClause);
    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const rows = await db
      .select({
        ret: inventoryMaterialReturns,
        issueNumber: inventoryMaterialIssues.issueNumber,
        warehouseName: warehouses.name,
        employeeName: employees.fullName,
      })
      .from(inventoryMaterialReturns)
      .innerJoin(
        inventoryMaterialIssues,
        eq(inventoryMaterialReturns.materialIssueId, inventoryMaterialIssues.id),
      )
      .innerJoin(warehouses, eq(inventoryMaterialReturns.warehouseId, warehouses.id))
      .leftJoin(employees, eq(inventoryMaterialReturns.employeeId, employees.id))
      .where(whereClause)
      .orderBy(desc(inventoryMaterialReturns.returnDate), desc(inventoryMaterialReturns.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const retIds = rows.map((r) => r.ret.id);
    const lines = await db
      .select({
        l: inventoryMaterialReturnItems,
        itemSku: items.sku,
        itemName: items.name,
      })
      .from(inventoryMaterialReturnItems)
      .innerJoin(items, eq(inventoryMaterialReturnItems.itemId, items.id))
      .where(inArray(inventoryMaterialReturnItems.materialReturnId, retIds));

    const lineMap = new Map<string, MaterialReturnRecord['items']>();
    for (const lr of lines) {
      const list = lineMap.get(lr.l.materialReturnId) ?? [];
      list.push({
        id: lr.l.id,
        issueItemId: lr.l.issueItemId,
        itemId: lr.l.itemId,
        itemSku: lr.itemSku,
        itemName: lr.itemName,
        usedQuantity: lr.l.usedQuantity,
        returnQuantity: lr.l.returnQuantity,
        condition: lr.l.condition,
      });
      lineMap.set(lr.l.materialReturnId, list);
    }

    return {
      totalItems,
      items: rows.map((r) => ({
        id: r.ret.id,
        returnNumber: r.ret.returnNumber,
        materialIssueId: r.ret.materialIssueId,
        issueNumber: r.issueNumber,
        returnDate: r.ret.returnDate,
        warehouseId: r.ret.warehouseId,
        warehouseName: r.warehouseName,
        employeeId: r.ret.employeeId,
        employeeName: r.employeeName ?? null,
        reason: r.ret.reason,
        status: r.ret.status,
        items: lineMap.get(r.ret.id) ?? [],
        createdAt: r.ret.createdAt.toISOString(),
      })),
    };
  },

  async createMaterialReturn(input: CreateMaterialReturnInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [issue] = await tx
        .select()
        .from(inventoryMaterialIssues)
        .where(eq(inventoryMaterialIssues.id, input.materialIssueId))
        .limit(1);
      if (!issue) throw new NotFoundError('Original material issue not found');
      if (!['issued', 'partially_issued', 'acknowledged'].includes(issue.status)) {
        throw new ConflictError(`Material issue in status '${issue.status}' cannot accept returns`);
      }

      const returnNumber = await generateSeqNumber(
        tx,
        73005,
        'MR',
        tx.select({ count: sql<number>`count(*)::int` }).from(inventoryMaterialReturns),
      );

      const [ret] = await tx
        .insert(inventoryMaterialReturns)
        .values({
          returnNumber,
          materialIssueId: issue.id,
          returnDate: input.returnDate,
          warehouseId: input.warehouseId,
          employeeId: issue.employeeId,
          reason: input.reason,
          photoMediaId: input.photoMediaId || null,
          remarks: input.remarks || null,
          status: input.verifyImmediately ? 'verified' : 'pending_verification',
          verifiedByUserId: input.verifyImmediately ? actorUserId : null,
          verifiedAt: input.verifyImmediately ? new Date() : null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      for (const reqLine of input.items) {
        const [issueLine] = await tx
          .select()
          .from(inventoryMaterialIssueItems)
          .where(
            and(
              eq(inventoryMaterialIssueItems.id, reqLine.issueItemId),
              eq(inventoryMaterialIssueItems.materialIssueId, issue.id),
            ),
          )
          .limit(1);
        if (!issueLine) throw new NotFoundError('Referenced material issue line not found');

        const evalRes = evaluateReturnAccounting({
          issuedQty: Number(issueLine.issuedQuantity),
          alreadyUsedQty: Number(issueLine.usedQuantity),
          alreadyReturnedQty: Number(issueLine.returnedQuantity),
          alreadyDamagedQty: Number(issueLine.damagedQuantity),
          newUsedQty: reqLine.usedQuantity,
          newReturnQty: reqLine.returnQuantity,
          condition: reqLine.condition,
        });
        if (!evalRes.valid) throw new BadRequestError(evalRes.message);

        const [retLine] = await tx
          .insert(inventoryMaterialReturnItems)
          .values({
            materialReturnId: ret!.id,
            issueItemId: issueLine.id,
            itemId: issueLine.itemId,
            usedQuantity: reqLine.usedQuantity.toFixed(2),
            returnQuantity: reqLine.returnQuantity.toFixed(2),
            condition: reqLine.condition,
            serialNumber: reqLine.serialNumber || issueLine.serialNumber || null,
            remarks: reqLine.remarks || null,
          })
          .returning();

        if (input.verifyImmediately) {
          await this.postVerifiedReturnLineInTx(tx, {
            ret: ret!,
            retLine: retLine!,
            issueLine,
            issue,
            actorUserId,
          });
        }
      }

      if (input.verifyImmediately) {
        await this.syncIssueClosureAfterReturnInTx(tx, issue.id, actorUserId);
      }

      return ret;
    });
  },

  async postVerifiedReturnLineInTx(
    tx: DbTx,
    params: {
      ret: typeof inventoryMaterialReturns.$inferSelect;
      retLine: typeof inventoryMaterialReturnItems.$inferSelect;
      issueLine: typeof inventoryMaterialIssueItems.$inferSelect;
      issue: typeof inventoryMaterialIssues.$inferSelect;
      actorUserId: string;
    },
  ) {
    const { ret, retLine, issueLine, issue, actorUserId } = params;
    const retQty = Number(retLine.returnQuantity);
    const usedQty = Number(retLine.usedQuantity);
    const isGood = retLine.condition === 'good';

    let movementId: string | null = null;
    if (retQty > 0 && isGood) {
      const mov = await applyStockMovementInTx(
        tx,
        {
          movementType: 'stock_in',
          subType: 'material_return',
          idempotencyKey: `mr:${ret.id}:${retLine.id}`,
          itemId: retLine.itemId,
          warehouseId: ret.warehouseId,
          taskId: issue.taskId,
          employeeId: issue.employeeId,
          quantity: retQty,
          unitCost: Number(issueLine.unitCost),
          serialNumber: retLine.serialNumber || undefined,
          referenceNo: ret.returnNumber,
          reason: `Good material return against ${issue.issueNumber}`,
          entityType: 'material_return',
          entityId: ret.id,
        },
        actorUserId,
      );
      movementId = mov?.id ?? null;
    } else if (retQty > 0) {
      const bal = await lockOrCreateBalance(tx, retLine.itemId, ret.warehouseId);
      await tx
        .update(stockBalances)
        .set({ damagedQty: round2(bal.damagedQty + retQty).toFixed(2), updatedAt: new Date() })
        .where(eq(stockBalances.id, bal.id));
    }

    if (retLine.serialNumber) {
      await tx
        .update(inventorySerialBatches)
        .set({
          status: isGood ? 'in_stock' : 'damaged',
          warehouseId: ret.warehouseId,
          assignedEmployeeId: null,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(inventorySerialBatches.itemId, retLine.itemId),
            eq(inventorySerialBatches.serialNumber, retLine.serialNumber),
          ),
        );
    }

    await tx
      .update(inventoryMaterialReturnItems)
      .set({ movementId })
      .where(eq(inventoryMaterialReturnItems.id, retLine.id));

    await tx
      .update(inventoryMaterialIssueItems)
      .set({
        usedQuantity: round2(Number(issueLine.usedQuantity) + usedQty).toFixed(2),
        returnedQuantity: isGood
          ? round2(Number(issueLine.returnedQuantity) + retQty).toFixed(2)
          : issueLine.returnedQuantity,
        damagedQuantity: !isGood
          ? round2(Number(issueLine.damagedQuantity) + retQty).toFixed(2)
          : issueLine.damagedQuantity,
      })
      .where(eq(inventoryMaterialIssueItems.id, issueLine.id));
  },

  async syncIssueClosureAfterReturnInTx(tx: DbTx, issueId: string, actorUserId: string) {
    const lines = await tx
      .select()
      .from(inventoryMaterialIssueItems)
      .where(eq(inventoryMaterialIssueItems.materialIssueId, issueId));
    const allSettled = lines.every(
      (l) =>
        round2(Number(l.usedQuantity) + Number(l.returnedQuantity) + Number(l.damagedQuantity)) >=
        Number(l.issuedQuantity) - 0.001,
    );
    if (allSettled) {
      await tx
        .update(inventoryMaterialIssues)
        .set({ status: 'closed', updatedBy: actorUserId, updatedAt: new Date() })
        .where(eq(inventoryMaterialIssues.id, issueId));
    }
  },

  async verifyMaterialReturn(returnId: string, input: VerifyMaterialReturnInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [ret] = await tx
        .select()
        .from(inventoryMaterialReturns)
        .where(eq(inventoryMaterialReturns.id, returnId))
        .limit(1);
      if (!ret) throw new NotFoundError('Material return not found');
      if (ret.status !== 'pending_verification') {
        throw new ConflictError(`Return in status '${ret.status}' is already finalized`);
      }

      if (input.decision === 'reject') {
        const [upd] = await tx
          .update(inventoryMaterialReturns)
          .set({
            status: 'rejected',
            verificationRemarks: input.remarks || 'Rejected',
            verifiedByUserId: actorUserId,
            verifiedAt: new Date(),
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(eq(inventoryMaterialReturns.id, returnId))
          .returning();
        return upd;
      }

      const [issue] = await tx
        .select()
        .from(inventoryMaterialIssues)
        .where(eq(inventoryMaterialIssues.id, ret.materialIssueId))
        .limit(1);
      if (!issue) throw new NotFoundError('Linked material issue not found');

      const lines = await tx
        .select()
        .from(inventoryMaterialReturnItems)
        .where(eq(inventoryMaterialReturnItems.materialReturnId, returnId));
      for (const l of lines) {
        const [issueLine] = await tx
          .select()
          .from(inventoryMaterialIssueItems)
          .where(eq(inventoryMaterialIssueItems.id, l.issueItemId))
          .limit(1);
        if (!issueLine) continue;
        await this.postVerifiedReturnLineInTx(tx, {
          ret,
          retLine: l,
          issueLine,
          issue,
          actorUserId,
        });
      }
      await this.syncIssueClosureAfterReturnInTx(tx, issue.id, actorUserId);

      const [upd] = await tx
        .update(inventoryMaterialReturns)
        .set({
          status: 'verified',
          verificationRemarks: input.remarks || null,
          verifiedByUserId: actorUserId,
          verifiedAt: new Date(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(inventoryMaterialReturns.id, returnId))
        .returning();
      return upd;
    });
  },

  // =========================================================================
  // 3. STOCK TRANSFERS (IN-TRANSIT & PARTIAL RECEIPT)
  // =========================================================================
  async listTransfers(
    query?: Partial<ListInventoryOperationsQuery>,
  ): Promise<{ items: StockTransferRecord[]; totalItems: number }> {
    const db = getDb();
    const page = query?.page ?? 1;
    const pageSize = query?.pageSize ?? 25;
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(inventoryStockTransfers);
    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const rows = await db
      .select()
      .from(inventoryStockTransfers)
      .orderBy(desc(inventoryStockTransfers.transferDate), desc(inventoryStockTransfers.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const whRows = await db.select({ id: warehouses.id, name: warehouses.name }).from(warehouses);
    const whMap = new Map(whRows.map((w) => [w.id, w.name]));

    const tIds = rows.map((r) => r.id);
    const lineRows = await db
      .select({
        l: inventoryStockTransferItems,
        itemSku: items.sku,
        itemName: items.name,
      })
      .from(inventoryStockTransferItems)
      .innerJoin(items, eq(inventoryStockTransferItems.itemId, items.id))
      .where(inArray(inventoryStockTransferItems.transferId, tIds));

    const lineMap = new Map<string, StockTransferRecord['items']>();
    for (const lr of lineRows) {
      const list = lineMap.get(lr.l.transferId) ?? [];
      list.push({
        id: lr.l.id,
        itemId: lr.l.itemId,
        itemSku: lr.itemSku,
        itemName: lr.itemName,
        transferQuantity: lr.l.transferQuantity,
        receivedQuantity: lr.l.receivedQuantity,
        damagedQuantity: lr.l.damagedQuantity,
        shortageQuantity: lr.l.shortageQuantity,
      });
      lineMap.set(lr.l.transferId, list);
    }

    return {
      totalItems,
      items: rows.map((r) => ({
        id: r.id,
        transferNumber: r.transferNumber,
        sourceWarehouseId: r.sourceWarehouseId,
        sourceWarehouseName: whMap.get(r.sourceWarehouseId) ?? 'Source',
        destinationWarehouseId: r.destinationWarehouseId,
        destinationWarehouseName: whMap.get(r.destinationWarehouseId) ?? 'Destination',
        transferDate: r.transferDate,
        transportDetails: r.transportDetails,
        status: r.status,
        items: lineMap.get(r.id) ?? [],
        createdAt: r.createdAt.toISOString(),
      })),
    };
  },

  async createTransfer(input: CreateStockTransferInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const transferNumber = await generateSeqNumber(
        tx,
        73006,
        'TRF',
        tx.select({ count: sql<number>`count(*)::int` }).from(inventoryStockTransfers),
      );

      const [trf] = await tx
        .insert(inventoryStockTransfers)
        .values({
          transferNumber,
          sourceWarehouseId: input.sourceWarehouseId,
          destinationWarehouseId: input.destinationWarehouseId,
          transferDate: input.transferDate,
          transportDetails: input.transportDetails || null,
          remarks: input.remarks || null,
          attachmentMediaId: input.attachmentMediaId || null,
          status: 'pending_approval',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      await tx.insert(inventoryStockTransferItems).values(
        input.items.map((i) => ({
          transferId: trf!.id,
          itemId: i.itemId,
          transferQuantity: i.transferQuantity.toFixed(2),
          serialNumber: i.serialNumber || null,
          batchNumber: i.batchNumber || null,
        })),
      );
      return trf;
    });
  },

  async dispatchTransfer(transferId: string, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [trf] = await tx
        .select()
        .from(inventoryStockTransfers)
        .where(eq(inventoryStockTransfers.id, transferId))
        .limit(1);
      if (!trf) throw new NotFoundError('Stock transfer not found');
      if (!['draft', 'pending_approval', 'approved'].includes(trf.status)) {
        throw new ConflictError(`Transfer in status '${trf.status}' cannot be dispatched`);
      }

      const lines = await tx
        .select()
        .from(inventoryStockTransferItems)
        .where(eq(inventoryStockTransferItems.transferId, transferId));

      for (const l of lines) {
        const mov = await applyStockMovementInTx(
          tx,
          {
            movementType: 'stock_out',
            subType: 'transfer_dispatch_in_transit',
            idempotencyKey: `trf-out:${trf.id}:${l.id}`,
            itemId: l.itemId,
            warehouseId: trf.sourceWarehouseId,
            quantity: Number(l.transferQuantity),
            serialNumber: l.serialNumber || undefined,
            batchNumber: l.batchNumber || undefined,
            referenceNo: trf.transferNumber,
            reason: `Dispatched in-transit to destination warehouse`,
            entityType: 'stock_transfer',
            entityId: trf.id,
          },
          actorUserId,
        );

        const destBal = await lockOrCreateBalance(tx, l.itemId, trf.destinationWarehouseId);
        await tx
          .update(stockBalances)
          .set({
            inTransitQty: round2(destBal.inTransitQty + Number(l.transferQuantity)).toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(stockBalances.id, destBal.id));

        await tx
          .update(inventoryStockTransferItems)
          .set({ outMovementId: mov?.id ?? null })
          .where(eq(inventoryStockTransferItems.id, l.id));
      }

      const [updated] = await tx
        .update(inventoryStockTransfers)
        .set({
          status: 'dispatched',
          approvedByUserId: trf.approvedByUserId ?? actorUserId,
          dispatchedByUserId: actorUserId,
          dispatchedAt: new Date(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(inventoryStockTransfers.id, transferId))
        .returning();
      return updated;
    });
  },

  async receiveTransfer(
    transferId: string,
    input: ReceiveStockTransferInput,
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [trf] = await tx
        .select()
        .from(inventoryStockTransfers)
        .where(eq(inventoryStockTransfers.id, transferId))
        .limit(1);
      if (!trf) throw new NotFoundError('Stock transfer not found');
      if (!['dispatched', 'partially_received'].includes(trf.status)) {
        throw new ConflictError(`Transfer in status '${trf.status}' cannot be received`);
      }

      const allLines = await tx
        .select()
        .from(inventoryStockTransferItems)
        .where(eq(inventoryStockTransferItems.transferId, transferId));
      const lineMap = new Map(allLines.map((l) => [l.id, l]));

      for (const reqLine of input.items) {
        const line = lineMap.get(reqLine.transferItemId);
        if (!line) throw new NotFoundError('Transfer item line not found');

        const evalRes = evaluateTransferReceipt({
          transferQty: Number(line.transferQuantity),
          alreadyReceivedQty: Number(line.receivedQuantity),
          alreadyDamagedQty: Number(line.damagedQuantity),
          alreadyShortageQty: Number(line.shortageQuantity),
          incomingReceivedQty: reqLine.receivedQuantity,
          incomingDamagedQty: reqLine.damagedQuantity,
          incomingShortageQty: reqLine.shortageQuantity,
        });
        if (!evalRes.valid) throw new BadRequestError(evalRes.message);

        const settledDelta = round2(
          reqLine.receivedQuantity + reqLine.damagedQuantity + reqLine.shortageQuantity,
        );
        const destBal = await lockOrCreateBalance(tx, line.itemId, trf.destinationWarehouseId);
        await tx
          .update(stockBalances)
          .set({
            inTransitQty: round2(Math.max(0, destBal.inTransitQty - settledDelta)).toFixed(2),
            damagedQty: round2(destBal.damagedQty + reqLine.damagedQuantity).toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(stockBalances.id, destBal.id));

        let inMovId: string | null = line.inMovementId;
        if (reqLine.receivedQuantity > 0) {
          const mov = await applyStockMovementInTx(
            tx,
            {
              movementType: 'stock_in',
              subType: 'transfer_receive',
              idempotencyKey: `trf-in:${trf.id}:${line.id}:${Number(line.receivedQuantity) + reqLine.receivedQuantity}`,
              itemId: line.itemId,
              warehouseId: trf.destinationWarehouseId,
              quantity: reqLine.receivedQuantity,
              serialNumber: line.serialNumber || undefined,
              batchNumber: line.batchNumber || undefined,
              referenceNo: trf.transferNumber,
              reason: `Received from transfer ${trf.transferNumber}`,
              entityType: 'stock_transfer',
              entityId: trf.id,
            },
            actorUserId,
          );
          inMovId = mov?.id ?? inMovId;
        }

        await tx
          .update(inventoryStockTransferItems)
          .set({
            receivedQuantity: round2(Number(line.receivedQuantity) + reqLine.receivedQuantity).toFixed(2),
            damagedQuantity: round2(Number(line.damagedQuantity) + reqLine.damagedQuantity).toFixed(2),
            shortageQuantity: round2(Number(line.shortageQuantity) + reqLine.shortageQuantity).toFixed(2),
            inMovementId: inMovId,
          })
          .where(eq(inventoryStockTransferItems.id, line.id));
      }

      const refreshedLines = await tx
        .select()
        .from(inventoryStockTransferItems)
        .where(eq(inventoryStockTransferItems.transferId, transferId));
      const fullyReceived = refreshedLines.every(
        (l) =>
          round2(
            Number(l.receivedQuantity) + Number(l.damagedQuantity) + Number(l.shortageQuantity),
          ) >=
          Number(l.transferQuantity) - 0.001,
      );

      const [updated] = await tx
        .update(inventoryStockTransfers)
        .set({
          status: fullyReceived ? 'received' : 'partially_received',
          receivedByUserId: actorUserId,
          receivedAt: new Date(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(inventoryStockTransfers.id, transferId))
        .returning();
      return updated;
    });
  },

  // =========================================================================
  // 4. STOCK ADJUSTMENTS (MANDATORY APPROVAL + REVERSAL SUPPORT)
  // =========================================================================
  async listAdjustments(): Promise<StockAdjustmentRecord[]> {
    const db = getDb();
    const rows = await db
      .select({
        adj: inventoryStockAdjustments,
        whName: warehouses.name,
        itemSku: items.sku,
        itemName: items.name,
      })
      .from(inventoryStockAdjustments)
      .innerJoin(warehouses, eq(inventoryStockAdjustments.warehouseId, warehouses.id))
      .innerJoin(items, eq(inventoryStockAdjustments.itemId, items.id))
      .orderBy(desc(inventoryStockAdjustments.createdAt))
      .limit(100);

    return rows.map((r) => ({
      id: r.adj.id,
      adjustmentNumber: r.adj.adjustmentNumber,
      warehouseId: r.adj.warehouseId,
      warehouseName: r.whName,
      itemId: r.adj.itemId,
      itemSku: r.itemSku,
      itemName: r.itemName,
      systemQuantity: r.adj.systemQuantity,
      physicalQuantity: r.adj.physicalQuantity,
      differenceQuantity: r.adj.differenceQuantity,
      reasonCode: r.adj.reasonCode,
      reasonNotes: r.adj.reasonNotes,
      status: r.adj.status,
      createdAt: r.adj.createdAt.toISOString(),
    }));
  },

  async createAdjustment(
    input: CreateStockAdjustmentInput,
    actorUserId: string,
    canApprove: boolean,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const bal = await lockOrCreateBalance(tx, input.itemId, input.warehouseId);
      const diff = round2(input.physicalQuantity - bal.quantityOnHand);
      if (Math.abs(diff) < 0.001) {
        throw new BadRequestError('Physical quantity equals current system stock; no adjustment required');
      }

      const adjustmentNumber = await generateSeqNumber(
        tx,
        73007,
        'ADJ',
        tx.select({ count: sql<number>`count(*)::int` }).from(inventoryStockAdjustments),
      );
      const approveNow = Boolean(input.autoApproveNow && canApprove);

      const [adj] = await tx
        .insert(inventoryStockAdjustments)
        .values({
          adjustmentNumber,
          warehouseId: input.warehouseId,
          itemId: input.itemId,
          systemQuantity: bal.quantityOnHand.toFixed(2),
          physicalQuantity: input.physicalQuantity.toFixed(2),
          differenceQuantity: diff.toFixed(2),
          reasonCode: input.reasonCode,
          reasonNotes: input.reasonNotes,
          attachmentMediaId: input.attachmentMediaId || null,
          status: approveNow ? 'approved' : 'pending_approval',
          approvedByUserId: approveNow ? actorUserId : null,
          approvedAt: approveNow ? new Date() : null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      if (approveNow && adj) {
        const mov = await applyStockMovementInTx(
          tx,
          {
            movementType: 'adjustment',
            adjustmentDirection: diff > 0 ? 'increase' : 'decrease',
            idempotencyKey: `adj:${adj.id}`,
            itemId: input.itemId,
            warehouseId: input.warehouseId,
            quantity: Math.abs(diff),
            referenceNo: adjustmentNumber,
            reason: `${input.reasonCode}: ${input.reasonNotes}`,
            entityType: 'stock_adjustment',
            entityId: adj.id,
          },
          actorUserId,
        );
        await tx
          .update(inventoryStockAdjustments)
          .set({ movementId: mov?.id ?? null })
          .where(eq(inventoryStockAdjustments.id, adj.id));
      }

      return adj;
    });
  },

  async decideAdjustment(
    adjustmentId: string,
    input: DecideStockAdjustmentInput,
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [adj] = await tx
        .select()
        .from(inventoryStockAdjustments)
        .where(eq(inventoryStockAdjustments.id, adjustmentId))
        .limit(1);
      if (!adj) throw new NotFoundError('Stock adjustment not found');

      if (input.decision === 'reverse') {
        if (adj.status !== 'approved' || !adj.movementId) {
          throw new ConflictError('Only approved adjustments with posted movements can be reversed');
        }
        const revMov = await applyStockMovementInTx(
          tx,
          {
            movementType: 'reversal',
            reversalOfMovementId: adj.movementId,
            idempotencyKey: `adj-rev:${adj.id}`,
            itemId: adj.itemId,
            warehouseId: adj.warehouseId,
            quantity: Math.abs(Number(adj.differenceQuantity)),
            referenceNo: adj.adjustmentNumber,
            reason: input.remarks || `Reversal of ${adj.adjustmentNumber}`,
            entityType: 'stock_adjustment',
            entityId: adj.id,
          },
          actorUserId,
        );
        const [upd] = await tx
          .update(inventoryStockAdjustments)
          .set({
            status: 'reversed',
            reversalMovementId: revMov?.id ?? null,
            decisionRemarks: input.remarks || null,
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(eq(inventoryStockAdjustments.id, adjustmentId))
          .returning();
        return upd;
      }

      if (adj.status !== 'pending_approval') {
        throw new ConflictError(`Adjustment in status '${adj.status}' is already finalized`);
      }

      if (input.decision === 'reject') {
        const [upd] = await tx
          .update(inventoryStockAdjustments)
          .set({
            status: 'rejected',
            decisionRemarks: input.remarks || 'Rejected',
            approvedByUserId: actorUserId,
            approvedAt: new Date(),
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(eq(inventoryStockAdjustments.id, adjustmentId))
          .returning();
        return upd;
      }

      const diff = Number(adj.differenceQuantity);
      const mov = await applyStockMovementInTx(
        tx,
        {
          movementType: 'adjustment',
          adjustmentDirection: diff > 0 ? 'increase' : 'decrease',
          idempotencyKey: `adj:${adj.id}`,
          itemId: adj.itemId,
          warehouseId: adj.warehouseId,
          quantity: Math.abs(diff),
          referenceNo: adj.adjustmentNumber,
          reason: `${adj.reasonCode}: ${adj.reasonNotes}`,
          entityType: 'stock_adjustment',
          entityId: adj.id,
        },
        actorUserId,
      );

      const [upd] = await tx
        .update(inventoryStockAdjustments)
        .set({
          status: 'approved',
          movementId: mov?.id ?? null,
          approvedByUserId: actorUserId,
          approvedAt: new Date(),
          decisionRemarks: input.remarks || null,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(inventoryStockAdjustments.id, adjustmentId))
        .returning();
      return upd;
    });
  },

  // =========================================================================
  // 5. MATERIAL RESERVATIONS
  // =========================================================================
  async listReservations(): Promise<MaterialReservationRecord[]> {
    const db = getDb();
    const rows = await db
      .select({
        rsv: inventoryReservations,
        whName: warehouses.name,
        taskNumber: tasks.taskNumber,
        customerName: customers.companyName,
        siteName: sites.siteName,
      })
      .from(inventoryReservations)
      .innerJoin(warehouses, eq(inventoryReservations.warehouseId, warehouses.id))
      .leftJoin(tasks, eq(inventoryReservations.taskId, tasks.id))
      .leftJoin(customers, eq(inventoryReservations.customerId, customers.id))
      .leftJoin(sites, eq(inventoryReservations.siteId, sites.id))
      .orderBy(desc(inventoryReservations.createdAt))
      .limit(100);

    if (rows.length === 0) return [];
    const lines = await db
      .select({
        l: inventoryReservationItems,
        itemSku: items.sku,
        itemName: items.name,
      })
      .from(inventoryReservationItems)
      .innerJoin(items, eq(inventoryReservationItems.itemId, items.id))
      .where(inArray(inventoryReservationItems.reservationId, rows.map((r) => r.rsv.id)));

    const lineMap = new Map<string, MaterialReservationRecord['items']>();
    for (const lr of lines) {
      const list = lineMap.get(lr.l.reservationId) ?? [];
      list.push({
        id: lr.l.id,
        itemId: lr.l.itemId,
        itemSku: lr.itemSku,
        itemName: lr.itemName,
        requiredQuantity: lr.l.requiredQuantity,
        issuedQuantity: lr.l.issuedQuantity,
        releasedQuantity: lr.l.releasedQuantity,
      });
      lineMap.set(lr.l.reservationId, list);
    }

    return rows.map((r) => ({
      id: r.rsv.id,
      reservationNumber: r.rsv.reservationNumber,
      warehouseId: r.rsv.warehouseId,
      warehouseName: r.whName,
      taskId: r.rsv.taskId,
      taskNumber: r.taskNumber ?? null,
      customerId: r.rsv.customerId,
      customerName: r.customerName ?? null,
      siteName: r.siteName ?? null,
      expectedUsageDate: r.rsv.expectedUsageDate,
      expiryDate: r.rsv.expiryDate,
      status: r.rsv.status,
      items: lineMap.get(r.rsv.id) ?? [],
      createdAt: r.rsv.createdAt.toISOString(),
    }));
  },

  async createReservation(input: CreateMaterialReservationInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const reservationNumber = await generateSeqNumber(
        tx,
        73008,
        'RSV',
        tx.select({ count: sql<number>`count(*)::int` }).from(inventoryReservations),
      );

      for (const reqLine of input.items) {
        const bal = await lockOrCreateBalance(tx, reqLine.itemId, input.warehouseId);
        const avail = computeAvailableStock({
          quantityOnHand: bal.quantityOnHand,
          reservedQty: bal.reservedQty,
        });
        if (avail < reqLine.requiredQuantity) {
          throw new BadRequestError(
            `Cannot reserve ${reqLine.requiredQuantity} units; available unreserved stock is ${avail}`,
          );
        }
        await tx
          .update(stockBalances)
          .set({
            reservedQty: round2(bal.reservedQty + reqLine.requiredQuantity).toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(stockBalances.id, bal.id));
      }

      const [rsv] = await tx
        .insert(inventoryReservations)
        .values({
          reservationNumber,
          warehouseId: input.warehouseId,
          taskId: input.taskId || null,
          customerId: input.customerId || null,
          siteId: input.siteId || null,
          elevatorId: input.elevatorId || null,
          expectedUsageDate: input.expectedUsageDate || null,
          expiryDate: input.expiryDate || null,
          status: 'active',
          notes: input.notes || null,
          approvedByUserId: actorUserId,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      await tx.insert(inventoryReservationItems).values(
        input.items.map((l) => ({
          reservationId: rsv!.id,
          itemId: l.itemId,
          requiredQuantity: l.requiredQuantity.toFixed(2),
        })),
      );
      return rsv;
    });
  },

  async releaseReservation(reservationId: string, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [rsv] = await tx
        .select()
        .from(inventoryReservations)
        .where(eq(inventoryReservations.id, reservationId))
        .limit(1);
      if (!rsv) throw new NotFoundError('Reservation not found');
      if (!['active', 'partially_issued'].includes(rsv.status)) {
        throw new ConflictError(`Reservation in status '${rsv.status}' cannot be released`);
      }

      const lines = await tx
        .select()
        .from(inventoryReservationItems)
        .where(eq(inventoryReservationItems.reservationId, reservationId));
      for (const l of lines) {
        const remaining = round2(
          Math.max(
            0,
            Number(l.requiredQuantity) - Number(l.issuedQuantity) - Number(l.releasedQuantity),
          ),
        );
        if (remaining > 0) {
          const bal = await lockOrCreateBalance(tx, l.itemId, rsv.warehouseId);
          await tx
            .update(stockBalances)
            .set({
              reservedQty: round2(Math.max(0, bal.reservedQty - remaining)).toFixed(2),
              updatedAt: new Date(),
            })
            .where(eq(stockBalances.id, bal.id));

          await tx
            .update(inventoryReservationItems)
            .set({ releasedQuantity: round2(Number(l.releasedQuantity) + remaining).toFixed(2) })
            .where(eq(inventoryReservationItems.id, l.id));
        }
      }

      const [upd] = await tx
        .update(inventoryReservations)
        .set({ status: 'released', updatedBy: actorUserId, updatedAt: new Date() })
        .where(eq(inventoryReservations.id, reservationId))
        .returning();
      return upd;
    });
  },

  async convertReservationToIssue(reservationId: string, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [rsv] = await tx
        .select()
        .from(inventoryReservations)
        .where(eq(inventoryReservations.id, reservationId))
        .limit(1);
      if (!rsv) throw new NotFoundError('Reservation not found');
      if (!['active', 'partially_issued'].includes(rsv.status)) {
        throw new ConflictError(`Reservation in status '${rsv.status}' cannot be converted`);
      }

      const lines = await tx
        .select()
        .from(inventoryReservationItems)
        .where(eq(inventoryReservationItems.reservationId, reservationId));

      // Release reserve lock first inside transaction, then post allocation
      const issueLinesInput: Array<{ itemId: string; qty: number }> = [];
      for (const l of lines) {
        const remaining = round2(
          Math.max(
            0,
            Number(l.requiredQuantity) - Number(l.issuedQuantity) - Number(l.releasedQuantity),
          ),
        );
        if (remaining <= 0) continue;
        const bal = await lockOrCreateBalance(tx, l.itemId, rsv.warehouseId);
        await tx
          .update(stockBalances)
          .set({
            reservedQty: round2(Math.max(0, bal.reservedQty - remaining)).toFixed(2),
            updatedAt: new Date(),
          })
          .where(eq(stockBalances.id, bal.id));
        await tx
          .update(inventoryReservationItems)
          .set({ issuedQuantity: round2(Number(l.issuedQuantity) + remaining).toFixed(2) })
          .where(eq(inventoryReservationItems.id, l.id));
        issueLinesInput.push({ itemId: l.itemId, qty: remaining });
      }

      if (issueLinesInput.length === 0) {
        throw new BadRequestError('No remaining reserved quantity to convert');
      }

      const issueNumber = await generateSeqNumber(
        tx,
        73004,
        'MI',
        tx.select({ count: sql<number>`count(*)::int` }).from(inventoryMaterialIssues),
      );
      const [issue] = await tx
        .insert(inventoryMaterialIssues)
        .values({
          issueNumber,
          issueType: rsv.taskId ? 'project' : 'site',
          issueDate: new Date().toISOString().slice(0, 10),
          warehouseId: rsv.warehouseId,
          customerId: rsv.customerId,
          siteId: rsv.siteId,
          elevatorId: rsv.elevatorId,
          taskId: rsv.taskId,
          purpose: `Converted from reservation ${rsv.reservationNumber}`,
          status: 'issued',
          approvedByUserId: actorUserId,
          approvedAt: new Date(),
          issuedByUserId: actorUserId,
          issuedAt: new Date(),
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      for (const il of issueLinesInput) {
        const [itemRow] = await tx
          .select({ unitCost: items.unitCost })
          .from(items)
          .where(eq(items.id, il.itemId))
          .limit(1);
        const [createdLine] = await tx
          .insert(inventoryMaterialIssueItems)
          .values({
            materialIssueId: issue!.id,
            itemId: il.itemId,
            requestedQuantity: il.qty.toFixed(2),
            approvedQuantity: il.qty.toFixed(2),
            issuedQuantity: il.qty.toFixed(2),
            unitCost: itemRow?.unitCost ?? '0.00',
          })
          .returning();

        const mov = await applyStockMovementInTx(
          tx,
          {
            movementType: 'allocation',
            subType: 'reservation_converted_issue',
            idempotencyKey: `rsv-conv:${rsv.id}:${createdLine!.id}`,
            itemId: il.itemId,
            warehouseId: rsv.warehouseId,
            taskId: rsv.taskId,
            customerId: rsv.customerId,
            siteId: rsv.siteId,
            elevatorId: rsv.elevatorId,
            quantity: il.qty,
            referenceNo: issueNumber,
            reason: `Converted reservation ${rsv.reservationNumber}`,
            entityType: 'material_issue',
            entityId: issue!.id,
          },
          actorUserId,
        );
        await tx
          .update(inventoryMaterialIssueItems)
          .set({ movementId: mov?.id ?? null })
          .where(eq(inventoryMaterialIssueItems.id, createdLine!.id));
      }

      await tx
        .update(inventoryReservations)
        .set({
          status: 'converted',
          convertedIssueId: issue!.id,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(inventoryReservations.id, reservationId));

      return issue;
    });
  },

  // =========================================================================
  // 6. SERIAL & BATCH TRACKING
  // =========================================================================
  async listSerialBatches(query?: {
    itemId?: string;
    warehouseId?: string;
    status?: string;
  }): Promise<SerialBatchRecord[]> {
    const db = getDb();
    const conditions: SQL[] = [];
    if (query?.itemId) conditions.push(eq(inventorySerialBatches.itemId, query.itemId));
    if (query?.warehouseId) conditions.push(eq(inventorySerialBatches.warehouseId, query.warehouseId));
    if (query?.status && query.status !== 'all') {
      conditions.push(eq(inventorySerialBatches.status, query.status as never));
    }

    const rows = await db
      .select({
        s: inventorySerialBatches,
        itemSku: items.sku,
        itemName: items.name,
        trackingType: items.trackingType,
        whName: warehouses.name,
        empName: employees.fullName,
        custName: customers.companyName,
        siteName: sites.siteName,
        elvCode: elevators.elevatorCode,
      })
      .from(inventorySerialBatches)
      .innerJoin(items, eq(inventorySerialBatches.itemId, items.id))
      .leftJoin(warehouses, eq(inventorySerialBatches.warehouseId, warehouses.id))
      .leftJoin(employees, eq(inventorySerialBatches.assignedEmployeeId, employees.id))
      .leftJoin(customers, eq(inventorySerialBatches.customerId, customers.id))
      .leftJoin(sites, eq(inventorySerialBatches.siteId, sites.id))
      .leftJoin(elevators, eq(inventorySerialBatches.elevatorId, elevators.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(inventorySerialBatches.createdAt))
      .limit(150);

    return rows.map((r) => ({
      id: r.s.id,
      itemId: r.s.itemId,
      itemSku: r.itemSku,
      itemName: r.itemName,
      trackingType: r.trackingType,
      serialNumber: r.s.serialNumber,
      batchNumber: r.s.batchNumber,
      warehouseId: r.s.warehouseId,
      warehouseName: r.whName ?? null,
      assignedEmployeeName: r.empName ?? null,
      customerName: r.custName ?? null,
      siteName: r.siteName ?? null,
      elevatorCode: r.elvCode ?? null,
      warrantyEndDate: r.s.warrantyEndDate,
      status: r.s.status,
      createdAt: r.s.createdAt.toISOString(),
    }));
  },

  async createSerialBatch(input: CreateSerialBatchInput, actorUserId: string) {
    const db = getDb();
    if (!input.serialNumber && !input.batchNumber) {
      throw new BadRequestError('Provide either Serial Number or Batch Number');
    }
    if (input.serialNumber) {
      const [dup] = await db
        .select({ id: inventorySerialBatches.id })
        .from(inventorySerialBatches)
        .where(
          and(
            eq(inventorySerialBatches.itemId, input.itemId),
            eq(inventorySerialBatches.serialNumber, input.serialNumber.trim()),
          ),
        )
        .limit(1);
      if (dup) {
        throw new ConflictError(
          `Serial number '${input.serialNumber}' already exists for this item`,
        );
      }
    }

    const [created] = await db
      .insert(inventorySerialBatches)
      .values({
        itemId: input.itemId,
        serialNumber: input.serialNumber?.trim() || null,
        batchNumber: input.batchNumber?.trim() || null,
        warehouseId: input.warehouseId || null,
        supplierId: input.supplierId || null,
        manufacturingDate: input.manufacturingDate || null,
        purchaseDate: input.purchaseDate || null,
        warrantyStartDate: input.warrantyStartDate || null,
        warrantyEndDate: input.warrantyEndDate || null,
        status: input.status,
        lifecycleHistory: [
          {
            date: new Date().toISOString().slice(0, 10),
            event: `Registered (${input.status})`,
            actor: actorUserId,
          },
        ],
        notes: input.notes || null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async updateSerialBatchStatus(
    id: string,
    input: UpdateSerialBatchStatusInput,
    actorUserId: string,
  ) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(inventorySerialBatches)
      .where(eq(inventorySerialBatches.id, id))
      .limit(1);
    if (!existing) throw new NotFoundError('Serial/batch record not found');

    const history = [
      ...(existing.lifecycleHistory ?? []),
      {
        date: new Date().toISOString().slice(0, 10),
        event: `${existing.status} -> ${input.status}`,
        actor: actorUserId,
        notes: input.notes || undefined,
      },
    ];

    const [updated] = await db
      .update(inventorySerialBatches)
      .set({
        status: input.status,
        ...(input.warehouseId !== undefined ? { warehouseId: input.warehouseId || null } : {}),
        ...(input.assignedEmployeeId !== undefined
          ? { assignedEmployeeId: input.assignedEmployeeId || null }
          : {}),
        ...(input.customerId !== undefined ? { customerId: input.customerId || null } : {}),
        ...(input.siteId !== undefined ? { siteId: input.siteId || null } : {}),
        ...(input.elevatorId !== undefined ? { elevatorId: input.elevatorId || null } : {}),
        ...(input.installationDate !== undefined
          ? { installationDate: input.installationDate || null }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
        lifecycleHistory: history,
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(inventorySerialBatches.id, id))
      .returning();
    return updated;
  },

  // =========================================================================
  // 7. TOOLS & EQUIPMENT (REUSABLE ASSET TRACKING WITHOUT CONSUMPTION)
  // =========================================================================
  async listTools(scope?: InventoryAccessScope): Promise<InventoryToolRecord[]> {
    const db = getDb();
    const conditions: SQL[] = [];
    if (scope && !scope.isFullInventoryAccess && scope.ownEmployeeId) {
      conditions.push(eq(inventoryTools.assignedEmployeeId, scope.ownEmployeeId));
    }

    const rows = await db
      .select({
        tool: inventoryTools,
        whName: warehouses.name,
        empName: employees.fullName,
      })
      .from(inventoryTools)
      .innerJoin(warehouses, eq(inventoryTools.warehouseId, warehouses.id))
      .leftJoin(employees, eq(inventoryTools.assignedEmployeeId, employees.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(inventoryTools.createdAt));

    return rows.map((r) => ({
      id: r.tool.id,
      toolCode: r.tool.toolCode,
      toolName: r.tool.toolName,
      categoryName: r.tool.categoryName,
      serialNumber: r.tool.serialNumber,
      purchaseCost: r.tool.purchaseCost,
      warehouseId: r.tool.warehouseId,
      warehouseName: r.whName,
      assignedEmployeeId: r.tool.assignedEmployeeId,
      assignedEmployeeName: r.empName ?? null,
      expectedReturnDate: r.tool.expectedReturnDate,
      condition: r.tool.condition,
      nextMaintenanceDate: r.tool.nextMaintenanceDate,
      status: r.tool.status,
      createdAt: r.tool.createdAt.toISOString(),
    }));
  },

  async createTool(input: CreateInventoryToolInput, actorUserId: string) {
    const db = getDb();
    const [dup] = await db
      .select({ id: inventoryTools.id })
      .from(inventoryTools)
      .where(eq(inventoryTools.toolCode, input.toolCode))
      .limit(1);
    if (dup) throw new ConflictError(`Tool code '${input.toolCode}' already exists`);

    const [created] = await db
      .insert(inventoryTools)
      .values({
        toolCode: input.toolCode,
        toolName: input.toolName,
        categoryName: input.categoryName || null,
        serialNumber: input.serialNumber || null,
        purchaseDate: input.purchaseDate || null,
        purchaseCost: input.purchaseCost.toFixed(2),
        warehouseId: input.warehouseId,
        condition: input.condition,
        nextMaintenanceDate: input.nextMaintenanceDate || null,
        status: 'available',
        notes: input.notes || null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async assignTool(toolId: string, input: AssignToolInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [tool] = await tx
        .select()
        .from(inventoryTools)
        .where(eq(inventoryTools.id, toolId))
        .limit(1);
      if (!tool) throw new NotFoundError('Tool not found');
      if (tool.status !== 'available') {
        throw new ConflictError(`Tool '${tool.toolCode}' is currently '${tool.status}'`);
      }

      const [emp] = await tx
        .select({ id: employees.id })
        .from(employees)
        .where(and(eq(employees.id, input.employeeId), isNull(employees.deletedAt)))
        .limit(1);
      if (!emp) throw new NotFoundError('Employee not found');

      const todayStr = new Date().toISOString().slice(0, 10);
      await tx.insert(inventoryToolAssignments).values({
        toolId: tool.id,
        employeeId: input.employeeId,
        warehouseId: tool.warehouseId,
        issuedDate: todayStr,
        expectedReturnDate: input.expectedReturnDate || null,
        conditionOnIssue: input.conditionOnIssue,
        isReturned: false,
        notes: input.notes || null,
        createdBy: actorUserId,
      });

      const [updated] = await tx
        .update(inventoryTools)
        .set({
          assignedEmployeeId: input.employeeId,
          issueDate: todayStr,
          expectedReturnDate: input.expectedReturnDate || null,
          actualReturnDate: null,
          condition: input.conditionOnIssue,
          status: 'assigned',
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(inventoryTools.id, toolId))
        .returning();
      return updated;
    });
  },

  async returnTool(toolId: string, input: ReturnToolInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [tool] = await tx
        .select()
        .from(inventoryTools)
        .where(eq(inventoryTools.id, toolId))
        .limit(1);
      if (!tool) throw new NotFoundError('Tool not found');
      if (tool.status !== 'assigned') {
        throw new ConflictError(`Tool '${tool.toolCode}' is not currently assigned`);
      }

      const todayStr = new Date().toISOString().slice(0, 10);
      await tx
        .update(inventoryToolAssignments)
        .set({
          actualReturnDate: todayStr,
          conditionOnReturn: input.conditionOnReturn,
          isReturned: true,
        })
        .where(
          and(
            eq(inventoryToolAssignments.toolId, toolId),
            eq(inventoryToolAssignments.isReturned, false),
          ),
        );

      const [updated] = await tx
        .update(inventoryTools)
        .set({
          warehouseId: input.warehouseId,
          assignedEmployeeId: null,
          actualReturnDate: todayStr,
          condition: input.conditionOnReturn,
          status: input.status,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(inventoryTools.id, toolId))
        .returning();
      return updated;
    });
  },
};
