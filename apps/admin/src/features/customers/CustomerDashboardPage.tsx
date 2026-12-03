import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CUSTOMER_DASHBOARD_PRESETS,
  CUSTOMER_STATUSES,
  CUSTOMER_TYPES,
  type CustomerDashboardPreset,
  type CustomerDashboardResponse,
  type EmployeeItem,
} from '@revotek/shared';
import {
  AlertTriangle,
  Building2,
  IndianRupee,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { PageHeader } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiGet } from '@/lib/api/client';
import { formatLabel, INR_FORMATTER } from '@/features/crm/CrmBadges';

export function CustomerDashboardPage() {
  const [preset, setPreset] = React.useState<CustomerDashboardPreset>('month');
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');
  const [customerType, setCustomerType] = React.useState('all');
  const [customerStatus, setCustomerStatus] = React.useState('all');
  const [city, setCity] = React.useState('');
  const [stateFilter, setStateFilter] = React.useState('');
  const [amcStatus, setAmcStatus] = React.useState('all');
  const [accountManagerEmployeeId, setAccountManagerEmployeeId] = React.useState('');

  const dashQuery = useQuery({
    queryKey: [
      'customers',
      'dashboard',
      preset,
      fromDate,
      toDate,
      customerType,
      customerStatus,
      city,
      stateFilter,
      amcStatus,
      accountManagerEmployeeId,
    ],
    queryFn: ({ signal }) =>
      apiGet<CustomerDashboardResponse>(
        '/customers/dashboard',
        {
          preset,
          fromDate: preset === 'custom' && fromDate ? fromDate : undefined,
          toDate: preset === 'custom' && toDate ? toDate : undefined,
          customerType: customerType !== 'all' ? customerType : undefined,
          customerStatus: customerStatus !== 'all' ? customerStatus : undefined,
          city: city.trim() || undefined,
          state: stateFilter.trim() || undefined,
          amcStatus: amcStatus !== 'all' ? amcStatus : undefined,
          accountManagerEmployeeId: accountManagerEmployeeId || undefined,
        },
        { signal },
      ),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'cust-dash'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const d = dashQuery.data?.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer 360° Command Dashboard"
        description="Live customer base, multi-site elevator assets, AMC contract coverage, billing realization, and service metrics."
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
        <CardContent className="grid gap-3 pt-4 md:grid-cols-6">
          <div>
            <Label className="text-xs">Date Range</Label>
            <select
              className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={preset}
              onChange={(e) => setPreset(e.target.value as CustomerDashboardPreset)}
            >
              {CUSTOMER_DASHBOARD_PRESETS.map((p) => (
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
                <Input type="date" className="mt-1 h-9" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">To Date</Label>
                <Input type="date" className="mt-1 h-9" value={toDate} onChange={(e) => setToDate(e.target.value)} />
              </div>
            </>
          ) : null}
          <div>
            <Label className="text-xs">Customer Type</Label>
            <select
              className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={customerType}
              onChange={(e) => setCustomerType(e.target.value)}
            >
              <option value="all">All Types</option>
              {CUSTOMER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {formatLabel(t)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label className="text-xs">Status</Label>
            <select
              className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={customerStatus}
              onChange={(e) => setCustomerStatus(e.target.value)}
            >
              <option value="all">All Statuses</option>
              {CUSTOMER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {formatLabel(s)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label className="text-xs">AMC Coverage</Label>
            <select
              className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={amcStatus}
              onChange={(e) => setAmcStatus(e.target.value)}
            >
              <option value="all">All Accounts</option>
              <option value="with_amc">With Active AMC</option>
              <option value="without_amc">Without AMC</option>
              <option value="expiring">Expiring Within 30d</option>
            </select>
          </div>
          <div>
            <Label className="text-xs">City</Label>
            <Input
              className="mt-1 h-9"
              placeholder="e.g. Ahmedabad"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs">State</Label>
            <Input
              className="mt-1 h-9"
              placeholder="e.g. Gujarat"
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs">Account Manager</Label>
            <select
              className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={accountManagerEmployeeId}
              onChange={(e) => setAccountManagerEmployeeId(e.target.value)}
            >
              <option value="">All Managers</option>
              {(employeesQuery.data?.data ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employeeCode} — {e.fullName}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      {dashQuery.isLoading ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Loading live customer analytics...
          </CardContent>
        </Card>
      ) : !d ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-destructive">
            {dashQuery.error?.message ?? 'Unable to load customer dashboard.'}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground">Total Customers</CardTitle>
                <Building2 className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">{d.customers.total}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {d.customers.active} active • +{d.customers.newThisMonth} this month • +{d.customers.newThisYear} YTD
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground">Sites &amp; Elevators</CardTitle>
                <MapPin className="h-4 w-4 text-blue-600" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">
                  {d.sitesAndElevators.totalSites} / {d.sitesAndElevators.totalElevators}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {d.sitesAndElevators.totalBuildings} buildings • {d.sitesAndElevators.activeElevators} active lifts
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground">AMC Portfolio</CardTitle>
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold">{d.amc.customersWithActiveAmc} Active</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {d.amc.expiringAmcCustomers} expiring • {d.amc.customersWithoutAmc} non-AMC
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground">
                  {d.financial.canViewFinance ? 'Outstanding Balance' : 'Service Health'}
                </CardTitle>
                {d.financial.canViewFinance ? (
                  <IndianRupee className="h-4 w-4 text-amber-600" />
                ) : (
                  <Wrench className="h-4 w-4 text-amber-600" />
                )}
              </CardHeader>
              <CardContent>
                {d.financial.canViewFinance ? (
                  <>
                    <p className="text-2xl font-bold text-amber-600">
                      {INR_FORMATTER.format(d.financial.totalOutstandingAmount)}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Received: {INR_FORMATTER.format(d.financial.totalReceivedAmount)}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="text-2xl font-bold">{d.service.openComplaints} Open</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {d.service.upcomingServiceVisits} upcoming visits
                    </p>
                  </>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">Customer Lifecycle Breakdown</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                {[
                  ['Active', d.customers.active],
                  ['Potential', d.customers.potential],
                  ['Inactive', d.customers.inactive],
                  ['On Hold', d.customers.onHold],
                  ['Blacklisted', d.customers.blacklisted],
                  ['Archived', d.customers.archived],
                ].map(([label, val]) => (
                  <div key={String(label)} className="rounded border p-2.5">
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="text-lg font-semibold">{val}</p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                  <AlertTriangle className="h-4 w-4 text-primary" />
                  Complaints, Service Visits &amp; Financials
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                {[
                  ['Total Complaints', d.service.totalComplaints],
                  ['Open Complaints', d.service.openComplaints],
                  ['Resolved Complaints', d.service.resolvedComplaints],
                  ['Total Visits', d.service.totalServiceVisits],
                  ['Upcoming Visits', d.service.upcomingServiceVisits],
                  ['Expiring AMC Opps', d.amc.upcomingRenewals],
                  ...(d.financial.canViewFinance
                    ? [
                        ['Total Sales', INR_FORMATTER.format(d.financial.totalCustomerSales)],
                        ['Total Invoiced', INR_FORMATTER.format(d.financial.totalInvoicedAmount)],
                        ['Advance Receipts', INR_FORMATTER.format(d.financial.advancePayments)],
                      ]
                    : []),
                ].map(([label, val]) => (
                  <div key={String(label)} className="rounded border p-2.5">
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="text-base font-semibold">{val}</p>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">Customers by Type</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {d.customers.byType.map((row) => (
                  <Badge key={row.type} variant="outline" className="px-3 py-1 text-xs">
                    {formatLabel(row.type)}: {row.count}
                  </Badge>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold">Top Cities</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {d.customers.byCity.map((row) => (
                  <Badge key={row.city} variant="secondary" className="px-3 py-1 text-xs">
                    {row.city}: {row.count}
                  </Badge>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
