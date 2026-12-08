import { and, asc, desc, eq, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import type { ChartSeriesPoint, MobileHomeDashboardResponse } from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  amcVisits,
  attendanceCorrectionRequests,
  attendanceRecords,
  commercialDocuments,
  crmOpportunities,
  customers,
  departments,
  designations,
  employeeRequests,
  employees,
  expenses,
  holidays,
  itemCategories,
  items,
  leads,
  leaveBalances,
  leaveRequests,
  leaveTypes,
  roles,
  shiftChangeRequests,
  sites,
  stockBalances,
  taskAssignments,
  tasks,
  users,
} from '../../db/schema/index.js';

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

  async getMobileHomeSummary(
    userId: string,
  ): Promise<
    Omit<MobileHomeDashboardResponse, 'generatedAt' | 'notifications' | 'announcementsSummary'> & {
      _departmentId: string | null;
    }
  > {
    const db = getDb();
    const todayStr = new Date().toISOString().slice(0, 10);
    const monthStartStr = `${todayStr.slice(0, 7)}-01`;
    const currentYear = Number(todayStr.slice(0, 4));

    const [empRow] = await db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        fullName: employees.fullName,
        email: employees.email,
        phone: employees.phone,
        status: employees.status,
        departmentId: employees.departmentId,
        departmentName: departments.name,
        designationName: designations.name,
        profileMediaId: employees.profileMediaId,
      })
      .from(employees)
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .leftJoin(designations, eq(employees.designationId, designations.id))
      .where(and(eq(employees.userId, userId), isNull(employees.deletedAt)))
      .limit(1);

    const emptyAttendance: MobileHomeDashboardResponse['attendanceToday'] = {
      attendanceDate: todayStr,
      hasRecord: false,
      recordId: null,
      status: null,
      checkInAt: null,
      checkOutAt: null,
      workMinutes: 0,
      isFieldVisit: false,
      canCheckIn: Boolean(empRow),
      canCheckOut: false,
    };

    const emptyTasks: MobileHomeDashboardResponse['tasksSummary'] = {
      openCount: 0,
      inProgressCount: 0,
      overdueCount: 0,
      dueTodayCount: 0,
      completedThisMonthCount: 0,
      upcomingTasks: [],
    };

    const emptyAmc: MobileHomeDashboardResponse['amcSummary'] = {
      upcomingVisitsCount: 0,
      overdueVisitsCount: 0,
      upcomingVisits: [],
    };

    if (!empRow) {
      return {
        _departmentId: null,
        employee: null,
        attendanceToday: emptyAttendance,
        tasksSummary: emptyTasks,
        amcSummary: emptyAmc,
        monthlyAttendance: null,
        leaveBalancesSummary: [],
        upcomingHolidays: [],
        pendingRequestsCount: 0,
      };
    }

    const [todayAtt] = await db
      .select({
        id: attendanceRecords.id,
        status: attendanceRecords.status,
        checkInAt: attendanceRecords.checkInAt,
        checkOutAt: attendanceRecords.checkOutAt,
        workMinutes: attendanceRecords.workMinutes,
        isFieldVisit: attendanceRecords.isFieldVisit,
      })
      .from(attendanceRecords)
      .where(
        and(
          eq(attendanceRecords.employeeId, empRow.id),
          eq(attendanceRecords.attendanceDate, todayStr),
        ),
      )
      .limit(1);

    const attendanceToday: MobileHomeDashboardResponse['attendanceToday'] = todayAtt
      ? {
          attendanceDate: todayStr,
          hasRecord: true,
          recordId: todayAtt.id,
          status: todayAtt.status,
          checkInAt: todayAtt.checkInAt ? todayAtt.checkInAt.toISOString() : null,
          checkOutAt: todayAtt.checkOutAt ? todayAtt.checkOutAt.toISOString() : null,
          workMinutes: todayAtt.workMinutes ?? 0,
          isFieldVisit: todayAtt.isFieldVisit,
          canCheckIn: todayAtt.status === 'half_day' && !todayAtt.checkInAt,
          canCheckOut: Boolean(todayAtt.checkInAt && !todayAtt.checkOutAt),
        }
      : emptyAttendance;

    const assignedTaskRows = await db
      .select({
        id: tasks.id,
        taskNumber: tasks.taskNumber,
        title: tasks.title,
        taskType: tasks.taskType,
        priority: tasks.priority,
        status: tasks.status,
        dueDate: tasks.dueDate,
        scheduledVisitDate: tasks.scheduledVisitDate,
        siteName: tasks.siteName,
        isEmergency: tasks.isEmergency,
        completedAt: tasks.completedAt,
      })
      .from(tasks)
      .where(
        and(
          isNull(tasks.deletedAt),
          or(
            eq(tasks.teamLeaderEmployeeId, empRow.id),
            eq(tasks.supervisorEmployeeId, empRow.id),
            sql`EXISTS (
              SELECT 1 FROM ${taskAssignments} ta
              WHERE ta.task_id = ${tasks.id} AND ta.employee_id = ${empRow.id}
            )`,
          ),
        ),
      )
      .orderBy(desc(tasks.isEmergency), asc(tasks.dueDate));

    const openStatuses = new Set([
      'new',
      'pending',
      'assigned',
      'accepted',
      'scheduled',
      'dispatched',
      'in_progress',
      'on_hold',
      'pending_material',
      'pending_customer',
      'reopened',
    ]);
    const completedStatuses = new Set(['completed', 'submitted_for_review', 'approved', 'verified']);

    const openTasks = assignedTaskRows.filter((t) => openStatuses.has(t.status));
    const completedThisMonthCount = assignedTaskRows.filter(
      (t) =>
        completedStatuses.has(t.status) &&
        t.completedAt &&
        t.completedAt.toISOString().slice(0, 10) >= monthStartStr,
    ).length;

    const tasksSummary: MobileHomeDashboardResponse['tasksSummary'] = {
      openCount: openTasks.length,
      inProgressCount: openTasks.filter((t) => t.status === 'in_progress').length,
      overdueCount: openTasks.filter((t) => t.dueDate < todayStr).length,
      dueTodayCount: openTasks.filter((t) => t.dueDate === todayStr).length,
      completedThisMonthCount,
      upcomingTasks: openTasks.slice(0, 10).map((t) => ({
        id: t.id,
        taskCode: t.taskNumber,
        title: t.title,
        taskType: t.taskType,
        priority: t.priority,
        status: t.status,
        dueDate: t.dueDate,
        scheduledVisitDate: t.scheduledVisitDate,
        siteName: t.siteName,
        isEmergency: t.isEmergency,
      })),
    };

    const activeVisitStatuses = ['scheduled', 'in_progress', 'rescheduled'] as const;
    const visitRows = await db
      .select({
        id: amcVisits.id,
        visitNumber: amcVisits.visitNumber,
        visitType: amcVisits.visitType,
        status: amcVisits.status,
        scheduledDate: amcVisits.scheduledDate,
        contractNumber: amcContracts.contractNumber,
        customerName: customers.companyName,
        siteName: sites.siteName,
        linkedTaskId: amcVisits.linkedTaskId,
      })
      .from(amcVisits)
      .innerJoin(amcContracts, eq(amcVisits.amcContractId, amcContracts.id))
      .innerJoin(customers, eq(amcContracts.customerId, customers.id))
      .leftJoin(sites, eq(amcContracts.siteId, sites.id))
      .where(
        and(
          isNull(amcContracts.deletedAt),
          eq(amcVisits.assignedEmployeeId, empRow.id),
          inArray(amcVisits.status, activeVisitStatuses),
        ),
      )
      .orderBy(asc(amcVisits.scheduledDate));

    const amcSummary: MobileHomeDashboardResponse['amcSummary'] = {
      upcomingVisitsCount: visitRows.filter((v) => v.scheduledDate >= todayStr).length,
      overdueVisitsCount: visitRows.filter((v) => v.scheduledDate < todayStr).length,
      upcomingVisits: visitRows.slice(0, 5),
    };

    const [monthAttRows, leaveBalRows, holidayRows, pendingEss, pendingAttCorr, pendingLeave, pendingShift] =
      await Promise.all([
        db
          .select({
            status: attendanceRecords.status,
            overtimeMinutes: attendanceRecords.overtimeMinutes,
          })
          .from(attendanceRecords)
          .where(
            and(
              eq(attendanceRecords.employeeId, empRow.id),
              gte(attendanceRecords.attendanceDate, monthStartStr),
            ),
          ),
        db
          .select({
            leaveTypeId: leaveBalances.leaveTypeId,
            leaveTypeCode: leaveTypes.code,
            leaveTypeName: leaveTypes.name,
            isPaid: leaveTypes.isPaid,
            allocatedDays: leaveBalances.allocatedDays,
            usedDays: leaveBalances.usedDays,
          })
          .from(leaveBalances)
          .innerJoin(leaveTypes, eq(leaveBalances.leaveTypeId, leaveTypes.id))
          .where(
            and(eq(leaveBalances.employeeId, empRow.id), eq(leaveBalances.year, currentYear)),
          ),
        db
          .select({
            id: holidays.id,
            name: holidays.name,
            holidayDate: holidays.holidayDate,
            holidayType: holidays.holidayType,
            isOptional: holidays.isOptional,
          })
          .from(holidays)
          .where(
            and(
              gte(holidays.holidayDate, todayStr),
              or(isNull(holidays.departmentId), eq(holidays.departmentId, empRow.departmentId)),
            ),
          )
          .orderBy(asc(holidays.holidayDate))
          .limit(5),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(employeeRequests)
          .where(
            and(
              eq(employeeRequests.employeeId, empRow.id),
              inArray(employeeRequests.status, ['pending', 'in_review']),
            ),
          ),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(attendanceCorrectionRequests)
          .where(
            and(
              eq(attendanceCorrectionRequests.employeeId, empRow.id),
              eq(attendanceCorrectionRequests.status, 'pending'),
            ),
          ),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(leaveRequests)
          .where(
            and(eq(leaveRequests.employeeId, empRow.id), eq(leaveRequests.status, 'pending')),
          ),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(shiftChangeRequests)
          .where(
            and(
              eq(shiftChangeRequests.employeeId, empRow.id),
              eq(shiftChangeRequests.status, 'pending'),
            ),
          ),
      ]);

    const monthlyAttendance: NonNullable<MobileHomeDashboardResponse['monthlyAttendance']> = {
      presentDays: monthAttRows.filter((r) => r.status === 'present' || r.status === 'wfh').length,
      lateDays: monthAttRows.filter((r) => r.status === 'late').length,
      halfDays: monthAttRows.filter((r) => r.status === 'half_day').length,
      absentDays: monthAttRows.filter((r) => r.status === 'absent').length,
      overtimeMinutes: monthAttRows.reduce((sum, r) => sum + Number(r.overtimeMinutes ?? 0), 0),
    };

    const leaveBalancesSummary: NonNullable<MobileHomeDashboardResponse['leaveBalancesSummary']> =
      leaveBalRows.map((row) => ({
        leaveTypeId: row.leaveTypeId,
        leaveTypeCode: row.leaveTypeCode,
        leaveTypeName: row.leaveTypeName,
        isPaid: row.isPaid,
        remainingDays: Math.max(0, Number(row.allocatedDays ?? 0) - Number(row.usedDays ?? 0)),
      }));

    const pendingRequestsCount =
      (pendingEss[0]?.count ?? 0) +
      (pendingAttCorr[0]?.count ?? 0) +
      (pendingLeave[0]?.count ?? 0) +
      (pendingShift[0]?.count ?? 0);

    return {
      _departmentId: empRow.departmentId,
      employee: {
        id: empRow.id,
        employeeCode: empRow.employeeCode,
        fullName: empRow.fullName,
        email: empRow.email,
        phone: empRow.phone,
        status: empRow.status,
        departmentName: empRow.departmentName,
        designationName: empRow.designationName,
        profileMediaId: empRow.profileMediaId,
      },
      attendanceToday,
      tasksSummary,
      amcSummary,
      monthlyAttendance,
      leaveBalancesSummary,
      upcomingHolidays: holidayRows,
      pendingRequestsCount,
    };
  },
};
