import {
  and,
  desc,
  eq,
  inArray,
  isNull,
  ne,
  sql,
} from 'drizzle-orm';
import type {
  AmcCalendarQuery,
  AmcDashboardSummary,
  AmcReportQuery,
  AmcVisitItem,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcBillingSchedules,
  amcContractElevators,
  amcContracts,
  amcRenewalFollowups,
  amcVisits,
  commercialDocuments,
  customers,
  elevators,
  employees,
  expenses,
  items,
  serviceComplaints,
  sites,
  stockMovements,
  taskMaterialRequests,
  tasks,
} from '../../db/schema/index.js';
import { amcRepository } from './amc.repository.js';
import type { AmcAccessScope } from './amc.scope.js';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export interface AmcReportResult {
  reportType: string;
  title: string;
  description: string;
  columns: Array<{ key: string; header: string }>;
  rows: Array<Record<string, string | number>>;
  summary: Array<{ label: string; value: string }>;
}

export const amcAnalyticsRepository = {
  async getDashboardSummary(scope?: AmcAccessScope): Promise<AmcDashboardSummary> {
    const db = getDb();
    const todayStr = new Date().toISOString().slice(0, 10);
    const in30 = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const in60 = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
    const in90 = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
    const monthStart = `${todayStr.slice(0, 7)}-01`;
    const sixMonthsAgoDate = new Date();
    sixMonthsAgoDate.setUTCMonth(sixMonthsAgoDate.getUTCMonth() - 5);
    const sixMonthsAgo = `${sixMonthsAgoDate.toISOString().slice(0, 7)}-01`;

    const allContracts = await db
      .select({
        id: amcContracts.id,
        contractNumber: amcContracts.contractNumber,
        customerId: amcContracts.customerId,
        customerName: customers.companyName,
        planType: amcContracts.planType,
        billingFrequency: amcContracts.billingFrequency,
        status: amcContracts.status,
        startDate: amcContracts.startDate,
        endDate: amcContracts.endDate,
        contractValue: amcContracts.contractValue,
        technicianEmployeeId: amcContracts.technicianEmployeeId,
        backupTechnicianEmployeeId: amcContracts.backupTechnicianEmployeeId,
        salesOwnerId: amcContracts.salesOwnerId,
        createdBy: amcContracts.createdBy,
      })
      .from(amcContracts)
      .innerJoin(customers, eq(amcContracts.customerId, customers.id))
      .where(isNull(amcContracts.deletedAt));

    const scopedContracts =
      scope && !scope.isFullAmcAccess
        ? allContracts.filter(
            (c) =>
              c.createdBy === scope.userId ||
              (scope.ownEmployeeId &&
                (c.technicianEmployeeId === scope.ownEmployeeId ||
                  c.backupTechnicianEmployeeId === scope.ownEmployeeId ||
                  c.salesOwnerId === scope.ownEmployeeId)),
          )
        : allContracts;

    const scopedIds = scopedContracts.map((c) => c.id);
    const [elevRows, visitRows, milestoneRows, invoiceRows, expenseRows, empRows] =
      scopedIds.length > 0
        ? await Promise.all([
            db
              .select({ amcContractId: amcContractElevators.amcContractId })
              .from(amcContractElevators)
              .where(inArray(amcContractElevators.amcContractId, scopedIds)),
            db
              .select()
              .from(amcVisits)
              .where(inArray(amcVisits.amcContractId, scopedIds)),
            db
              .select()
              .from(amcBillingSchedules)
              .where(inArray(amcBillingSchedules.amcContractId, scopedIds)),
            db
              .select({
                amcContractId: commercialDocuments.amcContractId,
                issueDate: commercialDocuments.issueDate,
                totalAmount: commercialDocuments.totalAmount,
                paidAmount: commercialDocuments.paidAmount,
                status: commercialDocuments.status,
              })
              .from(commercialDocuments)
              .where(
                and(
                  inArray(commercialDocuments.amcContractId, scopedIds),
                  eq(commercialDocuments.documentType, 'invoice'),
                  ne(commercialDocuments.status, 'cancelled'),
                  isNull(commercialDocuments.deletedAt),
                ),
              ),
            db
              .select({
                amcContractId: expenses.amcContractId,
                amount: expenses.amount,
              })
              .from(expenses)
              .where(
                and(
                  inArray(expenses.amcContractId, scopedIds),
                  eq(expenses.status, 'approved'),
                  isNull(expenses.deletedAt),
                ),
              ),
            db.select({ id: employees.id, fullName: employees.fullName }).from(employees),
          ])
        : [[], [], [], [], [], []];

    const activeContractsList = scopedContracts.filter(
      (c) => c.status === 'active' && c.endDate >= todayStr,
    );
    const expiring30 = activeContractsList.filter((c) => c.endDate <= in30).length;
    const expiring60 = activeContractsList.filter((c) => c.endDate <= in60).length;
    const expiring90 = activeContractsList.filter((c) => c.endDate <= in90).length;
    const expiredContracts = scopedContracts.filter(
      (c) => c.status === 'expired' || (c.status === 'active' && c.endDate < todayStr),
    ).length;
    const pendingApprovalContracts = scopedContracts.filter(
      (c) => c.status === 'pending_approval',
    ).length;

    const activeIds = new Set(activeContractsList.map((c) => c.id));
    const totalCoveredElevators = elevRows.filter((e) => activeIds.has(e.amcContractId)).length;
    const activeContractValue = round2(
      activeContractsList.reduce((acc, c) => acc + Number(c.contractValue || '0'), 0),
    );
    const monthlyRecurringRevenue = round2(activeContractValue / 12);

    const pendingStatuses = new Set(['scheduled', 'assigned', 'in_progress', 'rescheduled']);
    const pendingVisits = visitRows.filter((v) => pendingStatuses.has(v.status)).length;
    const overdueVisits = visitRows.filter(
      (v) => pendingStatuses.has(v.status) && v.scheduledDate < todayStr,
    ).length;
    const completedVisitsThisMonth = visitRows.filter(
      (v) =>
        (v.status === 'completed' || v.status === 'verified') &&
        (v.completedDate ?? v.scheduledDate) >= monthStart,
    ).length;

    const pmDueToDate = visitRows.filter(
      (v) => v.visitType === 'preventive_maintenance' && v.scheduledDate <= todayStr && v.status !== 'cancelled',
    );
    const pmCompletedToDate = pmDueToDate.filter(
      (v) => v.status === 'completed' || v.status === 'verified',
    );
    const pmCompliancePercent =
      pmDueToDate.length > 0 ? round2((pmCompletedToDate.length / pmDueToDate.length) * 100) : 100;

    const renewedCount = scopedContracts.filter((c) => c.status === 'renewed').length;
    const renewablePool = renewedCount + expiredContracts;
    const renewalRatePercent =
      renewablePool > 0 ? round2((renewedCount / renewablePool) * 100) : 100;

    const pendingBillingAmount = round2(
      milestoneRows
        .filter((m) => m.status === 'pending' || m.status === 'invoiced' || m.status === 'partially_paid')
        .reduce((acc, m) => acc + Number(m.totalAmount || '0'), 0),
    );
    const collectedAmountThisMonth = round2(
      invoiceRows
        .filter((i) => i.issueDate >= monthStart)
        .reduce((acc, i) => acc + Number(i.paidAmount || '0'), 0),
    );

    // Groupings
    const planMap = new Map<
      AmcDashboardSummary['contractsByPlanType'][number]['planType'],
      { count: number; value: number }
    >([
      ['comprehensive', { count: 0, value: 0 }],
      ['semi_comprehensive', { count: 0, value: 0 }],
      ['non_comprehensive', { count: 0, value: 0 }],
    ]);
    for (const c of activeContractsList) {
      const slot = planMap.get(c.planType)!;
      slot.count += 1;
      slot.value = round2(slot.value + Number(c.contractValue || '0'));
    }

    const statusCountMap = new Map<AmcDashboardSummary['contractsByStatus'][number]['status'], number>();
    for (const c of scopedContracts) {
      statusCountMap.set(c.status, (statusCountMap.get(c.status) ?? 0) + 1);
    }

    // Monthly trends (last 6 months)
    const monthKeys: string[] = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date();
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() - i);
      monthKeys.push(d.toISOString().slice(0, 7));
    }

    const monthlyVisitsTrend = monthKeys.map((m) => {
      const mVisits = visitRows.filter((v) => v.scheduledDate.startsWith(m));
      return {
        month: m,
        scheduled: mVisits.length,
        completed: mVisits.filter((v) => v.status === 'completed' || v.status === 'verified').length,
        missed: mVisits.filter((v) => v.status === 'missed').length,
      };
    });

    const monthlyRevenueTrend = monthKeys.map((m) => {
      const mInv = invoiceRows.filter((i) => i.issueDate.startsWith(m) && i.issueDate >= sixMonthsAgo);
      return {
        month: m,
        invoiced: round2(mInv.reduce((a, b) => a + Number(b.totalAmount || '0'), 0)),
        collected: round2(mInv.reduce((a, b) => a + Number(b.paidAmount || '0'), 0)),
      };
    });

    const empMap = new Map(empRows.map((e) => [e.id, e.fullName]));
    const techStats = new Map<
      string,
      { employeeId: string; technicianName: string; assignedVisits: number; completedVisits: number; overdueVisits: number }
    >();
    for (const v of visitRows) {
      if (!v.assignedEmployeeId) continue;
      const entry = techStats.get(v.assignedEmployeeId) ?? {
        employeeId: v.assignedEmployeeId,
        technicianName: empMap.get(v.assignedEmployeeId) ?? 'Technician',
        assignedVisits: 0,
        completedVisits: 0,
        overdueVisits: 0,
      };
      entry.assignedVisits += 1;
      if (v.status === 'completed' || v.status === 'verified') entry.completedVisits += 1;
      if (pendingStatuses.has(v.status) && v.scheduledDate < todayStr) entry.overdueVisits += 1;
      techStats.set(v.assignedEmployeeId, entry);
    }

    const expByContract = new Map<string, number>();
    for (const e of expenseRows) {
      if (!e.amcContractId) continue;
      expByContract.set(
        e.amcContractId,
        round2((expByContract.get(e.amcContractId) ?? 0) + Number(e.amount || '0')),
      );
    }

    const topProfitableContracts = activeContractsList
      .map((c) => {
        const val = Number(c.contractValue || '0');
        const cost = expByContract.get(c.id) ?? 0;
        return {
          contractId: c.id,
          contractNumber: c.contractNumber,
          customerName: c.customerName,
          contractValue: val,
          totalCost: cost,
          netMargin: round2(val - cost),
        };
      })
      .sort((a, b) => b.netMargin - a.netMargin)
      .slice(0, 6);

    const [upcomingExpRes, overdueVisitsRes] = await Promise.all([
      amcRepository.listContracts(
        {
          page: 1,
          pageSize: 6,
          sortOrder: 'asc',
          filter: 'expiring_60',
          status: 'all',
          planType: 'all',
          billingFrequency: 'all',
        },
        scope,
      ),
      amcRepository.listVisits(
        {
          page: 1,
          pageSize: 8,
          overdueOnly: true,
          status: 'all',
          visitType: 'all',
        },
        scope,
      ),
    ]);

    return {
      kpis: {
        activeContracts: activeContractsList.length,
        expiring30,
        expiring60,
        expiring90,
        expiredContracts,
        pendingApprovalContracts,
        totalCoveredElevators,
        activeContractValue,
        monthlyRecurringRevenue,
        pendingVisits,
        overdueVisits,
        completedVisitsThisMonth,
        pmCompliancePercent,
        renewalRatePercent,
        pendingBillingAmount,
        collectedAmountThisMonth,
      },
      contractsByPlanType: Array.from(planMap.entries()).map(([planType, data]) => ({
        planType,
        count: data.count,
        value: data.value,
      })),
      contractsByStatus: Array.from(statusCountMap.entries()).map(([status, count]) => ({
        status,
        count,
      })),
      monthlyVisitsTrend,
      monthlyRevenueTrend,
      technicianWorkload: Array.from(techStats.values())
        .sort((a, b) => b.assignedVisits - a.assignedVisits)
        .slice(0, 10),
      upcomingExpirations: upcomingExpRes.items,
      overdueVisitsList: overdueVisitsRes.items,
      topProfitableContracts,
    };
  },

  async getCalendarVisits(
    query: AmcCalendarQuery,
    scope?: AmcAccessScope,
  ): Promise<AmcVisitItem[]> {
    const res = await amcRepository.listVisits(
      {
        page: 1,
        pageSize: 100,
        fromDate: query.fromDate,
        toDate: query.toDate,
        technicianEmployeeId: query.technicianEmployeeId,
        customerId: query.customerId,
        siteId: query.siteId,
        status: query.status,
        visitType: 'all',
      },
      scope,
    );
    return res.items;
  },

  async runReport(query: AmcReportQuery, scope?: AmcAccessScope): Promise<AmcReportResult> {
    const db = getDb();
    const todayStr = new Date().toISOString().slice(0, 10);
    const reportType = query.reportType;

    // 1. Contract portfolio & expiry reports
    if (
      [
        'active_contracts',
        'expiring_30',
        'expiring_60',
        'expiring_90',
        'expired_contracts',
        'renewed_contracts',
      ].includes(reportType)
    ) {
      const filterMap: Record<string, 'active' | 'expiring_30' | 'expiring_60' | 'expiring_90' | 'expired' | 'renewed'> = {
        active_contracts: 'active',
        expiring_30: 'expiring_30',
        expiring_60: 'expiring_60',
        expiring_90: 'expiring_90',
        expired_contracts: 'expired',
        renewed_contracts: 'renewed',
      };
      const res = await amcRepository.listContracts(
        {
          page: 1,
          pageSize: 100,
          sortOrder: 'asc',
          filter: filterMap[reportType]!,
          status: 'all',
          planType: query.planType,
          billingFrequency: 'all',
          customerId: query.customerId,
          technicianEmployeeId: query.technicianEmployeeId,
        },
        scope,
      );
      const totalValue = round2(res.items.reduce((a, b) => a + Number(b.contractValue), 0));
      return {
        reportType,
        title: `AMC ${reportType.replace(/_/g, ' ').toUpperCase()}`,
        description: 'Live AMC contract register filtered by lifecycle window and plan type.',
        columns: [
          { key: 'contractNumber', header: 'Contract #' },
          { key: 'customerName', header: 'Customer' },
          { key: 'siteName', header: 'Site' },
          { key: 'planType', header: 'Plan Type' },
          { key: 'elevatorCount', header: 'Elevators' },
          { key: 'startDate', header: 'Start Date' },
          { key: 'endDate', header: 'End Date' },
          { key: 'daysRemaining', header: 'Days Left' },
          { key: 'contractValue', header: 'Value' },
          { key: 'status', header: 'Status' },
        ],
        rows: res.items.map((c) => ({
          contractNumber: c.contractNumber,
          customerName: c.customerName,
          siteName: c.siteName,
          planType: c.planType,
          elevatorCount: c.elevatorCount,
          startDate: c.startDate,
          endDate: c.endDate,
          daysRemaining: c.daysRemaining,
          contractValue: Number(c.contractValue),
          status: c.status,
        })),
        summary: [
          { label: 'Contracts', value: String(res.items.length) },
          { label: 'Total Portfolio Value', value: totalValue.toFixed(2) },
        ],
      };
    }

    if (reportType === 'lost_contracts') {
      const rows = await db
        .select({
          contractNumber: amcContracts.contractNumber,
          customerName: customers.companyName,
          siteName: sites.siteName,
          endDate: amcContracts.endDate,
          contractValue: amcContracts.contractValue,
          lostReason: amcRenewalFollowups.lostReason,
          notes: amcRenewalFollowups.notes,
        })
        .from(amcRenewalFollowups)
        .innerJoin(amcContracts, eq(amcRenewalFollowups.amcContractId, amcContracts.id))
        .innerJoin(customers, eq(amcContracts.customerId, customers.id))
        .innerJoin(sites, eq(amcContracts.siteId, sites.id))
        .where(eq(amcRenewalFollowups.status, 'lost'))
        .orderBy(desc(amcContracts.endDate));
      return {
        reportType,
        title: 'Lost AMC Renewals Report',
        description: 'Expired/non-renewed contracts marked lost in the renewal pipeline.',
        columns: [
          { key: 'contractNumber', header: 'Contract #' },
          { key: 'customerName', header: 'Customer' },
          { key: 'siteName', header: 'Site' },
          { key: 'endDate', header: 'Expired On' },
          { key: 'contractValue', header: 'Prior Value' },
          { key: 'lostReason', header: 'Lost Reason' },
        ],
        rows: rows.map((r) => ({
          contractNumber: r.contractNumber,
          customerName: r.customerName,
          siteName: r.siteName,
          endDate: r.endDate,
          contractValue: Number(r.contractValue),
          lostReason: r.lostReason || r.notes || '-',
        })),
        summary: [{ label: 'Lost Contracts', value: String(rows.length) }],
      };
    }

    // 2. Billing, GST, Payments & Profitability reports
    if (
      [
        'revenue_summary',
        'gst_summary',
        'billing_vs_collected',
        'overdue_payments',
        'contract_profitability',
      ].includes(reportType)
    ) {
      const contracts = await db
        .select({
          id: amcContracts.id,
          contractNumber: amcContracts.contractNumber,
          customerName: customers.companyName,
          planType: amcContracts.planType,
          baseAmount: amcContracts.baseAmount,
          taxRatePercent: amcContracts.taxRatePercent,
          taxAmount: amcContracts.taxAmount,
          isInterstateGst: amcContracts.isInterstateGst,
          contractValue: amcContracts.contractValue,
        })
        .from(amcContracts)
        .innerJoin(customers, eq(amcContracts.customerId, customers.id))
        .where(
          and(
            isNull(amcContracts.deletedAt),
            ne(amcContracts.status, 'cancelled'),
            ...(query.customerId ? [eq(amcContracts.customerId, query.customerId)] : []),
          ),
        );

      const cIds = contracts.map((c) => c.id);
      const [invRows, expRows] = cIds.length
        ? await Promise.all([
            db
              .select({
                amcContractId: commercialDocuments.amcContractId,
                totalAmount: commercialDocuments.totalAmount,
                paidAmount: commercialDocuments.paidAmount,
                dueDate: commercialDocuments.dueDate,
                status: commercialDocuments.status,
              })
              .from(commercialDocuments)
              .where(
                and(
                  inArray(commercialDocuments.amcContractId, cIds),
                  eq(commercialDocuments.documentType, 'invoice'),
                  ne(commercialDocuments.status, 'cancelled'),
                  isNull(commercialDocuments.deletedAt),
                ),
              ),
            db
              .select({ amcContractId: expenses.amcContractId, amount: expenses.amount })
              .from(expenses)
              .where(
                and(
                  inArray(expenses.amcContractId, cIds),
                  eq(expenses.status, 'approved'),
                  isNull(expenses.deletedAt),
                ),
              ),
          ])
        : [[], []];

      const invMap = new Map<string, { invoiced: number; paid: number; overdue: number }>();
      for (const i of invRows) {
        if (!i.amcContractId) continue;
        const slot = invMap.get(i.amcContractId) ?? { invoiced: 0, paid: 0, overdue: 0 };
        const tot = Number(i.totalAmount || '0');
        const pd = Number(i.paidAmount || '0');
        slot.invoiced = round2(slot.invoiced + tot);
        slot.paid = round2(slot.paid + pd);
        if (i.dueDate && i.dueDate < todayStr && pd < tot) {
          slot.overdue = round2(slot.overdue + (tot - pd));
        }
        invMap.set(i.amcContractId, slot);
      }

      const expMap = new Map<string, number>();
      for (const e of expRows) {
        if (!e.amcContractId) continue;
        expMap.set(e.amcContractId, round2((expMap.get(e.amcContractId) ?? 0) + Number(e.amount)));
      }

      const reportRows = contracts
        .map((c) => {
          const fin = invMap.get(c.id) ?? { invoiced: 0, paid: 0, overdue: 0 };
          const directCost = expMap.get(c.id) ?? 0;
          const val = Number(c.contractValue || '0');
          const tax = Number(c.taxAmount || '0');
          return {
            contractNumber: c.contractNumber,
            customerName: c.customerName,
            planType: c.planType,
            taxableValue: Number(c.baseAmount),
            cgst: c.isInterstateGst ? 0 : round2(tax / 2),
            sgst: c.isInterstateGst ? 0 : round2(tax - round2(tax / 2)),
            igst: c.isInterstateGst ? tax : 0,
            contractValue: val,
            invoicedAmount: fin.invoiced,
            collectedAmount: fin.paid,
            outstandingAmount: round2(Math.max(0, fin.invoiced - fin.paid)),
            overdueAmount: fin.overdue,
            directCost,
            netMargin: round2(val - directCost),
          };
        })
        .filter((r) => (reportType === 'overdue_payments' ? r.overdueAmount > 0 : true));

      return {
        reportType,
        title: `AMC ${reportType.replace(/_/g, ' ').toUpperCase()}`,
        description: 'Financial billing, GST breakup, collection, and contract profitability summary.',
        columns: [
          { key: 'contractNumber', header: 'Contract #' },
          { key: 'customerName', header: 'Customer' },
          { key: 'taxableValue', header: 'Taxable' },
          { key: 'cgst', header: 'CGST' },
          { key: 'sgst', header: 'SGST' },
          { key: 'igst', header: 'IGST' },
          { key: 'contractValue', header: 'Contract Total' },
          { key: 'invoicedAmount', header: 'Invoiced' },
          { key: 'collectedAmount', header: 'Collected' },
          { key: 'directCost', header: 'Expenses' },
          { key: 'netMargin', header: 'Net Margin' },
        ],
        rows: reportRows,
        summary: [
          {
            label: 'Total Contract Value',
            value: round2(reportRows.reduce((a, b) => a + b.contractValue, 0)).toFixed(2),
          },
          {
            label: 'Total Invoiced',
            value: round2(reportRows.reduce((a, b) => a + b.invoicedAmount, 0)).toFixed(2),
          },
          {
            label: 'Total Collected',
            value: round2(reportRows.reduce((a, b) => a + b.collectedAmount, 0)).toFixed(2),
          },
        ],
      };
    }

    // 3. Visit / PM / Technician / Elevator History / Parts reports
    if (reportType === 'parts_consumption') {
      const partRows = await db
        .select({
          taskNumber: tasks.taskNumber,
          contractNumber: amcContracts.contractNumber,
          itemName: items.name,
          sku: items.sku,
          consumedQty: taskMaterialRequests.consumedQty,
          issuedQty: taskMaterialRequests.issuedQty,
          unitCost: sql<string>`COALESCE(${stockMovements.unitCost}, ${items.unitCost})::text`,
          status: taskMaterialRequests.status,
        })
        .from(taskMaterialRequests)
        .innerJoin(tasks, eq(taskMaterialRequests.taskId, tasks.id))
        .innerJoin(amcContracts, eq(tasks.amcContractId, amcContracts.id))
        .innerJoin(items, eq(taskMaterialRequests.itemId, items.id))
        .leftJoin(stockMovements, eq(taskMaterialRequests.issueMovementId, stockMovements.id))
        .where(isNull(amcContracts.deletedAt))
        .orderBy(desc(taskMaterialRequests.createdAt))
        .limit(100);
      return {
        reportType,
        title: 'AMC Spare Parts Consumption Report',
        description: 'Warehouse spare parts issued and consumed across AMC service tasks.',
        columns: [
          { key: 'contractNumber', header: 'Contract #' },
          { key: 'taskNumber', header: 'Task #' },
          { key: 'sku', header: 'SKU' },
          { key: 'itemName', header: 'Spare Part' },
          { key: 'qty', header: 'Consumed/Issued Qty' },
          { key: 'cost', header: 'Estimated Cost' },
          { key: 'status', header: 'Status' },
        ],
        rows: partRows.map((p) => {
          const qty = Number(p.consumedQty ?? p.issuedQty ?? '0');
          return {
            contractNumber: p.contractNumber,
            taskNumber: p.taskNumber,
            sku: p.sku,
            itemName: p.itemName,
            qty,
            cost: round2(qty * Number(p.unitCost || '0')),
            status: p.status,
          };
        }),
        summary: [{ label: 'Line Items', value: String(partRows.length) }],
      };
    }

    if (reportType === 'breakdown_frequency') {
      const bRows = await db
        .select({
          complaintNumber: serviceComplaints.complaintNumber,
          contractNumber: amcContracts.contractNumber,
          customerName: customers.companyName,
          elevatorName: elevators.elevatorName,
          severity: serviceComplaints.severity,
          coverageOutcome: serviceComplaints.amcCoverageOutcome,
          status: serviceComplaints.status,
          reportedAt: serviceComplaints.reportedAt,
        })
        .from(serviceComplaints)
        .innerJoin(customers, eq(serviceComplaints.customerId, customers.id))
        .leftJoin(amcContracts, eq(serviceComplaints.amcContractId, amcContracts.id))
        .leftJoin(elevators, eq(serviceComplaints.elevatorId, elevators.id))
        .orderBy(desc(serviceComplaints.reportedAt))
        .limit(100);
      return {
        reportType,
        title: 'AMC Breakdown Frequency & Coverage Report',
        description: 'Service breakdown complaints mapped against AMC contract coverage.',
        columns: [
          { key: 'complaintNumber', header: 'Complaint #' },
          { key: 'customerName', header: 'Customer' },
          { key: 'elevatorName', header: 'Elevator' },
          { key: 'contractNumber', header: 'AMC Contract' },
          { key: 'coverageOutcome', header: 'Coverage Outcome' },
          { key: 'severity', header: 'Severity' },
          { key: 'status', header: 'Status' },
        ],
        rows: bRows.map((b) => ({
          complaintNumber: b.complaintNumber,
          customerName: b.customerName,
          elevatorName: b.elevatorName ?? '-',
          contractNumber: b.contractNumber ?? 'None',
          coverageOutcome: b.coverageOutcome ?? '-',
          severity: b.severity,
          status: b.status,
        })),
        summary: [{ label: 'Total Breakdowns', value: String(bRows.length) }],
      };
    }

    // Default visit-centric reports (pm_completion_rate, missed_visits, overdue_visits, technician_workload, technician_compliance, elevator_service_history)
    const visitsRes = await amcRepository.listVisits(
      {
        page: 1,
        pageSize: 100,
        status: reportType === 'missed_visits' ? 'missed' : 'all',
        overdueOnly: reportType === 'overdue_visits',
        visitType: 'all',
        customerId: query.customerId,
        technicianEmployeeId: query.technicianEmployeeId,
        fromDate: query.fromDate,
        toDate: query.toDate,
      },
      scope,
    );

    if (reportType === 'technician_workload' || reportType === 'technician_compliance') {
      const grouped = new Map<
        string,
        { technicianName: string; total: number; completed: number; missed: number; overdue: number }
      >();
      for (const v of visitsRes.items) {
        const key = v.technicianName || 'Unassigned';
        const slot = grouped.get(key) ?? {
          technicianName: key,
          total: 0,
          completed: 0,
          missed: 0,
          overdue: 0,
        };
        slot.total += 1;
        if (v.status === 'completed' || v.status === 'verified') slot.completed += 1;
        if (v.status === 'missed') slot.missed += 1;
        if (v.isOverdue) slot.overdue += 1;
        grouped.set(key, slot);
      }
      const tRows = Array.from(grouped.values()).map((g) => ({
        ...g,
        compliancePercent: g.total > 0 ? round2((g.completed / g.total) * 100) : 100,
      }));
      return {
        reportType,
        title: `AMC ${reportType.replace(/_/g, ' ').toUpperCase()}`,
        description: 'Technician AMC visit assignment, completion, and SLA compliance metrics.',
        columns: [
          { key: 'technicianName', header: 'Technician' },
          { key: 'total', header: 'Total Visits' },
          { key: 'completed', header: 'Completed' },
          { key: 'overdue', header: 'Overdue' },
          { key: 'missed', header: 'Missed' },
          { key: 'compliancePercent', header: 'Compliance %' },
        ],
        rows: tRows,
        summary: [{ label: 'Technicians', value: String(tRows.length) }],
      };
    }

    return {
      reportType,
      title: `AMC ${reportType.replace(/_/g, ' ').toUpperCase()}`,
      description: 'Per-elevator AMC preventive & service visit execution log.',
      columns: [
        { key: 'visitNumber', header: 'Visit #' },
        { key: 'contractNumber', header: 'Contract #' },
        { key: 'customerName', header: 'Customer' },
        { key: 'siteName', header: 'Site' },
        { key: 'elevatorCode', header: 'Elevator' },
        { key: 'visitType', header: 'Visit Type' },
        { key: 'scheduledDate', header: 'Scheduled' },
        { key: 'completedDate', header: 'Completed' },
        { key: 'technicianName', header: 'Technician' },
        { key: 'status', header: 'Status' },
      ],
      rows: visitsRes.items.map((v) => ({
        visitNumber: v.visitNumber ?? v.id.slice(0, 8),
        contractNumber: v.contractNumber,
        customerName: v.customerName,
        siteName: v.siteName,
        elevatorCode: v.elevatorCode ?? '-',
        visitType: v.visitType,
        scheduledDate: v.scheduledDate,
        completedDate: v.completedDate ?? '-',
        technicianName: v.technicianName ?? 'Unassigned',
        status: v.status,
      })),
      summary: [
        { label: 'Total Visits', value: String(visitsRes.items.length) },
        {
          label: 'Completed / Verified',
          value: String(
            visitsRes.items.filter((v) => v.status === 'completed' || v.status === 'verified')
              .length,
          ),
        },
      ],
    };
  },
};
