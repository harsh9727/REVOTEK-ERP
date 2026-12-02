import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import type { ChartSeriesPoint } from '@revotek/shared';
import { getDb } from '../../db/index.js';
import { amcContracts, attendanceRecords, commercialDocuments, crmOpportunities, customers, departments, employees, expenses, itemCategories, items, leads, roles, stockBalances, tasks, users } from '../../db/schema/index.js';

export const dashboardRepository = {
  async getPlatformSummary(): Promise<{
    activeUsers: number;
    configuredRoles: number;
    databaseConnected: boolean;
  }> {
    try {
      const db = getDb();
      const [userCount] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(and(eq(users.status, 'active'), isNull(users.deletedAt)));

      const [roleCount] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(roles)
        .where(eq(roles.isActive, true));

      return {
        activeUsers: userCount?.count ?? 0,
        configuredRoles: roleCount?.count ?? 0,
        databaseConnected: true,
      };
    } catch {
      return {
        activeUsers: 0,
        configuredRoles: 0,
        databaseConnected: false,
      };
    }
  },

  async getHrMetrics(): Promise<{
    totalEmployees: number;
    departmentDistribution: ChartSeriesPoint[];
    available: boolean;
  }> {
    try {
      const db = getDb();
      const [totalRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(employees)
        .where(and(isNull(employees.deletedAt), ne(employees.status, 'archived')));

      const deptRows = await db
        .select({
          label: departments.name,
          value: sql<number>`count(${employees.id})::int`,
        })
        .from(departments)
        .leftJoin(
          employees,
          and(
            eq(employees.departmentId, departments.id),
            isNull(employees.deletedAt),
            ne(employees.status, 'archived'),
          ),
        )
        .where(isNull(departments.deletedAt))
        .groupBy(departments.id, departments.name);

      return {
        totalEmployees: totalRow?.count ?? 0,
        departmentDistribution: deptRows.filter((d) => d.value > 0),
        available: true,
      };
    } catch {
      return {
        totalEmployees: 0,
        departmentDistribution: [],
        available: false,
      };
    }
  },

  async getTodayAttendanceMetrics(): Promise<{
    presentToday: number;
    absentToday: number;
    available: boolean;
  }> {
    try {
      const db = getDb();
      const todayStr = new Date().toISOString().slice(0, 10);
      const [presentRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.attendanceDate, todayStr),
            sql`${attendanceRecords.status} IN ('present', 'late', 'half_day')`,
          ),
        );

      const [absentRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.attendanceDate, todayStr),
            sql`${attendanceRecords.status} IN ('absent', 'on_leave')`,
          ),
        );

      return {
        presentToday: presentRow?.count ?? 0,
        absentToday: absentRow?.count ?? 0,
        available: true,
      };
    } catch {
      return {
        presentToday: 0,
        absentToday: 0,
        available: false,
      };
    }
  },

  async getTaskMetrics(): Promise<{
    activeTasks: number;
    pendingTasks: number;
    overdueTasks: number;
    completionBreakdown: ChartSeriesPoint[];
    available: boolean;
  }> {
    try {
      const db = getDb();
      const todayStr = new Date().toISOString().slice(0, 10);

      const statusRows = await db
        .select({
          label: tasks.status,
          value: sql<number>`count(*)::int`,
        })
        .from(tasks)
        .where(isNull(tasks.deletedAt))
        .groupBy(tasks.status);

      const countFor = (statuses: string[]) =>
        statusRows
          .filter((r) => statuses.includes(r.label))
          .reduce((acc, r) => acc + r.value, 0);

      const [overdueRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(tasks)
        .where(
          and(
            isNull(tasks.deletedAt),
            sql`${tasks.dueDate} < ${todayStr}`,
            sql`${tasks.status} NOT IN ('completed', 'submitted_for_review', 'approved', 'verified', 'cancelled')`,
          ),
        );

      return {
        activeTasks: countFor([
          'assigned',
          'accepted',
          'scheduled',
          'dispatched',
          'in_progress',
          'on_hold',
          'pending_material',
          'pending_customer',
          'reopened',
        ]),
        pendingTasks: countFor(['draft', 'new', 'pending']),
        overdueTasks: overdueRow?.count ?? 0,
        completionBreakdown: statusRows.map((r) => ({
          label: r.label.replace(/_/g, ' '),
          value: r.value,
        })),
        available: true,
      };
    } catch {
      return {
        activeTasks: 0,
        pendingTasks: 0,
        overdueTasks: 0,
        completionBreakdown: [],
        available: false,
      };
    }
  },

  async getCrmMetrics(): Promise<{
    totalLeads: number;
    newInquiries: number;
    pipelineValue: number;
    stageBreakdown: ChartSeriesPoint[];
    available: boolean;
  }> {
    try {
      const db = getDb();
      const [stageRows, [oppValueRow]] = await Promise.all([
        db
          .select({
            label: leads.stage,
            value: sql<number>`count(*)::int`,
          })
          .from(leads)
          .where(isNull(leads.deletedAt))
          .groupBy(leads.stage),
        db
          .select({
            total: sql<string>`coalesce(sum(${crmOpportunities.estimatedValue}), 0)::text`,
          })
          .from(crmOpportunities)
          .where(and(isNull(crmOpportunities.deletedAt), sql`${crmOpportunities.stage} != 'lost'`)),
      ]);

      const totalLeads = stageRows.reduce((acc, r) => acc + r.value, 0);
      const newInquiries = stageRows.find((r) => r.label === 'new')?.value ?? 0;

      return {
        totalLeads,
        newInquiries,
        pipelineValue: Number(oppValueRow?.total ?? 0),
        stageBreakdown: stageRows.map((r) => ({
          label: r.label.replace(/_/g, ' '),
          value: r.value,
        })),
        available: true,
      };
    } catch {
      return {
        totalLeads: 0,
        newInquiries: 0,
        pipelineValue: 0,
        stageBreakdown: [],
        available: false,
      };
    }
  },

  async getCustomerMetrics(): Promise<{ totalCustomers: number; available: boolean }> {
    try {
      const db = getDb();
      const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(customers)
        .where(and(isNull(customers.deletedAt), eq(customers.isActive, true)));
      return { totalCustomers: row?.count ?? 0, available: true };
    } catch {
      return { totalCustomers: 0, available: false };
    }
  },

  async getRevenueMetrics(fromDate: string, toDate: string): Promise<{
    monthlyRevenue: number;
    series: ChartSeriesPoint[];
    available: boolean;
  }> {
    try {
      const db = getDb();
      const [sumRow] = await db
        .select({
          total: sql<string>`coalesce(sum(${commercialDocuments.totalAmount}), 0)::text`,
        })
        .from(commercialDocuments)
        .where(
          and(
            isNull(commercialDocuments.deletedAt),
            eq(commercialDocuments.documentType, 'invoice'),
            sql`${commercialDocuments.status} IN ('issued', 'partially_paid', 'paid')`,
            sql`${commercialDocuments.issueDate} >= ${fromDate}`,
            sql`${commercialDocuments.issueDate} <= ${toDate}`,
          ),
        );

      const monthRows = await db
        .select({
          label: sql<string>`to_char(${commercialDocuments.issueDate}::date, 'YYYY-MM')`,
          value: sql<number>`coalesce(sum(${commercialDocuments.totalAmount}), 0)::float8`,
        })
        .from(commercialDocuments)
        .where(
          and(
            isNull(commercialDocuments.deletedAt),
            eq(commercialDocuments.documentType, 'invoice'),
            sql`${commercialDocuments.status} IN ('issued', 'partially_paid', 'paid')`,
          ),
        )
        .groupBy(sql`to_char(${commercialDocuments.issueDate}::date, 'YYYY-MM')`)
        .orderBy(sql`to_char(${commercialDocuments.issueDate}::date, 'YYYY-MM')`);

      return {
        monthlyRevenue: Number(sumRow?.total ?? 0),
        series: monthRows,
        available: true,
      };
    } catch {
      return { monthlyRevenue: 0, series: [], available: false };
    }
  },

  async getAmcMetrics(): Promise<{
    activeAmcContracts: number;
    expiringAmcContracts: number;
    statusBreakdown: ChartSeriesPoint[];
    available: boolean;
  }> {
    try {
      const db = getDb();
      const todayStr = new Date().toISOString().slice(0, 10);
      const in30Days = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

      const statusRows = await db
        .select({
          label: amcContracts.status,
          value: sql<number>`count(*)::int`,
        })
        .from(amcContracts)
        .where(isNull(amcContracts.deletedAt))
        .groupBy(amcContracts.status);

      const [activeRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(amcContracts)
        .where(
          and(
            isNull(amcContracts.deletedAt),
            eq(amcContracts.status, 'active'),
            sql`${amcContracts.endDate} >= ${todayStr}`,
          ),
        );

      const [expiringRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(amcContracts)
        .where(
          and(
            isNull(amcContracts.deletedAt),
            eq(amcContracts.status, 'active'),
            sql`${amcContracts.endDate} >= ${todayStr}`,
            sql`${amcContracts.endDate} <= ${in30Days}`,
          ),
        );

      return {
        activeAmcContracts: activeRow?.count ?? 0,
        expiringAmcContracts: expiringRow?.count ?? 0,
        statusBreakdown: statusRows.map((r) => ({ label: r.label, value: r.value })),
        available: true,
      };
    } catch {
      return {
        activeAmcContracts: 0,
        expiringAmcContracts: 0,
        statusBreakdown: [],
        available: false,
      };
    }
  },

  async getInventoryMetrics(): Promise<{
    lowStockItems: number;
    categoryBreakdown: ChartSeriesPoint[];
    available: boolean;
  }> {
    try {
      const db = getDb();
      const itemRows = await db
        .select({
          id: items.id,
          reorderLevel: items.reorderLevel,
          categoryName: itemCategories.name,
        })
        .from(items)
        .innerJoin(itemCategories, eq(items.categoryId, itemCategories.id))
        .where(and(isNull(items.deletedAt), eq(items.isActive, true)));

      const balanceRows = await db
        .select({
          itemId: stockBalances.itemId,
          qty: sql<string>`COALESCE(SUM(${stockBalances.quantityOnHand}), 0)::text`,
        })
        .from(stockBalances)
        .groupBy(stockBalances.itemId);

      const qtyByItem = new Map(balanceRows.map((b) => [b.itemId, Number(b.qty)]));
      let lowStockItems = 0;
      const byCategory = new Map<string, number>();

      for (const item of itemRows) {
        const onHand = qtyByItem.get(item.id) ?? 0;
        if (onHand <= Number(item.reorderLevel)) {
          lowStockItems += 1;
        }
        byCategory.set(item.categoryName, (byCategory.get(item.categoryName) ?? 0) + onHand);
      }

      return {
        lowStockItems,
        categoryBreakdown: Array.from(byCategory.entries()).map(([label, value]) => ({
          label,
          value,
        })),
        available: true,
      };
    } catch {
      return { lowStockItems: 0, categoryBreakdown: [], available: false };
    }
  },

  async getFinanceMetrics(
    fromDate: string,
    toDate: string,
  ): Promise<{
    monthlyExpenses: number;
    outstandingPayments: number;
    expenseSeries: ChartSeriesPoint[];
    available: boolean;
  }> {
    try {
      const db = getDb();
      const [expSum] = await db
        .select({
          total: sql<string>`COALESCE(SUM(${expenses.amount}), 0)::text`,
        })
        .from(expenses)
        .where(
          and(
            isNull(expenses.deletedAt),
            eq(expenses.status, 'approved'),
            sql`${expenses.expenseDate} >= ${fromDate}`,
            sql`${expenses.expenseDate} <= ${toDate}`,
          ),
        );

      const [outRow] = await db
        .select({
          due: sql<string>`COALESCE(SUM(${commercialDocuments.totalAmount} - ${commercialDocuments.paidAmount}), 0)::text`,
        })
        .from(commercialDocuments)
        .where(
          and(
            isNull(commercialDocuments.deletedAt),
            eq(commercialDocuments.documentType, 'invoice'),
            sql`${commercialDocuments.status} IN ('issued', 'partially_paid')`,
          ),
        );

      const monthRows = await db
        .select({
          label: sql<string>`to_char(${expenses.expenseDate}::date, 'YYYY-MM')`,
          value: sql<number>`COALESCE(SUM(${expenses.amount}), 0)::float8`,
        })
        .from(expenses)
        .where(and(isNull(expenses.deletedAt), eq(expenses.status, 'approved')))
        .groupBy(sql`to_char(${expenses.expenseDate}::date, 'YYYY-MM')`)
        .orderBy(sql`to_char(${expenses.expenseDate}::date, 'YYYY-MM')`);

      return {
        monthlyExpenses: Number(expSum?.total ?? 0),
        outstandingPayments: Math.max(0, Number(outRow?.due ?? 0)),
        expenseSeries: monthRows,
        available: true,
      };
    } catch {
      return { monthlyExpenses: 0, outstandingPayments: 0, expenseSeries: [], available: false };
    }
  },
};
