import { desc, eq, isNull, ne } from 'drizzle-orm';
import { getDb } from '../../../db/index.js';
import {
  accessRequestGrants,
  accessRequests,
  amcBillingSchedules,
  amcContractElevators,
  amcContracts,
  amcRenewalFollowups,
  amcVisits,
  auditLogs,
  backupHistory,
  commercialDocuments,
  customerPayments,
  customers,
  departments,
  dmsCategories,
  dmsDocuments,
  elevators,
  employees,
  expenseCategories,
  expenses,
  financeIncomes,
  goodsReceipts,
  inventoryMaterialIssueItems,
  inventoryMaterialIssues,
  items,
  loginEvents,
  notificationDeliveryLogs,
  notificationRecipients,
  notifications,
  purchaseOrders,
  purchaseRequests,
  purchaseReturns,
  rolePermissions,
  roles,
  securityEvents,
  sites,
  stockBalances,
  stockMovements,
  supplierInvoices,
  supplierPayments,
  suppliers,
  userRoles,
  userSessions,
  users,
  warehouses,
} from '../../../db/schema/index.js';
import type { HrAccessScope } from '../../hr/hr.scope.js';
import type { AdapterOutput } from './hr-workforce.adapter.js';

export async function runSupplyFinanceGovAdapter(
  dataSourceKey: string,
  _scope: HrAccessScope,
): Promise<AdapterOutput | null> {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);

  // 9. AMC Management Reports
  if (dataSourceKey.startsWith('amc.')) {
    if (dataSourceKey === 'amc.renewals') {
      const fups = await db
        .select({
          f: amcRenewalFollowups,
          contractNumber: amcContracts.contractNumber,
          customerId: amcContracts.customerId,
          customerName: customers.companyName,
          siteId: amcContracts.siteId,
        })
        .from(amcRenewalFollowups)
        .innerJoin(amcContracts, eq(amcRenewalFollowups.amcContractId, amcContracts.id))
        .innerJoin(customers, eq(amcContracts.customerId, customers.id));

      return {
        rows: fups.map((r) => ({
          id: r.f.id,
          contractNumber: r.contractNumber,
          customerName: r.customerName,
          status: r.f.status,
          expectedValue: Number(r.f.proposedValue ?? 0),
          nextFollowUpDate: r.f.followupDate ?? '—',
          _meta: {
            recordDate: r.f.followupDate,
            customerId: r.customerId,
            siteId: r.siteId,
            status: r.f.status,
            amountValue: Number(r.f.proposedValue ?? 0),
          },
        })),
        summary: [{ label: 'Renewal Follow-ups', value: String(fups.length) }],
      };
    }

    if (dataSourceKey === 'amc.elevator_coverage') {
      const links = await db
        .select({
          contractNumber: amcContracts.contractNumber,
          endDate: amcContracts.endDate,
          status: amcContracts.status,
          customerId: amcContracts.customerId,
          siteId: amcContracts.siteId,
          elevatorId: elevators.id,
          elevatorCode: elevators.elevatorCode,
          siteName: sites.siteName,
        })
        .from(amcContractElevators)
        .innerJoin(amcContracts, eq(amcContractElevators.amcContractId, amcContracts.id))
        .innerJoin(elevators, eq(amcContractElevators.elevatorId, elevators.id))
        .innerJoin(sites, eq(elevators.siteId, sites.id));

      return {
        rows: links.map((r) => ({
          id: `${r.contractNumber}-${r.elevatorId}`,
          elevatorCode: r.elevatorCode,
          siteName: r.siteName,
          contractNumber: r.contractNumber,
          endDate: r.endDate,
          status: r.status,
          _meta: {
            recordDate: r.endDate,
            customerId: r.customerId,
            siteId: r.siteId,
            elevatorId: r.elevatorId,
            status: r.status,
          },
        })),
        summary: [{ label: 'Covered Elevators', value: String(links.length) }],
      };
    }

    if (dataSourceKey === 'amc.revenue') {
      const bills = await db
        .select({
          b: amcBillingSchedules,
          contractNumber: amcContracts.contractNumber,
          customerId: amcContracts.customerId,
          customerName: customers.companyName,
          siteId: amcContracts.siteId,
        })
        .from(amcBillingSchedules)
        .innerJoin(amcContracts, eq(amcBillingSchedules.amcContractId, amcContracts.id))
        .innerJoin(customers, eq(amcContracts.customerId, customers.id))
        .orderBy(desc(amcBillingSchedules.dueDate));

      return {
        rows: bills.map((r) => ({
          id: r.b.id,
          contractNumber: r.contractNumber,
          customerName: r.customerName,
          dueDate: r.b.dueDate,
          amount: Number(r.b.totalAmount),
          status: r.b.status,
          _meta: {
            recordDate: r.b.dueDate,
            customerId: r.customerId,
            siteId: r.siteId,
            status: r.b.status,
            amountValue: Number(r.b.totalAmount),
          },
        })),
        summary: [{ label: 'Billing Milestones', value: String(bills.length) }],
      };
    }

    const contractRows = await db
      .select({
        c: amcContracts,
        customerName: customers.companyName,
        siteName: sites.siteName,
      })
      .from(amcContracts)
      .innerJoin(customers, eq(amcContracts.customerId, customers.id))
      .innerJoin(sites, eq(amcContracts.siteId, sites.id))
      .where(isNull(amcContracts.deletedAt))
      .orderBy(desc(amcContracts.endDate));

    if (dataSourceKey === 'amc.pm_compliance') {
      const visits = await db.select().from(amcVisits);
      return {
        rows: contractRows.map((r) => {
          const list = visits.filter((v) => v.amcContractId === r.c.id);
          const completed = list.filter((v) => ['completed', 'verified'].includes(v.status)).length;
          return {
            id: r.c.id,
            contractNumber: r.c.contractNumber,
            customerName: r.customerName,
            scheduledVisits: list.length,
            completedVisits: completed,
            complianceRate: list.length > 0 ? Math.round((completed / list.length) * 1000) / 10 : 0,
            _meta: { customerId: r.c.customerId, siteId: r.c.siteId, status: r.c.status },
          };
        }),
        summary: [{ label: 'AMC Contracts Tracked', value: String(contractRows.length) }],
      };
    }

    if (dataSourceKey === 'amc.profitability') {
      const expRows = await db
        .select({ amcContractId: expenses.amcContractId, totalAmount: expenses.totalAmount, status: expenses.status })
        .from(expenses)
        .where(isNull(expenses.deletedAt));
      const expMap = new Map<string, number>();
      for (const e of expRows) {
        if (e.amcContractId && e.status !== 'cancelled' && e.status !== 'rejected') {
          expMap.set(e.amcContractId, (expMap.get(e.amcContractId) ?? 0) + Number(e.totalAmount));
        }
      }
      return {
        rows: contractRows.map((r) => {
          const rev = Number(r.c.contractValue);
          const cost = Math.round((expMap.get(r.c.id) ?? 0) * 100) / 100;
          return {
            id: r.c.id,
            contractNumber: r.c.contractNumber,
            customerName: r.customerName,
            contractRevenue: rev,
            verifiedMaterialCost: cost,
            netMargin: Math.round((rev - cost) * 100) / 100,
            _meta: { recordDate: r.c.startDate, customerId: r.c.customerId, amountValue: rev - cost },
          };
        }),
        summary: [{ label: 'Contracts Analyzed', value: String(contractRows.length) }],
      };
    }

    if (dataSourceKey === 'amc.customer_summary') {
      const byCust = new Map<string, { name: string; count: number; active: number; val: number }>();
      for (const r of contractRows) {
        const cur = byCust.get(r.c.customerId) ?? { name: r.customerName, count: 0, active: 0, val: 0 };
        cur.count += 1;
        if (r.c.status === 'active') cur.active += 1;
        cur.val += Number(r.c.contractValue);
        byCust.set(r.c.customerId, cur);
      }
      return {
        rows: Array.from(byCust.entries()).map(([id, v]) => ({
          id,
          customerName: v.name,
          contractCount: v.count,
          activeCount: v.active,
          totalContractValue: Math.round(v.val * 100) / 100,
          _meta: { customerId: id, amountValue: v.val },
        })),
        summary: [{ label: 'AMC Customers', value: String(byCust.size) }],
      };
    }

    const horizonDate = new Date();
    horizonDate.setUTCDate(horizonDate.getUTCDate() + 60);
    const horizonIso = horizonDate.toISOString().slice(0, 10);
    const filtered = contractRows.filter((r) => {
      if (dataSourceKey === 'amc.active') return r.c.status === 'active';
      if (dataSourceKey === 'amc.expired') return r.c.status === 'expired' || r.c.endDate < today;
      if (dataSourceKey === 'amc.upcoming_expiry') {
        return r.c.status === 'active' && r.c.endDate >= today && r.c.endDate <= horizonIso;
      }
      return true;
    });

    return {
      rows: filtered.map((r) => {
        const diffDays = Math.ceil(
          (new Date(`${r.c.endDate}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) /
            86_400_000,
        );
        return {
          id: r.c.id,
          contractNumber: r.c.contractNumber,
          customerName: r.customerName,
          siteName: r.siteName,
          startDate: r.c.startDate,
          endDate: r.c.endDate,
          daysRemaining: diffDays,
          contractValue: Number(r.c.contractValue),
          status: r.c.status,
          _meta: {
            recordDate: r.c.endDate,
            customerId: r.c.customerId,
            siteId: r.c.siteId,
            status: r.c.status,
            amountValue: Number(r.c.contractValue),
          },
        };
      }),
      summary: [{ label: 'Contracts', value: String(filtered.length) }],
    };
  }

  // 12. Inventory Reports
  if (dataSourceKey.startsWith('inventory.')) {
    if (dataSourceKey === 'inventory.ledger' || dataSourceKey === 'inventory.movements_summary') {
      const moves = await db
        .select({
          m: stockMovements,
          itemCode: items.sku,
          itemName: items.name,
          whName: warehouses.name,
        })
        .from(stockMovements)
        .innerJoin(items, eq(stockMovements.itemId, items.id))
        .innerJoin(warehouses, eq(stockMovements.warehouseId, warehouses.id))
        .orderBy(desc(stockMovements.createdAt));

      if (dataSourceKey === 'inventory.movements_summary') {
        const byType = new Map<string, { count: number; qty: number }>();
        for (const r of moves) {
          const cur = byType.get(r.m.movementType) ?? { count: 0, qty: 0 };
          cur.count += 1;
          cur.qty += Math.abs(Number(r.m.quantity));
          byType.set(r.m.movementType, cur);
        }
        return {
          rows: Array.from(byType.entries()).map(([movementType, v]) => ({
            id: movementType,
            movementType,
            movementCount: v.count,
            totalQty: Math.round(v.qty * 100) / 100,
          })),
          summary: [{ label: 'Movement Categories', value: String(byType.size) }],
        };
      }

      return {
        rows: moves.map((r) => ({
          id: r.m.id,
          createdAt: r.m.createdAt.toISOString(),
          itemCode: r.itemCode,
          itemName: r.itemName,
          warehouseName: r.whName,
          movementType: r.m.movementType,
          quantityDelta: Number(r.m.quantity),
          _meta: { recordDate: r.m.createdAt.toISOString().slice(0, 10), status: r.m.movementType },
        })),
        summary: [{ label: 'Ledger Movements', value: String(moves.length) }],
      };
    }

    if (dataSourceKey === 'inventory.consumption') {
      const issueRows = await db
        .select({
          ii: inventoryMaterialIssueItems,
          issueDate: inventoryMaterialIssues.issueDate,
          itemCode: items.sku,
          itemName: items.name,
        })
        .from(inventoryMaterialIssueItems)
        .innerJoin(inventoryMaterialIssues, eq(inventoryMaterialIssueItems.materialIssueId, inventoryMaterialIssues.id))
        .innerJoin(items, eq(inventoryMaterialIssueItems.itemId, items.id));

      const byItem = new Map<string, { code: string; name: string; issued: number; returned: number }>();
      for (const r of issueRows) {
        const cur = byItem.get(r.ii.itemId) ?? {
          code: r.itemCode,
          name: r.itemName,
          issued: 0,
          returned: 0,
        };
        cur.issued += Number(r.ii.issuedQuantity);
        cur.returned += Number(r.ii.returnedQuantity);
        byItem.set(r.ii.itemId, cur);
      }
      return {
        rows: Array.from(byItem.entries()).map(([id, v]) => ({
          id,
          itemCode: v.code,
          itemName: v.name,
          issuedQty: v.issued,
          returnedQty: v.returned,
          netConsumedQty: Math.max(0, v.issued - v.returned),
        })),
        summary: [{ label: 'Items Consumed', value: String(byItem.size) }],
      };
    }

    const balRows = await db
      .select({
        b: stockBalances,
        item: items,
        whName: warehouses.name,
      })
      .from(stockBalances)
      .innerJoin(items, eq(stockBalances.itemId, items.id))
      .innerJoin(warehouses, eq(stockBalances.warehouseId, warehouses.id))
      .where(isNull(items.deletedAt));

    if (dataSourceKey === 'inventory.dead_stock') {
      const cutoff = new Date();
      cutoff.setUTCDate(cutoff.getUTCDate() - 90);
      const lastMoveRows = await db
        .select({ itemId: stockMovements.itemId, createdAt: stockMovements.createdAt })
        .from(stockMovements)
        .orderBy(desc(stockMovements.createdAt));
      const lastMoveMap = new Map<string, Date>();
      for (const m of lastMoveRows) {
        if (!lastMoveMap.has(m.itemId)) lastMoveMap.set(m.itemId, m.createdAt);
      }
      const dead = balRows.filter((r) => {
        const onHand = Number(r.b.quantityOnHand);
        const last = lastMoveMap.get(r.item.id);
        return onHand > 0 && (!last || last < cutoff);
      });
      return {
        rows: dead.map((r) => {
          const qty = Number(r.b.quantityOnHand);
          const cost = Number(r.b.avgUnitCost || r.item.unitCost);
          const last = lastMoveMap.get(r.item.id);
          return {
            id: r.b.id,
            itemCode: r.item.sku,
            itemName: r.item.name,
            quantityOnHand: qty,
            lastMovementAt: last ? last.toISOString().slice(0, 10) : 'Never',
            stockValue: Math.round(qty * cost * 100) / 100,
            _meta: { amountValue: qty * cost },
          };
        }),
        summary: [{ label: 'Dead Stock SKUs (90+ days)', value: String(dead.length) }],
      };
    }

    const mapped = balRows.map((r) => {
      const onHand = Number(r.b.quantityOnHand);
      const reserved = Number(r.b.reservedQty);
      const avail = onHand - reserved;
      const reorder = Number(r.item.reorderLevel);
      const unitCost = Number(r.b.avgUnitCost || r.item.unitCost);
      return {
        id: r.b.id,
        itemCode: r.item.sku,
        itemName: r.item.name,
        warehouseName: r.whName,
        quantityOnHand: onHand,
        quantityReserved: reserved,
        quantityAvailable: avail,
        reorderLevel: reorder,
        unitCost,
        totalValue: Math.round(onHand * unitCost * 100) / 100,
        _meta: { amountValue: onHand * unitCost },
      };
    });

    const filtered = mapped.filter((r) => {
      if (dataSourceKey === 'inventory.low_stock') return r.quantityAvailable <= r.reorderLevel && r.quantityAvailable > 0;
      if (dataSourceKey === 'inventory.out_of_stock') return r.quantityAvailable <= 0;
      return true;
    });

    return {
      rows: filtered,
      summary: [{ label: 'Inventory Rows', value: String(filtered.length) }],
    };
  }

  // 13. Purchases Reports
  if (dataSourceKey.startsWith('purchases.')) {
    if (dataSourceKey === 'purchases.requisitions') {
      const prs = await db
        .select()
        .from(purchaseRequests)
        .where(isNull(purchaseRequests.deletedAt))
        .orderBy(desc(purchaseRequests.requestedDate));
      return {
        rows: prs.map((r) => ({
          id: r.id,
          prNumber: r.requestNumber,
          title: r.notes,
          priority: r.priority,
          status: r.status,
          estimatedTotal: Number(r.estimatedBudget),
          createdAt: r.requestedDate,
          _meta: {
            recordDate: r.requestedDate,
            departmentId: r.departmentId,
            customerId: r.customerId,
            siteId: r.siteId,
            status: r.status,
            priority: r.priority,
            amountValue: Number(r.estimatedBudget),
          },
        })),
        summary: [{ label: 'Purchase Requisitions', value: String(prs.length) }],
      };
    }

    if (dataSourceKey === 'purchases.returns') {
      const rets = await db
        .select({ ret: purchaseReturns, supName: suppliers.name })
        .from(purchaseReturns)
        .innerJoin(suppliers, eq(purchaseReturns.supplierId, suppliers.id))
        .orderBy(desc(purchaseReturns.returnDate));
      return {
        rows: rets.map((r) => ({
          id: r.ret.id,
          returnNumber: r.ret.returnNumber,
          supplierName: r.supName,
          returnDate: r.ret.returnDate,
          totalAmount: Number(r.ret.returnAmount),
          status: r.ret.status,
          _meta: {
            recordDate: r.ret.returnDate,
            supplierId: r.ret.supplierId,
            status: r.ret.status,
            amountValue: Number(r.ret.returnAmount),
          },
        })),
        summary: [{ label: 'Purchase Returns', value: String(rets.length) }],
      };
    }

    if (dataSourceKey === 'purchases.cost_analysis') {
      const invs = await db
        .select({ inv: supplierInvoices, supName: suppliers.name })
        .from(supplierInvoices)
        .innerJoin(suppliers, eq(supplierInvoices.supplierId, suppliers.id))
        .where(isNull(supplierInvoices.deletedAt));

      const bySup = new Map<string, { name: string; cnt: number; sub: number; tax: number; tot: number }>();
      for (const r of invs) {
        const cur = bySup.get(r.inv.supplierId) ?? { name: r.supName, cnt: 0, sub: 0, tax: 0, tot: 0 };
        cur.cnt += 1;
        cur.sub += Number(r.inv.subtotalAmount);
        cur.tax += Number(r.inv.taxAmount);
        cur.tot += Number(r.inv.totalAmount);
        bySup.set(r.inv.supplierId, cur);
      }
      return {
        rows: Array.from(bySup.entries()).map(([id, v]) => ({
          id,
          supplierName: v.name,
          invoiceCount: v.cnt,
          subtotal: Math.round(v.sub * 100) / 100,
          taxAmount: Math.round(v.tax * 100) / 100,
          totalAmount: Math.round(v.tot * 100) / 100,
          _meta: { supplierId: id, amountValue: v.tot },
        })),
        summary: [{ label: 'Suppliers Invoiced', value: String(bySup.size) }],
      };
    }

    const pos = await db
      .select({ po: purchaseOrders, supCode: suppliers.supplierCode, supName: suppliers.name })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .where(isNull(purchaseOrders.deletedAt))
      .orderBy(desc(purchaseOrders.orderDate));

    if (dataSourceKey === 'purchases.supplier_summary') {
      const bySup = new Map<string, { code: string; name: string; count: number; total: number }>();
      for (const r of pos) {
        const cur = bySup.get(r.po.supplierId) ?? {
          code: r.supCode,
          name: r.supName,
          count: 0,
          total: 0,
        };
        cur.count += 1;
        cur.total += Number(r.po.totalAmount);
        bySup.set(r.po.supplierId, cur);
      }
      return {
        rows: Array.from(bySup.entries()).map(([id, v]) => ({
          id,
          supplierCode: v.code,
          supplierName: v.name,
          orderCount: v.count,
          totalPurchaseValue: Math.round(v.total * 100) / 100,
          _meta: { supplierId: id, amountValue: v.total },
        })),
        summary: [{ label: 'Suppliers', value: String(bySup.size) }],
      };
    }

    if (dataSourceKey === 'purchases.pending_grn') {
      const grnPos = new Set((await db.select({ poId: goodsReceipts.purchaseOrderId }).from(goodsReceipts)).map((g) => g.poId));
      const pending = pos.filter(
        (r) =>
          ['approved', 'sent_to_supplier', 'acknowledged', 'partially_received'].includes(r.po.status) &&
          !grnPos.has(r.po.id),
      );
      return {
        rows: pending.map((r) => ({
          id: r.po.id,
          poNumber: r.po.poNumber,
          supplierName: r.supName,
          orderDate: r.po.orderDate,
          status: r.po.status,
          grandTotal: Number(r.po.totalAmount),
          _meta: {
            recordDate: r.po.orderDate,
            supplierId: r.po.supplierId,
            status: r.po.status,
            amountValue: Number(r.po.totalAmount),
          },
        })),
        summary: [{ label: 'Pending GRN Orders', value: String(pending.length) }],
      };
    }

    if (dataSourceKey === 'purchases.summary') {
      const byMonth = new Map<string, { cnt: number; val: number }>();
      for (const r of pos) {
        const m = r.po.orderDate.slice(0, 7);
        const cur = byMonth.get(m) ?? { cnt: 0, val: 0 };
        cur.cnt += 1;
        cur.val += Number(r.po.totalAmount);
        byMonth.set(m, cur);
      }
      return {
        rows: Array.from(byMonth.entries()).map(([month, v]) => ({
          id: month,
          month,
          poCount: v.cnt,
          totalPoAmount: Math.round(v.val * 100) / 100,
          invoicedAmount: 0,
          _meta: { recordDate: `${month}-01`, amountValue: v.val },
        })),
        summary: [{ label: 'Months', value: String(byMonth.size) }],
      };
    }

    return {
      rows: pos.map((r) => ({
        id: r.po.id,
        poNumber: r.po.poNumber,
        supplierName: r.supName,
        orderDate: r.po.orderDate,
        status: r.po.status,
        grandTotal: Number(r.po.totalAmount),
        _meta: {
          recordDate: r.po.orderDate,
          supplierId: r.po.supplierId,
          departmentId: r.po.departmentId,
          status: r.po.status,
          amountValue: Number(r.po.totalAmount),
        },
      })),
      summary: [{ label: 'Purchase Orders', value: String(pos.length) }],
    };
  }

  // 14. Finance Reports
  if (dataSourceKey.startsWith('finance.')) {
    if (dataSourceKey === 'finance.income') {
      const rows = await db
        .select()
        .from(financeIncomes)
        .where(isNull(financeIncomes.deletedAt))
        .orderBy(desc(financeIncomes.incomeDate));
      return {
        rows: rows.map((r) => ({
          id: r.id,
          incomeDate: r.incomeDate,
          referenceNumber: r.incomeNumber,
          source: r.category,
          status: r.status,
          amount: Number(r.totalAmount),
          _meta: {
            recordDate: r.incomeDate,
            customerId: r.customerId,
            siteId: r.siteId,
            status: r.status,
            amountValue: Number(r.totalAmount),
          },
        })),
        summary: [{ label: 'Income Entries', value: String(rows.length) }],
      };
    }

    if (dataSourceKey === 'finance.expense') {
      const rows = await db
        .select({ exp: expenses, catName: expenseCategories.name })
        .from(expenses)
        .leftJoin(expenseCategories, eq(expenses.categoryId, expenseCategories.id))
        .where(isNull(expenses.deletedAt))
        .orderBy(desc(expenses.expenseDate));
      return {
        rows: rows.map((r) => ({
          id: r.exp.id,
          expenseDate: r.exp.expenseDate,
          expenseNumber: r.exp.expenseNumber,
          categoryName: r.catName ?? 'Uncategorized',
          status: r.exp.status,
          totalAmount: Number(r.exp.totalAmount),
          _meta: {
            recordDate: r.exp.expenseDate,
            departmentId: r.exp.departmentId,
            employeeId: r.exp.employeeId,
            supplierId: r.exp.supplierId,
            customerId: r.exp.customerId,
            status: r.exp.status,
            amountValue: Number(r.exp.totalAmount),
          },
        })),
        summary: [{ label: 'Expense Records', value: String(rows.length) }],
      };
    }

    if (dataSourceKey === 'finance.customer_payments') {
      const rows = await db
        .select({ p: customerPayments, custName: customers.companyName })
        .from(customerPayments)
        .innerJoin(customers, eq(customerPayments.customerId, customers.id))
        .orderBy(desc(customerPayments.paymentDate));
      return {
        rows: rows.map((r) => ({
          id: r.p.id,
          paymentDate: r.p.paymentDate,
          paymentNumber: r.p.receiptNumber,
          customerName: r.custName,
          paymentMode: r.p.paymentMode,
          amount: Number(r.p.amount),
          status: r.p.status,
          _meta: {
            recordDate: r.p.paymentDate,
            customerId: r.p.customerId,
            status: r.p.status,
            amountValue: Number(r.p.amount),
          },
        })),
        summary: [{ label: 'Customer Receipts', value: String(rows.length) }],
      };
    }

    if (dataSourceKey === 'finance.supplier_payments') {
      const rows = await db
        .select({ p: supplierPayments, supName: suppliers.name })
        .from(supplierPayments)
        .innerJoin(suppliers, eq(supplierPayments.supplierId, suppliers.id))
        .orderBy(desc(supplierPayments.paymentDate));
      return {
        rows: rows.map((r) => ({
          id: r.p.id,
          paymentDate: r.p.paymentDate,
          paymentNumber: r.p.voucherNumber,
          supplierName: r.supName,
          paymentMode: r.p.paymentMode,
          amount: Number(r.p.amount),
          status: r.p.status,
          _meta: {
            recordDate: r.p.paymentDate,
            supplierId: r.p.supplierId,
            status: r.p.status,
            amountValue: Number(r.p.amount),
          },
        })),
        summary: [{ label: 'Supplier Payments', value: String(rows.length) }],
      };
    }

    if (dataSourceKey === 'finance.receivables') {
      const docs = await db
        .select({ doc: commercialDocuments, custName: customers.companyName })
        .from(commercialDocuments)
        .innerJoin(customers, eq(commercialDocuments.customerId, customers.id))
        .where(isNull(commercialDocuments.deletedAt));
      const invs = docs.filter((d) => d.doc.documentType === 'invoice' && d.doc.status !== 'paid' && d.doc.status !== 'cancelled');
      return {
        rows: invs.map((r) => ({
          id: r.doc.id,
          documentNumber: r.doc.documentNumber,
          customerName: r.custName,
          issueDate: r.doc.issueDate,
          totalAmount: Number(r.doc.totalAmount) - Number(r.doc.paidAmount),
          status: r.doc.status,
          _meta: {
            recordDate: r.doc.issueDate,
            customerId: r.doc.customerId,
            status: r.doc.status,
            amountValue: Number(r.doc.totalAmount) - Number(r.doc.paidAmount),
          },
        })),
        summary: [{ label: 'Open Receivables', value: String(invs.length) }],
      };
    }

    if (dataSourceKey === 'finance.payables') {
      const invs = await db
        .select({ inv: supplierInvoices, supName: suppliers.name })
        .from(supplierInvoices)
        .innerJoin(suppliers, eq(supplierInvoices.supplierId, suppliers.id))
        .where(isNull(supplierInvoices.deletedAt));
      const open = invs.filter((r) => r.inv.status !== 'paid');
      return {
        rows: open.map((r) => ({
          id: r.inv.id,
          invoiceNumber: r.inv.invoiceNumber,
          supplierName: r.supName,
          invoiceDate: r.inv.invoiceDate,
          totalAmount: Number(r.inv.totalAmount) - Number(r.inv.paidAmount),
          status: r.inv.status,
          _meta: {
            recordDate: r.inv.invoiceDate,
            supplierId: r.inv.supplierId,
            status: r.inv.status,
            amountValue: Number(r.inv.totalAmount) - Number(r.inv.paidAmount),
          },
        })),
        summary: [{ label: 'Open Payables', value: String(open.length) }],
      };
    }

    if (dataSourceKey === 'finance.outstanding') {
      const custInvs = await db
        .select({ doc: commercialDocuments, custName: customers.companyName })
        .from(commercialDocuments)
        .innerJoin(customers, eq(commercialDocuments.customerId, customers.id))
        .where(isNull(commercialDocuments.deletedAt));
      const supInvs = await db
        .select({ inv: supplierInvoices, supName: suppliers.name })
        .from(supplierInvoices)
        .innerJoin(suppliers, eq(supplierInvoices.supplierId, suppliers.id))
        .where(isNull(supplierInvoices.deletedAt));

      const outRows = [
        ...custInvs
          .filter((d) => d.doc.documentType === 'invoice' && Number(d.doc.totalAmount) > Number(d.doc.paidAmount))
          .map((d) => ({
            id: `ar-${d.doc.id}`,
            partyType: 'Receivable (Customer)',
            partyName: d.custName,
            referenceNumber: d.doc.documentNumber,
            dueAmount: Number(d.doc.totalAmount) - Number(d.doc.paidAmount),
            dueDate: d.doc.dueDate ?? d.doc.issueDate,
            _meta: { recordDate: d.doc.dueDate ?? d.doc.issueDate, customerId: d.doc.customerId },
          })),
        ...supInvs
          .filter((s) => s.inv.status !== 'paid')
          .map((s) => ({
            id: `ap-${s.inv.id}`,
            partyType: 'Payable (Supplier)',
            partyName: s.supName,
            referenceNumber: s.inv.invoiceNumber,
            dueAmount: Number(s.inv.totalAmount) - Number(s.inv.paidAmount),
            dueDate: s.inv.dueDate,
            _meta: { recordDate: s.inv.dueDate, supplierId: s.inv.supplierId },
          })),
      ];
      return {
        rows: outRows,
        summary: [{ label: 'Outstanding Balances', value: String(outRows.length) }],
      };
    }

    // cash_flow | monthly_summary | profitability
    const incRows = await db.select().from(financeIncomes).where(isNull(financeIncomes.deletedAt));
    const expRows = await db.select().from(expenses).where(isNull(expenses.deletedAt));
    const approvedInc = incRows.filter((i) => !['draft', 'cancelled'].includes(i.status));
    const approvedExp = expRows.filter((e) => !['draft', 'cancelled', 'rejected'].includes(e.status));

    if (dataSourceKey === 'finance.profitability') {
      const totInc = approvedInc.reduce((s, r) => s + Number(r.totalAmount), 0);
      const totExp = approvedExp.reduce((s, r) => s + Number(r.totalAmount), 0);
      const net = totInc - totExp;
      const base = Math.max(1, totInc);
      return {
        rows: [
          { id: 'rev', category: 'Approved Direct & Invoiced Income', type: 'income', amount: Math.round(totInc * 100) / 100, sharePercent: 100 },
          { id: 'exp', category: 'Approved Operating Expenses', type: 'expense', amount: Math.round(totExp * 100) / 100, sharePercent: Math.round((totExp / base) * 1000) / 10 },
          { id: 'net', category: 'Net Operating Profit', type: 'summary', amount: Math.round(net * 100) / 100, sharePercent: Math.round((net / base) * 1000) / 10 },
        ],
        summary: [{ label: 'Net Operating Profit', value: `₹${Math.round(net).toLocaleString('en-IN')}` }],
      };
    }

    const byMonth = new Map<string, { inflow: number; outflow: number }>();
    for (const i of approvedInc) {
      const m = i.incomeDate.slice(0, 7);
      const cur = byMonth.get(m) ?? { inflow: 0, outflow: 0 };
      cur.inflow += Number(i.totalAmount);
      byMonth.set(m, cur);
    }
    for (const e of approvedExp) {
      const m = e.expenseDate.slice(0, 7);
      const cur = byMonth.get(m) ?? { inflow: 0, outflow: 0 };
      cur.outflow += Number(e.totalAmount);
      byMonth.set(m, cur);
    }
    return {
      rows: Array.from(byMonth.entries()).sort().map(([month, v]) => ({
        id: month,
        month,
        cashInflow: Math.round(v.inflow * 100) / 100,
        cashOutflow: Math.round(v.outflow * 100) / 100,
        netCashFlow: Math.round((v.inflow - v.outflow) * 100) / 100,
        recognizedRevenue: Math.round(v.inflow * 100) / 100,
        approvedExpenses: Math.round(v.outflow * 100) / 100,
        netOperatingResult: Math.round((v.inflow - v.outflow) * 100) / 100,
        _meta: { recordDate: `${month}-01`, amountValue: v.inflow - v.outflow },
      })),
      summary: [{ label: 'Financial Months', value: String(byMonth.size) }],
    };
  }

  // 15. Document Management Reports
  if (dataSourceKey.startsWith('documents.')) {
    const docs = await db
      .select({ doc: dmsDocuments, catName: dmsCategories.name })
      .from(dmsDocuments)
      .leftJoin(dmsCategories, eq(dmsDocuments.categoryId, dmsCategories.id))
      .where(isNull(dmsDocuments.deletedAt))
      .orderBy(desc(dmsDocuments.createdAt));

    if (dataSourceKey === 'documents.category_summary') {
      const byCat = new Map<string, { name: string; total: number; approved: number; pending: number }>();
      for (const r of docs) {
        const key = r.doc.categoryId;
        const cur = byCat.get(key) ?? {
          name: r.catName ?? 'General',
          total: 0,
          approved: 0,
          pending: 0,
        };
        cur.total += 1;
        if (r.doc.status === 'approved') cur.approved += 1;
        if (r.doc.status === 'pending_approval') cur.pending += 1;
        byCat.set(key, cur);
      }
      return {
        rows: Array.from(byCat.entries()).map(([id, v]) => ({
          id,
          categoryName: v.name,
          totalDocuments: v.total,
          approvedCount: v.approved,
          pendingCount: v.pending,
        })),
        summary: [{ label: 'Categories', value: String(byCat.size) }],
      };
    }

    const horizon = new Date();
    horizon.setUTCDate(horizon.getUTCDate() + 30);
    const horizonIso = horizon.toISOString().slice(0, 10);
    const filtered = docs.filter((r) => {
      if (dataSourceKey === 'documents.expired') {
        return r.doc.isExpired || (r.doc.expiryDate !== null && r.doc.expiryDate < today);
      }
      if (dataSourceKey === 'documents.upcoming_expiry') {
        return r.doc.expiryDate !== null && r.doc.expiryDate >= today && r.doc.expiryDate <= horizonIso;
      }
      if (dataSourceKey === 'documents.pending_approvals') {
        return r.doc.status === 'pending_approval';
      }
      return true;
    });

    return {
      rows: filtered.map((r) => ({
        id: r.doc.id,
        documentNumber: r.doc.documentNumber,
        title: r.doc.title,
        categoryName: r.catName ?? 'General',
        status: r.doc.status,
        expiryDate: r.doc.expiryDate ?? '—',
        createdAt: r.doc.createdAt.toISOString(),
        _meta: {
          recordDate: r.doc.expiryDate ?? r.doc.createdAt.toISOString().slice(0, 10),
          departmentId: r.doc.departmentId,
          customerId: r.doc.customerId,
          employeeId: r.doc.employeeId,
          status: r.doc.status,
        },
      })),
      summary: [{ label: 'Documents', value: String(filtered.length) }],
    };
  }

  // 16. Notification Reports
  if (dataSourceKey.startsWith('notifications.')) {
    if (dataSourceKey === 'notifications.failed_delivery') {
      const logs = await db
        .select()
        .from(notificationDeliveryLogs)
        .where(eq(notificationDeliveryLogs.status, 'failed'))
        .orderBy(desc(notificationDeliveryLogs.createdAt));
      return {
        rows: logs.map((l) => ({
          id: l.id,
          createdAt: l.createdAt.toISOString(),
          channel: l.channel,
          targetAddress: l.targetAddress,
          failureReason: l.failureReason ?? 'Delivery error',
          _meta: { recordDate: l.createdAt.toISOString().slice(0, 10), status: l.status },
        })),
        summary: [{ label: 'Failed Deliveries', value: String(logs.length) }],
      };
    }

    if (dataSourceKey === 'notifications.unread') {
      const recs = await db
        .select({
          r: notificationRecipients,
          title: notifications.title,
          category: notifications.category,
          email: users.email,
        })
        .from(notificationRecipients)
        .innerJoin(notifications, eq(notificationRecipients.notificationId, notifications.id))
        .leftJoin(users, eq(notificationRecipients.userId, users.id))
        .where(isNull(notificationRecipients.readAt))
        .orderBy(desc(notificationRecipients.createdAt));
      return {
        rows: recs.map((x) => ({
          id: x.r.id,
          createdAt: x.r.createdAt.toISOString(),
          category: x.category,
          recipientEmail: x.email ?? '—',
          title: x.title,
          _meta: { recordDate: x.r.createdAt.toISOString().slice(0, 10) },
        })),
        summary: [{ label: 'Unread Notifications', value: String(recs.length) }],
      };
    }

    const notifs = await db.select().from(notifications).orderBy(desc(notifications.createdAt));
    if (dataSourceKey === 'notifications.module_activity') {
      const byCat = new Map<string, { total: number; crit: number }>();
      for (const n of notifs) {
        const cur = byCat.get(n.category) ?? { total: 0, crit: 0 };
        cur.total += 1;
        if (n.severity === 'critical' || n.severity === 'warning') cur.crit += 1;
        byCat.set(n.category, cur);
      }
      return {
        rows: Array.from(byCat.entries()).map(([category, v]) => ({
          id: category,
          category,
          totalCount: v.total,
          criticalCount: v.crit,
        })),
        summary: [{ label: 'Total Notifications', value: String(notifs.length) }],
      };
    }

    return {
      rows: notifs.map((n) => ({
        id: n.id,
        createdAt: n.createdAt.toISOString(),
        category: n.category,
        priority: n.severity,
        title: n.title,
        _meta: { recordDate: n.createdAt.toISOString().slice(0, 10), priority: n.severity },
      })),
      summary: [{ label: 'Notifications', value: String(notifs.length) }],
    };
  }

  // 17. Administration Reports
  if (dataSourceKey.startsWith('admin.')) {
    if (dataSourceKey === 'admin.login_history') {
      const events = await db.select().from(loginEvents).orderBy(desc(loginEvents.createdAt));
      return {
        rows: events.map((e) => {
          const isSuccess = e.eventType === 'login_success';
          return {
            id: e.id,
            createdAt: e.createdAt.toISOString(),
            email: e.email,
            success: isSuccess,
            ipAddress: e.ipAddress ?? '—',
            failureReason: e.failureReason ?? '—',
            _meta: { recordDate: e.createdAt.toISOString().slice(0, 10), status: isSuccess ? 'success' : 'failed' },
          };
        }),
        summary: [{ label: 'Login Events', value: String(events.length) }],
      };
    }

    if (dataSourceKey === 'admin.user_access') {
      const userList = await db.select().from(users).where(isNull(users.deletedAt));
      return {
        rows: userList.map((u) => ({
          id: u.id,
          userName: u.fullName,
          email: u.email,
          status: u.status,
          lastSeenAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : 'Never',
          _meta: { status: u.status },
        })),
        summary: [{ label: 'User Accounts', value: String(userList.length) }],
      };
    }

    if (dataSourceKey === 'admin.user_directory') {
      const [userList, urRows, empRows] = await Promise.all([
        db.select().from(users).where(isNull(users.deletedAt)),
        db
          .select({ userId: userRoles.userId, roleName: roles.name })
          .from(userRoles)
          .innerJoin(roles, eq(userRoles.roleId, roles.id))
          .where(isNull(roles.deletedAt)),
        db
          .select({ userId: employees.userId, departmentId: employees.departmentId, departmentName: departments.name })
          .from(employees)
          .leftJoin(departments, eq(employees.departmentId, departments.id))
          .where(isNull(employees.deletedAt)),
      ]);
      const roleMap = new Map<string, string[]>();
      for (const ur of urRows) {
        const list = roleMap.get(ur.userId) ?? [];
        list.push(ur.roleName);
        roleMap.set(ur.userId, list);
      }
      const empMap = new Map(empRows.filter((e) => e.userId).map((e) => [e.userId!, e]));
      return {
        rows: userList.map((u) => {
          const emp = empMap.get(u.id);
          return {
            id: u.id,
            fullName: u.fullName,
            email: u.email,
            departmentName: emp?.departmentName ?? 'Standalone',
            roleNames: (roleMap.get(u.id) ?? []).join(', ') || 'None',
            status: u.status,
            _meta: { status: u.status, departmentId: emp?.departmentId ?? undefined },
          };
        }),
        summary: [{ label: 'Total Directory Accounts', value: String(userList.length) }],
      };
    }

    if (dataSourceKey === 'admin.blocked_users') {
      const blocked = await db
        .select()
        .from(users)
        .where(isNull(users.deletedAt));
      const filtered = blocked.filter((u) => u.status !== 'active');
      return {
        rows: filtered.map((u) => ({
          id: u.id,
          fullName: u.fullName,
          email: u.email,
          status: u.status,
          failedLoginAttempts: u.failedLoginAttempts,
          reason: u.suspendedReason ?? u.lockedReason ?? 'Inactive / Pending Invite',
          _meta: { status: u.status },
        })),
        summary: [{ label: 'Non-Active / Blocked Accounts', value: String(filtered.length) }],
      };
    }

    if (dataSourceKey === 'admin.role_matrix') {
      const [allRoles, urRows, rpRows] = await Promise.all([
        db.select().from(roles).where(isNull(roles.deletedAt)),
        db.select().from(userRoles),
        db.select().from(rolePermissions),
      ]);
      return {
        rows: allRoles.map((r) => ({
          id: r.id,
          roleName: r.name,
          code: r.code,
          hierarchyLevel: r.hierarchyLevel,
          userCount: urRows.filter((ur) => ur.roleId === r.id).length,
          permissionCount: rpRows.filter((rp) => rp.roleId === r.id).length,
          _meta: { status: r.isActive ? 'active' : 'inactive' },
        })),
        summary: [{ label: 'Configured Roles', value: String(allRoles.length) }],
      };
    }

    if (dataSourceKey === 'admin.department_governance') {
      const [deptRows, empRows] = await Promise.all([
        db.select().from(departments).where(isNull(departments.deletedAt)),
        db.select().from(employees).where(isNull(employees.deletedAt)),
      ]);
      return {
        rows: deptRows.map((d) => {
          const deptsEmps = empRows.filter((e) => e.departmentId === d.id);
          return {
            id: d.id,
            departmentCode: d.code,
            departmentName: d.name,
            employeeCount: deptsEmps.length,
            linkedUserCount: deptsEmps.filter((e) => Boolean(e.userId)).length,
            isActive: d.isActive,
            _meta: { departmentId: d.id, status: d.isActive ? 'active' : 'inactive' },
          };
        }),
        summary: [{ label: 'Departments Governed', value: String(deptRows.length) }],
      };
    }

    if (dataSourceKey === 'admin.access_requests') {
      const rows = await db
        .select({ req: accessRequests, requesterName: users.fullName })
        .from(accessRequests)
        .innerJoin(users, eq(accessRequests.requesterUserId, users.id))
        .orderBy(desc(accessRequests.createdAt));
      return {
        rows: rows.map((r) => ({
          id: r.req.id,
          requestNumber: r.req.requestNumber,
          requesterName: r.requesterName,
          targetModule: r.req.targetModule,
          requestType: r.req.requestType,
          status: r.req.status,
          _meta: { status: r.req.status, recordDate: r.req.createdAt.toISOString().slice(0, 10) },
        })),
        summary: [{ label: 'Access Requests', value: String(rows.length) }],
      };
    }

    if (dataSourceKey === 'admin.temporary_access') {
      const rows = await db
        .select({ grant: accessRequestGrants, userName: users.fullName, email: users.email, roleName: roles.name })
        .from(accessRequestGrants)
        .innerJoin(users, eq(accessRequestGrants.userId, users.id))
        .leftJoin(roles, eq(accessRequestGrants.grantedRoleId, roles.id))
        .orderBy(desc(accessRequestGrants.createdAt));
      return {
        rows: rows.map((r) => ({
          id: r.grant.id,
          userName: r.userName,
          email: r.email,
          grantedScope: r.roleName ?? r.grant.grantedPermissionCode ?? 'Module Access',
          expiresAt: r.grant.expiresAt ? r.grant.expiresAt.toISOString() : 'Permanent',
          isActive: r.grant.isActive,
          _meta: { status: r.grant.isActive ? 'active' : 'expired' },
        })),
        summary: [{ label: 'Access Grants', value: String(rows.length) }],
      };
    }

    if (dataSourceKey === 'admin.active_sessions') {
      const rows = await db
        .select({ sess: userSessions, userName: users.fullName })
        .from(userSessions)
        .innerJoin(users, eq(userSessions.userId, users.id))
        .orderBy(desc(userSessions.lastSeenAt))
        .limit(200);
      return {
        rows: rows.map((r) => ({
          id: r.sess.id,
          userName: r.userName,
          deviceLabel: r.sess.deviceLabel ?? r.sess.deviceType,
          ipAddress: r.sess.ipAddress ?? '—',
          lastSeenAt: r.sess.lastSeenAt.toISOString(),
          sessionState: r.sess.revokedAt ? 'revoked' : r.sess.expiresAt > new Date() ? 'active' : 'expired',
          _meta: { status: r.sess.revokedAt ? 'revoked' : 'active' },
        })),
        summary: [{ label: 'Tracked Sessions', value: String(rows.length) }],
      };
    }

    if (dataSourceKey === 'admin.security_events') {
      const rows = await db.select().from(securityEvents).orderBy(desc(securityEvents.createdAt));
      return {
        rows: rows.map((r) => ({
          id: r.id,
          createdAt: r.createdAt.toISOString(),
          eventType: r.eventType,
          severity: r.severity,
          description: r.description,
          isResolved: r.isResolved,
          _meta: { status: r.isResolved ? 'resolved' : 'open', recordDate: r.createdAt.toISOString().slice(0, 10) },
        })),
        summary: [{ label: 'Security Events', value: String(rows.length) }],
      };
    }

    if (dataSourceKey === 'admin.backup_history') {
      const rows = await db.select().from(backupHistory).orderBy(desc(backupHistory.createdAt));
      return {
        rows: rows.map((r) => ({
          id: r.id,
          backupCode: r.backupCode,
          backupType: r.backupType,
          storageProvider: r.storageProvider,
          verifiedRecoverable: r.verifiedRecoverable,
          status: r.status,
          _meta: { status: r.status, recordDate: r.createdAt.toISOString().slice(0, 10) },
        })),
        summary: [{ label: 'Backup Snapshots', value: String(rows.length) }],
      };
    }

    if (dataSourceKey === 'admin.governance_summary') {
      const [allU, allR, openReq, openAlerts, bkpCount] = await Promise.all([
        db.select({ status: users.status }).from(users).where(isNull(users.deletedAt)),
        db.select({ id: roles.id }).from(roles).where(isNull(roles.deletedAt)),
        db.select({ id: accessRequests.id }).from(accessRequests).where(ne(accessRequests.status, 'approved')),
        db.select({ id: securityEvents.id }).from(securityEvents).where(eq(securityEvents.isResolved, false)),
        db.select({ id: backupHistory.id }).from(backupHistory),
      ]);
      const rows = [
        { id: 'kpi-1', metric: 'Total ERP Accounts', category: 'Identity', value: String(allU.length), notes: `${allU.filter((u) => u.status === 'active').length} active accounts` },
        { id: 'kpi-2', metric: 'Blocked / Suspended / Locked', category: 'Identity', value: String(allU.filter((u) => u.status !== 'active').length), notes: 'Accounts prevented from login' },
        { id: 'kpi-3', metric: 'RBAC Roles Defined', category: 'Access Control', value: String(allR.length), notes: 'System + Custom roles' },
        { id: 'kpi-4', metric: 'Open Access Requests', category: 'Governance', value: String(openReq.length), notes: 'Non-finalized requests' },
        { id: 'kpi-5', metric: 'Unresolved Security Events', category: 'Security', value: String(openAlerts.length), notes: 'Requires admin review' },
        { id: 'kpi-6', metric: 'Backup Snapshots Logged', category: 'Resilience', value: String(bkpCount.length), notes: 'Verified metadata records' },
      ];
      return {
        rows,
        summary: [{ label: 'Governance Dimensions', value: String(rows.length) }],
      };
    }

    const logs = await db
      .select({ log: auditLogs, actorName: users.fullName, actorEmail: users.email })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .orderBy(desc(auditLogs.createdAt));

    if (dataSourceKey === 'admin.user_activity') {
      const byUser = new Map<string, { name: string; email: string; cnt: number; last: string }>();
      for (const r of logs) {
        const uid = r.log.actorUserId ?? 'system';
        const ts = r.log.createdAt.toISOString();
        const cur = byUser.get(uid) ?? {
          name: r.actorName ?? 'System',
          email: r.actorEmail ?? '—',
          cnt: 0,
          last: ts,
        };
        cur.cnt += 1;
        if (ts > cur.last) cur.last = ts;
        byUser.set(uid, cur);
      }
      return {
        rows: Array.from(byUser.entries()).map(([id, v]) => ({
          id,
          userName: v.name,
          email: v.email,
          eventCount: v.cnt,
          lastActivityAt: v.last,
          _meta: { createdByUserId: id === 'system' ? null : id },
        })),
        summary: [{ label: 'Active Actors', value: String(byUser.size) }],
      };
    }

    const filteredLogs =
      dataSourceKey === 'admin.permission_changes'
        ? logs.filter((r) => r.log.entityType.includes('role') || r.log.action.includes('role') || r.log.action.includes('permission'))
        : logs;

    return {
      rows: filteredLogs.map((r) => ({
        id: r.log.id,
        createdAt: r.log.createdAt.toISOString(),
        actorName: r.actorName ?? 'System',
        action: r.log.action,
        entityType: r.log.entityType,
        entityId: r.log.entityId ?? '—',
        ipAddress: r.log.ipAddress ?? '—',
        _meta: {
          recordDate: r.log.createdAt.toISOString().slice(0, 10),
          createdByUserId: r.log.actorUserId,
        },
      })),
      summary: [{ label: 'Audit Entries', value: String(filteredLogs.length) }],
    };
  }

  return null;
}
