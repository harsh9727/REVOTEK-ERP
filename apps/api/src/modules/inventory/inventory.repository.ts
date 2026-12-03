import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type {
  CreateInventoryItemInput,
  CreateItemCategoryInput,
  CreateUnitInput,
  CreateWarehouseInput,
  InventoryItemDetail,
  InventoryItemRecord,
  InventoryReportQuery,
  ItemCategoryItem,
  ListInventoryItemsQuery,
  ListStockLedgerQuery,
  StockLedgerEntry,
  StockMovementActionInput,
  UnitItem,
  UpdateInventoryItemInput,
  UpdateItemCategoryInput,
  UpdateUnitInput,
  UpdateWarehouseInput,
  WarehouseItem,
  WarehouseStockBalanceItem,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  employeeAssetAllocations,
  goodsReceipts,
  inventorySerialBatches,
  itemCategories,
  items,
  purchaseOrderItems,
  purchaseOrders,
  purchaseReturns,
  stockBalances,
  stockMovements,
  suppliers,
  taskMaterialRequests,
  units,
  warehouses,
} from '../../db/schema/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { assertInventoryItemDeletable } from '../../shared/guards/crud-guards.js';
import { getInventorySettings } from './inventory-seed.helper.js';
import { computeAvailableStock, computeWeightedAverageCost } from './inventory.utils.js';

export type DbTx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export async function generateNextMovementNumber(tx: DbTx): Promise<string> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(73001)`);
  const year = new Date().getUTCFullYear();
  const [countRow] = await tx.select({ count: sql<number>`count(*)::int` }).from(stockMovements);
  const recent = await tx
    .select({ num: stockMovements.movementNumber })
    .from(stockMovements)
    .orderBy(desc(stockMovements.createdAt))
    .limit(40);
  let maxSeq = 0;
  for (const r of recent) {
    const m = /(\d+)$/.exec(r.num);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  const next = Math.max(maxSeq, countRow?.count ?? 0) + 1;
  return `STK-${year}-${String(next).padStart(5, '0')}`;
}

export async function generateNextItemSku(tx: DbTx): Promise<string> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(73002)`);
  const [countRow] = await tx.select({ count: sql<number>`count(*)::int` }).from(items);
  const recent = await tx
    .select({ sku: items.sku })
    .from(items)
    .orderBy(desc(items.createdAt))
    .limit(40);
  let maxSeq = 0;
  for (const r of recent) {
    const m = /^ITEM-(\d+)$/.exec(r.sku);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  const next = Math.max(maxSeq, countRow?.count ?? 0) + 1;
  return `ITEM-${String(next).padStart(4, '0')}`;
}

export async function lockOrCreateBalance(tx: DbTx, itemId: string, warehouseId: string) {
  await tx
    .insert(stockBalances)
    .values({
      itemId,
      warehouseId,
      quantityOnHand: '0',
      reservedQty: '0',
      damagedQty: '0',
      inTransitQty: '0',
      avgUnitCost: '0',
    })
    .onConflictDoNothing();

  const res = await tx.execute(sql`
    SELECT id, item_id, warehouse_id, quantity_on_hand, reserved_qty, damaged_qty, in_transit_qty, avg_unit_cost
    FROM stock_balances
    WHERE item_id = ${itemId} AND warehouse_id = ${warehouseId}
    FOR UPDATE
  `);
  const row = res.rows[0] as
    | {
        id: string;
        item_id: string;
        warehouse_id: string;
        quantity_on_hand: string;
        reserved_qty: string;
        damaged_qty: string;
        in_transit_qty: string;
        avg_unit_cost: string;
      }
    | undefined;
  if (!row) throw new Error('Failed to acquire lock on stock_balances');

  return {
    id: row.id,
    quantityOnHand: Number(row.quantity_on_hand || '0'),
    reservedQty: Number(row.reserved_qty || '0'),
    damagedQty: Number(row.damaged_qty || '0'),
    inTransitQty: Number(row.in_transit_qty || '0'),
    avgUnitCost: Number(row.avg_unit_cost || '0'),
  };
}

export type ExtendedStockMovementInput = StockMovementActionInput & {
  subType?: string;
  entityType?: string;
  entityId?: string;
  damagedDelta?: number;
};

export async function applyStockMovementInTx(
  tx: DbTx,
  input: ExtendedStockMovementInput,
  actorUserId: string,
) {
  if (input.idempotencyKey) {
    const [existingMov] = await tx
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existingMov) return existingMov;
  }

  const settings = await getInventorySettings();

  const [item] = await tx
    .select()
    .from(items)
    .where(and(eq(items.id, input.itemId), isNull(items.deletedAt)))
    .limit(1);
  if (!item) throw new NotFoundError('Inventory item not found');
  if (!item.isActive) throw new ConflictError(`Inventory item '${item.sku}' is inactive/archived`);

  const [wh] = await tx
    .select()
    .from(warehouses)
    .where(eq(warehouses.id, input.warehouseId))
    .limit(1);
  if (!wh) throw new NotFoundError('Warehouse not found');
  if (!wh.isActive) throw new ConflictError(`Warehouse '${wh.name}' is inactive`);

  let targetWh: typeof wh | null = null;
  if (input.movementType === 'transfer') {
    if (!input.targetWarehouseId || input.targetWarehouseId === input.warehouseId) {
      throw new BadRequestError('Select a different destination warehouse for transfer');
    }
    const [tWh] = await tx
      .select()
      .from(warehouses)
      .where(eq(warehouses.id, input.targetWarehouseId))
      .limit(1);
    if (!tWh) throw new NotFoundError('Destination warehouse not found');
    if (!tWh.isActive) throw new ConflictError(`Destination warehouse '${tWh.name}' is inactive`);
    targetWh = tWh;
  }

  // Acquire deterministic lock order when two warehouses are involved to prevent deadlocks
  const isTransfer = input.movementType === 'transfer' && Boolean(targetWh);
  const firstWhId =
    isTransfer && input.targetWarehouseId && input.targetWarehouseId < input.warehouseId
      ? input.targetWarehouseId
      : input.warehouseId;
  const secondWhId =
    isTransfer && firstWhId !== input.warehouseId ? input.warehouseId : input.targetWarehouseId;

  const firstBal = await lockOrCreateBalance(tx, input.itemId, firstWhId);
  const secondBal =
    isTransfer && secondWhId ? await lockOrCreateBalance(tx, input.itemId, secondWhId) : null;

  const sourceBal = firstWhId === input.warehouseId ? firstBal : secondBal!;
  const targetBal = isTransfer ? (firstWhId === input.warehouseId ? secondBal! : firstBal) : null;

  const currentQty = sourceBal.quantityOnHand;
  const availableQty = computeAvailableStock({
    quantityOnHand: currentQty,
    reservedQty: sourceBal.reservedQty,
  });
  const incomingCost = round2(input.unitCost ?? Number(item.unitCost || '0'));
  const unitCostStr = incomingCost.toFixed(2);

  // Inward or Increase Adjustment
  if (
    input.movementType === 'stock_in' ||
    (input.movementType === 'adjustment' && input.adjustmentDirection === 'increase')
  ) {
    const nextQty = round2(currentQty + input.quantity);
    const nextWac =
      settings.valuationMethod === 'weighted_average' && settings.autoUpdateUnitCostOnGrn
        ? computeWeightedAverageCost({
            currentQty,
            currentUnitCost: sourceBal.avgUnitCost > 0 ? sourceBal.avgUnitCost : Number(item.unitCost),
            incomingQty: input.quantity,
            incomingUnitCost: incomingCost,
          })
        : incomingCost;

    await tx
      .update(stockBalances)
      .set({
        quantityOnHand: nextQty.toFixed(2),
        avgUnitCost: nextWac.toFixed(2),
        ...(input.damagedDelta
          ? { damagedQty: round2(Math.max(0, sourceBal.damagedQty + input.damagedDelta)).toFixed(2) }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(stockBalances.id, sourceBal.id));

    if (
      settings.autoUpdateUnitCostOnGrn &&
      input.movementType === 'stock_in' &&
      incomingCost > 0
    ) {
      await tx
        .update(items)
        .set({ unitCost: nextWac.toFixed(2), updatedBy: actorUserId, updatedAt: new Date() })
        .where(eq(items.id, item.id));
    }

    const [mov] = await tx
      .insert(stockMovements)
      .values({
        movementNumber: await generateNextMovementNumber(tx),
        idempotencyKey: input.idempotencyKey ?? null,
        movementType: input.movementType,
        subType:
          input.subType ??
          (input.movementType === 'adjustment' ? 'adjustment_increase' : input.movementType),
        itemId: input.itemId,
        warehouseId: input.warehouseId,
        taskId: input.taskId ?? null,
        employeeId: input.employeeId ?? null,
        customerId: input.customerId ?? null,
        siteId: input.siteId ?? null,
        elevatorId: input.elevatorId ?? null,
        amcContractId: input.amcContractId ?? null,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        serialNumber: input.serialNumber || null,
        batchNumber: input.batchNumber || null,
        quantity: input.quantity.toFixed(2),
        balanceAfter: nextQty.toFixed(2),
        unitCost: unitCostStr,
        referenceNo: input.referenceNo || null,
        reason: input.reason,
        reversalOfMovementId: input.reversalOfMovementId ?? null,
        createdBy: actorUserId,
      })
      .returning();
    return mov;
  }

  // Reversal handling
  if (input.movementType === 'reversal') {
    if (!input.reversalOfMovementId) {
      throw new BadRequestError('reversalOfMovementId is required for a reversal entry');
    }
    const [orig] = await tx
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.id, input.reversalOfMovementId))
      .limit(1);
    if (!orig) throw new NotFoundError('Original movement for reversal not found');

    const [alreadyReversed] = await tx
      .select({ id: stockMovements.id })
      .from(stockMovements)
      .where(eq(stockMovements.reversalOfMovementId, orig.id))
      .limit(1);
    if (alreadyReversed) throw new ConflictError('Movement has already been reversed');

    const wasInflow = orig.movementType === 'stock_in' || orig.movementType === 'transfer_in';
    const origQty = Number(orig.quantity);
    if (wasInflow && !settings.allowNegativeStock && availableQty < origQty) {
      throw new BadRequestError(
        `Cannot reverse inward movement ${orig.movementNumber}. Available: ${availableQty}, needed: ${origQty}`,
      );
    }
    const nextQty = round2(wasInflow ? currentQty - origQty : currentQty + origQty);
    await tx
      .update(stockBalances)
      .set({ quantityOnHand: nextQty.toFixed(2), updatedAt: new Date() })
      .where(eq(stockBalances.id, sourceBal.id));

    const [revMov] = await tx
      .insert(stockMovements)
      .values({
        movementNumber: await generateNextMovementNumber(tx),
        idempotencyKey: input.idempotencyKey ?? null,
        movementType: 'reversal',
        subType: `reversal_${orig.movementType}`,
        itemId: input.itemId,
        warehouseId: input.warehouseId,
        quantity: origQty.toFixed(2),
        balanceAfter: nextQty.toFixed(2),
        unitCost: orig.unitCost,
        referenceNo: input.referenceNo || orig.movementNumber,
        reason: input.reason,
        reversalOfMovementId: orig.id,
        createdBy: actorUserId,
      })
      .returning();
    return revMov;
  }

  // Outflow check: verify available stock (Physical - Reserved)
  if (!settings.allowNegativeStock && availableQty < input.quantity) {
    throw new BadRequestError(
      `Insufficient stock in ${wh.name}. Available: ${availableQty}, requested: ${input.quantity}`,
    );
  }

  const nextSourceQty = round2(currentQty - input.quantity);
  await tx
    .update(stockBalances)
    .set({ quantityOnHand: nextSourceQty.toFixed(2), updatedAt: new Date() })
    .where(eq(stockBalances.id, sourceBal.id));

  if (input.movementType === 'transfer' && targetBal) {
    const nextTargetQty = round2(targetBal.quantityOnHand + input.quantity);
    await tx
      .update(stockBalances)
      .set({ quantityOnHand: nextTargetQty.toFixed(2), updatedAt: new Date() })
      .where(eq(stockBalances.id, targetBal.id));

    const [outMov] = await tx
      .insert(stockMovements)
      .values({
        movementNumber: await generateNextMovementNumber(tx),
        idempotencyKey: input.idempotencyKey ?? null,
        movementType: 'transfer_out',
        subType: 'direct_transfer_out',
        itemId: input.itemId,
        warehouseId: input.warehouseId,
        targetWarehouseId: input.targetWarehouseId!,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        serialNumber: input.serialNumber || null,
        batchNumber: input.batchNumber || null,
        quantity: input.quantity.toFixed(2),
        balanceAfter: nextSourceQty.toFixed(2),
        unitCost: unitCostStr,
        referenceNo: input.referenceNo || null,
        reason: input.reason,
        createdBy: actorUserId,
      })
      .returning();

    await tx.insert(stockMovements).values({
      movementNumber: await generateNextMovementNumber(tx),
      movementType: 'transfer_in',
      subType: 'direct_transfer_in',
      itemId: input.itemId,
      warehouseId: input.targetWarehouseId!,
      targetWarehouseId: input.warehouseId,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      serialNumber: input.serialNumber || null,
      batchNumber: input.batchNumber || null,
      quantity: input.quantity.toFixed(2),
      balanceAfter: nextTargetQty.toFixed(2),
      unitCost: unitCostStr,
      referenceNo: input.referenceNo || null,
      reason: input.reason,
      createdBy: actorUserId,
    });

    return outMov;
  }

  const movType =
    input.movementType === 'allocation'
      ? 'allocation'
      : input.movementType === 'adjustment'
        ? 'adjustment'
        : 'stock_out';

  const [mov] = await tx
    .insert(stockMovements)
    .values({
      movementNumber: await generateNextMovementNumber(tx),
      idempotencyKey: input.idempotencyKey ?? null,
      movementType: movType,
      subType:
        input.subType ??
        (movType === 'adjustment' ? 'adjustment_decrease' : movType),
      itemId: input.itemId,
      warehouseId: input.warehouseId,
      taskId: input.taskId ?? null,
      employeeId: input.employeeId ?? null,
      customerId: input.customerId ?? null,
      siteId: input.siteId ?? null,
      elevatorId: input.elevatorId ?? null,
      amcContractId: input.amcContractId ?? null,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      serialNumber: input.serialNumber || null,
      batchNumber: input.batchNumber || null,
      quantity: input.quantity.toFixed(2),
      balanceAfter: nextSourceQty.toFixed(2),
      unitCost: unitCostStr,
      referenceNo: input.referenceNo || null,
      reason: input.reason,
      createdBy: actorUserId,
    })
    .returning();
  return mov;
}

export const inventoryRepository = {
  // -------- Categories --------
  async listCategories(): Promise<ItemCategoryItem[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(itemCategories)
      .orderBy(asc(itemCategories.sortOrder), asc(itemCategories.name));
    const map = new Map(rows.map((r) => [r.id, r.name]));
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      parentId: r.parentId ?? null,
      parentName: r.parentId ? map.get(r.parentId) ?? null : null,
      description: r.description,
      sortOrder: r.sortOrder,
      isActive: r.isActive,
    }));
  },

  async createCategory(input: CreateItemCategoryInput, actorUserId: string) {
    const db = getDb();
    const [dup] = await db
      .select({ id: itemCategories.id })
      .from(itemCategories)
      .where(or(eq(itemCategories.code, input.code), eq(itemCategories.name, input.name)))
      .limit(1);
    if (dup) throw new ConflictError(`Category '${input.code}' / '${input.name}' already exists`);
    const [created] = await db
      .insert(itemCategories)
      .values({
        code: input.code,
        name: input.name,
        parentId: input.parentId || null,
        description: input.description || null,
        sortOrder: input.sortOrder ?? 100,
        isActive: input.isActive ?? true,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async updateCategory(id: string, input: UpdateItemCategoryInput, actorUserId: string) {
    const db = getDb();
    const [existing] = await db.select().from(itemCategories).where(eq(itemCategories.id, id)).limit(1);
    if (!existing) throw new NotFoundError('Category not found');
    const [updated] = await db
      .update(itemCategories)
      .set({
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.parentId !== undefined ? { parentId: input.parentId || null } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(itemCategories.id, id))
      .returning();
    return updated;
  },

  async deleteCategory(id: string) {
    const db = getDb();
    const [existing] = await db.select().from(itemCategories).where(eq(itemCategories.id, id)).limit(1);
    if (!existing) throw new NotFoundError('Category not found');
    const [linked] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(items)
      .where(eq(items.categoryId, id));
    if ((linked?.count ?? 0) > 0) {
      throw new ConflictError(
        `Category '${existing.name}' is referenced by item records. Deactivate it instead.`,
      );
    }
    await db.delete(itemCategories).where(eq(itemCategories.id, id));
    return { deleted: true, id };
  },

  // -------- Units --------
  async listUnits(): Promise<UnitItem[]> {
    const db = getDb();
    return db.select({ id: units.id, code: units.code, name: units.name }).from(units).orderBy(asc(units.name));
  },

  async createUnit(input: CreateUnitInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(units)
      .values({ ...input, createdBy: actorUserId, updatedBy: actorUserId })
      .returning();
    return created;
  },

  async updateUnit(id: string, input: UpdateUnitInput, actorUserId: string) {
    const db = getDb();
    const [existing] = await db.select().from(units).where(eq(units.id, id)).limit(1);
    if (!existing) throw new NotFoundError('Unit not found');
    const [updated] = await db
      .update(units)
      .set({ ...input, updatedBy: actorUserId, updatedAt: new Date() })
      .where(eq(units.id, id))
      .returning();
    return updated;
  },

  async deleteUnit(id: string) {
    const db = getDb();
    const [existing] = await db.select().from(units).where(eq(units.id, id)).limit(1);
    if (!existing) throw new NotFoundError('Unit not found');
    const [linked] = await db.select({ count: sql<number>`count(*)::int` }).from(items).where(eq(items.unitId, id));
    if ((linked?.count ?? 0) > 0) {
      throw new ConflictError(`Unit '${existing.name}' is referenced by items and cannot be deleted.`);
    }
    await db.delete(units).where(eq(units.id, id));
    return { deleted: true, id };
  },

  // -------- Warehouses --------
  async listWarehouses(): Promise<WarehouseItem[]> {
    const db = getDb();
    const rows = await db.select().from(warehouses).orderBy(asc(warehouses.name));
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      warehouseType: r.warehouseType,
      location: r.location,
      contactPerson: r.contactPerson,
      contactNumber: r.contactNumber,
      managerEmployeeId: r.managerEmployeeId,
      managerEmployeeName: null,
      description: r.description,
      isActive: r.isActive,
    }));
  },

  async createWarehouse(input: CreateWarehouseInput, actorUserId: string) {
    const db = getDb();
    const [dup] = await db
      .select({ id: warehouses.id })
      .from(warehouses)
      .where(or(eq(warehouses.code, input.code), eq(warehouses.name, input.name)))
      .limit(1);
    if (dup) throw new ConflictError(`Warehouse '${input.code}' / '${input.name}' already exists`);

    const [created] = await db
      .insert(warehouses)
      .values({
        code: input.code,
        name: input.name,
        warehouseType: input.warehouseType ?? 'main',
        location: input.location || null,
        contactPerson: input.contactPerson || null,
        contactNumber: input.contactNumber || null,
        managerEmployeeId: input.managerEmployeeId || null,
        description: input.description || null,
        isActive: input.isActive ?? true,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async updateWarehouse(id: string, input: UpdateWarehouseInput, actorUserId: string) {
    const db = getDb();
    const [existing] = await db.select().from(warehouses).where(eq(warehouses.id, id)).limit(1);
    if (!existing) throw new NotFoundError('Warehouse not found');
    const [updated] = await db
      .update(warehouses)
      .set({
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.warehouseType !== undefined ? { warehouseType: input.warehouseType } : {}),
        ...(input.location !== undefined ? { location: input.location || null } : {}),
        ...(input.contactPerson !== undefined ? { contactPerson: input.contactPerson || null } : {}),
        ...(input.contactNumber !== undefined ? { contactNumber: input.contactNumber || null } : {}),
        ...(input.managerEmployeeId !== undefined ? { managerEmployeeId: input.managerEmployeeId || null } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(warehouses.id, id))
      .returning();
    return updated;
  },

  async deleteWarehouse(id: string) {
    const db = getDb();
    const [existing] = await db.select().from(warehouses).where(eq(warehouses.id, id)).limit(1);
    if (!existing) throw new NotFoundError('Warehouse not found');

    const [movCount, grnCount, prRetCount, taskReqCount, assetCount] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(stockMovements)
        .where(or(eq(stockMovements.warehouseId, id), eq(stockMovements.targetWarehouseId, id))),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(goodsReceipts)
        .where(eq(goodsReceipts.warehouseId, id)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(purchaseReturns)
        .where(eq(purchaseReturns.warehouseId, id)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(taskMaterialRequests)
        .where(eq(taskMaterialRequests.warehouseId, id)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(employeeAssetAllocations)
        .where(eq(employeeAssetAllocations.warehouseId, id)),
    ]);

    if (
      (movCount[0]?.count ?? 0) > 0 ||
      (grnCount[0]?.count ?? 0) > 0 ||
      (prRetCount[0]?.count ?? 0) > 0 ||
      (taskReqCount[0]?.count ?? 0) > 0 ||
      (assetCount[0]?.count ?? 0) > 0
    ) {
      throw new ConflictError(
        `Warehouse '${existing.name}' has operational history and cannot be deleted. Deactivate it instead.`,
      );
    }
    await db.delete(warehouses).where(eq(warehouses.id, id));
    return { deleted: true, id };
  },

  // -------- Items --------
  async listItems(
    query: ListInventoryItemsQuery,
  ): Promise<{ items: InventoryItemRecord[]; totalItems: number }> {
    const db = getDb();
    const conditions: SQL[] = [isNull(items.deletedAt)];
    if (query.categoryId) conditions.push(eq(items.categoryId, query.categoryId));
    if (query.trackingType && query.trackingType !== 'all') {
      conditions.push(eq(items.trackingType, query.trackingType));
    }
    if (query.isActive === 'true') conditions.push(eq(items.isActive, true));
    if (query.isActive === 'false') conditions.push(eq(items.isActive, false));
    if (query.search) {
      const pattern = `%${query.search}%`;
      const cond = or(
        ilike(items.sku, pattern),
        ilike(items.name, pattern),
        ilike(items.brand, pattern),
        ilike(items.hsnCode, pattern),
        ilike(items.barcode, pattern),
      );
      if (cond) conditions.push(cond);
    }

    const whereClause = and(...conditions);
    const rows = await db
      .select({
        item: items,
        categoryName: itemCategories.name,
        unitCode: units.code,
        preferredSupplierName: suppliers.name,
      })
      .from(items)
      .innerJoin(itemCategories, eq(items.categoryId, itemCategories.id))
      .innerJoin(units, eq(items.unitId, units.id))
      .leftJoin(suppliers, eq(items.preferredSupplierId, suppliers.id))
      .where(whereClause)
      .orderBy(asc(items.sku));

    const itemIds = rows.map((r) => r.item.id);
    const balQuery = db
      .select({
        itemId: stockBalances.itemId,
        onHand: sql<string>`coalesce(sum(${stockBalances.quantityOnHand}), 0)::text`,
        reserved: sql<string>`coalesce(sum(${stockBalances.reservedQty}), 0)::text`,
        damaged: sql<string>`coalesce(sum(${stockBalances.damagedQty}), 0)::text`,
      })
      .from(stockBalances);
    const balances = await (
      query.warehouseId
        ? balQuery.where(
            and(
              inArray(stockBalances.itemId, itemIds.length ? itemIds : ['00000000-0000-0000-0000-000000000000']),
              eq(stockBalances.warehouseId, query.warehouseId),
            ),
          )
        : balQuery
    ).groupBy(stockBalances.itemId);

    const balMap = new Map(
      balances.map((b) => [
        b.itemId,
        {
          onHand: Number(b.onHand || '0'),
          reserved: Number(b.reserved || '0'),
          damaged: Number(b.damaged || '0'),
        },
      ]),
    );

    const mapped: InventoryItemRecord[] = rows.map((r) => {
      const b = balMap.get(r.item.id) ?? { onHand: 0, reserved: 0, damaged: 0 };
      const available = computeAvailableStock({
        quantityOnHand: b.onHand,
        reservedQty: b.reserved,
      });
      const reorder = Number(r.item.reorderLevel);
      const unitCost = Number(r.item.unitCost);
      return {
        id: r.item.id,
        sku: r.item.sku,
        name: r.item.name,
        categoryId: r.item.categoryId,
        categoryName: r.categoryName,
        subcategoryId: r.item.subcategoryId,
        unitId: r.item.unitId,
        unitCode: r.unitCode,
        brand: r.item.brand,
        modelNumber: r.item.modelNumber,
        hsnCode: r.item.hsnCode,
        gstRatePercent: r.item.gstRatePercent,
        barcode: r.item.barcode,
        minStock: r.item.minStock,
        maxStock: r.item.maxStock,
        reorderLevel: r.item.reorderLevel,
        unitCost: r.item.unitCost,
        sellingPrice: r.item.sellingPrice,
        preferredSupplierId: r.item.preferredSupplierId,
        preferredSupplierName: r.preferredSupplierName ?? null,
        warrantyMonths: r.item.warrantyMonths,
        trackingType: r.item.trackingType,
        totalOnHand: b.onHand,
        totalReserved: b.reserved,
        totalAvailable: available,
        totalDamaged: b.damaged,
        totalValue: round2(b.onHand * unitCost),
        isLowStock: b.onHand <= reorder,
        isOutOfStock: b.onHand <= 0,
        isActive: r.item.isActive,
      };
    });

    const filtered = query.outOfStockOnly
      ? mapped.filter((m) => m.isOutOfStock)
      : query.lowStockOnly
        ? mapped.filter((m) => m.isLowStock)
        : mapped;
    const totalItems = filtered.length;
    const start = (query.page - 1) * query.pageSize;
    return { items: filtered.slice(start, start + query.pageSize), totalItems };
  },

  async createItem(input: CreateInventoryItemInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const resolvedSku = input.sku?.trim() ? input.sku.trim().toUpperCase() : await generateNextItemSku(tx);

      const [dupSku] = await tx
        .select({ id: items.id })
        .from(items)
        .where(eq(items.sku, resolvedSku))
        .limit(1);
      if (dupSku) {
        throw new ConflictError(`Item SKU '${resolvedSku}' already exists`);
      }

      const [cat] = await tx
        .select({ id: itemCategories.id })
        .from(itemCategories)
        .where(eq(itemCategories.id, input.categoryId))
        .limit(1);
      if (!cat) throw new NotFoundError('Item category not found');

      const [unitRow] = await tx.select({ id: units.id }).from(units).where(eq(units.id, input.unitId)).limit(1);
      if (!unitRow) throw new NotFoundError('Unit of measurement not found');

      const [created] = await tx
        .insert(items)
        .values({
          sku: resolvedSku,
          name: input.name,
          categoryId: input.categoryId,
          subcategoryId: input.subcategoryId || null,
          unitId: input.unitId,
          brand: input.brand || null,
          modelNumber: input.modelNumber || null,
          description: input.description || null,
          hsnCode: input.hsnCode || null,
          gstRatePercent: (input.gstRatePercent ?? 18).toFixed(2),
          barcode: input.barcode || null,
          minStock: (input.minStock ?? 0).toFixed(2),
          maxStock: (input.maxStock ?? 0).toFixed(2),
          reorderLevel: input.reorderLevel.toFixed(2),
          unitCost: input.unitCost.toFixed(2),
          sellingPrice: input.sellingPrice != null ? input.sellingPrice.toFixed(2) : null,
          preferredSupplierId: input.preferredSupplierId || null,
          imageMediaId: input.imageMediaId || null,
          warrantyMonths: input.warrantyMonths ?? 0,
          trackingType: input.trackingType ?? 'quantity',
          isActive: input.isActive ?? true,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      if (created && (input.openingStock ?? 0) > 0) {
        let targetWhId = input.openingWarehouseId || null;
        if (!targetWhId) {
          const [firstWh] = await tx
            .select({ id: warehouses.id })
            .from(warehouses)
            .where(eq(warehouses.isActive, true))
            .orderBy(asc(warehouses.createdAt))
            .limit(1);
          targetWhId = firstWh?.id ?? null;
        }
        if (targetWhId) {
          await applyStockMovementInTx(
            tx,
            {
              movementType: 'stock_in',
              subType: 'opening_stock',
              itemId: created.id,
              warehouseId: targetWhId,
              quantity: input.openingStock!,
              unitCost: input.unitCost,
              referenceNo: `OPEN-${resolvedSku}`,
              reason: 'Initial opening stock balance',
            },
            actorUserId,
          );
        }
      }

      return created;
    });
  },

  async updateItem(id: string, input: UpdateInventoryItemInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(items)
        .where(and(eq(items.id, id), isNull(items.deletedAt)))
        .limit(1);
      if (!existing) throw new NotFoundError('Inventory item not found');

      if (input.sku && input.sku.trim().toUpperCase() !== existing.sku) {
        const nextSku = input.sku.trim().toUpperCase();
        const [dup] = await tx.select({ id: items.id }).from(items).where(eq(items.sku, nextSku)).limit(1);
        if (dup) throw new ConflictError(`SKU '${nextSku}' is already in use`);
      }

      if (input.trackingType && input.trackingType !== existing.trackingType) {
        const [movCount] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(stockMovements)
          .where(eq(stockMovements.itemId, id));
        if ((movCount?.count ?? 0) > 0) {
          throw new ConflictError(
            'Tracking type cannot be modified after stock movements exist for this item.',
          );
        }
      }

      const [updated] = await tx
        .update(items)
        .set({
          ...(input.sku ? { sku: input.sku.trim().toUpperCase() } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
          ...(input.subcategoryId !== undefined ? { subcategoryId: input.subcategoryId || null } : {}),
          ...(input.unitId !== undefined ? { unitId: input.unitId } : {}),
          ...(input.brand !== undefined ? { brand: input.brand || null } : {}),
          ...(input.modelNumber !== undefined ? { modelNumber: input.modelNumber || null } : {}),
          ...(input.description !== undefined ? { description: input.description || null } : {}),
          ...(input.hsnCode !== undefined ? { hsnCode: input.hsnCode || null } : {}),
          ...(input.gstRatePercent !== undefined ? { gstRatePercent: input.gstRatePercent.toFixed(2) } : {}),
          ...(input.barcode !== undefined ? { barcode: input.barcode || null } : {}),
          ...(input.minStock !== undefined ? { minStock: input.minStock.toFixed(2) } : {}),
          ...(input.maxStock !== undefined ? { maxStock: input.maxStock.toFixed(2) } : {}),
          ...(input.reorderLevel !== undefined ? { reorderLevel: input.reorderLevel.toFixed(2) } : {}),
          ...(input.unitCost !== undefined ? { unitCost: input.unitCost.toFixed(2) } : {}),
          ...(input.sellingPrice !== undefined
            ? { sellingPrice: input.sellingPrice != null ? input.sellingPrice.toFixed(2) : null }
            : {}),
          ...(input.preferredSupplierId !== undefined
            ? { preferredSupplierId: input.preferredSupplierId || null }
            : {}),
          ...(input.warrantyMonths !== undefined ? { warrantyMonths: input.warrantyMonths } : {}),
          ...(input.trackingType !== undefined ? { trackingType: input.trackingType } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(items.id, id))
        .returning();
      return updated;
    });
  },

  async deleteOrArchiveItem(id: string, actorUserId: string) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(items)
      .where(and(eq(items.id, id), isNull(items.deletedAt)))
      .limit(1);
    if (!existing) throw new NotFoundError('Inventory item not found');

    const [movCount, balRow] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(stockMovements).where(eq(stockMovements.itemId, id)),
      db
        .select({ total: sql<string>`coalesce(sum(${stockBalances.quantityOnHand}), 0)::text` })
        .from(stockBalances)
        .where(eq(stockBalances.itemId, id)),
    ]);

    assertInventoryItemDeletable(movCount[0]?.count ?? 0, Number(balRow[0]?.total ?? 0));

    await db
      .update(items)
      .set({ isActive: false, deletedAt: new Date(), updatedBy: actorUserId, updatedAt: new Date() })
      .where(eq(items.id, id));
    return { deleted: true, id };
  },

  async getItemDetail(id: string): Promise<InventoryItemDetail> {
    const db = getDb();
    const [row] = await db
      .select({
        item: items,
        categoryName: itemCategories.name,
        unitCode: units.code,
        preferredSupplierName: suppliers.name,
      })
      .from(items)
      .innerJoin(itemCategories, eq(items.categoryId, itemCategories.id))
      .innerJoin(units, eq(items.unitId, units.id))
      .leftJoin(suppliers, eq(items.preferredSupplierId, suppliers.id))
      .where(and(eq(items.id, id), isNull(items.deletedAt)))
      .limit(1);

    if (!row) throw new NotFoundError('Inventory item not found');

    const [whBalances, movementsRes, serialRows, poRows] = await Promise.all([
      this.listStockBalances({ itemId: id }),
      this.listLedger({ page: 1, pageSize: 50, sortOrder: 'desc', itemId: id, movementType: 'all' }),
      db
        .select({
          s: inventorySerialBatches,
          whName: warehouses.name,
        })
        .from(inventorySerialBatches)
        .leftJoin(warehouses, eq(inventorySerialBatches.warehouseId, warehouses.id))
        .where(eq(inventorySerialBatches.itemId, id))
        .orderBy(desc(inventorySerialBatches.createdAt))
        .limit(50),
      db
        .select({
          poNumber: purchaseOrders.poNumber,
          orderDate: purchaseOrders.orderDate,
          supplierName: suppliers.name,
          orderedQuantity: purchaseOrderItems.orderedQuantity,
          receivedQuantity: purchaseOrderItems.receivedQuantity,
          unitCost: purchaseOrderItems.unitCost,
          status: purchaseOrders.status,
        })
        .from(purchaseOrderItems)
        .innerJoin(purchaseOrders, eq(purchaseOrderItems.purchaseOrderId, purchaseOrders.id))
        .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
        .where(and(eq(purchaseOrderItems.itemId, id), isNull(purchaseOrders.deletedAt)))
        .orderBy(desc(purchaseOrders.orderDate))
        .limit(25),
    ]);

    const totalOnHand = round2(whBalances.reduce((a, b) => a + b.quantityOnHand, 0));
    const totalReserved = round2(whBalances.reduce((a, b) => a + b.reservedQty, 0));
    const totalDamaged = round2(whBalances.reduce((a, b) => a + b.damagedQty, 0));

    return {
      id: row.item.id,
      sku: row.item.sku,
      name: row.item.name,
      description: row.item.description,
      categoryId: row.item.categoryId,
      categoryName: row.categoryName,
      subcategoryId: row.item.subcategoryId,
      unitId: row.item.unitId,
      unitCode: row.unitCode,
      brand: row.item.brand,
      modelNumber: row.item.modelNumber,
      hsnCode: row.item.hsnCode,
      gstRatePercent: row.item.gstRatePercent,
      barcode: row.item.barcode,
      minStock: row.item.minStock,
      maxStock: row.item.maxStock,
      reorderLevel: row.item.reorderLevel,
      unitCost: row.item.unitCost,
      sellingPrice: row.item.sellingPrice,
      preferredSupplierId: row.item.preferredSupplierId,
      preferredSupplierName: row.preferredSupplierName ?? null,
      warrantyMonths: row.item.warrantyMonths,
      trackingType: row.item.trackingType,
      totalOnHand,
      totalReserved,
      totalAvailable: computeAvailableStock({ quantityOnHand: totalOnHand, reservedQty: totalReserved }),
      totalDamaged,
      totalValue: round2(totalOnHand * Number(row.item.unitCost || '0')),
      isLowStock: totalOnHand <= Number(row.item.reorderLevel),
      isOutOfStock: totalOnHand <= 0,
      isActive: row.item.isActive,
      warehouseBalances: whBalances,
      movements: movementsRes.items,
      serialBatches: serialRows.map((sr) => ({
        id: sr.s.id,
        itemId: sr.s.itemId,
        itemSku: row.item.sku,
        itemName: row.item.name,
        trackingType: row.item.trackingType,
        serialNumber: sr.s.serialNumber,
        batchNumber: sr.s.batchNumber,
        warehouseId: sr.s.warehouseId,
        warehouseName: sr.whName ?? null,
        assignedEmployeeName: null,
        customerName: null,
        siteName: null,
        elevatorCode: null,
        warrantyEndDate: sr.s.warrantyEndDate,
        status: sr.s.status,
        createdAt: sr.s.createdAt.toISOString(),
      })),
      purchaseHistory: poRows,
    };
  },

  async listStockBalances(filters?: {
    warehouseId?: string;
    itemId?: string;
    categoryId?: string;
    lowStockOnly?: boolean;
  }): Promise<WarehouseStockBalanceItem[]> {
    const db = getDb();
    const conditions: SQL[] = [isNull(items.deletedAt)];
    if (filters?.warehouseId) conditions.push(eq(stockBalances.warehouseId, filters.warehouseId));
    if (filters?.itemId) conditions.push(eq(stockBalances.itemId, filters.itemId));
    if (filters?.categoryId) conditions.push(eq(items.categoryId, filters.categoryId));

    const rows = await db
      .select({
        bal: stockBalances,
        item: items,
        categoryName: itemCategories.name,
        unitCode: units.code,
        whCode: warehouses.code,
        whName: warehouses.name,
      })
      .from(stockBalances)
      .innerJoin(items, eq(stockBalances.itemId, items.id))
      .innerJoin(itemCategories, eq(items.categoryId, itemCategories.id))
      .innerJoin(units, eq(items.unitId, units.id))
      .innerJoin(warehouses, eq(stockBalances.warehouseId, warehouses.id))
      .where(and(...conditions))
      .orderBy(asc(warehouses.code), asc(items.sku));

    const mapped = rows.map((r) => {
      const onHand = Number(r.bal.quantityOnHand || '0');
      const reserved = Number(r.bal.reservedQty || '0');
      const available = computeAvailableStock({ quantityOnHand: onHand, reservedQty: reserved });
      const avgCost =
        Number(r.bal.avgUnitCost || '0') > 0
          ? Number(r.bal.avgUnitCost)
          : Number(r.item.unitCost || '0');
      const reorder = Number(r.item.reorderLevel || '0');
      return {
        id: r.bal.id,
        itemId: r.bal.itemId,
        itemSku: r.item.sku,
        itemName: r.item.name,
        categoryName: r.categoryName,
        unitCode: r.unitCode,
        warehouseId: r.bal.warehouseId,
        warehouseCode: r.whCode,
        warehouseName: r.whName,
        quantityOnHand: onHand,
        reservedQty: reserved,
        availableQty: available,
        damagedQty: Number(r.bal.damagedQty || '0'),
        inTransitQty: Number(r.bal.inTransitQty || '0'),
        avgUnitCost: avgCost,
        stockValue: round2(onHand * avgCost),
        reorderLevel: reorder,
        isLowStock: onHand <= reorder,
        isOutOfStock: onHand <= 0,
      };
    });

    return filters?.lowStockOnly ? mapped.filter((m) => m.isLowStock) : mapped;
  },

  async listLedger(
    query?: Partial<ListStockLedgerQuery>,
  ): Promise<{ items: StockLedgerEntry[]; totalItems: number }> {
    const db = getDb();
    const page = query?.page ?? 1;
    const pageSize = query?.pageSize ?? 50;
    const conditions: SQL[] = [];
    if (query?.itemId) conditions.push(eq(stockMovements.itemId, query.itemId));
    if (query?.warehouseId) conditions.push(eq(stockMovements.warehouseId, query.warehouseId));
    if (query?.movementType && query.movementType !== 'all') {
      conditions.push(eq(stockMovements.movementType, query.movementType));
    }
    if (query?.fromDate) {
      conditions.push(gte(stockMovements.createdAt, new Date(`${query.fromDate}T00:00:00.000Z`)));
    }
    if (query?.toDate) {
      conditions.push(lte(stockMovements.createdAt, new Date(`${query.toDate}T23:59:59.999Z`)));
    }
    if (query?.search) {
      const pat = `%${query.search}%`;
      const cond = or(
        ilike(stockMovements.movementNumber, pat),
        ilike(items.sku, pat),
        ilike(items.name, pat),
        ilike(stockMovements.referenceNo, pat),
      );
      if (cond) conditions.push(cond);
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(stockMovements)
      .innerJoin(items, eq(stockMovements.itemId, items.id))
      .innerJoin(warehouses, eq(stockMovements.warehouseId, warehouses.id))
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const rows = await db
      .select({
        id: stockMovements.id,
        movementNumber: stockMovements.movementNumber,
        movementType: stockMovements.movementType,
        subType: stockMovements.subType,
        itemSku: items.sku,
        itemName: items.name,
        warehouseName: warehouses.name,
        targetWarehouseId: stockMovements.targetWarehouseId,
        quantity: stockMovements.quantity,
        balanceAfter: stockMovements.balanceAfter,
        unitCost: stockMovements.unitCost,
        referenceNo: stockMovements.referenceNo,
        reason: stockMovements.reason,
        reversalOfMovementId: stockMovements.reversalOfMovementId,
        createdAt: stockMovements.createdAt,
      })
      .from(stockMovements)
      .innerJoin(items, eq(stockMovements.itemId, items.id))
      .innerJoin(warehouses, eq(stockMovements.warehouseId, warehouses.id))
      .where(whereClause)
      .orderBy(desc(stockMovements.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const allWh = await db.select({ id: warehouses.id, name: warehouses.name }).from(warehouses);
    const whMap = new Map(allWh.map((w) => [w.id, w.name]));

    return {
      totalItems,
      items: rows.map((r) => ({
        id: r.id,
        movementNumber: r.movementNumber,
        movementType: r.movementType,
        subType: r.subType,
        itemSku: r.itemSku,
        itemName: r.itemName,
        warehouseName: r.warehouseName,
        targetWarehouseName: r.targetWarehouseId ? whMap.get(r.targetWarehouseId) ?? null : null,
        quantity: r.quantity,
        balanceAfter: r.balanceAfter,
        unitCost: r.unitCost,
        referenceNo: r.referenceNo,
        reason: r.reason,
        reversalOfMovementId: r.reversalOfMovementId,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  },

  async reconcileLedgerToBalances(itemId?: string, warehouseId?: string) {
    const db = getDb();
    const balRows = await db
      .select()
      .from(stockBalances)
      .where(
        and(
          ...(itemId ? [eq(stockBalances.itemId, itemId)] : []),
          ...(warehouseId ? [eq(stockBalances.warehouseId, warehouseId)] : []),
        ),
      );

    const mismatches: Array<{
      itemId: string;
      warehouseId: string;
      balanceQty: number;
      ledgerQty: number;
    }> = [];

    for (const bal of balRows) {
      const movs = await db
        .select()
        .from(stockMovements)
        .where(
          and(
            eq(stockMovements.itemId, bal.itemId),
            eq(stockMovements.warehouseId, bal.warehouseId),
          ),
        )
        .orderBy(asc(stockMovements.createdAt));

      let derived = 0;
      for (const m of movs) {
        const q = Number(m.quantity);
        if (m.movementType === 'stock_in' || m.movementType === 'transfer_in') {
          derived = round2(derived + q);
        } else if (
          m.movementType === 'stock_out' ||
          m.movementType === 'transfer_out' ||
          m.movementType === 'allocation'
        ) {
          derived = round2(derived - q);
        } else if (m.movementType === 'adjustment') {
          derived = m.subType === 'adjustment_increase' ? round2(derived + q) : round2(derived - q);
        } else if (m.movementType === 'reversal') {
          derived = m.subType?.includes('in') ? round2(derived - q) : round2(derived + q);
        }
      }
      const onHand = Number(bal.quantityOnHand);
      if (Math.abs(derived - onHand) > 0.01) {
        mismatches.push({
          itemId: bal.itemId,
          warehouseId: bal.warehouseId,
          balanceQty: onHand,
          ledgerQty: derived,
        });
      }
    }

    return { checkedCount: balRows.length, mismatches, reconciled: mismatches.length === 0 };
  },

  async recordMovementTransaction(input: StockMovementActionInput, actorUserId: string) {
    const db = getDb();
    return db.transaction((tx) => applyStockMovementInTx(tx, input, actorUserId));
  },

  // Convenience alias used by analytics
  async runQuickLowStockQuery(query?: InventoryReportQuery) {
    return this.listStockBalances({
      warehouseId: query?.warehouseId || undefined,
      categoryId: query?.categoryId || undefined,
      lowStockOnly: true,
    });
  },
};
