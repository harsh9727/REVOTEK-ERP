import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { DashboardPeriodPreset, FinanceDashboardSummary } from '@revotek/shared';
import { DASHBOARD_PERIOD_PRESETS } from '@revotek/shared';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Building2,
  CreditCard,
  IndianRupee,
  Info,
  Receipt,
  RefreshCw,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ErrorState, PageHeader } from '@/components/shared/StateViews';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiGet } from '@/lib/api/client';
import { formatInr, formatStatusLabel } from './finance-helpers';

const PIE_COLORS = ['#0f2d56', '#1e40af', '#0284c7', '#059669', '#d97706', '#dc2626', '#64748b'];

interface KpiCardProps {
  title: string;
  value: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  to: string;
  tone?: 'default' | 'positive' | 'negative' | 'warning';
}

function FinanceKpiCard({ title, value, subtitle, icon: Icon, to, tone = 'default' }: KpiCardProps) {
  const toneClass =
    tone === 'positive'
      ? 'text-emerald-700'
      : tone === 'negative'
        ? 'text-destructive'
        : tone === 'warning'
          ? 'text-amber-700'
          : 'text-foreground';

  return (
    <Link to={to} className="block transition-transform hover:-translate-y-0.5">
      <Card className="h-full border-border/80 hover:border-primary/40 hover:shadow-sm">
        <CardContent className="flex items-start justify-between p-4">
          <div className="min-w-0 space-y-1">
            <p className="truncate text-xs font-medium text-muted-foreground">{title}</p>
            <p className={`truncate font-mono text-lg font-bold tracking-tight ${toneClass}`}>
              {value}
            </p>
            <p className="truncate text-[11px] text-muted-foreground">{subtitle}</p>
          </div>
          <div className="ml-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Icon className="h-4 w-4" />
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}

export function FinanceDashboardPage() {
  const [period, setPeriod] = React.useState<DashboardPeriodPreset>('this_fy');
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');

  const dashQuery = useQuery({
    queryKey: ['finance', 'dashboard', period, fromDate, toDate],
    queryFn: ({ signal }) =>
      apiGet<FinanceDashboardSummary>(
        '/finance/dashboard',
        {
          period,
          fromDate: period === 'custom' && fromDate ? fromDate : undefined,
          toDate: period === 'custom' && toDate ? toDate : undefined,
        },
        { signal },
      ),
  });

  const d = dashQuery.data?.data;
  const k = d?.kpis;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Finance Dashboard"
        description="Live company financial control center across sales invoices, non-invoice income, expenses, collections, payables, cash & bank balances, and P&L."
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => void dashQuery.refetch()}
            disabled={dashQuery.isFetching}
          >
            <RefreshCw className={`mr-1.5 h-4 w-4 ${dashQuery.isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Period Filter</label>
            <select
              className="w-full rounded-md border bg-background px-3 py-1.5 text-sm"
              value={period}
              onChange={(e) => setPeriod(e.target.value as DashboardPeriodPreset)}
            >
              {DASHBOARD_PERIOD_PRESETS.map((p) => (
                <option key={p} value={p}>
                  {formatStatusLabel(p)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">From Date</label>
            <input
              type="date"
              className="w-full rounded-md border bg-background px-3 py-1.5 text-sm"
              value={period === 'custom' ? fromDate : (d?.range.fromDate ?? '')}
              disabled={period !== 'custom'}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">To Date</label>
            <input
              type="date"
              className="w-full rounded-md border bg-background px-3 py-1.5 text-sm"
              value={period === 'custom' ? toDate : (d?.range.toDate ?? '')}
              disabled={period !== 'custom'}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
          <div className="flex flex-col justify-end">
            <div className="rounded-md border bg-muted/40 px-3 py-1.5 text-xs">
              <span className="text-muted-foreground">Active FY: </span>
              <span className="font-mono font-semibold">{d?.range.financialYear ?? 'FY2026-27'}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {d?.accountingBasis && (
        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="flex items-start gap-3 p-3.5 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div className="space-y-0.5">
              <p className="font-semibold text-foreground">
                Accounting Basis: Indian Accrual Reporting + Live Cash/Bank Tracking
              </p>
              <p>{d.accountingBasis.revenueBasisNote}</p>
              <p>{d.accountingBasis.profitBasisNote}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {dashQuery.isError ? (
        <ErrorState
          message={dashQuery.error?.message || 'Unable to load Finance Dashboard'}
          onRetry={() => void dashQuery.refetch()}
        />
      ) : dashQuery.isLoading || !k ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 14 }).map((_, idx) => (
            <Skeleton key={idx} className="h-24 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <>
          {/* 14 Required Dashboard KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <FinanceKpiCard
              title="Total Revenue"
              value={formatInr(k.totalRevenue)}
              subtitle="Billed invoices + non-invoice income"
              icon={IndianRupee}
              to="/finance/sales-invoices"
              tone="positive"
            />
            <FinanceKpiCard
              title="Total Expenses"
              value={formatInr(k.totalExpenses)}
              subtitle="Approved expenses + supplier bills"
              icon={Receipt}
              to="/finance/expenses"
            />
            <FinanceKpiCard
              title="Total Income (Direct)"
              value={formatInr(k.totalIncome)}
              subtitle="Approved non-invoice income"
              icon={TrendingUp}
              to="/finance/income"
            />
            <FinanceKpiCard
              title="Net Profit / Loss"
              value={formatInr(k.netProfitLoss)}
              subtitle={k.netProfitLoss >= 0 ? 'Operating surplus (selected period)' : 'Operating deficit'}
              icon={k.netProfitLoss >= 0 ? ArrowUpRight : ArrowDownRight}
              to="/finance/reports"
              tone={k.netProfitLoss >= 0 ? 'positive' : 'negative'}
            />

            <FinanceKpiCard
              title="Total Payments Received"
              value={formatInr(k.totalPaymentsReceived)}
              subtitle="Cash collected from customers"
              icon={Wallet}
              to="/finance/customer-payments"
              tone="positive"
            />
            <FinanceKpiCard
              title="Total Payments Made"
              value={formatInr(k.totalPaymentsMade)}
              subtitle="Vendor payouts disbursed"
              icon={CreditCard}
              to="/finance/supplier-payments"
            />
            <FinanceKpiCard
              title="Customer Outstanding"
              value={formatInr(k.customerOutstanding)}
              subtitle="Open Accounts Receivable balance"
              icon={IndianRupee}
              to="/finance/receivables"
              tone="warning"
            />
            <FinanceKpiCard
              title="Supplier Outstanding"
              value={formatInr(k.supplierOutstanding)}
              subtitle="Open Accounts Payable balance"
              icon={IndianRupee}
              to="/finance/payables"
              tone="warning"
            />

            <FinanceKpiCard
              title="Cash in Hand"
              value={formatInr(k.cashInHand)}
              subtitle="Live ledger cash balance"
              icon={Banknote}
              to="/finance/cash-bank"
            />
            <FinanceKpiCard
              title="Total Bank Balance"
              value={formatInr(k.totalBankBalance)}
              subtitle="All active bank accounts"
              icon={Building2}
              to="/finance/cash-bank"
            />
            <FinanceKpiCard
              title="Overdue Receivables"
              value={formatInr(k.overdueReceivables)}
              subtitle="Past due customer invoices"
              icon={AlertCircle}
              to="/finance/receivables"
              tone={k.overdueReceivables > 0 ? 'negative' : 'default'}
            />
            <FinanceKpiCard
              title="Overdue Payables"
              value={formatInr(k.overduePayables)}
              subtitle="Past due supplier bills"
              icon={AlertCircle}
              to="/finance/payables"
              tone={k.overduePayables > 0 ? 'negative' : 'default'}
            />

            <FinanceKpiCard
              title="Current Month Revenue"
              value={formatInr(k.currentMonthRevenue)}
              subtitle="MTD recognized revenue"
              icon={IndianRupee}
              to="/finance/sales-invoices"
            />
            <FinanceKpiCard
              title="Current Month Expenses"
              value={formatInr(k.currentMonthExpenses)}
              subtitle="MTD expenses & supplier bills"
              icon={Receipt}
              to="/finance/expenses"
            />
          </div>

          {/* Charts Grid: all 10 requested analytical views */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Monthly Revenue vs Expenses</CardTitle>
                <CardDescription>Recognized revenue against operating expenses & vendor bills</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d?.charts.monthlyRevenueVsExpenses ?? []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="revenue" name="Revenue" fill="#0f2d56" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="expenses" name="Expenses" fill="#dc2626" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Income vs Expense Trend</CardTitle>
                <CardDescription>Direct non-invoice income vs approved expense trend</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={d?.charts.incomeVsExpenseTrend ?? []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="income" name="Direct Income" stroke="#059669" strokeWidth={2} />
                    <Line type="monotone" dataKey="expense" name="Expenses" stroke="#d97706" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Profit & Loss Chart</CardTitle>
                <CardDescription>Monthly Net Operating Profit / Loss trajectory</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={d?.charts.profitLossSeries ?? []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Area type="monotone" dataKey="netProfit" name="Net Profit / Loss" stroke="#0f2d56" fill="#0f2d56" fillOpacity={0.18} />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Cash Flow Chart</CardTitle>
                <CardDescription>Actual cash collected vs supplier payments disbursed</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d?.charts.cashFlowSeries ?? []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="inflow" name="Cash Inflow" fill="#059669" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="outflow" name="Cash Outflow" fill="#64748b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Payment Collection Trend</CardTitle>
                <CardDescription>Monthly billed invoices vs collections received</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d?.charts.paymentCollectionTrend ?? []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="billed" name="Billed Invoices" fill="#1e40af" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="collected" name="Collected" fill="#059669" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>AMC Revenue vs Installation Revenue</CardTitle>
                <CardDescription>Revenue segmentation across elevator lifecycle lines</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={d?.charts.amcVsInstallationRevenue ?? []}
                      dataKey="revenue"
                      nameKey="segment"
                      cx="50%"
                      cy="50%"
                      outerRadius={88}
                      label
                    >
                      {(d?.charts.amcVsInstallationRevenue ?? []).map((_, index) => (
                        <Cell key={index} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Expense Category Breakdown</CardTitle>
                <CardDescription>Top cost drivers in the selected reporting window</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={(d?.charts.expenseCategoryBreakdown ?? []).slice(0, 8)} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis dataKey="categoryName" type="category" width={120} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="total" name="Amount (INR)" fill="#0f2d56" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Department-wise Expenses</CardTitle>
                <CardDescription>Approved direct and payroll expenses grouped by department</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={(d?.charts.departmentWiseExpenses ?? []).slice(0, 8)}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="departmentName" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="total" name="Expenses (INR)" fill="#0284c7" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Customer Outstanding Analysis</CardTitle>
                <CardDescription>Top receivable balances with overdue exposure</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {(d?.charts.customerOutstandingAnalysis ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No open customer receivables.</p>
                ) : (
                  (d?.charts.customerOutstandingAnalysis ?? []).map((row) => (
                    <div key={row.customerName} className="flex items-center justify-between border-b pb-2 text-sm last:border-b-0">
                      <span className="truncate font-medium">{row.customerName}</span>
                      <span className="font-mono text-xs">
                        Total: {formatInr(row.outstanding)}
                        {row.overdue > 0 && (
                          <span className="ml-2 text-destructive">(Overdue: {formatInr(row.overdue)})</span>
                        )}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Supplier Outstanding Analysis</CardTitle>
                <CardDescription>Top accounts payable exposure across vendors</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {(d?.charts.supplierOutstandingAnalysis ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No open supplier payables.</p>
                ) : (
                  (d?.charts.supplierOutstandingAnalysis ?? []).map((row) => (
                    <div key={row.supplierName} className="flex items-center justify-between border-b pb-2 text-sm last:border-b-0">
                      <span className="truncate font-medium">{row.supplierName}</span>
                      <span className="font-mono text-xs">
                        Total: {formatInr(row.outstanding)}
                        {row.overdue > 0 && (
                          <span className="ml-2 text-destructive">(Overdue: {formatInr(row.overdue)})</span>
                        )}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
