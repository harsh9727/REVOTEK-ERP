import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CRM_CUSTOMER_TYPES,
  CRM_DASHBOARD_PRESETS,
  LEAD_STAGES,
  type CrmDashboardPreset,
  type CrmDashboardResponse,
  type DepartmentItem,
  type EmployeeItem,
  type LeadSourceItem,
} from '@revotek/shared';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  IndianRupee,
  RefreshCw,
  ShieldCheck,
  Target,
  TrendingUp,
} from 'lucide-react';
import { PageHeader } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiGet } from '@/lib/api/client';
import { formatLabel, INR_FORMATTER } from './CrmBadges';

export function CrmDashboardView() {
  const [preset, setPreset] = React.useState<CrmDashboardPreset>('month');
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');
  const [employeeId, setEmployeeId] = React.useState('');
  const [departmentId, setDepartmentId] = React.useState('');
  const [sourceId, setSourceId] = React.useState('');
  const [stage, setStage] = React.useState('all');
  const [customerType, setCustomerType] = React.useState('all');

  const dashQuery = useQuery({
    queryKey: [
      'crm',
      'dashboard',
      preset,
      fromDate,
      toDate,
      employeeId,
      departmentId,
      sourceId,
      stage,
      customerType,
    ],
    queryFn: ({ signal }) =>
      apiGet<CrmDashboardResponse>(
        '/crm/dashboard',
        {
          preset,
          fromDate: preset === 'custom' && fromDate ? fromDate : undefined,
          toDate: preset === 'custom' && toDate ? toDate : undefined,
          employeeId: employeeId || undefined,
          departmentId: departmentId || undefined,
          sourceId: sourceId || undefined,
          stage: stage !== 'all' ? stage : undefined,
          customerType: customerType !== 'all' ? customerType : undefined,
        },
        { signal },
      ),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'crm-dash'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments', 'crm-dash'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });

  const sourcesQuery = useQuery({
    queryKey: ['crm', 'sources', 'crm-dash'],
    queryFn: () => apiGet<LeadSourceItem[]>('/crm/sources'),
  });

  const d = dashQuery.data?.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="CRM & Sales Command Dashboard"
        description="Real-time pipeline velocity, enquiries, customer portfolio, quotations, follow-ups, and AMC renewals."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void dashQuery.refetch()}
            disabled={dashQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${dashQuery.isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      <Card>
        <CardContent className="pt-4">
          <div className="grid gap-3 md:grid-cols-6">
            <div>
              <Label className="text-xs">Date Range</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                value={preset}
                onChange={(e) => setPreset(e.target.value as CrmDashboardPreset)}
              >
                {CRM_DASHBOARD_PRESETS.map((p) => (
                  <option key={p} value={p}>
                    {formatLabel(p)}
                  </option>
                ))}
              </select>
            </div>
            {preset === 'custom' ? (
              <>
                <div>
                  <Label className="text-xs">From Date</Label>
                  <Input
                    type="date"
                    className="mt-1 h-9"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs">To Date</Label>
                  <Input
                    type="date"
                    className="mt-1 h-9"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                  />
                </div>
              </>
            ) : null}
            <div>
              <Label className="text-xs">Sales Employee</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
              >
                <option value="">All Employees</option>
                {(employeesQuery.data?.data ?? []).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.employeeCode} — {e.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Department</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
              >
                <option value="">All Departments</option>
                {(departmentsQuery.data?.data ?? []).map((dep) => (
                  <option key={dep.id} value={dep.id}>
                    {dep.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Lead Source</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
              >
                <option value="">All Sources</option>
                {(sourcesQuery.data?.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Lead Status</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                value={stage}
                onChange={(e) => setStage(e.target.value)}
              >
                <option value="all">All Stages</option>
                {LEAD_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {formatLabel(st)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Customer Type</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                value={customerType}
                onChange={(e) => setCustomerType(e.target.value)}
              >
                <option value="all">All Types</option>
                {CRM_CUSTOMER_TYPES.map((ct) => (
                  <option key={ct} value={ct}>
                    {formatLabel(ct)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {dashQuery.isLoading ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Loading live CRM metrics...
          </CardContent>
        </Card>
      ) : !d ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-destructive">
            {dashQuery.error?.message ?? 'Unable to load CRM dashboard metrics.'}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Top KPI Ribbon */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground">Total Leads</CardTitle>
                <Target className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">{d.leads.total}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {d.leads.newCount} new • {d.leads.converted} converted • {d.leads.lost} lost
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground">Total Sales Value</CardTitle>
                <IndianRupee className="h-4 w-4 text-emerald-600" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">{INR_FORMATTER.format(d.sales.totalSalesValue)}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Expected: {INR_FORMATTER.format(d.sales.expectedSalesValue)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground">Conversion Rate</CardTitle>
                <TrendingUp className="h-4 w-4 text-blue-600" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">{d.sales.conversionRatePercent}%</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {d.sales.confirmedOrders} confirmed orders / {d.sales.totalQuotations} quotes
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground">Overdue Follow-ups</CardTitle>
                <AlertTriangle className="h-4 w-4 text-amber-600" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold text-amber-600">{d.followUps.overdue}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Today: {d.followUps.today} • Upcoming: {d.followUps.upcoming}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* 6 Section Grid */}
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                  <Target className="h-4 w-4 text-primary" />
                  Lead Funnel Breakdown
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                {[
                  ['New Leads', d.leads.newCount],
                  ['Contacted', d.leads.contacted],
                  ['Qualified', d.leads.qualified],
                  ['Site Visit Scheduled', d.leads.siteVisitScheduled],
                  ['Quotation Sent', d.leads.quotationSent],
                  ['Negotiation', d.leads.negotiation],
                  ['Converted (Won)', d.leads.converted],
                  ['Lost Leads', d.leads.lost],
                  ['Overdue Follow-ups', d.leads.overdueFollowUps],
                ].map(([label, val]) => (
                  <div key={String(label)} className="rounded-md border p-2.5">
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="text-lg font-semibold">{val}</p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                  <ClipboardList className="h-4 w-4 text-primary" />
                  Enquiry &amp; Quotation Performance
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                {[
                  ['Total Enquiries', d.enquiries.total],
                  ['New Enquiries', d.enquiries.newCount],
                  ['In Progress', d.enquiries.inProgress],
                  ['Converted Enquiries', d.enquiries.converted],
                  ['Quotes Sent', d.sales.quotationsSent],
                  ['Quotes Pending', d.sales.quotationsPending],
                  ['Quotes Approved', d.sales.quotationsApproved],
                  ['Quotes Rejected', d.sales.quotationsRejected],
                  ['Confirmed Orders', d.sales.confirmedOrders],
                ].map(([label, val]) => (
                  <div key={String(label)} className="rounded-md border p-2.5">
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="text-lg font-semibold">{val}</p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                  <Building2 className="h-4 w-4 text-primary" />
                  Customer Portfolio &amp; AMC Coverage
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                {[
                  ['Total Customers', d.customers.total],
                  ['Active Customers', d.customers.active],
                  ['New This Period', d.customers.newCount],
                  ['Potential', d.customers.potential],
                  ['AMC Customers', d.customers.amcCustomers],
                  ['Non-AMC Customers', d.customers.nonAmcCustomers],
                ].map(([label, val]) => (
                  <div key={String(label)} className="rounded-md border p-2.5">
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="text-lg font-semibold">{val}</p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  AMC Renewal Pipeline
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                {[
                  ['New AMC Opps', d.amc.newOpportunities],
                  ['AMC Quotations', d.amc.amcQuotations],
                  ['AMC Won', d.amc.contractsWon],
                  ['AMC Lost', d.amc.contractsLost],
                  ['Upcoming Renewals (30d)', d.amc.upcomingRenewals],
                  ['Follow-ups Done', d.followUps.completed],
                ].map(([label, val]) => (
                  <div key={String(label)} className="rounded-md border p-2.5">
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="text-lg font-semibold">{val}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          {/* Employee Follow-up Accountability Table */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <CalendarClock className="h-4 w-4 text-primary" />
                Follow-ups by Sales Employee
              </CardTitle>
            </CardHeader>
            <CardContent>
              {d.followUps.byEmployee.length === 0 ? (
                <p className="text-sm text-muted-foreground">No follow-up activity recorded in this window.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-900 text-left text-xs uppercase text-white">
                        <th className="px-3 py-2">Employee</th>
                        <th className="px-3 py-2">Scheduled</th>
                        <th className="px-3 py-2">Completed</th>
                        <th className="px-3 py-2">Overdue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {d.followUps.byEmployee.map((row) => (
                        <tr key={row.employeeName}>
                          <td className="px-3 py-2 font-medium">{row.employeeName}</td>
                          <td className="px-3 py-2">{row.scheduledCount}</td>
                          <td className="px-3 py-2">
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {row.completedCount}
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            {row.overdueCount > 0 ? (
                              <Badge variant="destructive">{row.overdueCount}</Badge>
                            ) : (
                              '0'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
