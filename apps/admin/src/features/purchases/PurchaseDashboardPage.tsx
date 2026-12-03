import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type {
  DepartmentItem,
  PurchaseDashboardSummary,
  SupplierItem,
} from '@revotek/shared';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileCheck,
  FileText,
  IndianRupee,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Truck,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ErrorState, PageHeader } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiGet } from '@/lib/api/client';
import { formatStatusLabel, INR_CURRENCY, statusBadgeVariant } from './purchase-helpers';

function KpiCard({
  title,
  value,
  subtitle,
  icon: Icon,
  to,
}: {
  title: string;
  value: string | number;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  to?: string;
}) {
  const inner = (
    <Card className="transition-shadow hover:shadow-md">
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">{title}</p>
          <p className="text-2xl font-bold tracking-tight">{value}</p>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
      </CardContent>
    </Card>
  );

  return to ? (
    <Link to={to} className="block focus:outline-none">
      {inner}
    </Link>
  ) : (
    inner
  );
}

export function PurchaseDashboardPage() {
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');
  const [supplierId, setSupplierId] = React.useState('all');
  const [departmentId, setDepartmentId] = React.useState('all');

  const suppliersQuery = useQuery({
    queryKey: ['purchases', 'suppliers-dash'],
    queryFn: () => apiGet<SupplierItem[]>('/purchases/suppliers'),
  });
  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments-dash'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });

  const dashboardQuery = useQuery({
    queryKey: ['purchases', 'dashboard', fromDate, toDate, supplierId, departmentId],
    queryFn: ({ signal }) =>
      apiGet<PurchaseDashboardSummary>(
        '/purchases/dashboard',
        {
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          supplierId: supplierId !== 'all' ? supplierId : undefined,
          departmentId: departmentId !== 'all' ? departmentId : undefined,
        },
        { signal },
      ),
  });

  if (dashboardQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Purchase Dashboard"
          description="Executive purchasing KPIs, spend analytics, supplier volume, and approval status."
        />
        <ErrorState
          message={dashboardQuery.error?.message || 'Unable to load purchase dashboard'}
          onRetry={() => void dashboardQuery.refetch()}
        />
      </div>
    );
  }

  const d = dashboardQuery.data?.data;
  const k = d?.kpis;
  const suppliers = suppliersQuery.data?.data ?? [];
  const departments = departmentsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase Dashboard"
        description="Complete procurement visibility: requisitions, POs, GRNs, supplier bills, budget utilization, and returns."
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => void dashboardQuery.refetch()}
            disabled={dashboardQuery.isFetching}
          >
            <RefreshCw className={`mr-1.5 h-4 w-4 ${dashboardQuery.isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      <Card>
        <CardContent className="grid gap-3 pt-5 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">From Date</label>
            <input
              type="date"
              className="w-full rounded-md border bg-background px-3 py-1.5 text-sm"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">To Date</label>
            <input
              type="date"
              className="w-full rounded-md border bg-background px-3 py-1.5 text-sm"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Supplier</label>
            <select
              className="w-full rounded-md border bg-background px-3 py-1.5 text-sm"
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
            >
              <option value="all">All Suppliers</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.supplierCode} — {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Department</label>
            <select
              className="w-full rounded-md border bg-background px-3 py-1.5 text-sm"
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
            >
              <option value="all">All Departments</option>
              {departments.map((dep) => (
                <option key={dep.id} value={dep.id}>
                  {dep.name}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      {dashboardQuery.isLoading || !k ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 16 }).map((_, idx) => (
            <Skeleton key={idx} className="h-28 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard title="Total Purchase Requests" value={k.totalPurchaseRequests} subtitle="All active requisitions" icon={ClipboardList} to="/purchases/requests" />
            <KpiCard title="Pending Purchase Requests" value={k.pendingPurchaseRequests} subtitle="Awaiting manager review" icon={Clock} to="/purchases/approvals" />
            <KpiCard title="Approved Purchase Requests" value={k.approvedPurchaseRequests} subtitle="Cleared for RFQ / PO" icon={CheckCircle2} to="/purchases/requests" />
            <KpiCard title="Rejected Purchase Requests" value={k.rejectedPurchaseRequests} subtitle="Declined requisitions" icon={XCircle} to="/purchases/requests" />

            <KpiCard title="Total Purchase Orders" value={k.totalPurchaseOrders} subtitle="All PO commitments" icon={ShoppingBag} to="/purchases/orders" />
            <KpiCard title="Pending Purchase Orders" value={k.pendingPurchaseOrders} subtitle="Awaiting PO approval" icon={Clock} to="/purchases/approvals" />
            <KpiCard title="Orders in Progress" value={k.ordersInProgress} subtitle="Approved / sent / acknowledged" icon={Truck} to="/purchases/orders" />
            <KpiCard title="Partially Received Orders" value={k.partiallyReceivedOrders} subtitle="Open delivery balance" icon={PackageCheck} to="/purchases/receipts" />

            <KpiCard title="Fully Received Orders" value={k.fullyReceivedOrders} subtitle="Received / closed orders" icon={FileCheck} to="/purchases/orders" />
            <KpiCard title="Pending GRN Verification" value={k.pendingGrnVerification} subtitle="Challan QA queue in store" icon={AlertCircle} to="/inventory/grn" />
            <KpiCard title="Total Purchase Value" value={INR_CURRENCY.format(k.totalPurchaseValue)} subtitle="Cumulative active PO spend" icon={IndianRupee} to="/purchases/orders" />
            <KpiCard title="Monthly Purchase Value" value={INR_CURRENCY.format(k.monthlyPurchaseValue)} subtitle="Current calendar month" icon={IndianRupee} to="/purchases/reports" />

            <KpiCard title="Pending Supplier Bills" value={k.pendingSupplierBills} subtitle="Unpaid or partially paid bills" icon={FileText} to="/purchases/invoices" />
            <KpiCard title="Outstanding Payables" value={INR_CURRENCY.format(k.outstandingSupplierPayments)} subtitle="Due to suppliers (Finance AP)" icon={IndianRupee} to="/finance/supplier-payments" />
            <KpiCard title="Total Purchase Returns" value={k.totalPurchaseReturns} subtitle="Vendor returns & debit notes" icon={RotateCcw} to="/purchases/returns" />
            <KpiCard title="Cancelled POs" value={k.cancelledPurchaseOrders} subtitle="Voided purchase orders" icon={XCircle} to="/purchases/orders" />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Monthly Purchase vs Budget</CardTitle>
                <CardDescription>6-month PO commitment vs monthly budget run-rate (INR)</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d?.monthlyPurchaseOverview ?? []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="value" name="Actual PO Spend" fill="#0f2d56" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="budget" name="Budget Share" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Top Suppliers by Purchase Value</CardTitle>
                <CardDescription>Highest spend vendors across approved POs</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d?.supplierWisePurchase ?? []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="supplierName" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="value" name="Spend (INR)" fill="#0f2d56" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Category-wise Spend</CardTitle>
                <CardDescription>Procurement mix across elevator component categories</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {(d?.categoryWisePurchase ?? []).slice(0, 8).map((c) => (
                  <div key={c.categoryName} className="flex items-center justify-between border-b pb-2 text-sm last:border-b-0">
                    <span className="font-medium">{c.categoryName}</span>
                    <span className="font-mono font-semibold">{INR_CURRENCY.format(c.value)}</span>
                  </div>
                ))}
                {(d?.categoryWisePurchase ?? []).length === 0 && (
                  <p className="text-sm text-muted-foreground">No PO category spend recorded yet.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Department Spend vs Budget</CardTitle>
                <CardDescription>Department-level PO spend and allocated annual budgets</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {(d?.departmentWisePurchase ?? []).map((dep) => (
                  <div key={dep.departmentName} className="flex items-center justify-between border-b pb-2 text-sm last:border-b-0">
                    <span className="font-medium">{dep.departmentName}</span>
                    <span className="font-mono text-xs">
                      Spend: {INR_CURRENCY.format(dep.value)} / Budget: {INR_CURRENCY.format(dep.budget)}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Recent Purchase Orders</CardTitle>
                <CardDescription>Latest created & active supplier orders</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {(d?.recentActivities?.recentOrders ?? []).map((o) => (
                  <div key={o.id} className="flex items-center justify-between border-b pb-2 text-sm last:border-b-0">
                    <div>
                      <span className="font-mono text-xs font-semibold text-primary">{o.number}</span>
                      <span className="ml-2">{o.supplierName}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs">{INR_CURRENCY.format(Number(o.totalAmount))}</span>
                      <Badge variant={statusBadgeVariant(o.status)}>{formatStatusLabel(o.status)}</Badge>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Recent Purchase Requests & GRNs</CardTitle>
                <CardDescription>Latest requisitions and store material receipts</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {(d?.recentActivities?.recentRequests ?? []).map((r) => (
                  <div key={r.id} className="flex items-center justify-between border-b pb-2 text-sm last:border-b-0">
                    <div>
                      <span className="font-mono text-xs font-semibold">{r.number}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{r.summary}</span>
                    </div>
                    <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
