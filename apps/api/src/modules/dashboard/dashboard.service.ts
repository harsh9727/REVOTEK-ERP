import type {
  DashboardChartDataset,
  DashboardFilterQuery,
  DashboardKpiCardData,
  DashboardOverviewData,
  MobileHomeDashboardResponse,
} from '@revotek/shared';
import { BadRequestError } from '../../shared/errors/app-error.js';
import type { AuthContext } from '../auth/auth.context.js';
import { essRepository } from '../ess/ess.repository.js';
import { notificationsRepository } from '../notifications/notifications.repository.js';
import { dashboardRepository } from './dashboard.repository.js';

export function resolveDashboardDateRange(query: DashboardFilterQuery): {
  fromDate: string;
  toDate: string;
} {
  const now = new Date();
  const toIsoDate = (d: Date) => d.toISOString().slice(0, 10);

  if (query.preset === 'custom') {
    if (!query.fromDate || !query.toDate) {
      throw new BadRequestError('fromDate and toDate are required for custom date range');
    }
    if (query.fromDate > query.toDate) {
      throw new BadRequestError('fromDate cannot be later than toDate');
    }
    return { fromDate: query.fromDate, toDate: query.toDate };
  }

  const end = new Date(now);
  const start = new Date(now);

  if (query.preset === 'today') {
    return { fromDate: toIsoDate(start), toDate: toIsoDate(end) };
  }

  if (query.preset === 'week') {
    const day = start.getDay();
    const diffToMonday = day === 0 ? 6 : day - 1;
    start.setDate(start.getDate() - diffToMonday);
    return { fromDate: toIsoDate(start), toDate: toIsoDate(end) };
  }

  if (query.preset === 'month') {
    start.setDate(1);
    return { fromDate: toIsoDate(start), toDate: toIsoDate(end) };
  }

  // year
  start.setMonth(0, 1);
  return { fromDate: toIsoDate(start), toDate: toIsoDate(end) };
}

function canViewAny(auth: AuthContext, codes: string[]): boolean {
  if (auth.roles.some((r) => r.code === 'ceo_super_admin')) return true;
  return codes.some((code) => auth.permissions.includes(code));
}

export const dashboardService = {
  async getOverview(
    query: DashboardFilterQuery,
    auth: AuthContext,
  ): Promise<DashboardOverviewData> {
    const range = resolveDashboardDateRange(query);
    const [
      platformSummary,
      hrMetrics,
      attendanceMetrics,
      taskMetrics,
      crmMetrics,
      customerMetrics,
      revenueMetrics,
      amcMetrics,
      inventoryMetrics,
      financeMetrics,
    ] = await Promise.all([
      dashboardRepository.getPlatformSummary(),
      dashboardRepository.getHrMetrics(),
      dashboardRepository.getTodayAttendanceMetrics(),
      dashboardRepository.getTaskMetrics(),
      dashboardRepository.getCrmMetrics(),
      dashboardRepository.getCustomerMetrics(),
      dashboardRepository.getRevenueMetrics(range.fromDate, range.toDate),
      dashboardRepository.getAmcMetrics(),
      dashboardRepository.getInventoryMetrics(),
      dashboardRepository.getFinanceMetrics(range.fromDate, range.toDate),
    ]);

    const canHr = canViewAny(auth, ['hr.read', 'employees.read']);
    const canAttendance = canViewAny(auth, ['attendance.read', 'hr.read']);
    const canTasks = canViewAny(auth, ['tasks.read']);
    const canCrm = canViewAny(auth, ['crm.read', 'leads.read']);
    const canCustomers = canViewAny(auth, ['customers.read']);
    const canAmc = canViewAny(auth, ['amc.read']);
    const canFinance = canViewAny(auth, ['finance.read', 'invoices.read', 'expenses.read', 'payments.read']);
    const canInventory = canViewAny(auth, ['inventory.read']);

    const kpis: DashboardKpiCardData[] = [
      {
        key: 'totalEmployees',
        label: 'Total Employees',
        value: canHr ? hrMetrics.totalEmployees : null,
        format: 'number',
        moduleStatus: !canHr ? 'restricted' : hrMetrics.available ? 'live' : 'module_pending',
        sourcePhase: 'Phase 5',
      },
      {
        key: 'presentToday',
        label: 'Present Today',
        value: canAttendance ? attendanceMetrics.presentToday : null,
        format: 'number',
        moduleStatus: !canAttendance
          ? 'restricted'
          : attendanceMetrics.available
            ? 'live'
            : 'module_pending',
        sourcePhase: 'Phase 6',
      },
      {
        key: 'absentToday',
        label: 'Absent Today',
        value: canAttendance ? attendanceMetrics.absentToday : null,
        format: 'number',
        moduleStatus: !canAttendance
          ? 'restricted'
          : attendanceMetrics.available
            ? 'live'
            : 'module_pending',
        sourcePhase: 'Phase 6',
      },
      {
        key: 'activeTasks',
        label: 'Active Tasks',
        value: canTasks ? taskMetrics.activeTasks : null,
        format: 'number',
        moduleStatus: !canTasks ? 'restricted' : taskMetrics.available ? 'live' : 'module_pending',
        sourcePhase: 'Phase 7',
      },
      {
        key: 'pendingTasks',
        label: 'Pending Tasks',
        value: canTasks ? taskMetrics.pendingTasks : null,
        format: 'number',
        moduleStatus: !canTasks ? 'restricted' : taskMetrics.available ? 'live' : 'module_pending',
        sourcePhase: 'Phase 7',
      },
      {
        key: 'overdueTasks',
        label: 'Overdue Tasks',
        value: canTasks ? taskMetrics.overdueTasks : null,
        format: 'number',
        moduleStatus: !canTasks ? 'restricted' : taskMetrics.available ? 'live' : 'module_pending',
        sourcePhase: 'Phase 7',
      },
      {
        key: 'totalLeads',
        label: 'Total Leads',
        value: canCrm ? crmMetrics.totalLeads : null,
        format: 'number',
        moduleStatus: !canCrm ? 'restricted' : crmMetrics.available ? 'live' : 'module_pending',
        sourcePhase: 'Phase 8',
      },
      {
        key: 'newInquiries',
        label: 'New Inquiries',
        value: canCrm ? crmMetrics.newInquiries : null,
        format: 'number',
        moduleStatus: !canCrm ? 'restricted' : crmMetrics.available ? 'live' : 'module_pending',
        sourcePhase: 'Phase 8',
      },
      {
        key: 'totalCustomers',
        label: 'Total Customers',
        value: canCustomers ? customerMetrics.totalCustomers : null,
        format: 'number',
        moduleStatus: !canCustomers
          ? 'restricted'
          : customerMetrics.available
            ? 'live'
            : 'module_pending',
        sourcePhase: 'Phase 9',
      },
      {
        key: 'activeAmcContracts',
        label: 'Active AMC Contracts',
        value: canAmc ? amcMetrics.activeAmcContracts : null,
        format: 'number',
        moduleStatus: !canAmc ? 'restricted' : amcMetrics.available ? 'live' : 'module_pending',
        sourcePhase: 'Phase 11',
      },
      {
        key: 'expiringAmcContracts',
        label: 'Expiring AMC Contracts',
        value: canAmc ? amcMetrics.expiringAmcContracts : null,
        format: 'number',
        moduleStatus: !canAmc ? 'restricted' : amcMetrics.available ? 'live' : 'module_pending',
        sourcePhase: 'Phase 11',
      },
      {
        key: 'monthlyRevenue',
        label: 'Monthly Revenue',
        value: canFinance ? revenueMetrics.monthlyRevenue : null,
        format: 'currency',
        moduleStatus: !canFinance
          ? 'restricted'
          : revenueMetrics.available
            ? 'live'
            : 'module_pending',
        sourcePhase: 'Phase 10/15',
      },
      {
        key: 'monthlyExpenses',
        label: 'Monthly Expenses',
        value: canFinance ? financeMetrics.monthlyExpenses : null,
        format: 'currency',
        moduleStatus: !canFinance
          ? 'restricted'
          : financeMetrics.available
            ? 'live'
            : 'module_pending',
        sourcePhase: 'Phase 15',
      },
      {
        key: 'outstandingPayments',
        label: 'Outstanding Payments',
        value: canFinance ? financeMetrics.outstandingPayments : null,
        format: 'currency',
        moduleStatus: !canFinance
          ? 'restricted'
          : financeMetrics.available
            ? 'live'
            : 'module_pending',
        sourcePhase: 'Phase 15',
      },
      {
        key: 'lowStockItems',
        label: 'Low Stock Items',
        value: canInventory ? inventoryMetrics.lowStockItems : null,
        format: 'number',
        moduleStatus: !canInventory
          ? 'restricted'
          : inventoryMetrics.available
            ? 'live'
            : 'module_pending',
        sourcePhase: 'Phase 12',
      },
    ];

    const charts: DashboardChartDataset[] = [
      {
        key: 'monthlyRevenue',
        title: 'Monthly Revenue Overview',
        moduleStatus: !canFinance
          ? 'restricted'
          : revenueMetrics.available
            ? 'live'
            : 'module_pending',
        sourcePhase: 'Phase 10/15',
        data: canFinance ? revenueMetrics.series : [],
      },
      {
        key: 'monthlyExpenses',
        title: 'Monthly Expenses Overview',
        moduleStatus: !canFinance
          ? 'restricted'
          : financeMetrics.available
            ? 'live'
            : 'module_pending',
        sourcePhase: 'Phase 15',
        data: canFinance ? financeMetrics.expenseSeries : [],
      },
      {
        key: 'leadConversion',
        title: 'Lead Conversion Analysis',
        moduleStatus: !canCrm ? 'restricted' : crmMetrics.available ? 'live' : 'module_pending',
        sourcePhase: 'Phase 8',
        data: canCrm ? crmMetrics.stageBreakdown : [],
      },
      {
        key: 'departmentEmployees',
        title: 'Department-wise Employee Distribution',
        moduleStatus: !canHr ? 'restricted' : hrMetrics.available ? 'live' : 'module_pending',
        sourcePhase: 'Phase 5',
        data: canHr ? hrMetrics.departmentDistribution : [],
      },
      {
        key: 'taskCompletion',
        title: 'Task Completion Statistics',
        moduleStatus: !canTasks ? 'restricted' : taskMetrics.available ? 'live' : 'module_pending',
        sourcePhase: 'Phase 7',
        data: canTasks ? taskMetrics.completionBreakdown : [],
      },
      {
        key: 'amcOverview',
        title: 'AMC Contract Overview',
        moduleStatus: !canAmc ? 'restricted' : amcMetrics.available ? 'live' : 'module_pending',
        sourcePhase: 'Phase 11',
        data: canAmc ? amcMetrics.statusBreakdown : [],
      },
      {
        key: 'inventoryOverview',
        title: 'Inventory Overview',
        moduleStatus: !canInventory
          ? 'restricted'
          : inventoryMetrics.available
            ? 'live'
            : 'module_pending',
        sourcePhase: 'Phase 12',
        data: canInventory ? inventoryMetrics.categoryBreakdown : [],
      },
    ];

    return {
      range: {
        preset: query.preset,
        fromDate: range.fromDate,
        toDate: range.toDate,
      },
      platformSummary,
      kpis,
      charts,
    };
  },

  async getMyHomeDashboard(auth: AuthContext): Promise<MobileHomeDashboardResponse> {
    const roleCodes = auth.roles.map((r) => r.code);
    const [summary, unread] = await Promise.all([
      dashboardRepository.getMobileHomeSummary(auth.user.id),
      notificationsRepository
        .getUnreadCount(auth.user.id, auth.permissions, roleCodes)
        .catch(() => ({ unreadCount: 0, criticalUnreadCount: 0 })),
    ]);

    const { _departmentId, ...restSummary } = summary;

    const annResult = await essRepository
      .listAnnouncements({
        query: {
          page: 1,
          pageSize: 3,
          sortOrder: 'desc',
          scope: 'feed',
          category: 'all',
          status: 'all',
          unreadOnly: false,
        },
        userId: auth.user.id,
        userDepartmentId: _departmentId,
        roleCodes,
        isManageMode: false,
      })
      .catch(() => ({ items: [], totalItems: 0, unreadCount: 0 }));

    return {
      generatedAt: new Date().toISOString(),
      ...restSummary,
      notifications: {
        unreadCount: unread.unreadCount ?? 0,
      },
      announcementsSummary: {
        unreadCount: annResult.unreadCount,
        recent: annResult.items.map((a) => ({
          id: a.id,
          title: a.title,
          category: a.category,
          priority: a.priority,
          isPinned: a.isPinned,
          publishedAt: a.publishedAt,
          isRead: a.isRead,
        })),
      },
    };
  },
};
