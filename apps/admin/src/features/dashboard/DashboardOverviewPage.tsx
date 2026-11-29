import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { DashboardKpiCardData, DashboardOverviewData } from '@revotek/shared';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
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
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiClientError, apiGet } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { DashboardChartCard } from './DashboardCharts';
import { DashboardFilterBar, type DashboardFilterState } from './DashboardFilterBar';

const KPI_ICON_MAP: Record<DashboardKpiCardData['key'], LucideIcon> = {
  totalEmployees: Users,
  presentToday: UserCheck,
  absentToday: UserX,
  activeTasks: ClipboardList,
  pendingTasks: Clock,
  overdueTasks: AlertTriangle,
  totalLeads: Target,
  newInquiries: Target,
  totalCustomers: Building2,
  activeAmcContracts: Wrench,
  expiringAmcContracts: FileWarning,
  monthlyRevenue: TrendingUp,
  monthlyExpenses: TrendingDown,
  outstandingPayments: IndianRupee,
  lowStockItems: PackageOpen,
};

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

function formatKpiValue(kpi: DashboardKpiCardData): string {
  if (kpi.moduleStatus === 'restricted' || kpi.value === null) {
    return 'Restricted';
  }
  return kpi.format === 'currency' ? INR_FORMATTER.format(kpi.value) : String(kpi.value);
}

const OVERVIEW_CHART_KEYS = new Set([
  'monthlyRevenue',
  'monthlyExpenses',
  'taskCompletion',
  'amcOverview',
]);

export function DashboardOverviewPage() {
  const { hasPermission } = useAuth();
  const canViewPlatformHealth = hasPermission('users.read') || hasPermission('settings.read');
  const todayStr = new Date().toISOString().slice(0, 10);
  const [filter, setFilter] = React.useState<DashboardFilterState>({
    preset: 'month',
    fromDate: todayStr,
    toDate: todayStr,
  });

  const canFetch =
    filter.preset !== 'custom' || Boolean(filter.fromDate && filter.toDate);

  const overviewQuery = useQuery({
    queryKey: ['dashboard', 'overview', filter],
    enabled: canFetch,
    queryFn: () =>
      apiGet<DashboardOverviewData>('/dashboard/overview', {
        preset: filter.preset,
        ...(filter.preset === 'custom'
          ? { fromDate: filter.fromDate, toDate: filter.toDate }
          : {}),
      }),
  });

  if (overviewQuery.isLoading) {
    return <PageLoadingState rows={6} />;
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

  const overviewCharts = data.charts.filter((c) => OVERVIEW_CHART_KEYS.has(c.key));

  return (
    <div className="space-y-6">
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

      {/* Live PostgreSQL Identity & Platform Summary (Admin / Settings users only) */}
      {canViewPlatformHealth ? (
        <section className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Active System Users
              </CardTitle>
              <Users className="h-4 w-4 text-primary" aria-hidden="true" />
            </CardHeader>
            <CardContent className="flex items-baseline justify-between">
              <p className="text-2xl font-bold text-foreground">{data.platformSummary.activeUsers}</p>
              <Badge variant="success">Live</Badge>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Active RBAC Roles
              </CardTitle>
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            </CardHeader>
            <CardContent className="flex items-baseline justify-between">
              <p className="text-2xl font-bold text-foreground">
                {data.platformSummary.configuredRoles}
              </p>
              <Badge variant="success">Live</Badge>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                PostgreSQL Connection
              </CardTitle>
              <Database className="h-4 w-4 text-primary" aria-hidden="true" />
            </CardHeader>
            <CardContent className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <CheckCircle2
                  className={
                    data.platformSummary.databaseConnected
                      ? 'h-4 w-4 text-emerald-600'
                      : 'h-4 w-4 text-destructive'
                  }
                  aria-hidden="true"
                />
                <span>{data.platformSummary.databaseConnected ? 'Connected' : 'Disconnected'}</span>
              </div>
              <Badge variant={data.platformSummary.databaseConnected ? 'success' : 'destructive'}>
                {data.platformSummary.databaseConnected ? 'Online' : 'Offline'}
              </Badge>
            </CardContent>
          </Card>
        </section>
      ) : null}

      {/* 15 CEO KPI Cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {data.kpis.map((kpi) => {
          const Icon = KPI_ICON_MAP[kpi.key];
          return (
            <Card key={kpi.key}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  {kpi.label}
                </CardTitle>
                <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
              </CardHeader>
              <CardContent className="space-y-1.5">
                <p
                  className={
                    kpi.moduleStatus === 'restricted'
                      ? 'text-sm font-medium text-muted-foreground'
                      : 'text-2xl font-bold tracking-tight text-foreground'
                  }
                >
                  {formatKpiValue(kpi)}
                </p>
                <Badge
                  variant={
                    kpi.moduleStatus === 'live'
                      ? 'success'
                      : kpi.moduleStatus === 'restricted'
                        ? 'secondary'
                        : 'outline'
                  }
                  className="text-[10px]"
                >
                  {kpi.moduleStatus === 'live'
                    ? 'Live'
                    : kpi.moduleStatus === 'restricted'
                      ? 'Restricted'
                      : `Connects in ${kpi.sourcePhase}`}
                </Badge>
              </CardContent>
            </Card>
          );
        })}
      </section>

      {/* Executive Charts */}
      <section className="grid gap-4 lg:grid-cols-2">
        {overviewCharts.map((dataset) => (
          <DashboardChartCard key={dataset.key} dataset={dataset} />
        ))}
      </section>
    </div>
  );
}
