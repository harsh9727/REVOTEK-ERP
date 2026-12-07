import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { DashboardKpiCardData, DashboardOverviewData } from '@revotek/shared';
import {
  AlertTriangle,
  Building2,
  ClipboardList,
  Clock,
  Database,
  FileWarning,
  IndianRupee,
  PackageOpen,
  ShieldCheck,
  Target,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Users,
  UserX,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { ErrorState, PageHeader } from '@/components/shared/StateViews';
import { ApiClientError, apiGet } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { DashboardChartCard } from './DashboardCharts';
import { DashboardFilterBar, type DashboardFilterState } from './DashboardFilterBar';
import {
  FinancialKpiCard,
  KpiCard,
  KpiDashboardSkeleton,
  KpiSection,
  SystemStatusCard,
  WarningKpiCard,
  type KpiProgressMeta,
  type KpiTone,
} from './kpi/KpiCard';

interface KpiVisualSpec {
  icon: LucideIcon;
  tone: KpiTone;
  route?: string;
  permissions?: string[];
  navigateLabel?: string;
  variant?: 'default' | 'financial' | 'warning';
  defaultSubtitle?: string;
}

const KPI_VISUAL_MAP: Record<DashboardKpiCardData['key'], KpiVisualSpec> = {
  totalEmployees: {
    icon: Users,
    tone: 'navy',
    route: '/hr/employees',
    permissions: ['employees.read'],
    navigateLabel: 'Open Employees directory',
    defaultSubtitle: 'Total workforce strength',
  },
  presentToday: {
    icon: UserCheck,
    tone: 'emerald',
    route: '/hr/attendance',
    permissions: ['attendance.read'],
    navigateLabel: 'Open Attendance log',
    defaultSubtitle: 'Checked in today',
  },
  absentToday: {
    icon: UserX,
    tone: 'amber',
    route: '/hr/attendance',
    permissions: ['attendance.read'],
    navigateLabel: 'Open Attendance log',
    variant: 'warning',
    defaultSubtitle: 'Marked absent today',
  },
  activeTasks: {
    icon: ClipboardList,
    tone: 'blue',
    route: '/tasks',
    permissions: ['tasks.read'],
    navigateLabel: 'Open Task Management',
    defaultSubtitle: 'Open & in-progress tasks',
  },
  pendingTasks: {
    icon: Clock,
    tone: 'amber',
    route: '/tasks',
    permissions: ['tasks.read'],
    navigateLabel: 'View pending tasks',
    defaultSubtitle: 'Awaiting completion',
  },
  overdueTasks: {
    icon: AlertTriangle,
    tone: 'rose',
    route: '/tasks',
    permissions: ['tasks.read'],
    navigateLabel: 'Review overdue tasks',
    variant: 'warning',
    defaultSubtitle: 'Past due date',
  },
  totalLeads: {
    icon: Target,
    tone: 'navy',
    route: '/crm/leads',
    permissions: ['leads.read'],
    navigateLabel: 'Open CRM Leads',
    defaultSubtitle: 'Sales pipeline leads',
  },
  newInquiries: {
    icon: Target,
    tone: 'blue',
    route: '/crm/enquiries',
    permissions: ['leads.read'],
    navigateLabel: 'Open CRM Enquiries',
    defaultSubtitle: 'Inbound enquiries in range',
  },
  totalCustomers: {
    icon: Building2,
    tone: 'emerald',
    route: '/customers',
    permissions: ['customers.read'],
    navigateLabel: 'Open Customers directory',
    defaultSubtitle: 'Active enterprise accounts',
  },
  activeAmcContracts: {
    icon: Wrench,
    tone: 'blue',
    route: '/amc/active',
    permissions: ['amc.read'],
    navigateLabel: 'View Active AMC Contracts',
    defaultSubtitle: 'Under maintenance coverage',
  },
  expiringAmcContracts: {
    icon: FileWarning,
    tone: 'amber',
    route: '/amc/expiring',
    permissions: ['amc.read'],
    navigateLabel: 'Review Expiring Contracts',
    variant: 'warning',
    defaultSubtitle: 'Renewals due soon',
  },
  lowStockItems: {
    icon: PackageOpen,
    tone: 'amber',
    route: '/inventory/low-stock',
    permissions: ['inventory.read'],
    navigateLabel: 'Open Low Stock Alerts',
    variant: 'warning',
    defaultSubtitle: 'Below minimum reorder level',
  },
  monthlyRevenue: {
    icon: TrendingUp,
    tone: 'emerald',
    route: '/finance/sales-invoices',
    permissions: ['invoices.read', 'finance.read'],
    navigateLabel: 'Open Sales Invoices',
    variant: 'financial',
  },
  monthlyExpenses: {
    icon: TrendingDown,
    tone: 'rose',
    route: '/finance/expenses',
    permissions: ['expenses.read', 'finance.read'],
    navigateLabel: 'Open Expenses Ledger',
    variant: 'financial',
  },
  outstandingPayments: {
    icon: IndianRupee,
    tone: 'navy',
    route: '/finance/receivables',
    permissions: ['payments.read', 'finance.read'],
    navigateLabel: 'Open Receivables Tracker',
    variant: 'financial',
  },
};

const HR_KEYS: DashboardKpiCardData['key'][] = ['totalEmployees', 'presentToday', 'absentToday'];
const TASK_KEYS: DashboardKpiCardData['key'][] = ['activeTasks', 'pendingTasks', 'overdueTasks'];
const CRM_KEYS: DashboardKpiCardData['key'][] = ['totalLeads', 'newInquiries', 'totalCustomers'];
const AMC_KEYS: DashboardKpiCardData['key'][] = ['activeAmcContracts', 'expiringAmcContracts'];
const INVENTORY_KEYS: DashboardKpiCardData['key'][] = ['lowStockItems'];
const FINANCE_KEYS: DashboardKpiCardData['key'][] = [
  'monthlyRevenue',
  'monthlyExpenses',
  'outstandingPayments',
];

const GROUPED_KEY_SET = new Set<DashboardKpiCardData['key']>([
  ...HR_KEYS,
  ...TASK_KEYS,
  ...CRM_KEYS,
  ...AMC_KEYS,
  ...INVENTORY_KEYS,
  ...FINANCE_KEYS,
]);

const OVERVIEW_CHART_KEYS = new Set([
  'monthlyRevenue',
  'monthlyExpenses',
  'taskCompletion',
  'amcOverview',
]);

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const NUMBER_FORMATTER = new Intl.NumberFormat('en-IN');

function formatKpiValue(kpi: DashboardKpiCardData): string {
  if (kpi.moduleStatus === 'restricted' || kpi.value === null) {
    return 'Restricted';
  }
  return kpi.format === 'currency'
    ? INR_FORMATTER.format(kpi.value)
    : NUMBER_FORMATTER.format(kpi.value);
}

function formatRangePeriod(range: DashboardOverviewData['range']): string {
  if (range.fromDate === range.toDate) {
    return `Date: ${range.fromDate}`;
  }
  return `${range.fromDate} – ${range.toDate}`;
}

export function DashboardOverviewPage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const canViewPlatformHealth = hasPermission('users.read') || hasPermission('settings.read');
  const todayStr = new Date().toISOString().slice(0, 10);
  const [filter, setFilter] = React.useState<DashboardFilterState>({
    preset: 'month',
    fromDate: todayStr,
    toDate: todayStr,
  });

  const canFetch = filter.preset !== 'custom' || Boolean(filter.fromDate && filter.toDate);
  const overviewQuery = useQuery({
    queryKey: ['dashboard', 'overview', filter],
    enabled: canFetch,
    queryFn: () =>
      apiGet<DashboardOverviewData>('/dashboard/overview', {
        preset: filter.preset,
        fromDate: filter.preset === 'custom' ? filter.fromDate : undefined,
        toDate: filter.preset === 'custom' ? filter.toDate : undefined,
      }),
  });

  if (overviewQuery.isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="CEO Dashboard Overview"
          description="Real-time executive view backed by PostgreSQL and role-based access control."
        />
        <DashboardFilterBar
          filter={filter}
          isFetching={overviewQuery.isFetching}
          onChange={setFilter}
          onRefresh={() => void overviewQuery.refetch()}
        />
        <KpiDashboardSkeleton />
      </div>
    );
  }

  if (overviewQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="CEO Dashboard Overview"
          description="Executive business metrics and operational readiness for Revotek Elevators."
        />
        <DashboardFilterBar
          filter={filter}
          isFetching={overviewQuery.isFetching}
          onChange={setFilter}
          onRefresh={() => void overviewQuery.refetch()}
        />
        <ErrorState
          message={overviewQuery.error.message}
          requestId={
            overviewQuery.error instanceof ApiClientError
              ? overviewQuery.error.requestId
              : undefined
          }
          onRetry={() => void overviewQuery.refetch()}
        />
      </div>
    );
  }

  const data = overviewQuery.data?.data;
  if (!data) return null;

  const kpiByKey = new Map(data.kpis.map((item) => [item.key, item]));
  const rangeLabel = formatRangePeriod(data.range);

  const pickKpis = (keys: DashboardKpiCardData['key'][]): DashboardKpiCardData[] =>
    keys
      .map((key) => kpiByKey.get(key))
      .filter((item): item is DashboardKpiCardData => Boolean(item));

  const hrKpis = pickKpis(HR_KEYS);
  const taskKpis = pickKpis(TASK_KEYS);
  const crmKpis = pickKpis(CRM_KEYS);
  const amcKpis = pickKpis(AMC_KEYS);
  const inventoryKpis = pickKpis(INVENTORY_KEYS);
  const financeKpis = pickKpis(FINANCE_KEYS);
  const additionalKpis = data.kpis.filter((item) => !GROUPED_KEY_SET.has(item.key));

  const overviewCharts = data.charts.filter((c) => OVERVIEW_CHART_KEYS.has(c.key));

  const buildKpiDerivedMeta = (
    kpi: DashboardKpiCardData,
  ): { contextLabel?: string; progress?: KpiProgressMeta; hasAttention?: boolean } => {
    const val = kpi.value;
    if (kpi.moduleStatus === 'restricted' || val === null) {
      return {};
    }

    if (kpi.key === 'presentToday') {
      const totalEmp = kpiByKey.get('totalEmployees');
      if (totalEmp && totalEmp.moduleStatus !== 'restricted' && totalEmp.value && totalEmp.value > 0) {
        return {
          contextLabel: `${NUMBER_FORMATTER.format(val)} of ${NUMBER_FORMATTER.format(totalEmp.value)} present`,
          progress: {
            value: (val / totalEmp.value) * 100,
            label: 'Attendance rate',
          },
        };
      }
    }

    if (kpi.key === 'absentToday') {
      const totalEmp = kpiByKey.get('totalEmployees');
      if (totalEmp && totalEmp.moduleStatus !== 'restricted' && totalEmp.value && totalEmp.value > 0) {
        return {
          hasAttention: val > 0,
          contextLabel:
            val === 0
              ? 'Full workforce present'
              : `${NUMBER_FORMATTER.format(val)} of ${NUMBER_FORMATTER.format(totalEmp.value)} absent`,
        };
      }
      return {
        hasAttention: val > 0,
        contextLabel: val === 0 ? 'Full workforce present' : 'Marked absent today',
      };
    }

    if (kpi.key === 'pendingTasks') {
      const activeTasks = kpiByKey.get('activeTasks');
      if (
        activeTasks &&
        activeTasks.moduleStatus !== 'restricted' &&
        activeTasks.value &&
        activeTasks.value > 0
      ) {
        return {
          contextLabel: `${NUMBER_FORMATTER.format(val)} of ${NUMBER_FORMATTER.format(activeTasks.value)} active`,
          progress: {
            value: (val / activeTasks.value) * 100,
            label: 'Pending workload ratio',
          },
        };
      }
    }

    if (kpi.key === 'overdueTasks') {
      return {
        hasAttention: val > 0,
        contextLabel: val === 0 ? 'No overdue tasks' : 'Action required immediately',
      };
    }

    if (kpi.key === 'expiringAmcContracts') {
      return {
        hasAttention: val > 0,
        contextLabel: val === 0 ? 'All contracts healthy' : 'Contracts nearing renewal',
      };
    }

    if (kpi.key === 'lowStockItems') {
      return {
        hasAttention: val > 0,
        contextLabel: val === 0 ? 'Stock levels healthy' : 'Reorder alerts active',
      };
    }

    if (
      kpi.key === 'monthlyRevenue' ||
      kpi.key === 'monthlyExpenses' ||
      kpi.key === 'outstandingPayments'
    ) {
      return {
        contextLabel: kpi.key === 'outstandingPayments' ? 'Open customer receivables' : rangeLabel,
      };
    }

    if (kpi.key === 'newInquiries') {
      return { contextLabel: rangeLabel };
    }

    return {};
  };

  const renderKpiItem = (kpi: DashboardKpiCardData) => {
    const spec = KPI_VISUAL_MAP[kpi.key];
    const derived = buildKpiDerivedMeta(kpi);
    const canNavigate =
      Boolean(spec.route) &&
      (!spec.permissions?.length || spec.permissions.some((perm) => hasPermission(perm)));

    const commonProps = {
      title: kpi.label,
      value: formatKpiValue(kpi),
      icon: spec.icon,
      tone: spec.tone,
      status: kpi.moduleStatus,
      subtitle: spec.defaultSubtitle,
      contextLabel: derived.contextLabel,
      progress: derived.progress,
      onNavigate: canNavigate && spec.route ? () => navigate(spec.route!) : undefined,
      navigateLabel: spec.navigateLabel,
    };

    if (spec.variant === 'financial') {
      return <FinancialKpiCard key={kpi.key} {...commonProps} />;
    }

    if (spec.variant === 'warning') {
      return <WarningKpiCard key={kpi.key} {...commonProps} hasAttention={derived.hasAttention} />;
    }

    return <KpiCard key={kpi.key} {...commonProps} />;
  };

  return (
    <div className="space-y-7">
      <PageHeader
        title="CEO Dashboard Overview"
        description="Real-time executive view backed by PostgreSQL and role-based access control."
      />

      <DashboardFilterBar
        filter={filter}
        resolvedRange={data.range}
        isFetching={overviewQuery.isFetching}
        onChange={setFilter}
        onRefresh={() => void overviewQuery.refetch()}
      />

      {canViewPlatformHealth ? (
        <KpiSection
          title="System Overview"
          badge="Platform"
          description="Live platform identity & database health"
        >
          <div className="grid gap-4 md:grid-cols-3">
            <SystemStatusCard
              title="Active System Users"
              value={NUMBER_FORMATTER.format(data.platformSummary.activeUsers)}
              subtitle="Authorized ERP user accounts"
              icon={Users}
              tone="navy"
              statusLabel="Live"
              statusVariant="success"
              onNavigate={hasPermission('users.read') ? () => navigate('/admin/users') : undefined}
              navigateLabel="Open System Users"
            />
            <SystemStatusCard
              title="Active RBAC Roles"
              value={NUMBER_FORMATTER.format(data.platformSummary.configuredRoles)}
              subtitle="Configured permission profiles"
              icon={ShieldCheck}
              tone="blue"
              statusLabel="Live"
              statusVariant="success"
              onNavigate={hasPermission('roles.read') ? () => navigate('/admin/roles') : undefined}
              navigateLabel="Open Role Access"
            />
            <SystemStatusCard
              title="PostgreSQL Connection"
              value={data.platformSummary.databaseConnected ? 'Connected' : 'Disconnected'}
              subtitle="Primary relational data store"
              icon={Database}
              tone={data.platformSummary.databaseConnected ? 'emerald' : 'rose'}
              statusLabel={data.platformSummary.databaseConnected ? 'Online' : 'Offline'}
              statusVariant={data.platformSummary.databaseConnected ? 'success' : 'destructive'}
            />
          </div>
        </KpiSection>
      ) : null}

      {hrKpis.length > 0 ? (
        <KpiSection
          title="HR & Attendance"
          badge={`${hrKpis.length} KPIs`}
          description="Workforce headcount and daily attendance"
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {hrKpis.map(renderKpiItem)}
          </div>
        </KpiSection>
      ) : null}

      {taskKpis.length > 0 ? (
        <KpiSection
          title="Task Management"
          badge={`${taskKpis.length} KPIs`}
          description="Execution velocity and overdue monitoring"
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {taskKpis.map(renderKpiItem)}
          </div>
        </KpiSection>
      ) : null}

      {crmKpis.length > 0 ? (
        <KpiSection
          title="CRM & Customers"
          badge={`${crmKpis.length} KPIs`}
          description="Sales pipeline, inbound inquiries, and accounts"
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {crmKpis.map(renderKpiItem)}
          </div>
        </KpiSection>
      ) : null}

      {amcKpis.length > 0 || inventoryKpis.length > 0 ? (
        <div className="grid gap-6 lg:grid-cols-3">
          {amcKpis.length > 0 ? (
            <KpiSection
              title="AMC Management"
              badge={`${amcKpis.length} KPIs`}
              description="Active service contracts & renewals"
              className={inventoryKpis.length > 0 ? 'lg:col-span-2' : 'lg:col-span-3'}
            >
              <div className="grid gap-4 sm:grid-cols-2">{amcKpis.map(renderKpiItem)}</div>
            </KpiSection>
          ) : null}

          {inventoryKpis.length > 0 ? (
            <KpiSection
              title="Inventory"
              badge="Stock Alert"
              description="Reorder threshold monitoring"
              className={amcKpis.length > 0 ? 'lg:col-span-1' : 'lg:col-span-3'}
            >
              <div className="grid gap-4">{inventoryKpis.map(renderKpiItem)}</div>
            </KpiSection>
          ) : null}
        </div>
      ) : null}

      {financeKpis.length > 0 ? (
        <KpiSection
          title="Finance"
          badge={`${financeKpis.length} KPIs`}
          description="Revenue, expenses, and customer receivables"
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {financeKpis.map(renderKpiItem)}
          </div>
        </KpiSection>
      ) : null}

      {additionalKpis.length > 0 ? (
        <KpiSection title="Additional Metrics" badge={`${additionalKpis.length} KPIs`}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {additionalKpis.map(renderKpiItem)}
          </div>
        </KpiSection>
      ) : null}

      {/* Executive Charts */}
      <section className="grid gap-4 lg:grid-cols-2">
        {overviewCharts.map((dataset) => (
          <DashboardChartCard key={dataset.key} dataset={dataset} />
        ))}
      </section>
    </div>
  );
}
