import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  EMPLOYEE_STATUSES,
  type DepartmentItem,
  type HrDashboardSummary,
} from '@revotek/shared';
import {
  Award,
  Briefcase,
  Cake,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileWarning,
  RefreshCw,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader, PageLoadingState, ErrorState } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { apiGet } from '@/lib/api/client';

type Preset = 'today' | 'week' | 'month' | 'custom';

export function HrDashboardPage() {
  const today = new Date().toISOString().slice(0, 10);
  const [preset, setPreset] = React.useState<Preset>('month');
  const [fromDate, setFromDate] = React.useState(today);
  const [toDate, setToDate] = React.useState(today);
  const [departmentId, setDepartmentId] = React.useState<string>('all');
  const [status, setStatus] = React.useState<string>('all');

  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });

  const dashboardQuery = useQuery({
    queryKey: ['hr', 'dashboard', preset, fromDate, toDate, departmentId, status],
    enabled: preset !== 'custom' || Boolean(fromDate && toDate),
    queryFn: () =>
      apiGet<HrDashboardSummary>('/hr/dashboard', {
        preset,
        ...(preset === 'custom' ? { fromDate, toDate } : {}),
        ...(departmentId !== 'all' ? { departmentId } : {}),
        status,
      }),
  });

  if (dashboardQuery.isLoading) {
    return <PageLoadingState rows={6} />;
  }

  if (dashboardQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="HR Dashboard"
          description="Live workforce, attendance, compliance, and HR operations overview."
        />
        <ErrorState
          message={dashboardQuery.error.message}
          onRetry={() => void dashboardQuery.refetch()}
        />
      </div>
    );
  }

  const data = dashboardQuery.data?.data;
  if (!data) return null;

  const { employeeOverview, attendanceOverview, activities } = data;
  const maxDeptCount = Math.max(
    1,
    ...employeeOverview.departmentCounts.map((d) => d.count),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="HR Operations Dashboard"
        description="Real-time workforce metrics, daily attendance compliance, and upcoming HR activities."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void dashboardQuery.refetch()}
            disabled={dashboardQuery.isFetching}
          >
            <RefreshCw
              className={`h-4 w-4 ${dashboardQuery.isFetching ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
        }
      />

      {/* Filter Bar */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 pt-4">
          <div className="flex items-center gap-1 rounded-md border border-border p-1">
            {(['today', 'week', 'month', 'custom'] as const).map((p) => (
              <Button
                key={p}
                type="button"
                variant={preset === p ? 'default' : 'ghost'}
                size="sm"
                onClick={() => setPreset(p)}
                className="capitalize"
              >
                {p === 'week' ? 'This Week' : p === 'month' ? 'This Month' : p}
              </Button>
            ))}
          </div>

          {preset === 'custom' ? (
            <div className="flex items-center gap-2">
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-36"
                aria-label="From date"
              />
              <span className="text-xs text-muted-foreground">to</span>
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-36"
                aria-label="To date"
              />
            </div>
          ) : null}

          <Select value={departmentId} onValueChange={setDepartmentId}>
            <SelectTrigger className="w-48" aria-label="Filter by department">
              <SelectValue placeholder="All Departments" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Departments</SelectItem>
              {(departmentsQuery.data?.data ?? []).map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-44" aria-label="Filter by employee status">
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              {EMPLOYEE_STATUSES.filter((s) => s !== 'archived').map((s) => (
                <SelectItem key={s} value={s}>
                  {s.replace(/_/g, ' ').toUpperCase()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <span className="ml-auto text-xs text-muted-foreground">
            Range: {data.range.fromDate} to {data.range.toDate}
          </span>
        </CardContent>
      </Card>

      {/* Employee Overview KPIs */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Employee Overview
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-1">
              <CardTitle className="text-xs text-muted-foreground">Total Employees</CardTitle>
              <Users className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">{employeeOverview.totalEmployees}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-1">
              <CardTitle className="text-xs text-muted-foreground">Active</CardTitle>
              <UserCheck className="h-4 w-4 text-emerald-600" />
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold text-emerald-600">{employeeOverview.activeEmployees}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-1">
              <CardTitle className="text-xs text-muted-foreground">On Probation</CardTitle>
              <Clock className="h-4 w-4 text-amber-600" />
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold text-amber-600">{employeeOverview.probationEmployees}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-1">
              <CardTitle className="text-xs text-muted-foreground">New Joinings</CardTitle>
              <UserPlus className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">{employeeOverview.newJoinings}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-1">
              <CardTitle className="text-xs text-muted-foreground">Inactive</CardTitle>
              <UserMinus className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">{employeeOverview.inactiveEmployees}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-1">
              <CardTitle className="text-xs text-muted-foreground">Resigned</CardTitle>
              <UserMinus className="h-4 w-4 text-destructive" />
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold text-destructive">{employeeOverview.resignedEmployees}</p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Attendance Overview KPIs */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          Today&apos;s Attendance Overview
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          <Card>
            <CardHeader className="pb-1">
              <CardTitle className="text-xs text-muted-foreground">Present Today</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold text-emerald-600">{attendanceOverview.presentToday}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1">
              <CardTitle className="text-xs text-muted-foreground">Absent Today</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold text-destructive">{attendanceOverview.absentToday}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1">
              <CardTitle className="text-xs text-muted-foreground">Late Arrivals</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold text-amber-600">{attendanceOverview.lateArrivals}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1">
              <CardTitle className="text-xs text-muted-foreground">Half Day</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">{attendanceOverview.halfDay}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1">
              <CardTitle className="text-xs text-muted-foreground">On Leave</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">{attendanceOverview.onLeave}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-1">
              <CardTitle className="text-xs text-muted-foreground">Attendance %</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold text-primary">
                {attendanceOverview.attendancePercentage}%
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Department Distribution & Pending Action Counters */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Department-wise Headcount</CardTitle>
            <CardDescription>Live headcount across Revotek Elevator departments</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {employeeOverview.departmentCounts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No active employees in selected filter.</p>
            ) : (
              employeeOverview.departmentCounts.map((dept) => (
                <div key={dept.departmentId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span>{dept.departmentName}</span>
                    <span className="font-mono">{dept.count}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${Math.round((dept.count / maxDeptCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Action Queue & Approvals</CardTitle>
            <CardDescription>Items requiring HR or Manager review</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <Link
              to="/hr/leave"
              className="flex items-center justify-between rounded-lg border border-border p-3 hover:bg-muted/40"
            >
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-amber-600" />
                <span className="text-sm font-medium">Pending Leaves</span>
              </div>
              <Badge variant={activities.pendingLeaveApprovals > 0 ? 'warning' : 'secondary'}>
                {activities.pendingLeaveApprovals}
              </Badge>
            </Link>

            <Link
              to="/hr/attendance"
              className="flex items-center justify-between rounded-lg border border-border p-3 hover:bg-muted/40"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-amber-600" />
                <span className="text-sm font-medium">Attendance Corrections</span>
              </div>
              <Badge
                variant={activities.pendingAttendanceCorrections > 0 ? 'warning' : 'secondary'}
              >
                {activities.pendingAttendanceCorrections}
              </Badge>
            </Link>

            <Link
              to="/hr/onboarding"
              className="flex items-center justify-between rounded-lg border border-border p-3 hover:bg-muted/40"
            >
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium">Pending Onboarding Tasks</span>
              </div>
              <Badge variant={activities.pendingOnboardingTasks > 0 ? 'warning' : 'secondary'}>
                {activities.pendingOnboardingTasks}
              </Badge>
            </Link>

            <Link
              to="/hr/recruitment"
              className="flex items-center justify-between rounded-lg border border-border p-3 hover:bg-muted/40"
            >
              <div className="flex items-center gap-2">
                <Briefcase className="h-4 w-4 text-primary" />
                <span className="text-sm font-medium">Upcoming Interviews</span>
              </div>
              <Badge variant="outline">{activities.upcomingInterviews.length}</Badge>
            </Link>
          </CardContent>
        </Card>
      </div>

      {/* Upcoming Birthdays, Work Anniversaries, Expiring Docs, Certifications & Interviews */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm">Upcoming Birthdays</CardTitle>
            <Cake className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {activities.upcomingBirthdays.length === 0 ? (
              <p className="text-muted-foreground">No birthdays in next 30 days.</p>
            ) : (
              activities.upcomingBirthdays.map((b) => (
                <div key={b.employeeId} className="flex justify-between">
                  <span className="font-medium">{b.fullName}</span>
                  <span className="font-mono text-muted-foreground">{b.date.slice(5)}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm">Work Anniversaries</CardTitle>
            <Award className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {activities.workAnniversaries.length === 0 ? (
              <p className="text-muted-foreground">No work anniversaries in next 30 days.</p>
            ) : (
              activities.workAnniversaries.map((w) => (
                <div key={w.employeeId} className="flex justify-between">
                  <span className="font-medium">{w.fullName}</span>
                  <Badge variant="success">{w.years} yr</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm">Expiring Documents</CardTitle>
            <FileWarning className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {activities.expiringDocuments.length === 0 ? (
              <p className="text-muted-foreground">All documents up to date.</p>
            ) : (
              activities.expiringDocuments.map((d) => (
                <div key={d.documentId} className="flex justify-between gap-2">
                  <span className="truncate font-medium">
                    {d.employeeName} — {d.title}
                  </span>
                  <span className="shrink-0 font-mono text-destructive">{d.expiryDate}</span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm">Expiring Certifications & Interviews</CardTitle>
            <Briefcase className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {activities.expiringCertifications.map((c) => (
              <div key={c.enrollmentId} className="flex justify-between gap-2">
                <span className="truncate font-medium">
                  Cert: {c.employeeName} ({c.programTitle})
                </span>
                <span className="shrink-0 font-mono text-amber-600">{c.expiryDate}</span>
              </div>
            ))}
            {activities.upcomingInterviews.map((iv) => (
              <div key={iv.interviewId} className="flex justify-between gap-2">
                <span className="truncate font-medium">
                  {iv.candidateName} ({iv.jobTitle})
                </span>
                <span className="shrink-0 font-mono text-muted-foreground">
                  {iv.scheduledAt.slice(0, 10)}
                </span>
              </div>
            ))}
            {activities.expiringCertifications.length === 0 &&
            activities.upcomingInterviews.length === 0 ? (
              <p className="text-muted-foreground">No upcoming expiries or interviews.</p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
