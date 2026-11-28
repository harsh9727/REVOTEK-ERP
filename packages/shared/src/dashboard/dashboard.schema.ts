import { z } from 'zod';

export const DASHBOARD_DATE_PRESETS = ['today', 'week', 'month', 'year', 'custom'] as const;
export type DashboardDatePreset = (typeof DASHBOARD_DATE_PRESETS)[number];

export const dashboardFilterQuerySchema = z.object({
  preset: z.enum(DASHBOARD_DATE_PRESETS).default('month'),
  fromDate: z.string().trim().optional(),
  toDate: z.string().trim().optional(),
});

export type DashboardFilterQuery = z.infer<typeof dashboardFilterQuerySchema>;

export interface DashboardKpiCardData {
  key:
    | 'totalEmployees'
    | 'presentToday'
    | 'absentToday'
    | 'activeTasks'
    | 'pendingTasks'
    | 'overdueTasks'
    | 'totalLeads'
    | 'newInquiries'
    | 'totalCustomers'
    | 'activeAmcContracts'
    | 'expiringAmcContracts'
    | 'monthlyRevenue'
    | 'monthlyExpenses'
    | 'outstandingPayments'
    | 'lowStockItems';
  label: string;
  value: number | null;
  format: 'number' | 'currency';
  moduleStatus: 'live' | 'module_pending' | 'restricted';
  sourcePhase: string;
}

export interface ChartSeriesPoint {
  label: string;
  value: number;
  secondaryValue?: number;
}

export interface DashboardChartDataset {
  key:
    | 'monthlyRevenue'
    | 'monthlyExpenses'
    | 'leadConversion'
    | 'departmentEmployees'
    | 'taskCompletion'
    | 'amcOverview'
    | 'inventoryOverview';
  title: string;
  moduleStatus: 'live' | 'module_pending' | 'restricted';
  sourcePhase: string;
  data: ChartSeriesPoint[];
}

export interface DashboardOverviewData {
  range: {
    preset: DashboardDatePreset;
    fromDate: string;
    toDate: string;
  };
  platformSummary: {
    activeUsers: number;
    configuredRoles: number;
    databaseConnected: boolean;
  };
  kpis: DashboardKpiCardData[];
  charts: DashboardChartDataset[];
}
