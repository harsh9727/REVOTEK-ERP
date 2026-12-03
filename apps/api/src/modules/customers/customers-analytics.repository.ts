import { and, desc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import type {
  CustomerDashboardQuery,
  CustomerDashboardResponse,
  CustomerReportQuery,
  CustomerReportResult,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  amcVisits,
  commercialDocuments,
  customerPayments,
  customers,
  elevators,
  employees,
  serviceComplaints,
  sites,
  tasks,
} from '../../db/schema/index.js';
import type { CustomerAccessScope } from './customers.scope.js';

function resolveDateRange(query: Pick<CustomerDashboardQuery, 'preset' | 'fromDate' | 'toDate'>): {
  fromDate: string;
  toDate: string;
} {
  const now = new Date();
  const toIso = (d: Date) => d.toISOString().slice(0, 10);
  if (query.preset === 'custom' && query.fromDate && query.toDate) {
    return { fromDate: query.fromDate, toDate: query.toDate };
  }
  if (query.preset === 'today') {
    const t = toIso(now);
    return { fromDate: t, toDate: t };
  }
  if (query.preset === 'yesterday') {
    const y = toIso(new Date(now.getTime() - 86_400_000));
    return { fromDate: y, toDate: y };
  }
  if (query.preset === 'week') {
    return { fromDate: toIso(new Date(now.getTime() - 6 * 86_400_000)), toDate: toIso(now) };
  }
  if (query.preset === 'quarter') {
    return { fromDate: toIso(new Date(now.getTime() - 90 * 86_400_000)), toDate: toIso(now) };
  }
  if (query.preset === 'year') {
    return { fromDate: `${now.getUTCFullYear()}-01-01`, toDate: toIso(now) };
  }
  return {
    fromDate: `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`,
    toDate: toIso(now),
  };
}

export const customersAnalyticsRepository = {
  async getDashboard(
    query: CustomerDashboardQuery,
    scope: CustomerAccessScope,
  ): Promise<CustomerDashboardResponse> {
    const db = getDb();
    const { fromDate, toDate } = resolveDateRange(query);
    const monthStart = `${new Date().getUTCFullYear()}-${String(new Date().getUTCMonth() + 1).padStart(2, '0')}-01`;
    const yearStart = `${new Date().getUTCFullYear()}-01-01`;
    const todayStr = new Date().toISOString().slice(0, 10);
    const in30Days = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

    const custConds: SQL[] = [isNull(customers.deletedAt)];
    if (query.customerType !== 'all') custConds.push(eq(customers.customerType, query.customerType));
    if (query.customerStatus !== 'all') custConds.push(eq(customers.customerStatus, query.customerStatus));
    if (query.city?.trim()) custConds.push(eq(customers.city, query.city.trim()));
    if (query.state?.trim()) custConds.push(eq(customers.state, query.state.trim()));
    if (query.accountManagerEmployeeId) {
      custConds.push(eq(customers.accountManagerEmployeeId, query.accountManagerEmployeeId));
    }
    if (scope.isTechnician) {
      const ids = scope.technicianCustomerIds ?? [];
      if (ids.length === 0) {
        return {
          customers: { total: 0, active: 0, potential: 0, inactive: 0, onHold: 0, blacklisted: 0, archived: 0, newThisMonth: 0, newThisYear: 0, byType: [], byCity: [] },
          sitesAndElevators: { totalSites: 0, activeSites: 0, inactiveSites: 0, totalBuildings: 0, totalElevators: 0, activeElevators: 0, inactiveElevators: 0 },
          amc: { customersWithActiveAmc: 0, customersWithoutAmc: 0, expiringAmcCustomers: 0, expiredAmcCustomers: 0, upcomingRenewals: 0 },
          financial: { canViewFinance: false, totalCustomerSales: 0, totalInvoicedAmount: 0, totalReceivedAmount: 0, totalOutstandingAmount: 0, advancePayments: 0, pendingPaymentsCount: 0 },
          service: { totalComplaints: 0, openComplaints: 0, resolvedComplaints: 0, pendingComplaints: 0, totalServiceVisits: 0, upcomingServiceVisits: 0 },
        };
      }
      custConds.push(inArray(customers.id, ids));
    } else if (scope.isSalesExecutive && scope.ownEmployeeId) {
      const ownCond = inArray(customers.id, scope.salesAllowedLeadCustomerIds ?? []);
      if ((scope.salesAllowedLeadCustomerIds ?? []).length > 0) {
        custConds.push(
          sql`(${customers.accountManagerEmployeeId} = ${scope.ownEmployeeId} OR ${customers.createdBy} = ${scope.userId} OR ${ownCond})`,
        );
      } else {
        custConds.push(
          sql`(${customers.accountManagerEmployeeId} = ${scope.ownEmployeeId} OR ${customers.createdBy} = ${scope.userId})`,
        );
      }
    }

    const custRows = await db
      .select({
        id: customers.id,
        customerType: customers.customerType,
        customerStatus: customers.customerStatus,
        city: customers.city,
        isArchived: customers.isArchived,
        createdAt: customers.createdAt,
      })
      .from(customers)
      .where(and(...custConds));

    let customerIds = custRows.map((c) => c.id);
    const amcRowsAll =
      customerIds.length > 0
        ? await db
            .select({
              customerId: amcContracts.customerId,
              status: amcContracts.status,
              endDate: amcContracts.endDate,
            })
            .from(amcContracts)
            .where(and(inArray(amcContracts.customerId, customerIds), isNull(amcContracts.deletedAt)))
        : [];

    const activeAmcCustSet = new Set<string>();
    const expiringAmcCustSet = new Set<string>();
    const expiredAmcCustSet = new Set<string>();
    for (const a of amcRowsAll) {
      if (a.status === 'active') {
        activeAmcCustSet.add(a.customerId);
        if (a.endDate >= todayStr && a.endDate <= in30Days) {
          expiringAmcCustSet.add(a.customerId);
        }
      } else if (a.status === 'expired') {
        expiredAmcCustSet.add(a.customerId);
      }
    }

    const filteredCustRows =
      query.amcStatus === 'with_amc'
        ? custRows.filter((c) => activeAmcCustSet.has(c.id))
        : query.amcStatus === 'without_amc'
          ? custRows.filter((c) => !activeAmcCustSet.has(c.id))
          : query.amcStatus === 'expiring'
            ? custRows.filter((c) => expiringAmcCustSet.has(c.id))
            : custRows;

    customerIds = filteredCustRows.map((c) => c.id);

    const byTypeMap = new Map<string, number>();
    const byCityMap = new Map<string, number>();
    let active = 0;
    let potential = 0;
    let inactive = 0;
    let onHold = 0;
    let blacklisted = 0;
    let archived = 0;
    let newThisMonth = 0;
    let newThisYear = 0;

    for (const c of filteredCustRows) {
      if (c.isArchived) archived += 1;
      if (c.customerStatus === 'active') active += 1;
      else if (c.customerStatus === 'potential') potential += 1;
      else if (c.customerStatus === 'inactive') inactive += 1;
      else if (c.customerStatus === 'on_hold') onHold += 1;
      else if (c.customerStatus === 'blacklisted') blacklisted += 1;

      const createdStr = c.createdAt.toISOString().slice(0, 10);
      if (createdStr >= monthStart) newThisMonth += 1;
      if (createdStr >= yearStart) newThisYear += 1;

      byTypeMap.set(c.customerType, (byTypeMap.get(c.customerType) ?? 0) + 1);
      const cityKey = c.city?.trim() || 'Unspecified';
      byCityMap.set(cityKey, (byCityMap.get(cityKey) ?? 0) + 1);
    }

    const [siteRows, elevatorRows, docRows, paymentRows, complaintRows, visitRows] =
      customerIds.length > 0
        ? await Promise.all([
            db
              .select({
                id: sites.id,
                isActive: sites.isActive,
                buildingsCount: sites.buildingsCount,
              })
              .from(sites)
              .where(and(inArray(sites.customerId, customerIds), isNull(sites.deletedAt))),
            db
              .select({ status: elevators.status })
              .from(elevators)
              .innerJoin(sites, eq(elevators.siteId, sites.id))
              .where(and(inArray(sites.customerId, customerIds), isNull(elevators.deletedAt))),
            scope.canViewFinance
              ? db
                  .select({
                    documentType: commercialDocuments.documentType,
                    status: commercialDocuments.status,
                    totalAmount: commercialDocuments.totalAmount,
                    paidAmount: commercialDocuments.paidAmount,
                    issueDate: commercialDocuments.issueDate,
                  })
                  .from(commercialDocuments)
                  .where(
                    and(
                      inArray(commercialDocuments.customerId, customerIds),
                      isNull(commercialDocuments.deletedAt),
                      sql`${commercialDocuments.issueDate} >= ${fromDate}`,
                      sql`${commercialDocuments.issueDate} <= ${toDate}`,
                    ),
                  )
              : Promise.resolve([]),
            scope.canViewFinance
              ? db
                  .select({
                    amount: customerPayments.amount,
                    paymentDate: customerPayments.paymentDate,
                  })
                  .from(customerPayments)
                  .where(
                    and(
                      inArray(customerPayments.customerId, customerIds),
                      sql`${customerPayments.paymentDate} >= ${fromDate}`,
                      sql`${customerPayments.paymentDate} <= ${toDate}`,
                    ),
                  )
              : Promise.resolve([]),
            db
              .select({ status: serviceComplaints.status })
              .from(serviceComplaints)
              .where(inArray(serviceComplaints.customerId, customerIds)),
            db
              .select({
                status: amcVisits.status,
                scheduledDate: amcVisits.scheduledDate,
              })
              .from(amcVisits)
              .innerJoin(amcContracts, eq(amcVisits.amcContractId, amcContracts.id))
              .where(inArray(amcContracts.customerId, customerIds)),
          ])
        : [[], [], [], [], [], []];

    const totalBuildings = siteRows.reduce((s, r) => s + (r.buildingsCount || 1), 0);
    const activeElevators = elevatorRows.filter(
      (e) => e.status === 'operational' || e.status === 'under_maintenance',
    ).length;

    let totalCustomerSales = 0;
    let totalInvoicedAmount = 0;
    let totalReceivedFromInvoices = 0;
    let pendingPaymentsCount = 0;

    for (const d of docRows) {
      const tot = Number(d.totalAmount || 0);
      const paid = Number(d.paidAmount || 0);
      if (
        (d.documentType === 'contract' || d.documentType === 'work_order' || d.documentType === 'estimate') &&
        (d.status === 'accepted' || d.status === 'approved' || d.status === 'issued')
      ) {
        totalCustomerSales += tot;
      }
      if (d.documentType === 'invoice' && d.status !== 'cancelled' && d.status !== 'draft') {
        totalInvoicedAmount += tot;
        totalReceivedFromInvoices += paid;
        if (tot - paid > 0.01) pendingPaymentsCount += 1;
      }
    }

    const totalReceivedPayments = paymentRows.reduce((s, p) => s + Number(p.amount || 0), 0);
    const totalReceivedAmount = Math.max(totalReceivedPayments, totalReceivedFromInvoices);
    const totalOutstandingAmount = Math.max(0, totalInvoicedAmount - totalReceivedFromInvoices);
    const advancePayments = Math.max(0, totalReceivedPayments - totalInvoicedAmount);

    return {
      customers: {
        total: filteredCustRows.length,
        active,
        potential,
        inactive,
        onHold,
        blacklisted,
        archived,
        newThisMonth,
        newThisYear,
        byType: Array.from(byTypeMap.entries()).map(([type, count]) => ({ type, count })),
        byCity: Array.from(byCityMap.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 10)
          .map(([city, count]) => ({ city, count })),
      },
      sitesAndElevators: {
        totalSites: siteRows.length,
        activeSites: siteRows.filter((s) => s.isActive).length,
        inactiveSites: siteRows.filter((s) => !s.isActive).length,
        totalBuildings,
        totalElevators: elevatorRows.length,
        activeElevators,
        inactiveElevators: elevatorRows.length - activeElevators,
      },
      amc: {
        customersWithActiveAmc: filteredCustRows.filter((c) => activeAmcCustSet.has(c.id)).length,
        customersWithoutAmc: filteredCustRows.filter((c) => !activeAmcCustSet.has(c.id)).length,
        expiringAmcCustomers: filteredCustRows.filter((c) => expiringAmcCustSet.has(c.id)).length,
        expiredAmcCustomers: filteredCustRows.filter((c) => expiredAmcCustSet.has(c.id)).length,
        upcomingRenewals: amcRowsAll.filter(
          (a) => a.status === 'active' && a.endDate >= todayStr && a.endDate <= in30Days,
        ).length,
      },
      financial: {
        canViewFinance: scope.canViewFinance,
        totalCustomerSales,
        totalInvoicedAmount,
        totalReceivedAmount,
        totalOutstandingAmount,
        advancePayments,
        pendingPaymentsCount,
      },
      service: {
        totalComplaints: complaintRows.length,
        openComplaints: complaintRows.filter((c) => c.status === 'open').length,
        resolvedComplaints: complaintRows.filter(
          (c) => c.status === 'resolved' || c.status === 'closed',
        ).length,
        pendingComplaints: complaintRows.filter(
          (c) => c.status === 'task_created' || c.status === 'in_progress',
        ).length,
        totalServiceVisits: visitRows.length,
        upcomingServiceVisits: visitRows.filter(
          (v) => (v.status === 'scheduled' || v.status === 'rescheduled') && v.scheduledDate >= todayStr,
        ).length,
      },
    };
  },

  async generateReport(
    query: CustomerReportQuery,
    scope: CustomerAccessScope,
  ): Promise<CustomerReportResult> {
    const db = getDb();
    const todayStr = new Date().toISOString().slice(0, 10);
    const in30Days = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

    const custConds: SQL[] = [isNull(customers.deletedAt)];
    if (query.customerId) custConds.push(eq(customers.id, query.customerId));
    if (query.customerType !== 'all') custConds.push(eq(customers.customerType, query.customerType));
    if (query.city?.trim()) custConds.push(eq(customers.city, query.city.trim()));
    if (scope.isTechnician) {
      const ids = scope.technicianCustomerIds ?? [];
      if (ids.length === 0) {
        return {
          reportType: query.reportType,
          title: 'Customer Report',
          description: 'No assigned customer records found.',
          columns: [],
          rows: [],
          summary: [],
        };
      }
      custConds.push(inArray(customers.id, ids));
    }

    if (query.reportType === 'customer_sites' || query.reportType === 'site_status_report') {
      const rows = await db
        .select({
          siteCode: sites.siteCode,
          siteName: sites.siteName,
          customerName: customers.companyName,
          buildingType: sql<string>`COALESCE(${sites.buildingType}, '-')`,
          city: sites.city,
          floorsCount: sites.floorsCount,
          isActive: sites.isActive,
        })
        .from(sites)
        .innerJoin(customers, eq(sites.customerId, customers.id))
        .where(and(isNull(sites.deletedAt), ...custConds))
        .orderBy(customers.companyName, sites.siteName)
        .limit(300);

      return {
        reportType: query.reportType,
        title: query.reportType === 'site_status_report' ? 'Site Status Report' : 'Customer Sites Report',
        description: 'Registered customer buildings, floors, and operational status.',
        columns: [
          { key: 'siteCode', header: 'Site Code' },
          { key: 'siteName', header: 'Site Name' },
          { key: 'customerName', header: 'Customer' },
          { key: 'buildingType', header: 'Building Type' },
          { key: 'city', header: 'City' },
          { key: 'floorsCount', header: 'Floors' },
          { key: 'status', header: 'Status' },
        ],
        rows: rows.map((r) => ({ ...r, status: r.isActive ? 'Active' : 'Inactive' })),
        summary: [{ label: 'Total Sites', value: String(rows.length) }],
      };
    }

    if (
      query.reportType === 'customer_elevators' ||
      query.reportType === 'elevator_status_report' ||
      query.reportType === 'brand_wise_elevators' ||
      query.reportType === 'site_wise_elevators'
    ) {
      const rows = await db
        .select({
          elevatorCode: elevators.elevatorCode,
          elevatorName: elevators.elevatorName,
          siteName: sites.siteName,
          customerName: customers.companyName,
          brand: sql<string>`COALESCE(${elevators.brand}, '-')`,
          makeModel: elevators.makeModel,
          elevatorType: elevators.elevatorType,
          capacityKg: elevators.capacityKg,
          status: elevators.status,
        })
        .from(elevators)
        .innerJoin(sites, eq(elevators.siteId, sites.id))
        .innerJoin(customers, eq(sites.customerId, customers.id))
        .where(and(isNull(elevators.deletedAt), ...custConds))
        .orderBy(customers.companyName, sites.siteName)
        .limit(300);

      return {
        reportType: query.reportType,
        title: 'Customer Elevator Register Report',
        description: 'Site-wise elevator asset portfolio, brands, capacity, and status.',
        columns: [
          { key: 'elevatorCode', header: 'Elevator Code' },
          { key: 'elevatorName', header: 'Name' },
          { key: 'siteName', header: 'Site' },
          { key: 'customerName', header: 'Customer' },
          { key: 'brand', header: 'Brand' },
          { key: 'makeModel', header: 'Model' },
          { key: 'capacityKg', header: 'Capacity (kg)' },
          { key: 'status', header: 'Status' },
        ],
        rows,
        summary: [{ label: 'Total Elevators', value: String(rows.length) }],
      };
    }

    if (
      query.reportType === 'active_amc_customers' ||
      query.reportType === 'expired_amc_customers' ||
      query.reportType === 'upcoming_amc_renewals' ||
      query.reportType === 'customers_without_amc'
    ) {
      const amcRows = await db
        .select({
          contractNumber: amcContracts.contractNumber,
          customerName: customers.companyName,
          siteName: sites.siteName,
          planType: amcContracts.planType,
          startDate: amcContracts.startDate,
          endDate: amcContracts.endDate,
          contractValue: amcContracts.contractValue,
          status: amcContracts.status,
        })
        .from(amcContracts)
        .innerJoin(customers, eq(amcContracts.customerId, customers.id))
        .innerJoin(sites, eq(amcContracts.siteId, sites.id))
        .where(and(isNull(amcContracts.deletedAt), ...custConds))
        .orderBy(amcContracts.endDate)
        .limit(300);

      const filtered =
        query.reportType === 'active_amc_customers'
          ? amcRows.filter((a) => a.status === 'active')
          : query.reportType === 'expired_amc_customers'
            ? amcRows.filter((a) => a.status === 'expired')
            : query.reportType === 'upcoming_amc_renewals'
              ? amcRows.filter((a) => a.status === 'active' && a.endDate >= todayStr && a.endDate <= in30Days)
              : amcRows;

      return {
        reportType: query.reportType,
        title: 'Customer AMC Portfolio Report',
        description: 'AMC coverage, contract expiry dates, and renewal pipeline.',
        columns: [
          { key: 'contractNumber', header: 'Contract #' },
          { key: 'customerName', header: 'Customer' },
          { key: 'siteName', header: 'Site' },
          { key: 'planType', header: 'Plan' },
          { key: 'startDate', header: 'Start' },
          { key: 'endDate', header: 'End' },
          { key: 'status', header: 'Status' },
        ],
        rows: filtered,
        summary: [{ label: 'Contracts', value: String(filtered.length) }],
      };
    }

    if (
      query.reportType === 'customer_sales' ||
      query.reportType === 'customer_outstanding' ||
      query.reportType === 'customer_payment_history' ||
      query.reportType === 'customer_invoices'
    ) {
      if (!scope.canViewFinance) {
        return {
          reportType: query.reportType,
          title: 'Financial Customer Report (Restricted)',
          description: 'Customer financial reporting requires finance or billing permissions.',
          columns: [],
          rows: [],
          summary: [{ label: 'Access', value: 'Restricted' }],
        };
      }

      if (query.reportType === 'customer_payment_history') {
        const payRows = await db
          .select({
            receiptNumber: customerPayments.receiptNumber,
            customerName: customers.companyName,
            paymentDate: customerPayments.paymentDate,
            amount: customerPayments.amount,
            paymentMode: customerPayments.paymentMode,
          })
          .from(customerPayments)
          .innerJoin(customers, eq(customerPayments.customerId, customers.id))
          .where(and(...custConds))
          .orderBy(desc(customerPayments.paymentDate))
          .limit(300);

        return {
          reportType: query.reportType,
          title: 'Customer Payment History Report',
          description: 'Customer receipts, payment dates, and collection modes.',
          columns: [
            { key: 'receiptNumber', header: 'Receipt #' },
            { key: 'customerName', header: 'Customer' },
            { key: 'paymentDate', header: 'Date' },
            { key: 'amount', header: 'Amount (INR)' },
            { key: 'paymentMode', header: 'Mode' },
          ],
          rows: payRows,
          summary: [
            { label: 'Receipts', value: String(payRows.length) },
            {
              label: 'Total Received',
              value: `INR ${payRows.reduce((s, r) => s + Number(r.amount || 0), 0).toLocaleString('en-IN')}`,
            },
          ],
        };
      }

      const invRows = await db
        .select({
          documentNumber: commercialDocuments.documentNumber,
          documentType: commercialDocuments.documentType,
          customerName: customers.companyName,
          issueDate: commercialDocuments.issueDate,
          totalAmount: commercialDocuments.totalAmount,
          paidAmount: commercialDocuments.paidAmount,
          status: commercialDocuments.status,
        })
        .from(commercialDocuments)
        .innerJoin(customers, eq(commercialDocuments.customerId, customers.id))
        .where(and(isNull(commercialDocuments.deletedAt), ...custConds))
        .orderBy(desc(commercialDocuments.issueDate))
        .limit(300);

      const filtered =
        query.reportType === 'customer_outstanding'
          ? invRows.filter(
              (r) =>
                r.documentType === 'invoice' &&
                r.status !== 'cancelled' &&
                Number(r.totalAmount) - Number(r.paidAmount) > 0.01,
            )
          : query.reportType === 'customer_invoices'
            ? invRows.filter((r) => r.documentType === 'invoice')
            : invRows;

      return {
        reportType: query.reportType,
        title: 'Customer Financial & Billing Report',
        description: 'Customer invoices, billed totals, paid realizations, and outstanding balances.',
        columns: [
          { key: 'documentNumber', header: 'Document #' },
          { key: 'documentType', header: 'Type' },
          { key: 'customerName', header: 'Customer' },
          { key: 'issueDate', header: 'Date' },
          { key: 'totalAmount', header: 'Total (INR)' },
          { key: 'paidAmount', header: 'Paid (INR)' },
          { key: 'status', header: 'Status' },
        ],
        rows: filtered,
        summary: [
          { label: 'Records', value: String(filtered.length) },
          {
            label: 'Total Billed',
            value: `INR ${filtered.reduce((s, r) => s + Number(r.totalAmount || 0), 0).toLocaleString('en-IN')}`,
          },
        ],
      };
    }

    if (
      query.reportType === 'customer_complaints' ||
      query.reportType === 'pending_complaints' ||
      query.reportType === 'customer_service_history' ||
      query.reportType === 'customer_technician_visits'
    ) {
      if (query.reportType === 'customer_complaints' || query.reportType === 'pending_complaints') {
        const compRows = await db
          .select({
            complaintNumber: serviceComplaints.complaintNumber,
            customerName: customers.companyName,
            siteName: sites.siteName,
            complaintTitle: serviceComplaints.complaintTitle,
            severity: serviceComplaints.severity,
            status: serviceComplaints.status,
            reportedAt: sql<string>`to_char(${serviceComplaints.reportedAt}, 'YYYY-MM-DD')`,
          })
          .from(serviceComplaints)
          .innerJoin(customers, eq(serviceComplaints.customerId, customers.id))
          .innerJoin(sites, eq(serviceComplaints.siteId, sites.id))
          .where(and(...custConds))
          .orderBy(desc(serviceComplaints.reportedAt))
          .limit(300);

        const filtered =
          query.reportType === 'pending_complaints'
            ? compRows.filter((c) => c.status !== 'resolved' && c.status !== 'closed')
            : compRows;

        return {
          reportType: query.reportType,
          title: 'Customer Service Complaints Report',
          description: 'Registered customer elevator complaints and resolution status.',
          columns: [
            { key: 'complaintNumber', header: 'Complaint #' },
            { key: 'customerName', header: 'Customer' },
            { key: 'siteName', header: 'Site' },
            { key: 'complaintTitle', header: 'Title' },
            { key: 'severity', header: 'Severity' },
            { key: 'status', header: 'Status' },
            { key: 'reportedAt', header: 'Reported' },
          ],
          rows: filtered,
          summary: [{ label: 'Complaints', value: String(filtered.length) }],
        };
      }

      const taskRows = await db
        .select({
          taskNumber: tasks.taskNumber,
          customerName: customers.companyName,
          siteName: sql<string>`COALESCE(${tasks.siteName}, '-')`,
          title: tasks.title,
          taskType: tasks.taskType,
          dueDate: tasks.dueDate,
          status: tasks.status,
        })
        .from(tasks)
        .innerJoin(customers, eq(tasks.customerId, customers.id))
        .where(and(isNull(tasks.deletedAt), ...custConds))
        .orderBy(desc(tasks.dueDate))
        .limit(300);

      return {
        reportType: query.reportType,
        title: 'Customer Field Service & Technician Visits Report',
        description: 'Service tasks and site visit records linked to customer sites.',
        columns: [
          { key: 'taskNumber', header: 'Task #' },
          { key: 'customerName', header: 'Customer' },
          { key: 'siteName', header: 'Site' },
          { key: 'title', header: 'Title' },
          { key: 'taskType', header: 'Type' },
          { key: 'dueDate', header: 'Due Date' },
          { key: 'status', header: 'Status' },
        ],
        rows: taskRows,
        summary: [{ label: 'Service Records', value: String(taskRows.length) }],
      };
    }

    // Default & Master / Segment / Geography customer master reports
    const rows = await db
      .select({
        customerCode: customers.customerCode,
        companyName: customers.companyName,
        customerType: customers.customerType,
        customerStatus: customers.customerStatus,
        primaryPhone: customers.primaryPhone,
        city: sql<string>`COALESCE(${customers.city}, '-')`,
        state: sql<string>`COALESCE(${customers.state}, '-')`,
        accountManager: sql<string>`COALESCE(${employees.fullName}, 'Unassigned')`,
        createdAt: sql<string>`to_char(${customers.createdAt}, 'YYYY-MM-DD')`,
      })
      .from(customers)
      .leftJoin(employees, eq(customers.accountManagerEmployeeId, employees.id))
      .where(and(...custConds))
      .orderBy(desc(customers.createdAt))
      .limit(300);

    const filtered =
      query.reportType === 'active_customers'
        ? rows.filter((r) => r.customerStatus === 'active')
        : query.reportType === 'inactive_customers'
          ? rows.filter((r) => r.customerStatus === 'inactive')
          : query.reportType === 'potential_customers'
            ? rows.filter((r) => r.customerStatus === 'potential')
            : rows;

    return {
      reportType: query.reportType,
      title: 'Customer Master Directory Report',
      description: 'Customer codes, segments, status, locations, and account manager ownership.',
      columns: [
        { key: 'customerCode', header: 'Code' },
        { key: 'companyName', header: 'Customer' },
        { key: 'customerType', header: 'Type' },
        { key: 'customerStatus', header: 'Status' },
        { key: 'primaryPhone', header: 'Phone' },
        { key: 'city', header: 'City' },
        { key: 'state', header: 'State' },
        { key: 'accountManager', header: 'Account Manager' },
      ],
      rows: filtered,
      summary: [{ label: 'Customers Listed', value: String(filtered.length) }],
    };
  },
};
