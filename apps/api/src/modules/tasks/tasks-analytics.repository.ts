import { and, desc, eq, gte, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type {
  TaskDashboardQuery,
  TaskDashboardResponse,
  TaskPerformanceAnalyticsItem,
  TaskReportQuery,
  TaskReportResult,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  amcVisits,
  customers,
  departments,
  employees,
  items,
  serviceComplaints,
  sites,
  taskAssignments,
  taskChecklistItems,
  taskChecklists,
  taskCustomerConfirmations,
  taskMaterialRequests,
  tasks,
  taskSchedules,
  taskSiteVisits,
  warehouses,
} from '../../db/schema/index.js';
import { getIstTodayIsoDate } from './tasks.repository.js';
import type { TaskAccessScope } from './tasks.scope.js';

function resolvePresetDateRange(preset: TaskDashboardQuery['preset'], fromDate?: string, toDate?: string) {
  const today = getIstTodayIsoDate();
  const todayMs = new Date(`${today}T00:00:00.000Z`).getTime();
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday': {
      const y = new Date(todayMs - 86_400_000).toISOString().slice(0, 10);
      return { from: y, to: y };
    }
    case 'week': {
      const d = new Date(todayMs - 6 * 86_400_000).toISOString().slice(0, 10);
      return { from: d, to: today };
    }
    case 'custom':
      return { from: fromDate || '2000-01-01', to: toDate || today };
    case 'month':
    default: {
      return { from: `${today.slice(0, 7)}-01`, to: today };
    }
  }
}

function buildTaskScopeSql(scope: TaskAccessScope): SQL | null {
  if (scope.isFullTaskAdmin || scope.permissions.has('tasks.materials.approve')) {
    return null;
  }
  const scopeOr: SQL[] = [eq(tasks.createdBy, scope.userId)];
  if (scope.ownEmployeeId) {
    scopeOr.push(eq(tasks.teamLeaderEmployeeId, scope.ownEmployeeId));
    scopeOr.push(eq(tasks.supervisorEmployeeId, scope.ownEmployeeId));
    scopeOr.push(
      sql`EXISTS (SELECT 1 FROM ${taskAssignments} ta WHERE ta.task_id = ${tasks.id} AND ta.employee_id = ${scope.ownEmployeeId})`,
    );
  }
  if (scope.isDepartmentManager) {
    if (scope.managedDepartmentIds.length > 0) {
      scopeOr.push(inArray(tasks.departmentId, scope.managedDepartmentIds));
    }
    if (scope.teamEmployeeIds.length > 0) {
      scopeOr.push(
        sql`EXISTS (SELECT 1 FROM ${taskAssignments} ta WHERE ta.task_id = ${tasks.id} AND ta.employee_id IN (${sql.join(scope.teamEmployeeIds.map((id) => sql`${id}`), sql`, `)}))`,
      );
    }
  }
  return or(...scopeOr)!;
}

export const tasksAnalyticsRepository = {
  async getDashboard(
    query: TaskDashboardQuery,
    scope: TaskAccessScope,
  ): Promise<TaskDashboardResponse> {
    const db = getDb();
    const todayStr = getIstTodayIsoDate();
    const range = resolvePresetDateRange(query.preset, query.fromDate, query.toDate);
    const conds = [isNull(tasks.deletedAt)];

    if (query.preset !== 'month' || query.fromDate || query.toDate) {
      conds.push(gte(tasks.dueDate, range.from), lte(tasks.dueDate, range.to));
    }
    if (query.departmentId) conds.push(eq(tasks.departmentId, query.departmentId));
    if (query.taskType !== 'all') conds.push(eq(tasks.taskType, query.taskType));
    if (query.priority !== 'all') conds.push(eq(tasks.priority, query.priority));
    if (query.status !== 'all') conds.push(eq(tasks.status, query.status));
    if (query.customerId) conds.push(eq(tasks.customerId, query.customerId));
    if (query.siteId) conds.push(eq(tasks.siteId, query.siteId));
    if (query.employeeId) {
      conds.push(
        sql`EXISTS (SELECT 1 FROM ${taskAssignments} ta WHERE ta.task_id = ${tasks.id} AND ta.employee_id = ${query.employeeId})`,
      );
    }

    const taskScopeCond = buildTaskScopeSql(scope);
    if (taskScopeCond) {
      conds.push(taskScopeCond);
    }

    const visibleEmployeeIds = !scope.isFullTaskAdmin
      ? Array.from(
          new Set(
            [scope.ownEmployeeId, ...(scope.isDepartmentManager ? scope.teamEmployeeIds : [])].filter(
              (id): id is string => Boolean(id),
            ),
          ),
        )
      : null;

    const visibleEmpCond =
      visibleEmployeeIds === null
        ? and(eq(employees.status, 'active'), isNull(employees.deletedAt))
        : visibleEmployeeIds.length > 0
          ? and(
              eq(employees.status, 'active'),
              isNull(employees.deletedAt),
              inArray(employees.id, visibleEmployeeIds),
            )
          : sql`false`;

    const scopedVisitsCond =
      visibleEmployeeIds === null
        ? isNull(taskSiteVisits.checkOutAt)
        : visibleEmployeeIds.length > 0
          ? and(
              isNull(taskSiteVisits.checkOutAt),
              inArray(taskSiteVisits.employeeId, visibleEmployeeIds),
            )
          : sql`false`;

    const scopedComplaintTaskCond = taskScopeCond
      ? and(
          inArray(serviceComplaints.severity, ['urgent', 'emergency']),
          or(
            eq(serviceComplaints.createdBy, scope.userId),
            sql`EXISTS (SELECT 1 FROM ${tasks} t WHERE t.id = ${serviceComplaints.linkedTaskId} AND t.deleted_at IS NULL AND (${
              visibleEmployeeIds && visibleEmployeeIds.length > 0
                ? sql`t.created_by = ${scope.userId} OR EXISTS (SELECT 1 FROM ${taskAssignments} ta WHERE ta.task_id = t.id AND ta.employee_id IN (${sql.join(visibleEmployeeIds.map((id) => sql`${id}`), sql`, `)}))`
                : sql`t.created_by = ${scope.userId}`
            }))`,
          )!,
        )
      : inArray(serviceComplaints.severity, ['urgent', 'emergency']);

    const scopedAmcCond =
      visibleEmployeeIds === null
        ? and(
            eq(amcContracts.status, 'active'),
            isNull(amcContracts.deletedAt),
            inArray(amcVisits.status, ['scheduled', 'assigned', 'rescheduled']),
            lte(amcVisits.scheduledDate, todayStr),
          )
        : visibleEmployeeIds.length > 0
          ? and(
              eq(amcContracts.status, 'active'),
              isNull(amcContracts.deletedAt),
              inArray(amcVisits.status, ['scheduled', 'assigned', 'rescheduled']),
              lte(amcVisits.scheduledDate, todayStr),
              inArray(amcVisits.assignedEmployeeId, visibleEmployeeIds),
            )
          : sql`false`;

    const [
      allTasks,
      allDepts,
      allEmps,
      assignRows,
      activeVisits,
      scheduledToday,
      pendingConfs,
      openComplaints,
      dueAmc,
      rescheduledCount,
    ] = await Promise.all([
      db
        .select({
          id: tasks.id,
          status: tasks.status,
          dueDate: tasks.dueDate,
          taskCategory: tasks.taskCategory,
          departmentId: tasks.departmentId,
          createdAt: tasks.createdAt,
          completedAt: tasks.completedAt,
        })
        .from(tasks)
        .where(and(...conds)),
      db.select({ id: departments.id, name: departments.name }).from(departments),
      db
        .select({ id: employees.id, employeeCode: employees.employeeCode, fullName: employees.fullName })
        .from(employees)
        .where(visibleEmpCond),
      db
        .select({ taskId: taskAssignments.taskId, employeeId: taskAssignments.employeeId })
        .from(taskAssignments),
      db
        .select({ employeeId: taskSiteVisits.employeeId, taskId: taskSiteVisits.taskId })
        .from(taskSiteVisits)
        .where(scopedVisitsCond),
      taskScopeCond
        ? db
            .select({ count: sql<number>`count(*)::int` })
            .from(taskSchedules)
            .innerJoin(tasks, and(eq(taskSchedules.taskId, tasks.id), isNull(tasks.deletedAt)))
            .where(and(eq(taskSchedules.scheduledDate, todayStr), eq(taskSchedules.isActive, true), taskScopeCond))
        : db
            .select({ count: sql<number>`count(*)::int` })
            .from(taskSchedules)
            .where(and(eq(taskSchedules.scheduledDate, todayStr), eq(taskSchedules.isActive, true))),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(tasks)
        .where(
          and(
            isNull(tasks.deletedAt),
            eq(tasks.taskCategory, 'field_service'),
            eq(tasks.status, 'pending_customer'),
            ...(taskScopeCond ? [taskScopeCond] : []),
          ),
        ),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(serviceComplaints)
        .where(scopedComplaintTaskCond),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(amcVisits)
        .innerJoin(amcContracts, eq(amcVisits.amcContractId, amcContracts.id))
        .where(scopedAmcCond),
      taskScopeCond
        ? db
            .select({ count: sql<number>`count(*)::int` })
            .from(taskSchedules)
            .innerJoin(tasks, and(eq(taskSchedules.taskId, tasks.id), isNull(tasks.deletedAt)))
            .where(and(eq(taskSchedules.dispatchStatus, 'rescheduled'), taskScopeCond))
        : db
            .select({ count: sql<number>`count(*)::int` })
            .from(taskSchedules)
            .where(eq(taskSchedules.dispatchStatus, 'rescheduled')),
    ]);

    const taskById = new Map(allTasks.map((t) => [t.id, t]));
    const countByStatus = (statuses: string[]) =>
      allTasks.filter((t) => statuses.includes(t.status)).length;
    const isOverdue = (t: (typeof allTasks)[number]) =>
      t.dueDate < todayStr &&
      !['completed', 'submitted_for_review', 'approved', 'verified', 'cancelled'].includes(t.status);

    const onFieldEmpSet = new Set(activeVisits.map((v) => v.employeeId));
    const empAssignMap = new Map<string, string[]>();
    for (const a of assignRows) {
      if (!taskById.has(a.taskId)) continue;
      const list = empAssignMap.get(a.employeeId) ?? [];
      list.push(a.taskId);
      empAssignMap.set(a.employeeId, list);
    }

    const workload = allEmps.slice(0, 25).map((e) => {
      const eTasks = (empAssignMap.get(e.id) ?? []).map((id) => taskById.get(id)!).filter(Boolean);
      const pendingCount = eTasks.filter((t) =>
        ['new', 'pending', 'assigned', 'accepted', 'scheduled', 'on_hold', 'pending_material', 'pending_customer', 'reopened'].includes(t.status),
      ).length;
      const inProgressCount = eTasks.filter((t) =>
        ['dispatched', 'in_progress'].includes(t.status),
      ).length;
      const overdueCount = eTasks.filter(isOverdue).length;
      const completedTodayCount = eTasks.filter(
        (t) => t.completedAt && t.completedAt.toISOString().slice(0, 10) === todayStr,
      ).length;
      return {
        employeeId: e.id,
        employeeCode: e.employeeCode,
        employeeName: e.fullName,
        pendingCount,
        inProgressCount,
        overdueCount,
        completedTodayCount,
        isOnFieldWork: onFieldEmpSet.has(e.id),
      };
    });

    const myTaskIds = scope.ownEmployeeId ? new Set(empAssignMap.get(scope.ownEmployeeId) ?? []) : new Set<string>();
    const assignedToMe = Array.from(myTaskIds).filter((id) => {
      const t = taskById.get(id);
      return t && !['approved', 'verified', 'cancelled'].includes(t.status);
    }).length;
    const completedToday = allTasks.filter(
      (t) => t.completedAt && t.completedAt.toISOString().slice(0, 10) === todayStr,
    ).length;

    const deptMap = new Map(allDepts.map((d) => [d.id, d.name]));
    const deptGroups = new Map<string, typeof allTasks>();
    for (const t of allTasks) {
      const key = t.departmentId ?? '__unassigned__';
      const list = deptGroups.get(key) ?? [];
      list.push(t);
      deptGroups.set(key, list);
    }
    const departmentStats = Array.from(deptGroups.entries()).map(([deptKey, list]) => {
      const durations = list
        .filter((t) => t.completedAt)
        .map((t) => Math.max(1, Math.round((t.completedAt!.getTime() - t.createdAt.getTime()) / 60_000)));
      const avgCompletionMinutes =
        durations.length > 0
          ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
          : null;
      return {
        departmentId: deptKey === '__unassigned__' ? null : deptKey,
        departmentName: deptKey === '__unassigned__' ? 'Unassigned / Cross-Dept' : deptMap.get(deptKey) ?? 'Department',
        totalTasks: list.length,
        completedTasks: list.filter((t) => ['completed', 'submitted_for_review', 'approved', 'verified'].includes(t.status)).length,
        pendingTasks: list.filter((t) => !['completed', 'submitted_for_review', 'approved', 'verified', 'cancelled'].includes(t.status)).length,
        overdueTasks: list.filter(isOverdue).length,
        avgCompletionMinutes,
      };
    });

    const fieldTasks = allTasks.filter((t) =>
      ['field_service', 'project_installation'].includes(t.taskCategory),
    );

    return {
      main: {
        totalTasks: allTasks.length,
        newTasks: countByStatus(['new', 'draft']),
        assignedTasks: countByStatus(['assigned']),
        acceptedTasks: countByStatus(['accepted']),
        inProgressTasks: countByStatus(['in_progress', 'dispatched']),
        pendingTasks: countByStatus(['pending', 'pending_material', 'pending_customer', 'scheduled']),
        onHoldTasks: countByStatus(['on_hold']),
        completedTasks: countByStatus(['completed', 'approved', 'verified']),
        underReviewTasks: countByStatus(['submitted_for_review']),
        overdueTasks: allTasks.filter(isOverdue).length,
        cancelledTasks: countByStatus(['cancelled']),
      },
      employee: {
        assignedToMe,
        completedToday,
        employeesOnFieldWork: onFieldEmpSet.size,
        employeesAvailable: Math.max(0, allEmps.length - onFieldEmpSet.size),
        workload,
      },
      department: departmentStats,
      fieldWork: {
        todaysSiteVisits: scheduledToday[0]?.count ?? 0,
        scheduledVisits: fieldTasks.filter((t) => t.status === 'scheduled').length,
        techniciansDispatched: fieldTasks.filter((t) => t.status === 'dispatched').length,
        techniciansCheckedIn: activeVisits.length,
        workInProgress: fieldTasks.filter((t) => t.status === 'in_progress').length,
        completedSiteVisits: fieldTasks.filter((t) =>
          ['completed', 'submitted_for_review', 'approved', 'verified'].includes(t.status),
        ).length,
        pendingCustomerConfirmation: pendingConfs[0]?.count ?? 0,
        emergencyComplaints: openComplaints[0]?.count ?? 0,
        amcVisitsDue: dueAmc[0]?.count ?? 0,
        failedOrRescheduledVisits: rescheduledCount[0]?.count ?? 0,
      },
    };
  },

  async generateTaskReport(query: TaskReportQuery, scope: TaskAccessScope): Promise<TaskReportResult> {
    const db = getDb();
    const todayStr = getIstTodayIsoDate();

    const taskScopeCond = buildTaskScopeSql(scope);

    if (query.reportType === 'material_consumption') {
      const matConds: SQL[] = [isNull(tasks.deletedAt)];
      if (taskScopeCond) matConds.push(taskScopeCond);
      const matRows = await db
        .select({
          taskNumber: tasks.taskNumber,
          taskTitle: tasks.title,
          itemSku: items.sku,
          itemName: items.name,
          warehouseName: warehouses.name,
          requestedQty: taskMaterialRequests.requestedQty,
          issuedQty: taskMaterialRequests.issuedQty,
          consumedQty: taskMaterialRequests.consumedQty,
          returnedQty: taskMaterialRequests.returnedQty,
          status: taskMaterialRequests.status,
        })
        .from(taskMaterialRequests)
        .innerJoin(tasks, eq(taskMaterialRequests.taskId, tasks.id))
        .innerJoin(items, eq(taskMaterialRequests.itemId, items.id))
        .innerJoin(warehouses, eq(taskMaterialRequests.warehouseId, warehouses.id))
        .where(and(...matConds))
        .orderBy(desc(taskMaterialRequests.createdAt))
        .limit(200);

      return {
        reportType: query.reportType,
        title: 'Task Spare Parts & Material Consumption Report',
        description: 'Material requests, warehouse issues, consumption, and returns across field tasks.',
        columns: [
          { key: 'taskNumber', header: 'Task #' },
          { key: 'taskTitle', header: 'Task' },
          { key: 'itemSku', header: 'SKU' },
          { key: 'itemName', header: 'Material' },
          { key: 'warehouseName', header: 'Warehouse' },
          { key: 'issuedQty', header: 'Issued' },
          { key: 'consumedQty', header: 'Consumed' },
          { key: 'returnedQty', header: 'Returned' },
          { key: 'status', header: 'Status' },
        ],
        rows: matRows.map((m) => ({
          ...m,
          issuedQty: m.issuedQty ?? '0',
          consumedQty: m.consumedQty ?? '0',
          returnedQty: m.returnedQty ?? '0',
        })),
        summary: [{ label: 'Material Records', value: String(matRows.length) }],
      };
    }

    if (query.reportType === 'customer_confirmations') {
      const confConds: SQL[] = [isNull(tasks.deletedAt)];
      if (taskScopeCond) confConds.push(taskScopeCond);
      const confRows = await db
        .select({
          taskNumber: tasks.taskNumber,
          title: tasks.title,
          customerName: taskCustomerConfirmations.customerName,
          confirmed: taskCustomerConfirmations.confirmed,
          rating: taskCustomerConfirmations.rating,
          feedback: taskCustomerConfirmations.feedback,
          unavailableOrRefusedReason: taskCustomerConfirmations.unavailableOrRefusedReason,
          confirmedAt: taskCustomerConfirmations.confirmedAt,
        })
        .from(taskCustomerConfirmations)
        .innerJoin(tasks, eq(taskCustomerConfirmations.taskId, tasks.id))
        .where(and(...confConds))
        .orderBy(desc(taskCustomerConfirmations.confirmedAt))
        .limit(200);

      return {
        reportType: query.reportType,
        title: 'Customer Work Confirmation Report',
        description: 'Customer sign-off status, ratings, feedback, and unavailable/refused records.',
        columns: [
          { key: 'taskNumber', header: 'Task #' },
          { key: 'title', header: 'Task' },
          { key: 'customerName', header: 'Customer Contact' },
          { key: 'confirmed', header: 'Confirmed' },
          { key: 'rating', header: 'Rating' },
          { key: 'feedback', header: 'Feedback / Reason' },
          { key: 'confirmedAt', header: 'Timestamp' },
        ],
        rows: confRows.map((c) => ({
          taskNumber: c.taskNumber,
          title: c.title,
          customerName: c.customerName,
          confirmed: c.confirmed ? 'YES' : 'NO',
          rating: c.rating ?? '-',
          feedback: c.feedback || c.unavailableOrRefusedReason || '-',
          confirmedAt: c.confirmedAt.toISOString(),
        })),
        summary: [{ label: 'Confirmations', value: String(confRows.length) }],
      };
    }

    if (query.reportType === 'technician_visits') {
      const visitConds: SQL[] = [isNull(tasks.deletedAt)];
      if (taskScopeCond) visitConds.push(taskScopeCond);
      const visits = await db
        .select({
          taskNumber: tasks.taskNumber,
          siteName: tasks.siteName,
          employeeCode: employees.employeeCode,
          employeeName: employees.fullName,
          checkInAt: taskSiteVisits.checkInAt,
          checkOutAt: taskSiteVisits.checkOutAt,
          siteDurationMinutes: taskSiteVisits.siteDurationMinutes,
          elevatorFinalCondition: taskSiteVisits.elevatorFinalCondition,
        })
        .from(taskSiteVisits)
        .innerJoin(tasks, eq(taskSiteVisits.taskId, tasks.id))
        .innerJoin(employees, eq(taskSiteVisits.employeeId, employees.id))
        .where(and(...visitConds))
        .orderBy(desc(taskSiteVisits.checkInAt))
        .limit(200);

      return {
        reportType: query.reportType,
        title: 'Technician Site Visit & Duration Report',
        description: 'Actual field site check-in, check-out, and on-site duration logs.',
        columns: [
          { key: 'taskNumber', header: 'Task #' },
          { key: 'employeeCode', header: 'Emp Code' },
          { key: 'employeeName', header: 'Technician' },
          { key: 'siteName', header: 'Site' },
          { key: 'checkInAt', header: 'Check-In' },
          { key: 'checkOutAt', header: 'Check-Out' },
          { key: 'siteDurationMinutes', header: 'Duration (Min)' },
          { key: 'elevatorFinalCondition', header: 'Final Condition' },
        ],
        rows: visits.map((v) => ({
          taskNumber: v.taskNumber,
          employeeCode: v.employeeCode,
          employeeName: v.employeeName,
          siteName: v.siteName ?? '-',
          checkInAt: v.checkInAt.toISOString(),
          checkOutAt: v.checkOutAt ? v.checkOutAt.toISOString() : 'Active',
          siteDurationMinutes: v.siteDurationMinutes ?? 0,
          elevatorFinalCondition: v.elevatorFinalCondition ?? '-',
        })),
        summary: [{ label: 'Site Visits', value: String(visits.length) }],
      };
    }

    const conds = [isNull(tasks.deletedAt)];
    if (query.fromDate) conds.push(gte(tasks.dueDate, query.fromDate));
    if (query.toDate) conds.push(lte(tasks.dueDate, query.toDate));
    if (query.departmentId) conds.push(eq(tasks.departmentId, query.departmentId));
    if (query.customerId) conds.push(eq(tasks.customerId, query.customerId));
    if (taskScopeCond) {
      conds.push(taskScopeCond);
    }

    if (query.reportType === 'pending') {
      conds.push(sql`${tasks.status} NOT IN ('completed', 'submitted_for_review', 'approved', 'verified', 'cancelled')`);
    } else if (query.reportType === 'overdue') {
      conds.push(
        sql`${tasks.dueDate} < ${todayStr} AND ${tasks.status} NOT IN ('completed', 'submitted_for_review', 'approved', 'verified', 'cancelled')`,
      );
    } else if (query.reportType === 'completed') {
      conds.push(inArray(tasks.status, ['completed', 'submitted_for_review', 'approved', 'verified']));
    } else if (query.reportType === 'field_work') {
      conds.push(inArray(tasks.taskCategory, ['field_service', 'project_installation']));
    } else if (query.reportType === 'amc_visits') {
      conds.push(eq(tasks.source, 'amc_schedule'));
    } else if (query.reportType === 'emergency_breakdowns') {
      conds.push(or(eq(tasks.isEmergency, true), eq(tasks.priority, 'emergency'))!);
    }

    const rows = await db
      .select({
        taskNumber: tasks.taskNumber,
        title: tasks.title,
        taskCategory: tasks.taskCategory,
        taskType: tasks.taskType,
        priority: tasks.priority,
        status: tasks.status,
        departmentName: departments.name,
        customerName: customers.companyName,
        siteName: sql<string>`COALESCE(${sites.siteName}, ${tasks.siteName}, '-')`,
        dueDate: tasks.dueDate,
        createdAt: tasks.createdAt,
        firstCheckedInAt: tasks.firstCheckedInAt,
        completedAt: tasks.completedAt,
      })
      .from(tasks)
      .leftJoin(departments, eq(tasks.departmentId, departments.id))
      .leftJoin(customers, eq(tasks.customerId, customers.id))
      .leftJoin(sites, eq(tasks.siteId, sites.id))
      .where(and(...conds))
      .orderBy(desc(tasks.createdAt))
      .limit(300);

    return {
      reportType: query.reportType,
      title: `Task Operational Report (${query.reportType.replace(/_/g, ' ').toUpperCase()})`,
      description: 'Live PostgreSQL task operational, SLA timing, and execution report.',
      columns: [
        { key: 'taskNumber', header: 'Task #' },
        { key: 'title', header: 'Title' },
        { key: 'taskType', header: 'Type' },
        { key: 'priority', header: 'Priority' },
        { key: 'status', header: 'Status' },
        { key: 'departmentName', header: 'Department' },
        { key: 'customerName', header: 'Customer' },
        { key: 'siteName', header: 'Site' },
        { key: 'dueDate', header: 'Due Date' },
        { key: 'responseMinutes', header: 'Response (Min)' },
        { key: 'resolutionMinutes', header: 'Resolution (Min)' },
      ],
      rows: rows.map((r) => ({
        taskNumber: r.taskNumber,
        title: r.title,
        taskType: r.taskType,
        priority: r.priority,
        status: r.status,
        departmentName: r.departmentName ?? '-',
        customerName: r.customerName ?? '-',
        siteName: r.siteName,
        dueDate: r.dueDate,
        responseMinutes: r.firstCheckedInAt
          ? Math.max(0, Math.round((r.firstCheckedInAt.getTime() - r.createdAt.getTime()) / 60_000))
          : null,
        resolutionMinutes: r.completedAt
          ? Math.max(0, Math.round((r.completedAt.getTime() - r.createdAt.getTime()) / 60_000))
          : null,
      })),
      summary: [{ label: 'Matching Tasks', value: String(rows.length) }],
    };
  },

  async getEmployeePerformanceAnalytics(scope: TaskAccessScope): Promise<TaskPerformanceAnalyticsItem[]> {
    const db = getDb();
    const todayStr = getIstTodayIsoDate();
    const empConds: SQL[] = [isNull(employees.deletedAt)];
    if (!scope.isFullTaskAdmin) {
      const visibleIds = Array.from(
        new Set(
          [scope.ownEmployeeId, ...(scope.isDepartmentManager ? scope.teamEmployeeIds : [])].filter(
            (id): id is string => Boolean(id),
          ),
        ),
      );
      if (visibleIds.length === 0) {
        return [];
      }
      empConds.push(inArray(employees.id, visibleIds));
    }

    const [empRows, assignRows, visitRows, confRows, checklistRows] = await Promise.all([
      db
        .select({
          id: employees.id,
          employeeCode: employees.employeeCode,
          fullName: employees.fullName,
          deptName: departments.name,
        })
        .from(employees)
        .innerJoin(departments, eq(employees.departmentId, departments.id))
        .where(and(...empConds)),
      db
        .select({
          employeeId: taskAssignments.employeeId,
          acceptanceStatus: taskAssignments.acceptanceStatus,
          taskId: tasks.id,
          taskType: tasks.taskType,
          taskCategory: tasks.taskCategory,
          status: tasks.status,
          dueDate: tasks.dueDate,
          createdAt: tasks.createdAt,
          completedAt: tasks.completedAt,
        })
        .from(taskAssignments)
        .innerJoin(tasks, eq(taskAssignments.taskId, tasks.id))
        .where(isNull(tasks.deletedAt)),
      db
        .select({
          employeeId: taskSiteVisits.employeeId,
          taskId: taskSiteVisits.taskId,
          checkOutAt: taskSiteVisits.checkOutAt,
          nextVisitRequired: taskSiteVisits.nextVisitRequired,
        })
        .from(taskSiteVisits),
      db
        .select({
          taskId: taskCustomerConfirmations.taskId,
          rating: taskCustomerConfirmations.rating,
        })
        .from(taskCustomerConfirmations),
      db
        .select({
          taskId: taskChecklists.taskId,
          status: taskChecklistItems.status,
        })
        .from(taskChecklistItems)
        .innerJoin(taskChecklists, eq(taskChecklistItems.checklistId, taskChecklists.id)),
    ]);

    const ratingByTask = new Map<string, number>();
    for (const c of confRows) {
      if (c.rating != null) ratingByTask.set(c.taskId, c.rating);
    }

    const checklistByTask = new Map<string, { total: number; done: number }>();
    for (const ci of checklistRows) {
      const cur = checklistByTask.get(ci.taskId) ?? { total: 0, done: 0 };
      cur.total += 1;
      if (ci.status === 'completed' || ci.status === 'not_applicable') cur.done += 1;
      checklistByTask.set(ci.taskId, cur);
    }

    return empRows.map((emp) => {
      const empAssigns = assignRows.filter((a) => a.employeeId === emp.id);
      const completed = empAssigns.filter((a) =>
        ['completed', 'submitted_for_review', 'approved', 'verified'].includes(a.status),
      );
      const externalBlockers = empAssigns.filter((a) =>
        ['pending_material', 'pending_customer', 'on_hold'].includes(a.status),
      );
      const pending = empAssigns.filter(
        (a) => !['completed', 'submitted_for_review', 'approved', 'verified', 'cancelled'].includes(a.status),
      );
      const overdue = pending.filter(
        (a) => a.dueDate < todayStr && !['pending_material', 'pending_customer'].includes(a.status),
      );

      const durations = completed
        .filter((a) => a.completedAt)
        .map((a) => Math.max(1, Math.round((a.completedAt!.getTime() - a.createdAt.getTime()) / 60_000)));
      const avgCompletionMinutes =
        durations.length > 0
          ? Math.round(durations.reduce((s, x) => s + x, 0) / durations.length)
          : null;

      const empVisits = visitRows.filter((v) => v.employeeId === emp.id);
      const ratings = empAssigns.map((a) => ratingByTask.get(a.taskId)).filter((r): r is number => r != null);
      const clTotals = empAssigns.reduce(
        (acc, a) => {
          const st = checklistByTask.get(a.taskId);
          if (st) {
            acc.total += st.total;
            acc.done += st.done;
          }
          return acc;
        },
        { total: 0, done: 0 },
      );

      return {
        employeeId: emp.id,
        employeeCode: emp.employeeCode,
        employeeName: emp.fullName,
        departmentName: emp.deptName,
        totalAssigned: empAssigns.length,
        completed: completed.length,
        pending: pending.length,
        overdue: overdue.length,
        avgCompletionMinutes,
        fieldVisitsCompleted: empVisits.filter((v) => v.checkOutAt != null).length,
        amcVisitsCompleted: completed.filter((a) => a.taskType === 'amc_service').length,
        breakdownsResolved: completed.filter((a) =>
          ['breakdown_repair', 'emergency_breakdown', 'elevator_repair'].includes(a.taskType),
        ).length,
        revisitCount: empVisits.filter((v) => v.nextVisitRequired).length +
          empAssigns.filter((a) => a.taskType === 'revisit').length,
        avgCustomerRating:
          ratings.length > 0
            ? Math.round((ratings.reduce((s, r) => s + r, 0) / ratings.length) * 10) / 10
            : null,
        rejectionCount: empAssigns.filter((a) => a.acceptanceStatus === 'rejected').length,
        checklistCompletionPercent:
          clTotals.total > 0 ? Math.round((clTotals.done / clTotals.total) * 100) : null,
        externalBlockerDelays: externalBlockers.length,
      };
    });
  },
};
