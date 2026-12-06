import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ReportDefinitionItem, ReportExecuteResponse } from '@revotek/shared';
import { Crown, Lock, Play, TrendingUp } from 'lucide-react';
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
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet, apiPost } from '@/lib/api/client';

export function CeoReportsPage() {
  const ceoLibraryQuery = useQuery({
    queryKey: ['reports', 'library', 'ceo'],
    queryFn: () =>
      apiGet<ReportDefinitionItem[]>('/reports/library', {
        category: 'ceo',
        pageSize: 50,
      }),
  });

  const scorecardQuery = useQuery({
    queryKey: ['reports', 'ceo', 'overall-scorecard'],
    queryFn: () =>
      apiPost<ReportExecuteResponse>('/reports/REP-CEO-001/execute', {
        page: 1,
        pageSize: 20,
        sortOrder: 'desc',
      }),
  });

  const incomeVsExpQuery = useQuery({
    queryKey: ['reports', 'ceo', 'income-vs-expense'],
    queryFn: () =>
      apiPost<ReportExecuteResponse>('/reports/REP-CEO-003/execute', {
        page: 1,
        pageSize: 12,
        sortOrder: 'asc',
      }),
  });

  if (ceoLibraryQuery.isLoading) {
    return <PageLoadingState rows={6} />;
  }

  if (ceoLibraryQuery.isError) {
    return (
      <ErrorState
        message={ceoLibraryQuery.error?.message ?? 'Failed to load CEO Executive Reports'}
        onRetry={() => void ceoLibraryQuery.refetch()}
      />
    );
  }

  const ceoReports = ceoLibraryQuery.data?.data ?? [];
  const scorecardSummary = scorecardQuery.data?.data.summary ?? [];
  const scorecardRows = scorecardQuery.data?.data.rows ?? [];
  const chartRows = (incomeVsExpQuery.data?.data.rows ?? []) as Array<{
    month: string;
    totalIncome: number;
    totalExpense: number;
    netVariance: number;
  }>;

  return (
    <div className="space-y-6">
      <PageHeader
        title="CEO Executive Business Reports"
        description="Consolidated cross-module financial, profitability, AMC retention, and MoM / Financial Year executive comparisons."
        actions={
          <Button asChild variant="outline">
            <Link to="/reports/dashboard">Report Analytics</Link>
          </Button>
        }
      />

      {/* Executive Scorecard KPI Strip */}
      {scorecardSummary.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {scorecardSummary.map((s) => (
            <Card key={s.label}>
              <CardContent className="pt-5">
                <p className="text-xs font-medium text-muted-foreground">{s.label}</p>
                <p className="mt-1 text-2xl font-bold text-primary">{s.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}

      {/* Live Financial Comparison Chart */}
      {chartRows.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 text-primary" />
              Recognized Income vs Operating Expenses
            </CardTitle>
            <CardDescription>
              Accounting-compliant trend excluding drafts, cancelled, and rejected documents.
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartRows}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip />
                <Legend />
                <Bar dataKey="totalIncome" name="Recognized Income (₹)" fill="#123B70" radius={[4, 4, 0, 0]} />
                <Bar dataKey="totalExpense" name="Approved Expenses (₹)" fill="#DC2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      ) : null}

      {/* Overall Performance Snapshot Table */}
      {scorecardRows.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Crown className="h-4 w-4 text-amber-500" />
              Overall Enterprise Performance Snapshot
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {scorecardRows.map((row) => (
              <div
                key={String(row.id ?? row.metric)}
                className="rounded-lg border border-border bg-muted/20 p-3"
              >
                <p className="text-xs font-medium text-muted-foreground">
                  {String(row.sourceModule ?? '')}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-foreground">
                  {String(row.metric ?? '')}
                </p>
                <p className="mt-1 text-lg font-bold text-primary">{String(row.value ?? '—')}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* All 15 CEO Executive Reports */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {ceoReports.map((rep) => (
          <Card key={rep.id} className="flex flex-col justify-between">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[11px] font-medium text-muted-foreground">
                  {rep.code}
                </span>
                <Badge variant="secondary" className="text-[10px]">
                  {rep.reportType.toUpperCase()}
                </Badge>
                {rep.isConfidential ? (
                  <Badge variant="warning" className="text-[10px]">
                    <Lock className="mr-1 h-2.5 w-2.5" aria-hidden="true" />
                    Confidential
                  </Badge>
                ) : null}
              </div>
              <CardTitle className="text-base">{rep.name}</CardTitle>
              <CardDescription className="text-xs">{rep.description}</CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              <Button asChild size="sm" className="w-full">
                <Link to={`/reports/view/${rep.id}`}>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Run Executive Report
                </Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
