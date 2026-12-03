import { and, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import type {
  PurchaseDashboardSummary,
  PurchaseReportQuery,
  PurchaseReportResult,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  departments,
  goodsReceiptItems,
  goodsReceipts,
  itemCategories,
  items,
  purchaseBudgets,
  purchaseOrderItems,
  purchaseOrders,
  purchaseRequests,
  purchaseReturns,
  supplierInvoices,
  supplierQuotations,
  suppliers,
} from '../../db/schema/index.js';
import { purchasesOpsRepository } from './purchases-ops.repository.js';
import { round2 } from './purchases.utils.js';

export const purchasesAnalyticsRepository = {
  async getDashboardSummary(filters?: {
    fromDate?: string;
    toDate?: string;
    supplierId?: string;
    departmentId?: string;
  }): Promise<PurchaseDashboardSummary> {
    const db = getDb();
    const today = new Date();
    const monthPrefix = today.toISOString().slice(0, 7);

    const poConds = [isNull(purchaseOrders.deletedAt)];
    if (filters?.fromDate) poConds.push(gte(purchaseOrders.orderDate, filters.fromDate));
    if (filters?.toDate) poConds.push(lte(purchaseOrders.orderDate, filters.toDate));
    if (filters?.supplierId) poConds.push(eq(purchaseOrders.supplierId, filters.supplierId));
    if (filters?.departmentId) poConds.push(eq(purchaseOrders.departmentId, filters.departmentId));

    const prConds = [isNull(purchaseRequests.deletedAt)];
    if (filters?.fromDate) prConds.push(gte(purchaseRequests.requestedDate, filters.fromDate));
    if (filters?.toDate) prConds.push(lte(purchaseRequests.requestedDate, filters.toDate));
    if (filters?.departmentId) prConds.push(eq(purchaseRequests.departmentId, filters.departmentId));

    const [prRows, poRows, grnPendingRow, invRows, retRows, quoteRows, poLinesWithCat, budgetRows, deptRows] =
      await Promise.all([
        db
          .select({
            id: purchaseRequests.id,
            requestNumber: purchaseRequests.requestNumber,
            status: purchaseRequests.status,
            notes: purchaseRequests.notes,
            requestedDate: purchaseRequests.requestedDate,
          })
          .from(purchaseRequests)
          .where(and(...prConds))
          .orderBy(desc(purchaseRequests.createdAt)),
        db
          .select({
            id: purchaseOrders.id,
            poNumber: purchaseOrders.poNumber,
            supplierId: purchaseOrders.supplierId,
            supplierName: suppliers.name,
            departmentId: purchaseOrders.departmentId,
            projectName: purchaseOrders.projectName,
            orderDate: purchaseOrders.orderDate,
            status: purchaseOrders.status,
            totalAmount: purchaseOrders.totalAmount,
          })
          .from(purchaseOrders)
          .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
          .where(and(...poConds))
          .orderBy(desc(purchaseOrders.createdAt)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(goodsReceipts)
          .where(eq(goodsReceipts.status, 'pending_verification')),
        db
          .select({
            status: supplierInvoices.status,
            totalAmount: supplierInvoices.totalAmount,
            paidAmount: supplierInvoices.paidAmount,
          })
          .from(supplierInvoices)
          .where(isNull(supplierInvoices.deletedAt)),
        db
          .select({
            id: purchaseReturns.id,
            returnNumber: purchaseReturns.returnNumber,
            supplierName: suppliers.name,
            returnAmount: purchaseReturns.returnAmount,
            status: purchaseReturns.status,
            returnDate: purchaseReturns.returnDate,
          })
          .from(purchaseReturns)
          .innerJoin(suppliers, eq(purchaseReturns.supplierId, suppliers.id))
          .orderBy(desc(purchaseReturns.createdAt)),
        db
          .select({
            id: supplierQuotations.id,
            quotationCode: supplierQuotations.quotationCode,
            supplierName: suppliers.name,
            totalAmount: supplierQuotations.totalAmount,
            status: supplierQuotations.status,
            quotationDate: supplierQuotations.quotationDate,
          })
          .from(supplierQuotations)
          .innerJoin(suppliers, eq(supplierQuotations.supplierId, suppliers.id))
          .orderBy(desc(supplierQuotations.createdAt))
          .limit(5),
        db
          .select({
            categoryName: itemCategories.name,
            lineTotal: purchaseOrderItems.lineTotal,
          })
          .from(purchaseOrderItems)
          .innerJoin(purchaseOrders, eq(purchaseOrderItems.purchaseOrderId, purchaseOrders.id))
          .innerJoin(items, eq(purchaseOrderItems.itemId, items.id))
          .innerJoin(itemCategories, eq(items.categoryId, itemCategories.id))
          .where(and(...poConds)),
        db.select().from(purchaseBudgets),
        db.select({ id: departments.id, name: departments.name }).from(departments),
      ]);

    const recentGrns = await db
      .select({
        id: goodsReceipts.id,
        grnNumber: goodsReceipts.grnNumber,
        poNumber: purchaseOrders.poNumber,
        supplierName: suppliers.name,
        receivedDate: goodsReceipts.receivedDate,
      })
      .from(goodsReceipts)
      .innerJoin(purchaseOrders, eq(goodsReceipts.purchaseOrderId, purchaseOrders.id))
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .orderBy(desc(goodsReceipts.createdAt))
      .limit(5);

    const activePos = poRows.filter((p) => p.status !== 'cancelled');
    const totalPurchaseValue = round2(activePos.reduce((s, p) => s + Number(p.totalAmount), 0));
    const monthlyPurchaseValue = round2(
      activePos
        .filter((p) => p.orderDate.startsWith(monthPrefix))
        .reduce((s, p) => s + Number(p.totalAmount), 0),
    );
    const pendingSupplierBills = invRows.filter((i) => i.status !== 'paid').length;
    const outstandingSupplierPayments = round2(
      invRows.reduce((s, i) => s + Math.max(0, Number(i.totalAmount) - Number(i.paidAmount)), 0),
    );

    const kpis = {
      totalPurchaseRequests: prRows.length,
      pendingPurchaseRequests: prRows.filter((r) => ['pending_approval', 'submitted'].includes(r.status)).length,
      approvedPurchaseRequests: prRows.filter((r) => ['approved', 'partially_converted', 'converted'].includes(r.status)).length,
      rejectedPurchaseRequests: prRows.filter((r) => r.status === 'rejected').length,
      totalPurchaseOrders: poRows.length,
      pendingPurchaseOrders: poRows.filter((p) => p.status === 'pending_approval').length,
      ordersInProgress: poRows.filter((p) => ['approved', 'sent_to_supplier', 'acknowledged', 'in_progress'].includes(p.status)).length,
      partiallyReceivedOrders: poRows.filter((p) => p.status === 'partially_received').length,
      fullyReceivedOrders: poRows.filter((p) => ['received', 'closed'].includes(p.status)).length,
      pendingGrnVerification: grnPendingRow[0]?.count ?? 0,
      totalPurchaseValue,
      monthlyPurchaseValue,
      pendingSupplierBills,
      outstandingSupplierPayments,
      totalPurchaseReturns: retRows.length,
      cancelledPurchaseOrders: poRows.filter((p) => p.status === 'cancelled').length,
    };

    const totalBudgetPool = round2(budgetRows.reduce((s, b) => s + Number(b.allocatedAmount), 0));
    const monthlyMap = new Map<string, number>();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
      monthlyMap.set(d.toISOString().slice(0, 7), 0);
    }
    for (const p of activePos) {
      const m = p.orderDate.slice(0, 7);
      if (monthlyMap.has(m)) {
        monthlyMap.set(m, round2((monthlyMap.get(m) ?? 0) + Number(p.totalAmount)));
      }
    }
    const monthlyBudgetSlice = totalBudgetPool > 0 ? round2(totalBudgetPool / 12) : 0;
    const monthlyPurchaseOverview = Array.from(monthlyMap.entries()).map(([month, value]) => ({
      month,
      value,
      budget: monthlyBudgetSlice,
    }));

    const supMap = new Map<string, { value: number; orderCount: number }>();
    for (const p of activePos) {
      const cur = supMap.get(p.supplierName) ?? { value: 0, orderCount: 0 };
      cur.value = round2(cur.value + Number(p.totalAmount));
      cur.orderCount += 1;
      supMap.set(p.supplierName, cur);
    }
    const supplierWisePurchase = Array.from(supMap.entries())
      .map(([supplierName, v]) => ({ supplierName, value: v.value, orderCount: v.orderCount }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);

    const catMap = new Map<string, number>();
    for (const l of poLinesWithCat) {
      catMap.set(l.categoryName, round2((catMap.get(l.categoryName) ?? 0) + Number(l.lineTotal)));
    }
    const categoryWisePurchase = Array.from(catMap.entries())
      .map(([categoryName, value]) => ({ categoryName, value }))
      .sort((a, b) => b.value - a.value);

    const deptNameMap = new Map(deptRows.map((d) => [d.id, d.name]));
    const deptSpendMap = new Map<string, number>();
    const deptBudgetMap = new Map<string, number>();
    for (const p of activePos) {
      const dName = (p.departmentId && deptNameMap.get(p.departmentId)) || 'General';
      deptSpendMap.set(dName, round2((deptSpendMap.get(dName) ?? 0) + Number(p.totalAmount)));
    }
    for (const b of budgetRows) {
      const dName = (b.departmentId && deptNameMap.get(b.departmentId)) || 'General';
      deptBudgetMap.set(dName, round2((deptBudgetMap.get(dName) ?? 0) + Number(b.allocatedAmount)));
    }
    const deptNames = Array.from(new Set([...deptSpendMap.keys(), ...deptBudgetMap.keys()]));
    const departmentWisePurchase = deptNames.map((departmentName) => ({
      departmentName,
      value: deptSpendMap.get(departmentName) ?? 0,
      budget: deptBudgetMap.get(departmentName) ?? 0,
    }));

    const projMap = new Map<string, number>();
    for (const p of activePos) {
      if (p.projectName) {
        projMap.set(p.projectName, round2((projMap.get(p.projectName) ?? 0) + Number(p.totalAmount)));
      }
    }
    const projectWisePurchase = Array.from(projMap.entries())
      .map(([projectName, value]) => ({ projectName, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);

    const statusCountMap = new Map<string, number>();
    for (const p of poRows) {
      statusCountMap.set(p.status, (statusCountMap.get(p.status) ?? 0) + 1);
    }
    const poStatusDistribution = Array.from(statusCountMap.entries()).map(([status, count]) => ({
      status,
      count,
    }));

    return {
      kpis,
      monthlyPurchaseOverview,
      supplierWisePurchase,
      categoryWisePurchase,
      departmentWisePurchase,
      projectWisePurchase,
      poStatusDistribution,
      recentActivities: {
        recentRequests: prRows.slice(0, 5).map((r) => ({
          id: r.id,
          number: r.requestNumber,
          summary: r.notes,
          status: r.status,
          date: r.requestedDate,
        })),
        recentOrders: poRows.slice(0, 5).map((o) => ({
          id: o.id,
          number: o.poNumber,
          supplierName: o.supplierName,
          totalAmount: o.totalAmount,
          status: o.status,
          date: o.orderDate,
        })),
        recentQuotations: quoteRows.map((q) => ({
          id: q.id,
          number: q.quotationCode,
          supplierName: q.supplierName,
          totalAmount: q.totalAmount,
          status: q.status,
          date: q.quotationDate,
        })),
        recentReceipts: recentGrns.map((g) => ({
          id: g.id,
          number: g.grnNumber,
          poNumber: g.poNumber,
          supplierName: g.supplierName,
          date: g.receivedDate,
        })),
        recentReturns: retRows.slice(0, 5).map((rt) => ({
          id: rt.id,
          number: rt.returnNumber,
          supplierName: rt.supplierName,
          amount: rt.returnAmount,
          status: rt.status,
          date: rt.returnDate,
        })),
      },
    };
  },

  async generateReport(query: PurchaseReportQuery): Promise<PurchaseReportResult> {
    const db = getDb();
    const { reportType } = query;

    if (reportType === 'purchase_budget_utilization') {
      const budgets = await purchasesOpsRepository.listBudgets();
      return {
        reportType,
        title: 'Purchase Budget Utilization Report',
        description: 'Allocated vs committed PO & billed invoice spend across departments and projects.',
        columns: [
          { key: 'budgetNumber', header: 'Budget #' },
          { key: 'financialYear', header: 'FY' },
          { key: 'scope', header: 'Department / Project' },
          { key: 'budgetCategory', header: 'Category' },
          { key: 'allocated', header: 'Allocated (INR)' },
          { key: 'committed', header: 'Committed (INR)' },
          { key: 'actual', header: 'Actual (INR)' },
          { key: 'remaining', header: 'Remaining (INR)' },
          { key: 'utilization', header: 'Utilization %' },
          { key: 'alertLevel', header: 'Alert' },
        ],
        rows: budgets.map((b) => ({
          budgetNumber: b.budgetNumber,
          financialYear: b.financialYear,
          scope: b.departmentName || b.projectName || 'Company-Wide',
          budgetCategory: b.budgetCategory,
          allocated: b.allocatedAmount,
          committed: b.committedAmount,
          actual: b.actualAmount,
          remaining: b.remainingAmount,
          utilization: `${b.utilizationPercent}%`,
          alertLevel: b.alertLevel.toUpperCase(),
        })),
        summary: [{ label: 'Budgets Tracked', value: String(budgets.length) }],
      };
    }

    if (reportType === 'supplier_performance') {
      const perf = await purchasesOpsRepository.listSupplierPerformance();
      return {
        reportType,
        title: 'Supplier Performance & Delivery Scorecard',
        description: 'Actual PO value, on-time delivery %, rejection rate, returns, and payables per vendor.',
        columns: [
          { key: 'supplierCode', header: 'Code' },
          { key: 'supplierName', header: 'Supplier' },
          { key: 'totalOrders', header: 'Orders' },
          { key: 'totalPurchaseValue', header: 'Total Spend (INR)' },
          { key: 'onTimeDeliveryPercent', header: 'On-Time %' },
          { key: 'rejectedMaterialPercent', header: 'Rejected %' },
          { key: 'outstandingPayables', header: 'Outstanding AP (INR)' },
          { key: 'manualRating', header: 'Score (1-5)' },
        ],
        rows: perf.map((p) => ({
          supplierCode: p.supplierCode,
          supplierName: p.supplierName,
          totalOrders: p.totalOrders,
          totalPurchaseValue: p.totalPurchaseValue,
          onTimeDeliveryPercent: p.onTimeDeliveryPercent !== null ? `${p.onTimeDeliveryPercent}%` : 'N/A',
          rejectedMaterialPercent: p.rejectedMaterialPercent !== null ? `${p.rejectedMaterialPercent}%` : 'N/A',
          outstandingPayables: p.outstandingPayables,
          manualRating: p.manualRating !== null ? p.manualRating : 'Unrated',
        })),
        summary: [{ label: 'Suppliers Evaluated', value: String(perf.length) }],
      };
    }

    if (reportType === 'purchase_request' || reportType === 'pending_pr' || reportType === 'emergency_purchase') {
      const prs = await db
        .select({
          requestNumber: purchaseRequests.requestNumber,
          requestedDate: purchaseRequests.requestedDate,
          requiredByDate: purchaseRequests.requiredByDate,
          departmentName: departments.name,
          requestType: purchaseRequests.requestType,
          priority: purchaseRequests.priority,
          estimatedBudget: purchaseRequests.estimatedBudget,
          status: purchaseRequests.status,
        })
        .from(purchaseRequests)
        .leftJoin(departments, eq(purchaseRequests.departmentId, departments.id))
        .where(isNull(purchaseRequests.deletedAt))
        .orderBy(desc(purchaseRequests.createdAt));

      const filtered =
        reportType === 'pending_pr'
          ? prs.filter((p) => ['pending_approval', 'submitted'].includes(p.status))
          : reportType === 'emergency_purchase'
            ? prs.filter((p) => p.requestType === 'emergency_purchase' || p.priority === 'urgent')
            : prs;

      return {
        reportType,
        title:
          reportType === 'pending_pr'
            ? 'Pending Purchase Requests Report'
            : reportType === 'emergency_purchase'
              ? 'Emergency Purchase Requests Report'
              : 'Purchase Requests Register',
        description: 'Requisitions across departments, priority levels, and approval statuses.',
        columns: [
          { key: 'requestNumber', header: 'PR #' },
          { key: 'requestedDate', header: 'Date' },
          { key: 'requiredByDate', header: 'Required By' },
          { key: 'departmentName', header: 'Department' },
          { key: 'requestType', header: 'Type' },
          { key: 'priority', header: 'Priority' },
          { key: 'estimatedBudget', header: 'Est. Budget' },
          { key: 'status', header: 'Status' },
        ],
        rows: filtered.map((p) => ({ ...p, departmentName: p.departmentName ?? 'General' })),
        summary: [{ label: 'Total PRs', value: String(filtered.length) }],
      };
    }

    if (reportType === 'grn_receipt_status') {
      const rows = await db
        .select({
          grnNumber: goodsReceipts.grnNumber,
          poNumber: purchaseOrders.poNumber,
          supplierName: suppliers.name,
          receivedDate: goodsReceipts.receivedDate,
          status: goodsReceipts.status,
          acceptedQty: goodsReceiptItems.acceptedQuantity,
          rejectedQty: goodsReceiptItems.rejectedQuantity,
          damagedQty: goodsReceiptItems.damagedQuantity,
        })
        .from(goodsReceipts)
        .innerJoin(purchaseOrders, eq(goodsReceipts.purchaseOrderId, purchaseOrders.id))
        .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
        .leftJoin(goodsReceiptItems, eq(goodsReceiptItems.goodsReceiptId, goodsReceipts.id))
        .orderBy(desc(goodsReceipts.createdAt))
        .limit(300);

      return {
        reportType,
        title: 'GRN & PO Material Receipt Status Report',
        description: 'Goods receipts showing QA accepted, rejected, and damaged quantities per delivery.',
        columns: [
          { key: 'grnNumber', header: 'GRN #' },
          { key: 'poNumber', header: 'PO #' },
          { key: 'supplierName', header: 'Supplier' },
          { key: 'receivedDate', header: 'Received Date' },
          { key: 'acceptedQty', header: 'Accepted Qty' },
          { key: 'rejectedQty', header: 'Rejected Qty' },
          { key: 'damagedQty', header: 'Damaged Qty' },
          { key: 'status', header: 'Verification' },
        ],
        rows: rows.map((r) => ({
          ...r,
          acceptedQty: r.acceptedQty ?? '0',
          rejectedQty: r.rejectedQty ?? '0',
          damagedQty: r.damagedQty ?? '0',
        })),
        summary: [{ label: 'Receipt Lines', value: String(rows.length) }],
      };
    }

    if (reportType === 'supplier_invoice_status') {
      const invs = await db
        .select({
          invoiceNumber: supplierInvoices.invoiceNumber,
          supplierName: suppliers.name,
          poNumber: purchaseOrders.poNumber,
          supplierBillNo: supplierInvoices.supplierBillNo,
          dueDate: supplierInvoices.dueDate,
          totalAmount: supplierInvoices.totalAmount,
          paidAmount: supplierInvoices.paidAmount,
          verificationStatus: supplierInvoices.verificationStatus,
          status: supplierInvoices.status,
        })
        .from(supplierInvoices)
        .innerJoin(suppliers, eq(supplierInvoices.supplierId, suppliers.id))
        .leftJoin(purchaseOrders, eq(supplierInvoices.purchaseOrderId, purchaseOrders.id))
        .where(isNull(supplierInvoices.deletedAt))
        .orderBy(desc(supplierInvoices.createdAt));

      return {
        reportType,
        title: 'Supplier Invoice & 3-Way Match Status Report',
        description: 'Payable bills, 3-way match verification status, paid amounts, and balances.',
        columns: [
          { key: 'invoiceNumber', header: 'PINV #' },
          { key: 'supplierName', header: 'Supplier' },
          { key: 'poNumber', header: 'PO #' },
          { key: 'supplierBillNo', header: 'Vendor Bill #' },
          { key: 'dueDate', header: 'Due Date' },
          { key: 'totalAmount', header: 'Total (INR)' },
          { key: 'paidAmount', header: 'Paid (INR)' },
          { key: 'verificationStatus', header: '3-Way Match' },
          { key: 'status', header: 'Payment Status' },
        ],
        rows: invs.map((i) => ({ ...i, poNumber: i.poNumber ?? 'Direct' })),
        summary: [{ label: 'Invoices Listed', value: String(invs.length) }],
      };
    }

    if (reportType === 'purchase_return') {
      const rets = await db
        .select({
          returnNumber: purchaseReturns.returnNumber,
          supplierName: suppliers.name,
          itemSku: items.sku,
          itemName: items.name,
          returnDate: purchaseReturns.returnDate,
          quantity: purchaseReturns.quantity,
          returnAmount: purchaseReturns.returnAmount,
          reasonCode: purchaseReturns.reasonCode,
          creditNoteReference: purchaseReturns.creditNoteReference,
          status: purchaseReturns.status,
        })
        .from(purchaseReturns)
        .innerJoin(suppliers, eq(purchaseReturns.supplierId, suppliers.id))
        .innerJoin(items, eq(purchaseReturns.itemId, items.id))
        .orderBy(desc(purchaseReturns.createdAt));

      return {
        reportType,
        title: 'Purchase Return & Credit Note Tracking Report',
        description: 'Material returned to suppliers with credit note references.',
        columns: [
          { key: 'returnNumber', header: 'Return #' },
          { key: 'supplierName', header: 'Supplier' },
          { key: 'itemSku', header: 'SKU' },
          { key: 'itemName', header: 'Item' },
          { key: 'returnDate', header: 'Date' },
          { key: 'quantity', header: 'Qty' },
          { key: 'returnAmount', header: 'Value (INR)' },
          { key: 'creditNoteReference', header: 'Credit Note #' },
          { key: 'status', header: 'Status' },
        ],
        rows: rets.map((r) => ({ ...r, creditNoteReference: r.creditNoteReference ?? 'Pending' })),
        summary: [{ label: 'Returns', value: String(rets.length) }],
      };
    }

    if (reportType === 'quotation_comparison') {
      const comps = await purchasesOpsRepository.listComparisons();
      return {
        reportType,
        title: 'Quotation Comparison & Supplier Selection Report',
        description: 'Audit trail of supplier bids selected and non-lowest justifications.',
        columns: [
          { key: 'comparisonNumber', header: 'Comparison #' },
          { key: 'title', header: 'Title' },
          { key: 'rfqNumber', header: 'RFQ #' },
          { key: 'selectionsCount', header: 'Selected Lines' },
          { key: 'status', header: 'Status' },
        ],
        rows: comps.map((c) => ({
          comparisonNumber: c.comparisonNumber,
          title: c.title,
          rfqNumber: c.rfqNumber ?? '—',
          selectionsCount: c.selections.length,
          status: c.status,
        })),
        summary: [{ label: 'Comparisons', value: String(comps.length) }],
      };
    }

    if (reportType === 'item_wise_purchase' || reportType === 'category_wise_purchase' || reportType === 'purchase_price_history') {
      const poLines = await db
        .select({
          poNumber: purchaseOrders.poNumber,
          orderDate: purchaseOrders.orderDate,
          supplierName: suppliers.name,
          sku: items.sku,
          itemName: items.name,
          categoryName: itemCategories.name,
          orderedQuantity: purchaseOrderItems.orderedQuantity,
          unitCost: purchaseOrderItems.unitCost,
          lineTotal: purchaseOrderItems.lineTotal,
        })
        .from(purchaseOrderItems)
        .innerJoin(purchaseOrders, eq(purchaseOrderItems.purchaseOrderId, purchaseOrders.id))
        .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
        .innerJoin(items, eq(purchaseOrderItems.itemId, items.id))
        .innerJoin(itemCategories, eq(items.categoryId, itemCategories.id))
        .where(isNull(purchaseOrders.deletedAt))
        .orderBy(desc(purchaseOrders.orderDate))
        .limit(400);

      return {
        reportType,
        title:
          reportType === 'category_wise_purchase'
            ? 'Category-wise Purchase Analysis'
            : reportType === 'purchase_price_history'
              ? 'Item Purchase Price History'
              : 'Item-wise Purchase Summary',
        description: 'Historical PO item pricing, quantities, categories, and vendor sourcing.',
        columns: [
          { key: 'orderDate', header: 'PO Date' },
          { key: 'poNumber', header: 'PO #' },
          { key: 'supplierName', header: 'Supplier' },
          { key: 'sku', header: 'SKU' },
          { key: 'itemName', header: 'Item' },
          { key: 'categoryName', header: 'Category' },
          { key: 'orderedQuantity', header: 'Qty' },
          { key: 'unitCost', header: 'Unit Cost' },
          { key: 'lineTotal', header: 'Line Total' },
        ],
        rows: poLines,
        summary: [{ label: 'PO Lines Analyzed', value: String(poLines.length) }],
      };
    }

    // Default PO / Summary / Pending PO / Supplier-wise / Department-wise / Project-wise / Monthly / Yearly reports
    const poRows = await db
      .select({
        poNumber: purchaseOrders.poNumber,
        orderDate: purchaseOrders.orderDate,
        supplierName: suppliers.name,
        departmentName: departments.name,
        projectName: purchaseOrders.projectName,
        totalAmount: purchaseOrders.totalAmount,
        status: purchaseOrders.status,
      })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .leftJoin(departments, eq(purchaseOrders.departmentId, departments.id))
      .where(isNull(purchaseOrders.deletedAt))
      .orderBy(desc(purchaseOrders.orderDate));

    const filtered =
      reportType === 'pending_po'
        ? poRows.filter((p) => !['received', 'closed', 'cancelled'].includes(p.status))
        : poRows;

    const totalSum = round2(filtered.reduce((s, r) => s + Number(r.totalAmount), 0));
    return {
      reportType,
      title: `Purchase Report — ${reportType.replace(/_/g, ' ').toUpperCase()}`,
      description: 'Database-backed Purchase Orders register and spend totals.',
      columns: [
        { key: 'poNumber', header: 'PO #' },
        { key: 'orderDate', header: 'Order Date' },
        { key: 'supplierName', header: 'Supplier' },
        { key: 'departmentName', header: 'Department' },
        { key: 'projectName', header: 'Project' },
        { key: 'totalAmount', header: 'Grand Total (INR)' },
        { key: 'status', header: 'Status' },
      ],
      rows: filtered.map((r) => ({
        ...r,
        departmentName: r.departmentName ?? 'General',
        projectName: r.projectName ?? '—',
      })),
      summary: [
        { label: 'Orders', value: String(filtered.length) },
        { label: 'Total Spend', value: `INR ${totalSum.toLocaleString('en-IN')}` },
      ],
    };
  },
};
