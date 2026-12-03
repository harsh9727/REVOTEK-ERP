import { useQuery } from '@tanstack/react-query';
import type { AmcDashboardSummary } from '@revotek/shared';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  IndianRupee,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Wrench,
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

const INR = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

function KpiTile({
  title,
  value,
  subtitle,
  icon: Icon,
}: {
  title: string;
  value: string | number;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Card>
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
}

export function AmcDashboardPage() {
  const dashQuery = useQuery({
    queryKey: ['amc', 'dashboard'],
    queryFn: ({ signal }) => apiGet<AmcDashboardSummary>('/amc/dashboard', undefined, { signal }),
  });

  if (dashQuery.isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="AMC Dashboard" description="Real-time elevator maintenance contracts, PM SLA & revenue analytics." />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  if (dashQuery.isError || !dashQuery.data?.data) {
    return (
      <div className="space-y-6">
        <PageHeader title="AMC Dashboard" description="Real-time elevator maintenance portfolio overview." />
        <ErrorState
          message={dashQuery.error?.message || 'Failed to load AMC dashboard'}
          onRetry={() => void dashQuery.refetch()}
        />
      </div>
    );
  }

  const d = dashQuery.data.data;
  const k = d.kpis;

  return (
    <div className="space-y-6">
      <PageHeader
        title="AMC Operations & Revenue Dashboard"
        description="Portfolio health, multi-elevator PM compliance, renewals pipeline, billing & contract profitability."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => void dashQuery.refetch()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </Button>
            <Button asChild size="sm">
              <Link to="/amc/contracts">Manage Contracts</Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiTile
          title="Active AMC Contracts"
          value={k.activeContracts}
          icon={ShieldCheck}
          subtitle={`${k.totalCoveredElevators} covered elevators • ${k.pendingApprovalContracts} pending approval`}
        />
        <KpiTile
          title="Active Portfolio Value"
          value={INR.format(k.activeContractValue)}
          icon={IndianRupee}
          subtitle={`Est. MRR: ${INR.format(k.monthlyRecurringRevenue)}`}
        />
        <KpiTile
          title="PM Visit Compliance"
          value={`${k.pmCompliancePercent}%`}
          icon={ClipboardCheck}
          subtitle={`${k.completedVisitsThisMonth} completed this month • ${k.overdueVisits} overdue`}
        />
        <KpiTile
          title="Expiring / Renewals"
          value={`${k.expiring30} (30d)`}
          icon={CalendarClock}
          subtitle={`60d: ${k.expiring60} • 90d: ${k.expiring90} • Rate: ${k.renewalRatePercent}%`}
        />
        <KpiTile
          title="Pending Service Visits"
          value={k.pendingVisits}
          icon={Wrench}
          subtitle={`${k.overdueVisits} overdue requiring urgent dispatch`}
        />
        <KpiTile
          title="Expired Contracts"
          value={k.expiredContracts}
          icon={AlertTriangle}
          subtitle="Open for win-back or renewal follow-up"
        />
        <KpiTile
          title="Pending AMC Billing"
          value={INR.format(k.pendingBillingAmount)}
          icon={TrendingUp}
          subtitle="Unbilled milestones + open receivables"
        />
        <KpiTile
          title="Collected This Month"
          value={INR.format(k.collectedAmountThisMonth)}
          icon={CheckCircle2}
          subtitle="Receipts recorded on AMC invoices"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Monthly PM & Service Visits Trend</CardTitle>
            <CardDescription>Scheduled vs completed vs missed elevator visits (6 months).</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.monthlyVisitsTrend}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="month" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip />
                <Legend />
                <Bar dataKey="scheduled" name="Scheduled" fill="#64748b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="completed" name="Completed" fill="#16a34a" radius={[4, 4, 0, 0]} />
                <Bar dataKey="missed" name="Missed" fill="#dc2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Monthly AMC Invoicing vs Collections</CardTitle>
            <CardDescription>Commercial invoices raised from AMC milestones vs payments received.</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={d.monthlyRevenueTrend}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                <XAxis dataKey="month" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip formatter={(val) => INR.format(Number(val ?? 0))} />
                <Legend />
                <Bar dataKey="invoiced" name="Invoiced" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="collected" name="Collected" fill="#0d9488" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle className="text-base">Expiring Within 60 Days</CardTitle>
              <CardDescription>Contracts needing proactive renewal follow-up</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/amc/renewals">Queue</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {d.upcomingExpirations.length === 0 ? (
              <p className="text-sm text-muted-foreground">No contracts expiring in the next 60 days.</p>
            ) : (
              d.upcomingExpirations.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-lg border border-border p-2.5 text-sm"
                >
                  <div>
                    <p className="font-mono text-xs font-semibold">{c.contractNumber}</p>
                    <p className="font-medium">{c.customerName}</p>
                    <p className="text-xs text-muted-foreground">
                      {c.siteName} • {c.elevatorCount} lifts
                    </p>
                  </div>
                  <div className="text-right">
                    <Badge variant={c.daysRemaining <= 15 ? 'destructive' : 'warning'}>
                      {c.daysRemaining}d left
                    </Badge>
                    <p className="mt-1 text-xs font-medium">{INR.format(Number(c.contractValue))}</p>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <div>
              <CardTitle className="text-base">Overdue Service Visits</CardTitle>
              <CardDescription>Scheduled visits past due date</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/amc/visits">All Visits</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {d.overdueVisitsList.length === 0 ? (
              <p className="text-sm text-muted-foreground">All scheduled AMC visits are on track.</p>
            ) : (
              d.overdueVisitsList.map((v) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between rounded-lg border border-destructive/30 bg-destructive/5 p-2.5 text-sm"
                >
                  <div>
                    <p className="font-mono text-xs font-semibold">
                      {v.visitNumber ?? v.contractNumber} • {v.elevatorCode ?? 'Site'}
                    </p>
                    <p className="font-medium">{v.siteName}</p>
                    <p className="text-xs text-muted-foreground">
                      Due: {v.scheduledDate} • {v.technicianName ?? 'Unassigned'}
                    </p>
                  </div>
                  <Badge variant="destructive">{v.status.toUpperCase()}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Technician AMC Workload & Profitability</CardTitle>
            <CardDescription>Top technician completion stats & high-margin contracts</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              {d.technicianWorkload.slice(0, 4).map((t) => (
                <div key={t.employeeId} className="flex items-center justify-between text-sm">
                  <span className="truncate font-medium">{t.technicianName}</span>
                  <span className="text-xs text-muted-foreground">
                    {t.completedVisits}/{t.assignedVisits} done
                    {t.overdueVisits > 0 ? ` (${t.overdueVisits} late)` : ''}
                  </span>
                </div>
              ))}
              {d.technicianWorkload.length === 0 ? (
                <p className="text-xs text-muted-foreground">No technician visits assigned yet.</p>
              ) : null}
            </div>
            <div className="border-t border-border pt-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                Top Profitable Contracts
              </p>
              <div className="space-y-1.5">
                {d.topProfitableContracts.slice(0, 4).map((p) => (
                  <div key={p.contractId} className="flex items-center justify-between text-xs">
                    <span className="truncate font-mono">
                      {p.contractNumber} ({p.customerName})
                    </span>
                    <span className="font-semibold text-emerald-700">{INR.format(p.netMargin)}</span>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
