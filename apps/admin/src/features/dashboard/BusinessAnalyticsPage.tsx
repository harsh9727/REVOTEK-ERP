import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { DashboardOverviewData } from '@revotek/shared';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { ApiClientError, apiGet } from '@/lib/api/client';
import { DashboardChartCard } from './DashboardCharts';
import { DashboardFilterBar, type DashboardFilterState } from './DashboardFilterBar';

export function BusinessAnalyticsPage() {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [filter, setFilter] = React.useState<DashboardFilterState>({
    preset: 'year',
    fromDate: todayStr,
    toDate: todayStr,
  });

  const canFetch =
    filter.preset !== 'custom' || Boolean(filter.fromDate && filter.toDate);

  const analyticsQuery = useQuery({
    queryKey: ['dashboard', 'analytics', filter],
    enabled: canFetch,
    queryFn: () =>
      apiGet<DashboardOverviewData>('/dashboard/overview', {
        preset: filter.preset,
        ...(filter.preset === 'custom'
          ? { fromDate: filter.fromDate, toDate: filter.toDate }
          : {}),
      }),
  });

  if (analyticsQuery.isLoading) {
    return <PageLoadingState rows={6} />;
  }

  if (analyticsQuery.isError) {
    return (
      <ErrorState
        message={analyticsQuery.error.message}
        requestId={
          analyticsQuery.error instanceof ApiClientError
            ? analyticsQuery.error.requestId
            : undefined
        }
        onRetry={() => void analyticsQuery.refetch()}
      />
    );
  }

  const data = analyticsQuery.data?.data;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Business Analytics"
        description="Cross-functional revenue, expenses, CRM conversion, workforce, task SLA, AMC, and inventory charts."
      />

      <DashboardFilterBar
        filter={filter}
        resolvedRange={data.range}
        isFetching={analyticsQuery.isFetching}
        onChange={setFilter}
        onRefresh={() => void analyticsQuery.refetch()}
      />

      <section className="grid gap-4 lg:grid-cols-2">
        {data.charts.map((dataset) => (
          <DashboardChartCard key={dataset.key} dataset={dataset} />
        ))}
      </section>
    </div>
  );
}
