import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  TASK_DASHBOARD_PRESETS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TYPES,
  type CustomerItem,
  type DepartmentItem,
  type EmployeeItem,
  type SiteItem,
  type TaskDashboardResponse,
} from '@revotek/shared';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  RefreshCw,
  Truck,
  Users,
  Wrench,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiGet } from '@/lib/api/client';

export function TaskDashboardView({
  onSelectFilterMode,
}: {
  onSelectFilterMode?: (path: string) => void;
}) {
  const [preset, setPreset] = React.useState<(typeof TASK_DASHBOARD_PRESETS)[number]>('month');
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');
  const [departmentId, setDepartmentId] = React.useState('');
  const [employeeId, setEmployeeId] = React.useState('');
  const [taskType, setTaskType] = React.useState('all');
  const [priority, setPriority] = React.useState('all');
  const [status, setStatus] = React.useState('all');
  const [customerId, setCustomerId] = React.useState('');
  const [siteId, setSiteId] = React.useState('');

  const dashQuery = useQuery({
    queryKey: [
      'tasks',
      'dashboard',
      preset,
      fromDate,
      toDate,
      departmentId,
      employeeId,
      taskType,
      priority,
      status,
      customerId,
      siteId,
    ],
    queryFn: () =>
      apiGet<TaskDashboardResponse>('/tasks/dashboard', {
        preset,
        fromDate: preset === 'custom' && fromDate ? fromDate : undefined,
        toDate: preset === 'custom' && toDate ? toDate : undefined,
        departmentId: departmentId || undefined,
        employeeId: employeeId || undefined,
        taskType,
        priority,
        status,
        customerId: customerId || undefined,
        siteId: siteId || undefined,
      }),
  });

  const deptsQuery = useQuery({
    queryKey: ['hr', 'departments', 'lookup'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });
  const empsQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });
  const customersQuery = useQuery({
    queryKey: ['customers', 'lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });
  const sitesQuery = useQuery({
    queryKey: ['customers', 'sites', 'lookup'],
    queryFn: () => apiGet<SiteItem[]>('/customers/sites'),
  });

  const d = dashQuery.data?.data;

  const mainCards = d
    ? [
        { label: 'Total Tasks', value: d.main.totalTasks, tone: 'text-foreground' },
        { label: 'New / Draft', value: d.main.newTasks, tone: 'text-slate-700' },
        { label: 'Assigned', value: d.main.assignedTasks, tone: 'text-amber-700' },
        { label: 'Accepted', value: d.main.acceptedTasks, tone: 'text-blue-700' },
        { label: 'In Progress', value: d.main.inProgressTasks, tone: 'text-indigo-700' },
        { label: 'Pending / Waiting', value: d.main.pendingTasks, tone: 'text-amber-700' },
        { label: 'On Hold', value: d.main.onHoldTasks, tone: 'text-rose-700' },
        { label: 'Under Review', value: d.main.underReviewTasks, tone: 'text-purple-700' },
        { label: 'Completed / Approved', value: d.main.completedTasks, tone: 'text-emerald-700' },
        { label: 'Overdue Tasks', value: d.main.overdueTasks, tone: 'text-red-600' },
        { label: 'Cancelled', value: d.main.cancelledTasks, tone: 'text-muted-foreground' },
      ]
    : [];

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="pt-4">
          <div className="flex flex-wrap items-center gap-2">
            {TASK_DASHBOARD_PRESETS.map((p) => (
              <Button
                key={p}
                type="button"
                size="sm"
                variant={preset === p ? 'default' : 'outline'}
                onClick={() => setPreset(p)}
              >
                {p === 'week'
                  ? 'This Week'
                  : p === 'month'
                    ? 'This Month'
                    : p.charAt(0).toUpperCase() + p.slice(1)}
              </Button>
            ))}
            {preset === 'custom' ? (
              <div className="flex items-center gap-2">
                <Input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="h-8 w-36 text-xs"
                />
                <Input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="h-8 w-36 text-xs"
                />
              </div>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => void dashQuery.refetch()}
              className="ml-auto"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-4 lg:grid-cols-7">
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">All Departments</option>
              {(deptsQuery.data?.data ?? []).map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
            <select
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">All Employees</option>
              {(empsQuery.data?.data ?? []).map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode} - {emp.fullName}
                </option>
              ))}
            </select>
            <select
              value={taskType}
              onChange={(e) => setTaskType(e.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="all">All Task Types</option>
              {TASK_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t.replace(/_/g, ' ').toUpperCase()}
                </option>
              ))}
            </select>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="all">All Priorities</option>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p.toUpperCase()}
                </option>
              ))}
            </select>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="all">All Statuses</option>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace(/_/g, ' ').toUpperCase()}
                </option>
              ))}
            </select>
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">All Customers</option>
              {(customersQuery.data?.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName}
                </option>
              ))}
            </select>
            <select
              value={siteId}
              onChange={(e) => setSiteId(e.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">All Sites</option>
              {(sitesQuery.data?.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.siteName}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      {/* Main Task KPIs */}
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-4 lg:grid-cols-6">
        {mainCards.map((c) => (
          <Card key={c.label}>
            <CardContent className="p-3">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {c.label}
              </p>
              <p className={`mt-1 text-2xl font-bold ${c.tone}`}>{c.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Field Work Operations + Employee Telemetry */}
      {d ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Wrench className="h-4 w-4 text-primary" /> Field Service Operations Snapshot
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <div className="rounded-md border p-2.5">
                <p className="text-muted-foreground">Today&apos;s Site Visits</p>
                <p className="mt-1 text-lg font-bold">{d.fieldWork.todaysSiteVisits}</p>
              </div>
              <div className="rounded-md border p-2.5">
                <p className="text-muted-foreground">Scheduled Visits</p>
                <p className="mt-1 text-lg font-bold">{d.fieldWork.scheduledVisits}</p>
              </div>
              <div className="rounded-md border p-2.5">
                <p className="text-muted-foreground flex items-center gap-1">
                  <Truck className="h-3 w-3" /> Dispatched
                </p>
                <p className="mt-1 text-lg font-bold text-amber-700">
                  {d.fieldWork.techniciansDispatched}
                </p>
              </div>
              <div className="rounded-md border p-2.5">
                <p className="text-muted-foreground">Checked In</p>
                <p className="mt-1 text-lg font-bold text-blue-700">
                  {d.fieldWork.techniciansCheckedIn}
                </p>
              </div>
              <div className="rounded-md border p-2.5">
                <p className="text-muted-foreground">Work In Progress</p>
                <p className="mt-1 text-lg font-bold text-indigo-700">
                  {d.fieldWork.workInProgress}
                </p>
              </div>
              <div className="rounded-md border p-2.5">
                <p className="text-muted-foreground flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3" /> Completed Visits
                </p>
                <p className="mt-1 text-lg font-bold text-emerald-700">
                  {d.fieldWork.completedSiteVisits}
                </p>
              </div>
              <div className="rounded-md border p-2.5">
                <p className="text-muted-foreground">Pending Cust. Confirm</p>
                <p className="mt-1 text-lg font-bold">{d.fieldWork.pendingCustomerConfirmation}</p>
              </div>
              <div className="rounded-md border border-red-200 bg-red-50/40 p-2.5">
                <p className="text-red-700 flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" /> Emergency Complaints
                </p>
                <p className="mt-1 text-lg font-bold text-red-700">
                  {d.fieldWork.emergencyComplaints}
                </p>
              </div>
              <div className="rounded-md border p-2.5">
                <p className="text-muted-foreground flex items-center gap-1">
                  <Clock className="h-3 w-3" /> AMC Visits Due
                </p>
                <p className="mt-1 text-lg font-bold text-amber-700">{d.fieldWork.amcVisitsDue}</p>
              </div>
              <div className="rounded-md border p-2.5">
                <p className="text-muted-foreground">Rescheduled Visits</p>
                <p className="mt-1 text-lg font-bold">{d.fieldWork.failedOrRescheduledVisits}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Users className="h-4 w-4 text-primary" /> Workforce & Personal Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-md border p-2.5">
                  <p className="text-muted-foreground">Assigned to Me</p>
                  <p className="mt-1 text-lg font-bold">{d.employee.assignedToMe}</p>
                </div>
                <div className="rounded-md border p-2.5">
                  <p className="text-muted-foreground">Completed Today</p>
                  <p className="mt-1 text-lg font-bold text-emerald-700">
                    {d.employee.completedToday}
                  </p>
                </div>
                <div className="rounded-md border p-2.5">
                  <p className="text-muted-foreground">On Field Work</p>
                  <p className="mt-1 text-lg font-bold text-blue-700">
                    {d.employee.employeesOnFieldWork}
                  </p>
                </div>
                <div className="rounded-md border p-2.5">
                  <p className="text-muted-foreground">Available Techs</p>
                  <p className="mt-1 text-lg font-bold">{d.employee.employeesAvailable}</p>
                </div>
              </div>
              <div className="max-h-48 overflow-y-auto rounded-md border">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#0B2545] text-white uppercase text-[11px]">
                    <tr>
                      <th className="px-2.5 py-2">Employee</th>
                      <th className="px-2 py-2 text-right">Pending</th>
                      <th className="px-2 py-2 text-right">Active</th>
                      <th className="px-2 py-2 text-right">Overdue</th>
                      <th className="px-2 py-2">Field</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {d.employee.workload.map((w) => (
                      <tr key={w.employeeId}>
                        <td className="px-2.5 py-1.5 font-medium">
                          {w.employeeCode} — {w.employeeName}
                        </td>
                        <td className="px-2 py-1.5 text-right">{w.pendingCount}</td>
                        <td className="px-2 py-1.5 text-right">{w.inProgressCount}</td>
                        <td className="px-2 py-1.5 text-right text-red-600">{w.overdueCount}</td>
                        <td className="px-2 py-1.5">
                          {w.isOnFieldWork ? (
                            <span className="font-semibold text-blue-700">ON SITE</span>
                          ) : (
                            <span className="text-muted-foreground">Available</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Department Performance */}
      {d && d.department.length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-primary" /> Department-wise Task Breakdown
              </span>
              {onSelectFilterMode ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onSelectFilterMode('/tasks')}
                >
                  <Activity className="h-3.5 w-3.5" /> View All Tasks
                </Button>
              ) : null}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0B2545] text-white uppercase text-[11px]">
                  <tr>
                    <th className="px-3 py-2.5">Department</th>
                    <th className="px-3 py-2.5 text-right">Total</th>
                    <th className="px-3 py-2.5 text-right">Completed</th>
                    <th className="px-3 py-2.5 text-right">Pending</th>
                    <th className="px-3 py-2.5 text-right">Overdue</th>
                    <th className="px-3 py-2.5 text-right">Avg Completion (Min)</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {d.department.map((dept) => (
                    <tr key={dept.departmentName} className="hover:bg-muted/30">
                      <td className="px-3 py-2 font-medium">{dept.departmentName}</td>
                      <td className="px-3 py-2 text-right">{dept.totalTasks}</td>
                      <td className="px-3 py-2 text-right text-emerald-700">{dept.completedTasks}</td>
                      <td className="px-3 py-2 text-right">{dept.pendingTasks}</td>
                      <td className="px-3 py-2 text-right text-red-600">{dept.overdueTasks}</td>
                      <td className="px-3 py-2 text-right">
                        {dept.avgCompletionMinutes ?? '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
