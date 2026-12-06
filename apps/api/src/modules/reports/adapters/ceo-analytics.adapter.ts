import { and, eq, isNull } from 'drizzle-orm';
import { getDb } from '../../../db/index.js';
import {
  amcContracts,
  amcVisits,
  attendanceRecords,
  commercialDocuments,
  customers,
  departments,
  employees,
  expenses,
  financeIncomes,
  items,
  leads,
  performanceReviews,
  purchaseOrders,
  serviceComplaints,
  stockBalances,
  supplierInvoices,
  tasks,
  warehouses,
} from '../../../db/schema/index.js';
import type { AdapterOutput } from './hr-workforce.adapter.js';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatInr(n: number): string {
  return `₹${round2(n).toLocaleString('en-IN')}`;
}

function getFyForMonth(monthIso: string): string {
  const yr = Number(monthIso.slice(0, 4));
  const mo = Number(monthIso.slice(5, 7));
  const startYr = mo >= 4 ? yr : yr - 1;
  return `${startYr}-${startYr + 1}`;
}

function pctChange(curr: number, prev: number): string {
  if (prev === 0) return curr === 0 ? '0%' : '+100%';
  const diff = round2(((curr - prev) / Math.abs(prev)) * 100);
  return `${diff >= 0 ? '+' : ''}${diff}%`;
}

export async function runCeoAnalyticsAdapter(
  dataSourceKey: string,
): Promise<AdapterOutput | null> {
  if (!dataSourceKey.startsWith('ceo.')) return null;

  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const currentMonth = today.slice(0, 7);
  const prevMonthDate = new Date();
  prevMonthDate.setUTCMonth(prevMonthDate.getUTCMonth() - 1);
  const previousMonth = prevMonthDate.toISOString().slice(0, 7);

  // Shared accounting-compliant datasets
  const loadInvoicesAndIncomes = async () => {
    const [docs, incomes] = await Promise.all([
      db.select().from(commercialDocuments).where(isNull(commercialDocuments.deletedAt)),
      db.select().from(financeIncomes).where(isNull(financeIncomes.deletedAt)),
    ]);
    const validInvoices = docs.filter(
      (d) =>
        d.documentType === 'invoice' &&
        !['draft', 'cancelled', 'rejected'].includes(d.status),
    );
    const validIncomes = incomes.filter(
      (i) => !['draft', 'cancelled', 'rejected'].includes(i.status),
    );
    return { validInvoices, validIncomes, docs };
  };

  const loadApprovedExpenses = async () => {
    const expRows = await db.select().from(expenses).where(isNull(expenses.deletedAt));
    return expRows.filter((e) => !['draft', 'cancelled', 'rejected'].includes(e.status));
  };

  if (dataSourceKey === 'ceo.overall_performance') {
    const [{ validInvoices, validIncomes }, expRows, amcRows, empRows, complaintRows, taskRows] =
      await Promise.all([
        loadInvoicesAndIncomes(),
        loadApprovedExpenses(),
        db.select().from(amcContracts).where(isNull(amcContracts.deletedAt)),
        db.select().from(employees).where(isNull(employees.deletedAt)),
        db.select().from(serviceComplaints),
        db.select().from(tasks).where(isNull(tasks.deletedAt)),
      ]);

    const totalRev =
      validInvoices.reduce((s, i) => s + Number(i.totalAmount), 0) +
      validIncomes.reduce((s, i) => s + Number(i.totalAmount), 0);
    const totalExp = expRows.reduce((s, e) => s + Number(e.totalAmount), 0);
    const activeAmcs = amcRows.filter((c) => c.status === 'active');
    const activeAmcValue = activeAmcs.reduce((s, c) => s + Number(c.contractValue), 0);
    const openComplaints = complaintRows.filter((c) => !['resolved', 'closed'].includes(c.status));
    const completedTasks = taskRows.filter((t) => ['completed', 'verified', 'approved'].includes(t.status));
    const taskSla = taskRows.length > 0 ? round2((completedTasks.length / taskRows.length) * 100) : 100;
    const activeStaff = empRows.filter((e) => e.status === 'active').length;

    return {
      rows: [
        { id: 'rev', metric: 'Total Recognized Revenue', sourceModule: 'Finance & Sales', value: formatInr(totalRev), notes: 'Posted customer invoices + verified direct incomes' },
        { id: 'exp', metric: 'Approved Operating Expenses', sourceModule: 'Finance', value: formatInr(totalExp), notes: 'Excludes draft, cancelled & rejected expenses' },
        { id: 'profit', metric: 'Operating Surplus / Profit', sourceModule: 'Finance', value: formatInr(totalRev - totalExp), notes: 'Recognized Revenue minus Approved Expenses' },
        { id: 'amc', metric: 'Active AMC Portfolio Value', sourceModule: 'AMC Management', value: `${activeAmcs.length} (${formatInr(activeAmcValue)})`, notes: 'Active contracts currently under service' },
        { id: 'comp', metric: 'Open Breakdown / Service Complaints', sourceModule: 'Complaints & Service', value: String(openComplaints.length), notes: `${complaintRows.length} total logged tickets` },
        { id: 'task', metric: 'Organization Task Completion Rate', sourceModule: 'Task Management', value: `${taskSla}%`, notes: `${completedTasks.length} of ${taskRows.length} tasks closed` },
        { id: 'staff', metric: 'Active Workforce Headcount', sourceModule: 'HR Management', value: String(activeStaff), notes: `${empRows.length} total registered employees` },
      ],
      summary: [
        { label: 'Recognized Revenue', value: formatInr(totalRev) },
        { label: 'Net Operating Profit', value: formatInr(totalRev - totalExp) },
        { label: 'Active AMCs', value: String(activeAmcs.length) },
      ],
    };
  }

  if (dataSourceKey === 'ceo.monthly_revenue') {
    const { validInvoices, validIncomes } = await loadInvoicesAndIncomes();
    const byMonth = new Map<string, { inv: number; dir: number }>();

    for (const inv of validInvoices) {
      const m = inv.issueDate.slice(0, 7);
      const cur = byMonth.get(m) ?? { inv: 0, dir: 0 };
      cur.inv += Number(inv.totalAmount);
      byMonth.set(m, cur);
    }
    for (const inc of validIncomes) {
      const m = inc.incomeDate.slice(0, 7);
      const cur = byMonth.get(m) ?? { inv: 0, dir: 0 };
      cur.dir += Number(inc.totalAmount);
      byMonth.set(m, cur);
    }

    const rows = Array.from(byMonth.entries())
      .sort()
      .map(([month, v]) => ({
        id: month,
        month,
        invoiceRevenue: round2(v.inv),
        directIncome: round2(v.dir),
        totalRevenue: round2(v.inv + v.dir),
        _meta: { recordDate: `${month}-01`, amountValue: round2(v.inv + v.dir) },
      }));

    return {
      rows,
      summary: [{ label: 'Months Reported', value: String(rows.length) }],
    };
  }

  if (dataSourceKey === 'ceo.income_vs_expense' || dataSourceKey === 'ceo.profitability') {
    const [{ validInvoices, validIncomes }, expRows] = await Promise.all([
      loadInvoicesAndIncomes(),
      loadApprovedExpenses(),
    ]);

    const byMonth = new Map<string, { inc: number; exp: number }>();
    for (const inv of validInvoices) {
      const m = inv.issueDate.slice(0, 7);
      const cur = byMonth.get(m) ?? { inc: 0, exp: 0 };
      cur.inc += Number(inv.totalAmount);
      byMonth.set(m, cur);
    }
    for (const inc of validIncomes) {
      const m = inc.incomeDate.slice(0, 7);
      const cur = byMonth.get(m) ?? { inc: 0, exp: 0 };
      cur.inc += Number(inc.totalAmount);
      byMonth.set(m, cur);
    }
    for (const e of expRows) {
      const m = e.expenseDate.slice(0, 7);
      const cur = byMonth.get(m) ?? { inc: 0, exp: 0 };
      cur.exp += Number(e.totalAmount);
      byMonth.set(m, cur);
    }

    if (dataSourceKey === 'ceo.income_vs_expense') {
      const rows = Array.from(byMonth.entries())
        .sort()
        .map(([month, v]) => ({
          id: month,
          month,
          totalIncome: round2(v.inc),
          totalExpense: round2(v.exp),
          netVariance: round2(v.inc - v.exp),
          _meta: { recordDate: `${month}-01`, amountValue: round2(v.inc - v.exp) },
        }));
      return {
        rows,
        summary: [{ label: 'Months Analyzed', value: String(rows.length) }],
      };
    }

    const rows = Array.from(byMonth.entries())
      .sort()
      .map(([period, v]) => {
        const profit = v.inc - v.exp;
        const margin = v.inc > 0 ? round2((profit / v.inc) * 100) : 0;
        return {
          id: period,
          period,
          revenue: round2(v.inc),
          operatingCost: round2(v.exp),
          operatingProfit: round2(profit),
          marginPercent: margin,
          _meta: { recordDate: `${period}-01`, amountValue: round2(profit) },
        };
      });
    return {
      rows,
      summary: [{ label: 'Periods Analyzed', value: String(rows.length) }],
    };
  }

  if (dataSourceKey === 'ceo.outstanding_payments') {
    const [{ validInvoices }, supInvs] = await Promise.all([
      loadInvoicesAndIncomes(),
      db.select().from(supplierInvoices).where(isNull(supplierInvoices.deletedAt)),
    ]);

    const openAr = validInvoices.filter((d) => Number(d.totalAmount) > Number(d.paidAmount));
    const arTotal = openAr.reduce((s, d) => s + (Number(d.totalAmount) - Number(d.paidAmount)), 0);
    const openAp = supInvs.filter((s) => s.status !== 'paid');
    const apTotal = openAp.reduce((s, inv) => s + (Number(inv.totalAmount) - Number(inv.paidAmount)), 0);

    return {
      rows: [
        { id: 'ar', bucket: 'Customer Receivables (AR)', count: openAr.length, totalAmount: round2(arTotal) },
        { id: 'ap', bucket: 'Supplier Payables (AP)', count: openAp.length, totalAmount: round2(apTotal) },
        { id: 'net', bucket: 'Net Working Cash Position (AR - AP)', count: openAr.length + openAp.length, totalAmount: round2(arTotal - apTotal) },
      ],
      summary: [
        { label: 'Total Receivables', value: formatInr(arTotal) },
        { label: 'Total Payables', value: formatInr(apTotal) },
      ],
    };
  }

  if (dataSourceKey === 'ceo.customer_growth') {
    const custRows = await db.select().from(customers).where(isNull(customers.deletedAt));
    const byMonth = new Map<string, number>();
    for (const c of custRows) {
      const m = (c.registrationDate ?? c.createdAt.toISOString().slice(0, 10)).slice(0, 7);
      byMonth.set(m, (byMonth.get(m) ?? 0) + 1);
    }

    let running = 0;
    const rows = Array.from(byMonth.entries())
      .sort()
      .map(([month, cnt]) => {
        running += cnt;
        return {
          id: month,
          month,
          newCustomers: cnt,
          activeCustomers: running,
          _meta: { recordDate: `${month}-01` },
        };
      });

    return {
      rows,
      summary: [{ label: 'Total Customers', value: String(custRows.length) }],
    };
  }

  if (dataSourceKey === 'ceo.amc_new_vs_renewals') {
    const contracts = await db.select().from(amcContracts).where(isNull(amcContracts.deletedAt));
    const newList = contracts.filter((c) => c.contractType !== 'renewal');
    const renList = contracts.filter((c) => c.contractType === 'renewal');
    const newVal = newList.reduce((s, c) => s + Number(c.contractValue), 0);
    const renVal = renList.reduce((s, c) => s + Number(c.contractValue), 0);

    return {
      rows: [
        { id: 'new', contractType: 'new_amc', contractCount: newList.length, totalValue: round2(newVal) },
        { id: 'renewal', contractType: 'renewal_amc', contractCount: renList.length, totalValue: round2(renVal) },
      ],
      summary: [{ label: 'Total Contracts', value: String(contracts.length) }],
    };
  }

  if (dataSourceKey === 'ceo.amc_active_vs_expired') {
    const contracts = await db.select().from(amcContracts).where(isNull(amcContracts.deletedAt));
    const byStatus = new Map<string, { count: number; value: number }>();
    for (const c of contracts) {
      const cur = byStatus.get(c.status) ?? { count: 0, value: 0 };
      cur.count += 1;
      cur.value += Number(c.contractValue);
      byStatus.set(c.status, cur);
    }

    return {
      rows: Array.from(byStatus.entries()).map(([status, v]) => ({
        id: status,
        status,
        contractCount: v.count,
        totalValue: round2(v.value),
        _meta: { status, amountValue: round2(v.value) },
      })),
      summary: [{ label: 'Portfolio Value', value: formatInr(contracts.reduce((s, c) => s + Number(c.contractValue), 0)) }],
    };
  }

  if (dataSourceKey === 'ceo.department_performance') {
    const [depts, emps, attRows, taskRows] = await Promise.all([
      db.select().from(departments).where(isNull(departments.deletedAt)),
      db.select().from(employees).where(isNull(employees.deletedAt)),
      db.select().from(attendanceRecords),
      db.select().from(tasks).where(isNull(tasks.deletedAt)),
    ]);

    const empDeptMap = new Map(emps.map((e) => [e.id, e.departmentId]));

    return {
      rows: depts.map((d) => {
        const staff = emps.filter((e) => e.departmentId === d.id && e.status === 'active');
        const deptAtt = attRows.filter((a) => empDeptMap.get(a.employeeId) === d.id);
        const presentAtt = deptAtt.filter((a) => ['present', 'late', 'wfh'].includes(a.status));
        const attRate = deptAtt.length > 0 ? round2((presentAtt.length / deptAtt.length) * 100) : 100;

        const deptTasks = taskRows.filter((t) => t.departmentId === d.id);
        const doneTasks = deptTasks.filter((t) => ['completed', 'verified', 'approved'].includes(t.status));
        const sla = deptTasks.length > 0 ? round2((doneTasks.length / deptTasks.length) * 100) : 100;

        return {
          id: d.id,
          departmentName: d.name,
          headcount: staff.length,
          attendanceRate: attRate,
          taskCompletionRate: sla,
          _meta: { departmentId: d.id },
        };
      }),
      summary: [{ label: 'Active Departments', value: String(depts.length) }],
    };
  }

  if (dataSourceKey === 'ceo.employee_productivity') {
    const [emps, attRows, revRows] = await Promise.all([
      db.select().from(employees).where(and(isNull(employees.deletedAt), eq(employees.status, 'active'))),
      db.select().from(attendanceRecords),
      db.select().from(performanceReviews),
    ]);

    return {
      rows: emps.slice(0, 200).map((e) => {
        const myAtt = attRows.filter((a) => a.employeeId === e.id);
        const present = myAtt.filter((a) => ['present', 'late', 'wfh'].includes(a.status));
        const attRate = myAtt.length > 0 ? round2((present.length / myAtt.length) * 100) : 0;
        const myRevs = revRows.filter((r) => r.employeeId === e.id);
        const latestRating = myRevs[0]?.rating ?? 0;

        return {
          id: e.id,
          employeeCode: e.employeeCode,
          employeeName: e.fullName,
          completedTasks: 0,
          attendanceRate: attRate,
          latestRating,
          _meta: { employeeId: e.id, departmentId: e.departmentId },
        };
      }),
      summary: [{ label: 'Active Employees', value: String(emps.length) }],
    };
  }

  if (dataSourceKey === 'ceo.purchase_vs_sales') {
    const [{ validInvoices }, poRows] = await Promise.all([
      loadInvoicesAndIncomes(),
      db.select().from(purchaseOrders).where(isNull(purchaseOrders.deletedAt)),
    ]);

    const approvedPos = poRows.filter((p) => !['draft', 'cancelled', 'rejected'].includes(p.status));
    const byMonth = new Map<string, { sales: number; purch: number }>();

    for (const inv of validInvoices) {
      const m = inv.issueDate.slice(0, 7);
      const cur = byMonth.get(m) ?? { sales: 0, purch: 0 };
      cur.sales += Number(inv.totalAmount);
      byMonth.set(m, cur);
    }
    for (const po of approvedPos) {
      const m = po.orderDate.slice(0, 7);
      const cur = byMonth.get(m) ?? { sales: 0, purch: 0 };
      cur.purch += Number(po.totalAmount);
      byMonth.set(m, cur);
    }

    return {
      rows: Array.from(byMonth.entries())
        .sort()
        .map(([month, v]) => ({
          id: month,
          month,
          salesTotal: round2(v.sales),
          purchaseTotal: round2(v.purch),
          netSpread: round2(v.sales - v.purch),
          _meta: { recordDate: `${month}-01`, amountValue: round2(v.sales - v.purch) },
        })),
      summary: [{ label: 'Months Compared', value: String(byMonth.size) }],
    };
  }

  if (dataSourceKey === 'ceo.inventory_valuation') {
    const balances = await db
      .select({
        sb: stockBalances,
        whName: warehouses.name,
        reorder: items.reorderLevel,
        cost: items.unitCost,
      })
      .from(stockBalances)
      .innerJoin(warehouses, eq(stockBalances.warehouseId, warehouses.id))
      .innerJoin(items, eq(stockBalances.itemId, items.id));

    const byWh = new Map<string, { name: string; skus: Set<string>; val: number; low: number }>();
    for (const r of balances) {
      const cur = byWh.get(r.sb.warehouseId) ?? {
        name: r.whName,
        skus: new Set<string>(),
        val: 0,
        low: 0,
      };
      cur.skus.add(r.sb.itemId);
      const qty = Number(r.sb.quantityOnHand);
      cur.val += qty * Number(r.sb.avgUnitCost || r.cost || 0);
      if (qty <= Number(r.reorder ?? 0)) cur.low += 1;
      byWh.set(r.sb.warehouseId, cur);
    }

    return {
      rows: Array.from(byWh.entries()).map(([id, v]) => ({
        id,
        warehouseName: v.name,
        skuCount: v.skus.size,
        totalValuation: round2(v.val),
        lowStockCount: v.low,
        _meta: { amountValue: round2(v.val) },
      })),
      summary: [{ label: 'Warehouses', value: String(byWh.size) }],
    };
  }

  if (dataSourceKey === 'ceo.complaint_service_performance') {
    const [complaints, visits] = await Promise.all([
      db.select().from(serviceComplaints),
      db.select().from(amcVisits),
    ]);

    const resolved = complaints.filter((c) => ['resolved', 'closed'].includes(c.status));
    const compRate = complaints.length > 0 ? round2((resolved.length / complaints.length) * 100) : 100;

    const doneVisits = visits.filter((v) => v.status === 'completed');
    const visitRate = visits.length > 0 ? round2((doneVisits.length / visits.length) * 100) : 100;

    return {
      rows: [
        { id: 'complaints', metric: 'Customer Breakdown Complaints', total: complaints.length, resolvedOrCompleted: resolved.length, slaRate: compRate },
        { id: 'amc_visits', metric: 'Scheduled AMC Service Visits', total: visits.length, resolvedOrCompleted: doneVisits.length, slaRate: visitRate },
      ],
      summary: [{ label: 'Complaint Resolution %', value: `${compRate}%` }],
    };
  }

  if (dataSourceKey === 'ceo.monthly_comparison' || dataSourceKey === 'ceo.fy_comparison') {
    const [{ validInvoices, validIncomes }, expRows, leadRows, taskRows, amcRows] = await Promise.all([
      loadInvoicesAndIncomes(),
      loadApprovedExpenses(),
      db.select().from(leads).where(isNull(leads.deletedAt)),
      db.select().from(tasks).where(isNull(tasks.deletedAt)),
      db.select().from(amcContracts).where(isNull(amcContracts.deletedAt)),
    ]);

    const currentFy = getFyForMonth(currentMonth);
    const currStartYr = Number(currentFy.slice(0, 4));
    const previousFy = `${currStartYr - 1}-${currStartYr}`;

    const isTarget = (dateStr: string | null | undefined, target: string, isFy: boolean) => {
      if (!dateStr) return false;
      const m = dateStr.slice(0, 7);
      return isFy ? getFyForMonth(m) === target : m === target;
    };

    const isFyMode = dataSourceKey === 'ceo.fy_comparison';
    const currKey = isFyMode ? currentFy : currentMonth;
    const prevKey = isFyMode ? previousFy : previousMonth;

    const sumRev = (target: string) =>
      validInvoices
        .filter((i) => isTarget(i.issueDate, target, isFyMode))
        .reduce((s, i) => s + Number(i.totalAmount), 0) +
      validIncomes
        .filter((i) => isTarget(i.incomeDate, target, isFyMode))
        .reduce((s, i) => s + Number(i.totalAmount), 0);

    const sumExp = (target: string) =>
      expRows
        .filter((e) => isTarget(e.expenseDate, target, isFyMode))
        .reduce((s, e) => s + Number(e.totalAmount), 0);

    const countLeads = (target: string) =>
      leadRows.filter((l) => isTarget(l.leadDate ?? l.createdAt.toISOString(), target, isFyMode)).length;

    const countTasks = (target: string) =>
      taskRows.filter((t) => isTarget(t.dueDate, target, isFyMode) && ['completed', 'verified', 'approved'].includes(t.status)).length;

    const countAmcs = (target: string) =>
      amcRows.filter((c) => isTarget(c.startDate, target, isFyMode)).length;

    const revCurr = sumRev(currKey);
    const revPrev = sumRev(prevKey);
    const expCurr = sumExp(currKey);
    const expPrev = sumExp(prevKey);
    const leadCurr = countLeads(currKey);
    const leadPrev = countLeads(prevKey);
    const taskCurr = countTasks(currKey);
    const taskPrev = countTasks(prevKey);
    const amcCurr = countAmcs(currKey);
    const amcPrev = countAmcs(prevKey);

    if (isFyMode) {
      return {
        rows: [
          { id: 'rev', indicator: `Recognized Revenue (${currentFy} vs ${previousFy})`, currentFy: formatInr(revCurr), previousFy: formatInr(revPrev), variance: pctChange(revCurr, revPrev) },
          { id: 'exp', indicator: 'Approved Expenses', currentFy: formatInr(expCurr), previousFy: formatInr(expPrev), variance: pctChange(expCurr, expPrev) },
          { id: 'leads', indicator: 'New Sales Leads', currentFy: String(leadCurr), previousFy: String(leadPrev), variance: pctChange(leadCurr, leadPrev) },
          { id: 'tasks', indicator: 'Completed Tasks', currentFy: String(taskCurr), previousFy: String(taskPrev), variance: pctChange(taskCurr, taskPrev) },
          { id: 'amc', indicator: 'AMC Contracts Started', currentFy: String(amcCurr), previousFy: String(amcPrev), variance: pctChange(amcCurr, amcPrev) },
        ],
        summary: [{ label: `Current FY ${currentFy} Revenue`, value: formatInr(revCurr) }],
      };
    }

    return {
      rows: [
        { id: 'rev', indicator: `Recognized Revenue (${currentMonth} vs ${previousMonth})`, currentMonth: formatInr(revCurr), previousMonth: formatInr(revPrev), variance: pctChange(revCurr, revPrev) },
        { id: 'exp', indicator: 'Approved Expenses', currentMonth: formatInr(expCurr), previousMonth: formatInr(expPrev), variance: pctChange(expCurr, expPrev) },
        { id: 'leads', indicator: 'New Sales Leads', currentMonth: String(leadCurr), previousMonth: String(leadPrev), variance: pctChange(leadCurr, leadPrev) },
        { id: 'tasks', indicator: 'Completed Tasks', currentMonth: String(taskCurr), previousMonth: String(taskPrev), variance: pctChange(taskCurr, taskPrev) },
        { id: 'amc', indicator: 'AMC Contracts Started', currentMonth: String(amcCurr), previousMonth: String(amcPrev), variance: pctChange(amcCurr, amcPrev) },
      ],
      summary: [{ label: `${currentMonth} Revenue`, value: formatInr(revCurr) }],
    };
  }

  return null;
}
