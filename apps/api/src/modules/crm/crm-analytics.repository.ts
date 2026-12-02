import { and, desc, eq, gte, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type {
  CrmDashboardQuery,
  CrmDashboardResponse,
  CrmReportQuery,
  CrmReportResult,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  commercialDocuments,
  crmAmcOpportunities,
  crmEnquiries,
  crmOpportunities,
  customers,
  employees,
  leadFollowUps,
  leads,
  leadSources,
} from '../../db/schema/index.js';
import { getCrmIstTodayDate } from './crm.repository.js';
import type { CrmAccessScope } from './crm.scope.js';

function resolveCrmPresetRange(preset: CrmDashboardQuery['preset'], fromDate?: string, toDate?: string) {
  const today = getCrmIstTodayDate();
  const todayMs = new Date(`${today}T00:00:00.000Z`).getTime();
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'week':
      return { from: new Date(todayMs - 6 * 86_400_000).toISOString().slice(0, 10), to: today };
    case 'quarter':
      return { from: new Date(todayMs - 90 * 86_400_000).toISOString().slice(0, 10), to: today };
    case 'year':
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case 'custom':
      return { from: fromDate || '2000-01-01', to: toDate || today };
    case 'month':
    default:
      return { from: `${today.slice(0, 7)}-01`, to: today };
  }
}

export const crmAnalyticsRepository = {
  async getDashboard(
    query: CrmDashboardQuery,
    scope: CrmAccessScope,
  ): Promise<CrmDashboardResponse> {
    const db = getDb();
    const todayStr = getCrmIstTodayDate();
    const range = resolveCrmPresetRange(query.preset, query.fromDate, query.toDate);
    const leadConds: SQL[] = [isNull(leads.deletedAt)];

    if (query.preset !== 'month' || query.fromDate || query.toDate) {
      leadConds.push(gte(sql`COALESCE(${leads.leadDate}, ${leads.createdAt}::date)`, range.from));
      leadConds.push(lte(sql`COALESCE(${leads.leadDate}, ${leads.createdAt}::date)`, range.to));
    }
    if (query.employeeId) leadConds.push(eq(leads.assignedEmployeeId, query.employeeId));
    if (query.departmentId) leadConds.push(eq(leads.departmentId, query.departmentId));
    if (query.sourceId) leadConds.push(eq(leads.sourceId, query.sourceId));
    if (query.stage !== 'all') leadConds.push(eq(leads.stage, query.stage));
    if (query.customerType !== 'all') leadConds.push(eq(leads.customerType, query.customerType));

    if (!scope.isFullCrmAdmin) {
      const parts: SQL[] = [eq(leads.createdBy, scope.userId)];
      if (scope.ownEmployeeId) parts.push(eq(leads.assignedEmployeeId, scope.ownEmployeeId));
      leadConds.push(or(...parts)!);
    }

    const [
      leadRows,
      enqRows,
      custRows,
      amcContractCustRows,
      docRows,
      oppRows,
      fuRows,
      amcOppRows,
      upcomingAmcContracts,
    ] = await Promise.all([
      db.select({ id: leads.id, stage: leads.stage }).from(leads).where(and(...leadConds)),
      db.select({ id: crmEnquiries.id, stage: crmEnquiries.stage }).from(crmEnquiries).where(isNull(crmEnquiries.deletedAt)),
      db
        .select({
          id: customers.id,
          isActive: customers.isActive,
          customerStatus: customers.customerStatus,
          createdAt: customers.createdAt,
        })
        .from(customers)
        .where(isNull(customers.deletedAt)),
      db
        .select({ customerId: amcContracts.customerId })
        .from(amcContracts)
        .where(and(eq(amcContracts.status, 'active'), isNull(amcContracts.deletedAt))),
      db
        .select({
          documentType: commercialDocuments.documentType,
          status: commercialDocuments.status,
          totalAmount: commercialDocuments.totalAmount,
        })
        .from(commercialDocuments)
        .where(isNull(commercialDocuments.deletedAt)),
      db
        .select({
          stage: crmOpportunities.stage,
          estimatedValue: crmOpportunities.estimatedValue,
          probabilityPercent: crmOpportunities.probabilityPercent,
        })
        .from(crmOpportunities)
        .where(isNull(crmOpportunities.deletedAt)),
      db
        .select({
          status: leadFollowUps.status,
          scheduledAt: leadFollowUps.scheduledAt,
          empName: employees.fullName,
        })
        .from(leadFollowUps)
        .leftJoin(employees, eq(leadFollowUps.assignedEmployeeId, employees.id)),
      db.select({ status: crmAmcOpportunities.status }).from(crmAmcOpportunities),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(amcContracts)
        .where(
          and(
            eq(amcContracts.status, 'active'),
            isNull(amcContracts.deletedAt),
            sql`${amcContracts.endDate} <= (${todayStr}::date + interval '45 days')::date`,
          ),
        ),
    ]);

    const countLeads = (stages: string[]) => leadRows.filter((l) => stages.includes(l.stage)).length;
    const amcCustSet = new Set(amcContractCustRows.map((a) => a.customerId));

    const quotes = docRows.filter((d) => d.documentType === 'estimate');
    const orders = docRows.filter(
      (d) =>
        (d.documentType === 'contract' || d.documentType === 'work_order' || d.documentType === 'invoice') &&
        ['approved', 'issued', 'accepted', 'partially_paid', 'paid'].includes(d.status),
    );
    const totalSalesValue = oppRows
      .filter((o) => o.stage === 'won')
      .reduce((acc, o) => acc + Number(o.estimatedValue || 0), 0);
    const expectedSalesValue = oppRows
      .filter((o) => !['won', 'lost'].includes(o.stage))
      .reduce((acc, o) => acc + (Number(o.estimatedValue || 0) * o.probabilityPercent) / 100, 0);

    const overdueFu = fuRows.filter((f) => {
      const dStr = new Date(f.scheduledAt.getTime() + 330 * 60_000).toISOString().slice(0, 10);
      return ['scheduled', 'pending', 'rescheduled'].includes(f.status) && dStr < todayStr;
    });
    const todayFu = fuRows.filter(
      (f) => new Date(f.scheduledAt.getTime() + 330 * 60_000).toISOString().slice(0, 10) === todayStr,
    );
    const upcomingFu = fuRows.filter(
      (f) =>
        ['scheduled', 'pending', 'rescheduled'].includes(f.status) &&
        new Date(f.scheduledAt.getTime() + 330 * 60_000).toISOString().slice(0, 10) > todayStr,
    );

    const byEmpMap = new Map<string, { scheduledCount: number; completedCount: number; overdueCount: number }>();
    for (const f of fuRows) {
      const name = f.empName ?? 'Unassigned';
      const cur = byEmpMap.get(name) ?? { scheduledCount: 0, completedCount: 0, overdueCount: 0 };
      const dStr = new Date(f.scheduledAt.getTime() + 330 * 60_000).toISOString().slice(0, 10);
      if (f.status === 'completed') cur.completedCount += 1;
      else if (dStr < todayStr) cur.overdueCount += 1;
      else cur.scheduledCount += 1;
      byEmpMap.set(name, cur);
    }

    const totalLeads = leadRows.length;
    const convertedLeads = countLeads(['won']);

    return {
      leads: {
        total: totalLeads,
        newCount: countLeads(['new']),
        contacted: countLeads(['contacted', 'interested']),
        qualified: countLeads(['qualified', 'site_visit_required']),
        siteVisitScheduled: countLeads(['site_visit_scheduled', 'site_visit']),
        quotationSent: countLeads(['quotation_pending', 'proposal_sent', 'quotation_sent']),
        negotiation: countLeads(['negotiation']),
        converted: convertedLeads,
        lost: countLeads(['lost', 'not_interested']),
        overdueFollowUps: overdueFu.length,
      },
      enquiries: {
        total: enqRows.length,
        newCount: enqRows.filter((e) => e.stage === 'new').length,
        pending: enqRows.filter((e) => ['assigned', 'site_visit_required', 'quotation_preparation'].includes(e.stage)).length,
        inProgress: enqRows.filter((e) => ['contacted', 'requirement_understood', 'site_inspection', 'quotation_sent', 'negotiation'].includes(e.stage)).length,
        converted: enqRows.filter((e) => e.stage === 'converted').length,
        closed: enqRows.filter((e) => ['converted', 'lost'].includes(e.stage)).length,
      },
      customers: {
        total: custRows.length,
        active: custRows.filter((c) => c.customerStatus === 'active' || c.isActive).length,
        newCount: custRows.filter((c) => c.createdAt.toISOString().slice(0, 7) === todayStr.slice(0, 7)).length,
        potential: custRows.filter((c) => c.customerStatus === 'potential').length,
        inactive: custRows.filter((c) => !c.isActive || c.customerStatus === 'inactive').length,
        amcCustomers: custRows.filter((c) => amcCustSet.has(c.id)).length,
        nonAmcCustomers: custRows.filter((c) => !amcCustSet.has(c.id)).length,
      },
      sales: {
        totalQuotations: quotes.length,
        quotationsSent: quotes.filter((q) => ['issued', 'sent', 'viewed', 'negotiation'].includes(q.status)).length,
        quotationsPending: quotes.filter((q) => ['draft', 'pending_approval'].includes(q.status)).length,
        quotationsApproved: quotes.filter((q) => ['approved', 'accepted'].includes(q.status)).length,
        quotationsRejected: quotes.filter((q) => ['rejected', 'expired'].includes(q.status)).length,
        confirmedOrders: orders.length,
        totalSalesValue,
        expectedSalesValue: Math.round(expectedSalesValue * 100) / 100,
        conversionRatePercent:
          totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 1000) / 10 : 0,
      },
      followUps: {
        today: todayFu.length,
        upcoming: upcomingFu.length,
        overdue: overdueFu.length,
        completed: fuRows.filter((f) => f.status === 'completed').length,
        byEmployee: Array.from(byEmpMap.entries()).map(([employeeName, counts]) => ({
          employeeName,
          ...counts,
        })),
      },
      amc: {
        newOpportunities: amcOppRows.filter((a) => !['renewed', 'lost'].includes(a.status)).length,
        amcQuotations: amcOppRows.filter((a) => a.status === 'amc_quotation').length,
        contractsWon: amcOppRows.filter((a) => a.status === 'renewed').length,
        contractsLost: amcOppRows.filter((a) => a.status === 'lost').length,
        upcomingRenewals: upcomingAmcContracts[0]?.count ?? 0,
      },
    };
  },

  async generateReport(query: CrmReportQuery, scope: CrmAccessScope): Promise<CrmReportResult> {
    const db = getDb();
    const todayStr = getCrmIstTodayDate();

    if (query.reportType === 'sales_pipeline' || query.reportType === 'won_opportunities' || query.reportType === 'lost_opportunities') {
      const conds: SQL[] = [isNull(crmOpportunities.deletedAt)];
      if (query.reportType === 'won_opportunities') conds.push(eq(crmOpportunities.stage, 'won'));
      if (query.reportType === 'lost_opportunities') conds.push(eq(crmOpportunities.stage, 'lost'));
      if (query.employeeId) conds.push(eq(crmOpportunities.assignedEmployeeId, query.employeeId));
      if (!scope.isFullCrmAdmin && scope.ownEmployeeId) {
        conds.push(eq(crmOpportunities.assignedEmployeeId, scope.ownEmployeeId));
      }

      const rows = await db
        .select({
          oppNumber: crmOpportunities.opportunityNumber,
          name: crmOpportunities.opportunityName,
          stage: crmOpportunities.stage,
          estimatedValue: crmOpportunities.estimatedValue,
          probabilityPercent: crmOpportunities.probabilityPercent,
          expectedClosingDate: crmOpportunities.expectedClosingDate,
          competitorInfo: crmOpportunities.competitorInfo,
          lostReason: crmOpportunities.lostReason,
          salesOwner: employees.fullName,
        })
        .from(crmOpportunities)
        .leftJoin(employees, eq(crmOpportunities.assignedEmployeeId, employees.id))
        .where(and(...conds))
        .orderBy(desc(crmOpportunities.createdAt))
        .limit(300);

      const sumVal = rows.reduce((a, r) => a + Number(r.estimatedValue || 0), 0);
      return {
        reportType: query.reportType,
        title: `CRM ${query.reportType.replace(/_/g, ' ').toUpperCase()} Report`,
        description: 'Live pipeline opportunities, deal values, probability, and win/loss tracking.',
        columns: [
          { key: 'oppNumber', header: 'Opp #' },
          { key: 'name', header: 'Opportunity' },
          { key: 'stage', header: 'Stage' },
          { key: 'estimatedValue', header: 'Deal Value (INR)' },
          { key: 'probabilityPercent', header: 'Prob %' },
          { key: 'salesOwner', header: 'Sales Executive' },
          { key: 'expectedClosingDate', header: 'Expected Close' },
          { key: 'lostReason', header: 'Competitor / Loss Reason' },
        ],
        rows: rows.map((r) => ({
          ...r,
          salesOwner: r.salesOwner ?? '-',
          expectedClosingDate: r.expectedClosingDate ?? '-',
          lostReason: r.lostReason || r.competitorInfo || '-',
        })),
        summary: [
          { label: 'Opportunities', value: String(rows.length) },
          { label: 'Total Value', value: `INR ${sumVal.toLocaleString('en-IN')}` },
        ],
      };
    }

    if (query.reportType === 'daily_followups' || query.reportType === 'overdue_followups') {
      const rows = await db
        .select({
          leadNumber: leads.leadNumber,
          contactName: leads.contactName,
          followUpType: leadFollowUps.followUpType,
          scheduledAt: leadFollowUps.scheduledAt,
          status: leadFollowUps.status,
          outcome: leadFollowUps.outcome,
          empName: employees.fullName,
        })
        .from(leadFollowUps)
        .leftJoin(leads, eq(leadFollowUps.leadId, leads.id))
        .leftJoin(employees, eq(leadFollowUps.assignedEmployeeId, employees.id))
        .orderBy(desc(leadFollowUps.scheduledAt))
        .limit(300);

      const filtered = rows.filter((r) => {
        const dStr = new Date(r.scheduledAt.getTime() + 330 * 60_000).toISOString().slice(0, 10);
        if (query.reportType === 'overdue_followups') {
          return ['scheduled', 'pending', 'rescheduled'].includes(r.status) && dStr < todayStr;
        }
        return dStr === todayStr;
      });

      return {
        reportType: query.reportType,
        title: query.reportType === 'overdue_followups' ? 'Overdue Follow-ups Report' : "Today's Follow-ups Report",
        description: 'Follow-up adherence and scheduled customer outreach.',
        columns: [
          { key: 'leadNumber', header: 'Lead #' },
          { key: 'contactName', header: 'Contact' },
          { key: 'followUpType', header: 'Type' },
          { key: 'scheduledAt', header: 'Scheduled' },
          { key: 'status', header: 'Status' },
          { key: 'empName', header: 'Employee' },
          { key: 'outcome', header: 'Outcome' },
        ],
        rows: filtered.map((r) => ({
          leadNumber: r.leadNumber ?? '-',
          contactName: r.contactName ?? '-',
          followUpType: r.followUpType,
          scheduledAt: r.scheduledAt.toISOString().slice(0, 16),
          status: r.status,
          empName: r.empName ?? '-',
          outcome: r.outcome ?? '-',
        })),
        summary: [{ label: 'Records', value: String(filtered.length) }],
      };
    }

    if (query.reportType === 'amc_opportunities' || query.reportType === 'upcoming_amc_renewals') {
      const rows = await db
        .select({
          oppNumber: crmAmcOpportunities.opportunityNumber,
          customerName: customers.companyName,
          currentExpiryDate: crmAmcOpportunities.currentExpiryDate,
          proposedAmcType: crmAmcOpportunities.proposedAmcType,
          expectedAmount: crmAmcOpportunities.expectedAmount,
          status: crmAmcOpportunities.status,
          empName: employees.fullName,
        })
        .from(crmAmcOpportunities)
        .innerJoin(customers, eq(crmAmcOpportunities.customerId, customers.id))
        .leftJoin(employees, eq(crmAmcOpportunities.assignedEmployeeId, employees.id))
        .orderBy(desc(crmAmcOpportunities.createdAt))
        .limit(300);

      return {
        reportType: query.reportType,
        title: 'AMC Sales & Renewal Pipeline Report',
        description: 'AMC renewal opportunities, expected values, and conversion pipeline.',
        columns: [
          { key: 'oppNumber', header: 'AMC Opp #' },
          { key: 'customerName', header: 'Customer' },
          { key: 'currentExpiryDate', header: 'Expiry Date' },
          { key: 'proposedAmcType', header: 'Plan Type' },
          { key: 'expectedAmount', header: 'Expected (INR)' },
          { key: 'status', header: 'Status' },
          { key: 'empName', header: 'Sales Owner' },
        ],
        rows: rows.map((r) => ({
          ...r,
          currentExpiryDate: r.currentExpiryDate ?? '-',
          empName: r.empName ?? '-',
        })),
        summary: [{ label: 'AMC Opportunities', value: String(rows.length) }],
      };
    }

    // Default Lead reports (register, source, conversion, lost_leads, employee_performance)
    const conds: SQL[] = [isNull(leads.deletedAt)];
    if (query.reportType === 'lost_leads') conds.push(eq(leads.stage, 'lost'));
    if (query.reportType === 'lead_conversion') conds.push(eq(leads.stage, 'won'));
    if (query.employeeId) conds.push(eq(leads.assignedEmployeeId, query.employeeId));
    if (query.sourceId) conds.push(eq(leads.sourceId, query.sourceId));
    if (!scope.isFullCrmAdmin && scope.ownEmployeeId) {
      conds.push(eq(leads.assignedEmployeeId, scope.ownEmployeeId));
    }

    const leadRows = await db
      .select({
        leadNumber: leads.leadNumber,
        contactName: leads.contactName,
        companyName: leads.companyName,
        phone: leads.phone,
        requirementType: leads.requirementType,
        sourceName: leadSources.name,
        stage: leads.stage,
        estimatedValue: leads.estimatedValue,
        lostReason: leads.lostReason,
        empName: employees.fullName,
      })
      .from(leads)
      .leftJoin(leadSources, eq(leads.sourceId, leadSources.id))
      .leftJoin(employees, eq(leads.assignedEmployeeId, employees.id))
      .where(and(...conds))
      .orderBy(desc(leads.createdAt))
      .limit(500);

    const totalPipeline = leadRows.reduce((a, b) => a + Number(b.estimatedValue || 0), 0);
    return {
      reportType: query.reportType,
      title: `CRM Report — ${query.reportType.replace(/_/g, ' ').toUpperCase()}`,
      description: 'Live PostgreSQL lead acquisition, pipeline, source, and conversion data.',
      columns: [
        { key: 'leadNumber', header: 'Lead #' },
        { key: 'contactName', header: 'Contact' },
        { key: 'companyName', header: 'Company' },
        { key: 'requirementType', header: 'Service' },
        { key: 'sourceName', header: 'Source' },
        { key: 'stage', header: 'Stage' },
        { key: 'estimatedValue', header: 'Est. Value (INR)' },
        { key: 'empName', header: 'Sales Owner' },
        { key: 'lostReason', header: 'Lost Reason' },
      ],
      rows: leadRows.map((r) => ({
        leadNumber: r.leadNumber,
        contactName: r.contactName,
        companyName: r.companyName ?? '-',
        requirementType: r.requirementType,
        sourceName: r.sourceName ?? '-',
        stage: r.stage,
        estimatedValue: r.estimatedValue,
        empName: r.empName ?? '-',
        lostReason: r.lostReason ?? '-',
      })),
      summary: [
        { label: 'Leads', value: String(leadRows.length) },
        { label: 'Pipeline Value', value: `INR ${totalPipeline.toLocaleString('en-IN')}` },
      ],
    };
  },
};
