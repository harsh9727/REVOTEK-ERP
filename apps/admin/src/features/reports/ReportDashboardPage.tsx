import { useQuery } from '@tanstack/react-query';
import {
  REPORT_CATEGORY_LABELS,
  type ReportCategory,
  type ReportDashboardSummary,
} from '@revotek/shared';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  Clock,
  Download,
  FileCheck2,
  FolderKanban,
  RefreshCw,
  Star,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet } from '@/lib/api/client';

const CHART_COLORS = ['#123B70', '#0284C7', '#16A34A', '#D97706', '#64748B', '#DC2626'];

export function ReportDashboardPage() {
  const dashQuery = useQuery({
    queryKey: ['reports', 'dashboard'],
    queryFn: () => apiGet<ReportDashboardSummary>('/reports/dashboard'),
  });

  if (dashQuery.isLoading) {
    return <PageLoadingState rows={6} />;
  }

  if (dashQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Report Management Dashboard"
          description="Live ERP report usage analytics, scheduled deliveries, and export job telemetry."
        />
        <ErrorState message={dashQuery.error.message} onRetry={() => void dashQuery.refetch()} />
      </div>
    );
  }

  const data = dashQuery.data?.data;
  if (!data) return null;

  const { kpis } = data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Report Management Dashboard"
        description="Real-time PostgreSQL reporting inventory, generation activity, scheduled deliveries, and exports."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void dashQuery.refetch()}
              disabled={dashQuery.isFetching}
            >
              <RefreshCw
                className={`h-4 w-4 ${dashQuery.isFetching ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh
            </Button>
            <Button asChild size="sm">
              <Link to="/reports/library">Browse Report Library</Link>
            </Button>
          </div>
        }
      />

      {/* 7 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="text-xs text-muted-foreground">Available Reports</CardTitle>
            <FolderKanban className="h-4 w-4 text-primary" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{kpis.totalAvailableReports}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="text-xs text-muted-foreground">Generated Today</CardTitle>
            <FileCheck2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-emerald-600">{kpis.reportsGeneratedToday}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="text-xs text-muted-foreground">Scheduled Reports</CardTitle>
            <CalendarClock className="h-4 w-4 text-primary" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{kpis.scheduledReports}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="text-xs text-muted-foreground">Total Exports</CardTitle>
            <Download className="h-4 w-4 text-sky-600" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{kpis.totalExports}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="text-xs text-muted-foreground">Pending Jobs</CardTitle>
            <Clock className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-amber-600">{kpis.pendingReportJobs}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="text-xs text-muted-foreground">Failed Jobs</CardTitle>
            <AlertTriangle className="h-4 w-4 text-destructive" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-destructive">{kpis.failedReportJobs}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-1">
            <CardTitle className="text-xs text-muted-foreground">Most Viewed</CardTitle>
            <Star className="h-4 w-4 text-amber-500" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="truncate text-sm font-semibold" title={kpis.mostViewedReportName ?? 'None yet'}>
              {kpis.mostViewedReportName ?? 'No runs yet'}
            </p>
            <p className="text-xs text-muted-foreground">{kpis.mostViewedReportCount} executions</p>
          </CardContent>
        </Card>
      </div>

      {/* Charts Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Monthly Report Generation & Exports</CardTitle>
            <CardDescription>Last 6 months of report executions and exported files</CardDescription>
          </CardHeader>
          <CardContent>
            {data.monthlyGeneration.length === 0 ? (
              <div className="flex h-56 flex-col items-center justify-center rounded-md border border-dashed border-border text-center">
                <BarChart3 className="h-6 w-6 text-muted-foreground" />
                <p className="mt-2 text-sm font-medium">No report executions logged yet</p>
                <p className="text-xs text-muted-foreground">
                  Run any report from the library to populate live monthly trends.
                </p>
              </div>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.monthlyGeneration}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip />
                    <Area
                      type="monotone"
                      dataKey="executions"
                      name="Executions"
                      stroke="#123B70"
                      fill="#123B70"
                      fillOpacity={0.18}
                    />
                    <Area
                      type="monotone"
                      dataKey="exports"
                      name="Exports"
                      stroke="#0284C7"
                      fill="#0284C7"
                      fillOpacity={0.15}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Module-wise Report Usage</CardTitle>
            <CardDescription>Executions grouped by ERP module</CardDescription>
          </CardHeader>
          <CardContent>
            {data.moduleUsage.length === 0 ? (
              <div className="flex h-56 flex-col items-center justify-center rounded-md border border-dashed border-border text-center">
                <BarChart3 className="h-6 w-6 text-muted-foreground" />
                <p className="mt-2 text-sm font-medium">No module usage recorded yet</p>
              </div>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.moduleUsage}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="count" name="Executions" fill="#123B70" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Export Format Statistics (PDF / Excel / CSV)</CardTitle>
            <CardDescription>Distribution of generated export artifacts</CardDescription>
          </CardHeader>
          <CardContent>
            {data.exportFormatStats.length === 0 ? (
              <div className="flex h-52 flex-col items-center justify-center rounded-md border border-dashed border-border text-center">
                <Download className="h-6 w-6 text-muted-foreground" />
                <p className="mt-2 text-sm font-medium">No exports generated yet</p>
              </div>
            ) : (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.exportFormatStats}
                      dataKey="count"
                      nameKey="format"
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={75}
                      paddingAngle={2}
                      label
                    >
                      {data.exportFormatStats.map((entry, idx) => (
                        <Cell key={entry.format} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Scheduled vs Manual Execution Mix</CardTitle>
            <CardDescription>Trigger breakdown across report runs</CardDescription>
          </CardHeader>
          <CardContent>
            {data.scheduledVsManual.length === 0 ? (
              <div className="flex h-52 flex-col items-center justify-center rounded-md border border-dashed border-border text-center">
                <CalendarClock className="h-6 w-6 text-muted-foreground" />
                <p className="mt-2 text-sm font-medium">No scheduled or manual runs recorded yet</p>
              </div>
            ) : (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.scheduledVsManual}
                      dataKey="count"
                      nameKey="triggerType"
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={75}
                      paddingAngle={2}
                      label
                    >
                      {data.scheduledVsManual.map((entry, idx) => (
                        <Cell
                          key={entry.triggerType}
                          fill={CHART_COLORS[idx % CHART_COLORS.length]}
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Top Reports & Recent Execution Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Most Frequently Generated Reports</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.topReports.length === 0 ? (
              <p className="text-sm text-muted-foreground">No report executions recorded yet.</p>
            ) : (
              data.topReports.map((item) => (
                <div
                  key={item.reportId}
                  className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{item.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">
                      {item.code} •{' '}
                      {REPORT_CATEGORY_LABELS[item.category as ReportCategory] ?? item.category}
                    </p>
                  </div>
                  <Badge variant="outline">{item.count} runs</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent Report Generation Activity</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.recentActivity.length === 0 ? (
              <p className="text-sm text-muted-foreground">No recent activity yet.</p>
            ) : (
              data.recentActivity.map((act) => (
                <div
                  key={act.id}
                  className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{act.reportName}</p>
                    <p className="text-xs text-muted-foreground">
                      {act.executedByName ?? 'System'} • {act.triggerType.toUpperCase()} •{' '}
                      {act.recordCount} rows
                    </p>
                  </div>
                  <Badge
                    variant={
                      act.status === 'completed'
                        ? 'success'
                        : act.status === 'failed'
                          ? 'destructive'
                          : 'warning'
                    }
                  >
                    {act.status.toUpperCase()}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
