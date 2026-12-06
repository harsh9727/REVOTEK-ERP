import { useQuery } from '@tanstack/react-query';
import { type AdminDashboardSummary } from '@revotek/shared';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  FileWarning,
  KeyRound,
  MailPlus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserMinus,
  Users,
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

export function AdminDashboardPage() {
  const dashQuery = useQuery({
    queryKey: ['admin', 'dashboard'],
    queryFn: () => apiGet<AdminDashboardSummary>('/admin/dashboard'),
  });

  if (dashQuery.isLoading) {
    return <PageLoadingState rows={6} />;
  }

  if (dashQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Administration Dashboard"
          description="Centralized user identity metrics, security events, sessions, and system posture."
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
        title="Administration Dashboard"
        description="Live ERP governance, access control, authentication telemetry, and administrative activity."
        actions={
          <div className="flex flex-wrap gap-2">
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
            <Button type="button" size="sm" asChild>
              <Link to="/admin/users">Manage Users</Link>
            </Button>
          </div>
        }
      />

      {/* Primary KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Total Users</CardTitle>
            <Users className="h-4 w-4 text-primary" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.totalUsers}</div>
            <p className="text-xs text-muted-foreground">{kpis.activeUsers} active accounts</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Active Users</CardTitle>
            <UserCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.activeUsers}</div>
            <p className="text-xs text-muted-foreground">{kpis.inactiveUsers} inactive</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Locked / Suspended
            </CardTitle>
            <UserMinus className="h-4 w-4 text-red-600" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.lockedOrSuspendedUsers}</div>
            <p className="text-xs text-muted-foreground">Accounts blocked from sign-in</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Pending Invites
            </CardTitle>
            <MailPlus className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.pendingInvitations}</div>
            <p className="text-xs text-muted-foreground">Awaiting account activation</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Roles & Departments
            </CardTitle>
            <Building2 className="h-4 w-4 text-sky-600" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {kpis.totalRoles} / {kpis.totalDepartments}
            </div>
            <p className="text-xs text-muted-foreground">Active roles & org units</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Active Sessions
            </CardTitle>
            <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.activeSessions}</div>
            <p className="text-xs text-muted-foreground">Valid refresh tokens</p>
          </CardContent>
        </Card>
      </div>

      {/* Security & Operational Highlights */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Failed Logins (24h)</CardTitle>
            <FileWarning className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </CardHeader>
          <CardContent className="flex items-baseline justify-between">
            <span className="text-2xl font-bold">{kpis.failedLogins24h}</span>
            <Badge variant={kpis.failedLogins24h > 10 ? 'destructive' : 'outline'}>
              Last 24 hours
            </Badge>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Pending Access Requests</CardTitle>
            <Clock className="h-4 w-4 text-sky-600" aria-hidden="true" />
          </CardHeader>
          <CardContent className="flex items-baseline justify-between">
            <span className="text-2xl font-bold">{kpis.pendingAccessRequests}</span>
            <Badge variant="outline">Awaiting approval</Badge>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Open Security Alerts</CardTitle>
            <ShieldAlert className="h-4 w-4 text-red-600" aria-hidden="true" />
          </CardHeader>
          <CardContent className="flex items-baseline justify-between">
            <span className="text-2xl font-bold">{kpis.securityAlertsOpen}</span>
            <Badge variant={kpis.securityAlertsOpen > 0 ? 'destructive' : 'success'}>
              {kpis.securityAlertsOpen > 0 ? 'Review needed' : 'All clear'}
            </Badge>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 1 */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Monthly User Onboarding</CardTitle>
            <CardDescription>New ERP accounts provisioned and cumulative total</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {data.monthlyUserGrowth.length === 0 ? (
              <p className="text-sm text-muted-foreground">No user creation history available yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.monthlyUserGrowth}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="totalUsers"
                    name="Cumulative Users"
                    stroke="#123B70"
                    fill="#123B70"
                    fillOpacity={0.14}
                  />
                  <Area
                    type="monotone"
                    dataKey="newUsers"
                    name="New Users"
                    stroke="#0284C7"
                    fill="#0284C7"
                    fillOpacity={0.2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Authentication Activity (14 Days)</CardTitle>
            <CardDescription>Successful sign-ins vs failed attempts per day</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {data.loginTrends.length === 0 ? (
              <p className="text-sm text-muted-foreground">No authentication events recorded yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.loginTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="success" name="Successful" fill="#16A34A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="failed" name="Failed" fill="#DC2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 2 */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Department-wise User Distribution</CardTitle>
            <CardDescription>Linked employees & user accounts per department</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {data.departmentDistribution.length === 0 ? (
              <p className="text-sm text-muted-foreground">No department assignments found.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.departmentDistribution} layout="vertical" margin={{ left: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" tick={{ fontSize: 12 }} allowDecimals={false} />
                  <YAxis type="category" dataKey="departmentName" width={130} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="userCount" name="Users" fill="#123B70" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Role Distribution</CardTitle>
            <CardDescription>Active user accounts grouped by primary RBAC roles</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {data.roleDistribution.length === 0 ? (
              <p className="text-sm text-muted-foreground">No role assignments found.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.roleDistribution}
                    dataKey="userCount"
                    nameKey="roleName"
                    cx="50%"
                    cy="50%"
                    outerRadius={90}
                    label={(entry) => `${entry.name ?? ''} (${entry.value ?? 0})`}
                  >
                    {data.roleDistribution.map((_, index) => (
                      <Cell key={`role-slice-${index}`} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottom Panels */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Recent Administrative Activities</CardTitle>
              <CardDescription>Latest audit-logged changes across the ERP</CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link to="/admin/audit-logs">View All Logs</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.recentAdminActivities.length === 0 ? (
              <p className="text-sm text-muted-foreground">No audit events recorded yet.</p>
            ) : (
              data.recentAdminActivities.slice(0, 8).map((log) => (
                <div
                  key={log.id}
                  className="flex items-start justify-between gap-4 border-b border-border pb-2.5 last:border-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="font-mono text-[11px]">
                        {log.action}
                      </Badge>
                      <span className="text-xs font-medium text-foreground">{log.entityType}</span>
                    </div>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      By {log.actorName ?? log.actorEmail ?? 'System'}
                      {log.ipAddress ? ` • ${log.ipAddress}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">System Health Snapshot</CardTitle>
              <CardDescription>Core infrastructure integrations</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">API Server</span>
                <Badge variant={data.healthSummary.apiStatus === 'healthy' ? 'success' : 'warning'}>
                  <Activity className="mr-1 h-3 w-3" aria-hidden="true" />
                  {data.healthSummary.apiStatus}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">PostgreSQL</span>
                <Badge
                  variant={data.healthSummary.databaseStatus === 'healthy' ? 'success' : 'destructive'}
                >
                  <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                  {data.healthSummary.databaseStatus}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">SMTP Mailer</span>
                <Badge variant={data.healthSummary.smtpConfigured ? 'success' : 'secondary'}>
                  {data.healthSummary.smtpConfigured ? 'Configured' : 'Not configured'}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Cloudinary Storage</span>
                <Badge variant={data.healthSummary.cloudinaryConfigured ? 'success' : 'secondary'}>
                  {data.healthSummary.cloudinaryConfigured ? 'Connected' : 'Local / Off'}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Maintenance Mode</span>
                <Badge variant={data.healthSummary.maintenanceMode ? 'warning' : 'outline'}>
                  {data.healthSummary.maintenanceMode ? 'Enabled' : 'Normal'}
                </Badge>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent Security Events</CardTitle>
              <CardDescription>Alerts & failed auth anomalies</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {data.recentSecurityEvents.length === 0 ? (
                <div className="flex items-center gap-2 text-sm text-emerald-700">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>No security alerts detected.</span>
                </div>
              ) : (
                data.recentSecurityEvents.slice(0, 5).map((ev) => (
                  <div key={ev.id} className="rounded-md border border-border p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <Badge
                        variant={
                          ev.severity === 'critical' || ev.severity === 'high'
                            ? 'destructive'
                            : 'warning'
                        }
                      >
                        <AlertTriangle className="mr-1 h-3 w-3" aria-hidden="true" />
                        {ev.severity}
                      </Badge>
                      <span className="text-muted-foreground">
                        {ev.isResolved ? 'Resolved' : 'Open'}
                      </span>
                    </div>
                    <p className="mt-1 font-medium text-foreground">{ev.description}</p>
                    <p className="mt-0.5 text-muted-foreground">
                      {new Date(ev.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
