import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type {
  InventoryDashboardSummary,
  InventoryReportQuery,
  InventoryReportResult,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  customers,
  elevators,
  employees,
  goodsReceipts,
  inventoryMaterialIssueItems,
  inventoryMaterialIssues,
  inventoryMaterialReturns,
  inventoryStockAdjustments,
  inventoryStockTransfers,
  inventoryTools,
  itemCategories,
  items,
  purchaseOrderItems,
  purchaseOrders,
  purchaseRequests,
  sites,
  stockBalances,
  suppliers,
  warehouses,
} from '../../db/schema/index.js';
import { inventoryRepository } from './inventory.repository.js';
import { computeAvailableStock } from './inventory.utils.js';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export const inventoryAnalyticsRepository = {
  async getDashboardSummary(): Promise<InventoryDashboardSummary> {
    const db = getDb();

    const [
      allItems,
      balRows,
      catRows,
      whRows,
      pendingPrRow,
      pendingGrnRow,
      pendingMiRow,
      pendingMrRow,
      assignedToolsRow,
      poRows,
      issueLineRows,
      recentRes,
    ] = await Promise.all([
      db.select().from(items).where(isNull(items.deletedAt)),
      db.select().from(stockBalances),
      db.select({ id: itemCategories.id, name: itemCategories.name }).from(itemCategories),
      db.select({ id: warehouses.id, name: warehouses.name }).from(warehouses),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(purchaseRequests)
        .where(and(eq(purchaseRequests.status, 'pending_approval'), isNull(purchaseRequests.deletedAt))),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(goodsReceipts)
        .where(inArray(goodsReceipts.status, ['draft', 'pending_verification'])),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(inventoryMaterialIssues)
        .where(inArray(inventoryMaterialIssues.status, ['requested', 'approved'])),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(inventoryMaterialReturns)
        .where(eq(inventoryMaterialReturns.status, 'pending_verification')),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(inventoryTools)
        .where(eq(inventoryTools.status, 'assigned')),
      db
        .select({ orderDate: purchaseOrders.orderDate, totalAmount: purchaseOrders.totalAmount, status: purchaseOrders.status })
        .from(purchaseOrders)
        .where(isNull(purchaseOrders.deletedAt)),
      db
        .select({
          itemId: inventoryMaterialIssueItems.itemId,
          issuedQuantity: inventoryMaterialIssueItems.issuedQuantity,
          unitCost: inventoryMaterialIssueItems.unitCost,
          issueDate: inventoryMaterialIssues.issueDate,
        })
        .from(inventoryMaterialIssueItems)
        .innerJoin(
          inventoryMaterialIssues,
          eq(inventoryMaterialIssueItems.materialIssueId, inventoryMaterialIssues.id),
        ),
      inventoryRepository.listLedger({ page: 1, pageSize: 10, sortOrder: 'desc', movementType: 'all' }),
    ]);

    const itemMap = new Map(allItems.map((i) => [i.id, i]));
    const catMap = new Map(catRows.map((c) => [c.id, c.name]));
    const whMap = new Map(whRows.map((w) => [w.id, w.name]));

    let totalStockQuantity = 0;
    let totalInventoryValue = 0;
    let reservedStock = 0;
    let damagedStock = 0;

    const perItemQty = new Map<string, number>();
    const whStats = new Map<string, { warehouseName: string; value: number; quantity: number }>();
    const catStats = new Map<string, { categoryName: string; value: number; itemCount: Set<string> }>();

    for (const bal of balRows) {
      const item = itemMap.get(bal.itemId);
      if (!item) continue;
      const onHand = Number(bal.quantityOnHand || '0');
      const reserved = Number(bal.reservedQty || '0');
      const damaged = Number(bal.damagedQty || '0');
      const avgCost = Number(bal.avgUnitCost || '0') > 0 ? Number(bal.avgUnitCost) : Number(item.unitCost || '0');
      const val = round2(onHand * avgCost);

      totalStockQuantity = round2(totalStockQuantity + onHand);
      totalInventoryValue = round2(totalInventoryValue + val);
      reservedStock = round2(reservedStock + reserved);
      damagedStock = round2(damagedStock + damaged);
      perItemQty.set(item.id, round2((perItemQty.get(item.id) ?? 0) + onHand));

      const wSlot = whStats.get(bal.warehouseId) ?? {
        warehouseName: whMap.get(bal.warehouseId) ?? 'Warehouse',
        value: 0,
        quantity: 0,
      };
      wSlot.value = round2(wSlot.value + val);
      wSlot.quantity = round2(wSlot.quantity + onHand);
      whStats.set(bal.warehouseId, wSlot);

      const cSlot = catStats.get(item.categoryId) ?? {
        categoryName: catMap.get(item.categoryId) ?? 'Category',
        value: 0,
        itemCount: new Set<string>(),
      };
      cSlot.value = round2(cSlot.value + val);
      cSlot.itemCount.add(item.id);
      catStats.set(item.categoryId, cSlot);
    }

    const activeItems = allItems.filter((i) => i.isActive);
    let lowStockItems = 0;
    let outOfStockItems = 0;
    for (const item of activeItems) {
      const q = perItemQty.get(item.id) ?? 0;
      if (q <= 0) outOfStockItems += 1;
      if (q <= Number(item.reorderLevel || '0')) lowStockItems += 1;
    }

    const monthKeys: string[] = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date();
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() - i);
      monthKeys.push(d.toISOString().slice(0, 7));
    }

    const monthlyPurchaseVsConsumption = monthKeys.map((month) => {
      const purchasedValue = round2(
        poRows
          .filter((p) => p.status !== 'cancelled' && p.orderDate.startsWith(month))
          .reduce((a, b) => a + Number(b.totalAmount || '0'), 0),
      );
      const consumedValue = round2(
        issueLineRows
          .filter((l) => l.issueDate.startsWith(month))
          .reduce((a, b) => a + Number(b.issuedQuantity) * Number(b.unitCost), 0),
      );
      return { month, purchasedValue, consumedValue };
    });

    const usageByItem = new Map<string, number>();
    for (const il of issueLineRows) {
      usageByItem.set(il.itemId, round2((usageByItem.get(il.itemId) ?? 0) + Number(il.issuedQuantity)));
    }
    const topUsedItems = Array.from(usageByItem.entries())
      .map(([itemId, consumedQty]) => {
        const it = itemMap.get(itemId);
        return {
          itemSku: it?.sku ?? '-',
          itemName: it?.name ?? 'Item',
          consumedQty,
        };
      })
      .sort((a, b) => b.consumedQty - a.consumedQty)
      .slice(0, 10);

    return {
      kpis: {
        totalItems: activeItems.length,
        totalStockQuantity,
        totalInventoryValue,
        availableStock: computeAvailableStock({
          quantityOnHand: totalStockQuantity,
          reservedQty: reservedStock,
        }),
        reservedStock,
        lowStockItems,
        outOfStockItems,
        pendingPurchaseRequests: pendingPrRow[0]?.count ?? 0,
        pendingGrns: pendingGrnRow[0]?.count ?? 0,
        pendingMaterialIssues: pendingMiRow[0]?.count ?? 0,
        pendingMaterialReturns: pendingMrRow[0]?.count ?? 0,
        damagedStock,
        toolsAssignedCount: assignedToolsRow[0]?.count ?? 0,
      },
      warehouseStockValue: Array.from(whStats.values()),
      categoryInventoryValue: Array.from(catStats.values()).map((c) => ({
        categoryName: c.categoryName,
        value: c.value,
        itemCount: c.itemCount.size,
      })),
      monthlyPurchaseVsConsumption,
      topUsedItems,
      recentMovements: recentRes.items,
    };
  },

  async runReport(query: InventoryReportQuery): Promise<InventoryReportResult> {
    const db = getDb();
    const rt = query.reportType;

    // 1. Stock & Valuation Reports
    if (
      [
        'current_stock',
        'warehouse_wise_stock',
        'category_wise_stock',
        'item_wise_stock',
        'inventory_valuation',
        'low_stock',
        'out_of_stock',
        'overstock',
        'damaged_stock',
        'physical_verification',
        'warehouse_inventory_value',
        'average_purchase_cost',
      ].includes(rt)
    ) {
      const balances = await inventoryRepository.listStockBalances({
        warehouseId: query.warehouseId || undefined,
        categoryId: query.categoryId || undefined,
        itemId: query.itemId || undefined,
      });

      const filtered =
        rt === 'low_stock'
          ? balances.filter((b) => b.isLowStock)
          : rt === 'out_of_stock'
            ? balances.filter((b) => b.isOutOfStock)
            : rt === 'damaged_stock'
              ? balances.filter((b) => b.damagedQty > 0)
              : balances;

      const totalVal = round2(filtered.reduce((a, b) => a + b.stockValue, 0));
      return {
        reportType: rt,
        title: `Inventory ${rt.replace(/_/g, ' ').toUpperCase()}`,
        description: 'Live warehouse-wise inventory balance, reserved/available buckets, and WAC valuation.',
        columns: [
          { key: 'warehouseName', header: 'Warehouse' },
          { key: 'itemSku', header: 'SKU' },
          { key: 'itemName', header: 'Item' },
          { key: 'categoryName', header: 'Category' },
          { key: 'quantityOnHand', header: 'Physical Qty' },
          { key: 'reservedQty', header: 'Reserved' },
          { key: 'availableQty', header: 'Available' },
          { key: 'damagedQty', header: 'Damaged' },
          { key: 'avgUnitCost', header: 'Unit Cost' },
          { key: 'stockValue', header: 'Valuation' },
        ],
        rows: filtered.map((b) => ({
          warehouseName: b.warehouseName,
          itemSku: b.itemSku,
          itemName: b.itemName,
          categoryName: b.categoryName,
          quantityOnHand: b.quantityOnHand,
          reservedQty: b.reservedQty,
          availableQty: b.availableQty,
          damagedQty: b.damagedQty,
          avgUnitCost: b.avgUnitCost,
          stockValue: b.stockValue,
        })),
        summary: [
          { label: 'Records', value: String(filtered.length) },
          { label: 'Total Valuation', value: totalVal.toFixed(2) },
        ],
      };
    }

    // 2. Material Issues / Employee / Site / Elevator / Project reports
    if (
      [
        'material_issue',
        'material_consumption',
        'employee_wise_material',
        'site_wise_material',
        'elevator_wise_material',
        'project_wise_material',
      ].includes(rt)
    ) {
      const rows = await db
        .select({
          issueNumber: inventoryMaterialIssues.issueNumber,
          issueDate: inventoryMaterialIssues.issueDate,
          issueType: inventoryMaterialIssues.issueType,
          employeeName: employees.fullName,
          customerName: customers.companyName,
          siteName: sites.siteName,
          elevatorCode: elevators.elevatorCode,
          itemSku: items.sku,
          itemName: items.name,
          issuedQty: inventoryMaterialIssueItems.issuedQuantity,
          usedQty: inventoryMaterialIssueItems.usedQuantity,
          returnedQty: inventoryMaterialIssueItems.returnedQuantity,
          unitCost: inventoryMaterialIssueItems.unitCost,
          status: inventoryMaterialIssues.status,
        })
        .from(inventoryMaterialIssueItems)
        .innerJoin(
          inventoryMaterialIssues,
          eq(inventoryMaterialIssueItems.materialIssueId, inventoryMaterialIssues.id),
        )
        .innerJoin(items, eq(inventoryMaterialIssueItems.itemId, items.id))
        .leftJoin(employees, eq(inventoryMaterialIssues.employeeId, employees.id))
        .leftJoin(customers, eq(inventoryMaterialIssues.customerId, customers.id))
        .leftJoin(sites, eq(inventoryMaterialIssues.siteId, sites.id))
        .leftJoin(elevators, eq(inventoryMaterialIssues.elevatorId, elevators.id))
        .orderBy(desc(inventoryMaterialIssues.issueDate))
        .limit(200);

      return {
        reportType: rt,
        title: `Inventory ${rt.replace(/_/g, ' ').toUpperCase()}`,
        description: 'Traceable material issue & consumption across technicians, sites, elevators & projects.',
        columns: [
          { key: 'issueNumber', header: 'Issue #' },
          { key: 'issueDate', header: 'Date' },
          { key: 'issueType', header: 'Type' },
          { key: 'employeeName', header: 'Technician / Staff' },
          { key: 'siteName', header: 'Customer / Site' },
          { key: 'elevatorCode', header: 'Elevator' },
          { key: 'itemSku', header: 'SKU' },
          { key: 'itemName', header: 'Item' },
          { key: 'issuedQty', header: 'Issued' },
          { key: 'usedQty', header: 'Used' },
          { key: 'returnedQty', header: 'Returned' },
          { key: 'value', header: 'Value' },
        ],
        rows: rows.map((r) => ({
          issueNumber: r.issueNumber,
          issueDate: r.issueDate,
          issueType: r.issueType,
          employeeName: r.employeeName ?? '-',
          siteName: r.siteName ?? r.customerName ?? '-',
          elevatorCode: r.elevatorCode ?? '-',
          itemSku: r.itemSku,
          itemName: r.itemName,
          issuedQty: Number(r.issuedQty),
          usedQty: Number(r.usedQty),
          returnedQty: Number(r.returnedQty),
          value: round2(Number(r.issuedQty) * Number(r.unitCost)),
        })),
        summary: [{ label: 'Lines', value: String(rows.length) }],
      };
    }

    // 3. Purchase History
    if (rt === 'purchase_history' || rt === 'monthly_purchase_value') {
      const rows = await db
        .select({
          poNumber: purchaseOrders.poNumber,
          orderDate: purchaseOrders.orderDate,
          supplierName: suppliers.name,
          itemSku: items.sku,
          itemName: items.name,
          orderedQuantity: purchaseOrderItems.orderedQuantity,
          receivedQuantity: purchaseOrderItems.receivedQuantity,
          unitCost: purchaseOrderItems.unitCost,
          lineTotal: purchaseOrderItems.lineTotal,
        })
        .from(purchaseOrderItems)
        .innerJoin(purchaseOrders, eq(purchaseOrderItems.purchaseOrderId, purchaseOrders.id))
        .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
        .innerJoin(items, eq(purchaseOrderItems.itemId, items.id))
        .where(isNull(purchaseOrders.deletedAt))
        .orderBy(desc(purchaseOrders.orderDate))
        .limit(200);

      return {
        reportType: rt,
        title: `Inventory ${rt.replace(/_/g, ' ').toUpperCase()}`,
        description: 'Historical item purchase prices, quantities received, and supplier references.',
        columns: [
          { key: 'poNumber', header: 'PO #' },
          { key: 'orderDate', header: 'Date' },
          { key: 'supplierName', header: 'Supplier' },
          { key: 'itemSku', header: 'SKU' },
          { key: 'itemName', header: 'Item' },
          { key: 'orderedQuantity', header: 'Ordered' },
          { key: 'receivedQuantity', header: 'Received' },
          { key: 'unitCost', header: 'Unit Cost' },
          { key: 'lineTotal', header: 'Total' },
        ],
        rows: rows.map((r) => ({
          ...r,
          orderedQuantity: Number(r.orderedQuantity),
          receivedQuantity: Number(r.receivedQuantity),
          unitCost: Number(r.unitCost),
          lineTotal: Number(r.lineTotal),
        })),
        summary: [{ label: 'PO Line Items', value: String(rows.length) }],
      };
    }

    // 4. Stock Adjustments / Transfers / Ledger defaults
    if (rt === 'stock_adjustment') {
      const adjs = await db
        .select({
          adjustmentNumber: inventoryStockAdjustments.adjustmentNumber,
          whName: warehouses.name,
          itemSku: items.sku,
          itemName: items.name,
          systemQuantity: inventoryStockAdjustments.systemQuantity,
          physicalQuantity: inventoryStockAdjustments.physicalQuantity,
          differenceQuantity: inventoryStockAdjustments.differenceQuantity,
          reasonCode: inventoryStockAdjustments.reasonCode,
          status: inventoryStockAdjustments.status,
        })
        .from(inventoryStockAdjustments)
        .innerJoin(warehouses, eq(inventoryStockAdjustments.warehouseId, warehouses.id))
        .innerJoin(items, eq(inventoryStockAdjustments.itemId, items.id))
        .orderBy(desc(inventoryStockAdjustments.createdAt));
      return {
        reportType: rt,
        title: 'Stock Adjustments Audit Report',
        description: 'Physical stock variances, reasons, approvals, and reversals.',
        columns: [
          { key: 'adjustmentNumber', header: 'Adjustment #' },
          { key: 'whName', header: 'Warehouse' },
          { key: 'itemSku', header: 'SKU' },
          { key: 'itemName', header: 'Item' },
          { key: 'systemQuantity', header: 'System Qty' },
          { key: 'physicalQuantity', header: 'Physical Qty' },
          { key: 'differenceQuantity', header: 'Variance' },
          { key: 'reasonCode', header: 'Reason' },
          { key: 'status', header: 'Status' },
        ],
        rows: adjs.map((a) => ({
          ...a,
          systemQuantity: Number(a.systemQuantity),
          physicalQuantity: Number(a.physicalQuantity),
          differenceQuantity: Number(a.differenceQuantity),
        })),
        summary: [{ label: 'Adjustments', value: String(adjs.length) }],
      };
    }

    if (rt === 'stock_transfer') {
      const trfs = await db.select().from(inventoryStockTransfers).orderBy(desc(inventoryStockTransfers.transferDate));
      return {
        reportType: rt,
        title: 'Warehouse Stock Transfer Report',
        description: 'Inter-warehouse dispatches, in-transit tracking, and receipts.',
        columns: [
          { key: 'transferNumber', header: 'Transfer #' },
          { key: 'transferDate', header: 'Date' },
          { key: 'transportDetails', header: 'Transport' },
          { key: 'status', header: 'Status' },
        ],
        rows: trfs.map((t) => ({
          transferNumber: t.transferNumber,
          transferDate: t.transferDate,
          transportDetails: t.transportDetails ?? '-',
          status: t.status,
        })),
        summary: [{ label: 'Transfers', value: String(trfs.length) }],
      };
    }

    // Default Movement / Fast-Slow-Dead Ledger Report
    const ledgerRes = await inventoryRepository.listLedger({
      page: 1,
      pageSize: 100,
      sortOrder: 'desc',
      warehouseId: query.warehouseId || undefined,
      itemId: query.itemId || undefined,
      movementType:
        rt === 'stock_inward' ? 'stock_in' : rt === 'stock_outward' ? 'stock_out' : 'all',
      fromDate: query.fromDate,
      toDate: query.toDate,
    });
    return {
      reportType: rt,
      title: `Inventory ${rt.replace(/_/g, ' ').toUpperCase()}`,
      description: 'Immutable inventory ledger transaction trail.',
      columns: [
        { key: 'movementNumber', header: 'Movement #' },
        { key: 'movementType', header: 'Type' },
        { key: 'itemSku', header: 'SKU' },
        { key: 'itemName', header: 'Item' },
        { key: 'warehouseName', header: 'Warehouse' },
        { key: 'quantity', header: 'Qty' },
        { key: 'balanceAfter', header: 'Balance After' },
        { key: 'referenceNo', header: 'Reference' },
        { key: 'createdAt', header: 'Timestamp' },
      ],
      rows: ledgerRes.items.map((l) => ({
        movementNumber: l.movementNumber,
        movementType: l.movementType,
        itemSku: l.itemSku,
        itemName: l.itemName,
        warehouseName: l.warehouseName,
        quantity: Number(l.quantity),
        balanceAfter: Number(l.balanceAfter),
        referenceNo: l.referenceNo ?? '-',
        createdAt: l.createdAt.slice(0, 10),
      })),
      summary: [{ label: 'Movements', value: String(ledgerRes.items.length) }],
    };
  },
};
