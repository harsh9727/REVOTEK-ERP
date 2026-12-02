import { and, asc, desc, eq, ilike, isNull, or, sql, type SQL } from 'drizzle-orm';
import type {
  CreateInventoryItemInput,
  CreateItemCategoryInput,
  CreateUnitInput,
  CreateWarehouseInput,
  InventoryItemRecord,
  ItemCategoryItem,
  ListInventoryItemsQuery,
  StockLedgerEntry,
  StockMovementActionInput,
  UnitItem,
  WarehouseItem,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  itemCategories,
  items,
  stockBalances,
  stockMovements,
  units,
  warehouses,
} from '../../db/schema/index.js';
import { BadRequestError, NotFoundError } from '../../shared/errors/app-error.js';

export const inventoryRepository = {
  async listCategories(): Promise<ItemCategoryItem[]> {
    const db = getDb();
    return db
      .select({
        id: itemCategories.id,
        code: itemCategories.code,
        name: itemCategories.name,
        description: itemCategories.description,
        isActive: itemCategories.isActive,
      })
      .from(itemCategories)
      .orderBy(asc(itemCategories.name));
  },

  async createCategory(input: CreateItemCategoryInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(itemCategories)
      .values({ ...input, description: input.description || null, createdBy: actorUserId, updatedBy: actorUserId })
      .returning();
    return created;
  },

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

  async listWarehouses(): Promise<WarehouseItem[]> {
    const db = getDb();
    return db
      .select({
        id: warehouses.id,
        code: warehouses.code,
        name: warehouses.name,
        location: warehouses.location,
        isActive: warehouses.isActive,
      })
      .from(warehouses)
      .orderBy(asc(warehouses.name));
  },

  async createWarehouse(input: CreateWarehouseInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(warehouses)
      .values({ ...input, location: input.location || null, createdBy: actorUserId, updatedBy: actorUserId })
      .returning();
    return created;
  },

  async listItems(
    query: ListInventoryItemsQuery,
  ): Promise<{ items: InventoryItemRecord[]; totalItems: number }> {
    const db = getDb();
    const conditions: SQL[] = [isNull(items.deletedAt)];
    if (query.categoryId) conditions.push(eq(items.categoryId, query.categoryId));
    if (query.isActive === 'true') conditions.push(eq(items.isActive, true));
    if (query.isActive === 'false') conditions.push(eq(items.isActive, false));
    if (query.search) {
      const pattern = `%${query.search}%`;
      const cond = or(ilike(items.sku, pattern), ilike(items.name, pattern));
      if (cond) conditions.push(cond);
    }

    const whereClause = and(...conditions);
    const rows = await db
      .select({
        id: items.id,
        sku: items.sku,
        name: items.name,
        categoryId: items.categoryId,
        categoryName: itemCategories.name,
        unitId: items.unitId,
        unitCode: units.code,
        reorderLevel: items.reorderLevel,
        unitCost: items.unitCost,
        isActive: items.isActive,
      })
      .from(items)
      .innerJoin(itemCategories, eq(items.categoryId, itemCategories.id))
      .innerJoin(units, eq(items.unitId, units.id))
      .where(whereClause)
      .orderBy(asc(items.sku));

    const balances = await db
      .select({
        itemId: stockBalances.itemId,
        total: sql<string>`coalesce(sum(${stockBalances.quantityOnHand}), 0)::text`,
      })
      .from(stockBalances)
      .groupBy(stockBalances.itemId);
    const balMap = new Map(balances.map((b) => [b.itemId, Number(b.total)]));

    let mapped: InventoryItemRecord[] = rows.map((r) => {
      const totalOnHand = balMap.get(r.id) ?? 0;
      const isLowStock = totalOnHand <= Number(r.reorderLevel);
      return { ...r, totalOnHand, isLowStock };
    });

    if (query.lowStockOnly) {
      mapped = mapped.filter((m) => m.isLowStock);
    }

    const totalItems = mapped.length;
    const start = (query.page - 1) * query.pageSize;
    return { totalItems, items: mapped.slice(start, start + query.pageSize) };
  },

  async createItem(input: CreateInventoryItemInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [countRow] = await tx.select({ count: sql<number>`count(*)::int` }).from(items);
      const sku = `ITEM-${String((countRow?.count ?? 0) + 1).padStart(4, '0')}`;
      const [created] = await tx
        .insert(items)
        .values({
          sku,
          name: input.name,
          categoryId: input.categoryId,
          unitId: input.unitId,
          reorderLevel: String(input.reorderLevel),
          unitCost: String(input.unitCost),
          isActive: input.isActive,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async listLedger(): Promise<StockLedgerEntry[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: stockMovements.id,
        movementNumber: stockMovements.movementNumber,
        movementType: stockMovements.movementType,
        itemSku: items.sku,
        itemName: items.name,
        warehouseName: warehouses.name,
        quantity: stockMovements.quantity,
        balanceAfter: stockMovements.balanceAfter,
        referenceNo: stockMovements.referenceNo,
        reason: stockMovements.reason,
        createdAt: stockMovements.createdAt,
      })
      .from(stockMovements)
      .innerJoin(items, eq(stockMovements.itemId, items.id))
      .innerJoin(warehouses, eq(stockMovements.warehouseId, warehouses.id))
      .orderBy(desc(stockMovements.createdAt))
      .limit(200);

    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },

  async recordMovementTransaction(input: StockMovementActionInput, actorUserId: string) {
    const db = getDb();
    return db.transaction((tx) => applyStockMovementInTx(tx, input, actorUserId));
  },
};

export type DbTx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

export async function applyStockMovementInTx(
  tx: DbTx,
  input: StockMovementActionInput,
  actorUserId: string,
) {
  const [item] = await tx
    .select()
    .from(items)
    .where(and(eq(items.id, input.itemId), isNull(items.deletedAt)))
    .limit(1);
  if (!item) throw new NotFoundError('Inventory item not found');

  const [wh] = await tx
    .select()
    .from(warehouses)
    .where(eq(warehouses.id, input.warehouseId))
    .limit(1);
  if (!wh) throw new NotFoundError('Warehouse not found');

  const getOrCreateBalance = async (itemId: string, warehouseId: string) => {
    const [bal] = await tx
      .select()
      .from(stockBalances)
      .where(and(eq(stockBalances.itemId, itemId), eq(stockBalances.warehouseId, warehouseId)))
      .limit(1);
    if (bal) return bal;
    const [inserted] = await tx
      .insert(stockBalances)
      .values({ itemId, warehouseId, quantityOnHand: '0' })
      .returning();
    return inserted!;
  };

  const nextMovementNum = async () => {
    const [c] = await tx.select({ count: sql<number>`count(*)::int` }).from(stockMovements);
    return `STK-${String((c?.count ?? 0) + 1).padStart(5, '0')}`;
  };

  const sourceBal = await getOrCreateBalance(input.itemId, input.warehouseId);
  const currentQty = Number(sourceBal.quantityOnHand);
  const unitCost = String(input.unitCost ?? item.unitCost);

  if (input.movementType === 'stock_in') {
    const nextQty = currentQty + input.quantity;
    await tx
      .update(stockBalances)
      .set({ quantityOnHand: nextQty.toFixed(2), updatedAt: new Date() })
      .where(eq(stockBalances.id, sourceBal.id));

    const [mov] = await tx
      .insert(stockMovements)
      .values({
        movementNumber: await nextMovementNum(),
        movementType: 'stock_in',
        itemId: input.itemId,
        warehouseId: input.warehouseId,
        taskId: input.taskId ?? null,
        quantity: input.quantity.toFixed(2),
        balanceAfter: nextQty.toFixed(2),
        unitCost,
        referenceNo: input.referenceNo || null,
        reason: input.reason,
        createdBy: actorUserId,
      })
      .returning();
    return mov;
  }

  if (currentQty < input.quantity) {
    throw new BadRequestError(
      `Insufficient stock in ${wh.name}. Available: ${currentQty}, requested: ${input.quantity}`,
    );
  }

  const nextSourceQty = currentQty - input.quantity;
  await tx
    .update(stockBalances)
    .set({ quantityOnHand: nextSourceQty.toFixed(2), updatedAt: new Date() })
    .where(eq(stockBalances.id, sourceBal.id));

  if (input.movementType === 'transfer') {
    if (!input.targetWarehouseId || input.targetWarehouseId === input.warehouseId) {
      throw new BadRequestError('Select a different destination warehouse for transfer');
    }
    const targetBal = await getOrCreateBalance(input.itemId, input.targetWarehouseId);
    const nextTargetQty = Number(targetBal.quantityOnHand) + input.quantity;

    await tx
      .update(stockBalances)
      .set({ quantityOnHand: nextTargetQty.toFixed(2), updatedAt: new Date() })
      .where(eq(stockBalances.id, targetBal.id));

    const [outMov] = await tx
      .insert(stockMovements)
      .values({
        movementNumber: await nextMovementNum(),
        movementType: 'transfer_out',
        itemId: input.itemId,
        warehouseId: input.warehouseId,
        targetWarehouseId: input.targetWarehouseId,
        quantity: input.quantity.toFixed(2),
        balanceAfter: nextSourceQty.toFixed(2),
        unitCost,
        referenceNo: input.referenceNo || null,
        reason: input.reason,
        createdBy: actorUserId,
      })
      .returning();

    await tx.insert(stockMovements).values({
      movementNumber: await nextMovementNum(),
      movementType: 'transfer_in',
      itemId: input.itemId,
      warehouseId: input.targetWarehouseId,
      targetWarehouseId: input.warehouseId,
      quantity: input.quantity.toFixed(2),
      balanceAfter: nextTargetQty.toFixed(2),
      unitCost,
      referenceNo: input.referenceNo || null,
      reason: input.reason,
      createdBy: actorUserId,
    });

    return outMov;
  }

  const movType = input.movementType === 'allocation' ? 'allocation' : 'stock_out';
  const [mov] = await tx
    .insert(stockMovements)
    .values({
      movementNumber: await nextMovementNum(),
      movementType: movType,
      itemId: input.itemId,
      warehouseId: input.warehouseId,
      taskId: input.taskId ?? null,
      quantity: input.quantity.toFixed(2),
      balanceAfter: nextSourceQty.toFixed(2),
      unitCost,
      referenceNo: input.referenceNo || null,
      reason: input.reason,
      createdBy: actorUserId,
    })
    .returning();
  return mov;
}
