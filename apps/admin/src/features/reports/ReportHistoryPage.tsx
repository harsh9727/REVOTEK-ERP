import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { REPORT_CATEGORY_LABELS, type ReportExecutionItem } from '@revotek/shared';
import { Play, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DataTable, type DataTableColumn, type DataTableQueryState } from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { apiGet } from '@/lib/api/client';

type ExecutionRow = ReportExecutionItem & Record<string, unknown>;

export function ReportHistoryPage() {
  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: 25,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });

  const execQuery = useQuery({
    queryKey: ['reports', 'executions', queryState.page, queryState.pageSize],
    queryFn: () =>
      apiGet<ReportExecutionItem[]>('/reports/executions', {
        page: queryState.page,
        pageSize: queryState.pageSize,
      }),
  });

  const rows: ExecutionRow[] = React.useMemo(
    () => (execQuery.data?.data ?? []).map((r) => ({ ...r })),
    [execQuery.data?.data],
  );

  const columns: DataTableColumn<ExecutionRow>[] = [
    {
      key: 'reportName',
      header: 'Report',
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.reportName}</p>
          <p className="text-xs text-muted-foreground">
            {r.reportCode} • {REPORT_CATEGORY_LABELS[r.category] ?? r.category}
          </p>
        </div>
      ),
    },
    {
      key: 'triggerType',
      header: 'Trigger',
      render: (r) => <Badge variant="secondary">{r.triggerType.toUpperCase()}</Badge>,
    },
    {
      key: 'executedByName',
      header: 'Executed By',
      render: (r) => <span>{r.executedByName ?? 'System'}</span>,
    },
    {
      key: 'recordCount',
      header: 'Rows',
      render: (r) => <span className="font-mono text-xs">{r.recordCount}</span>,
    },
    {
      key: 'durationMs',
      header: 'Duration',
      render: (r) => <span className="font-mono text-xs">{r.durationMs ?? 0} ms</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <Badge
          variant={
            r.status === 'completed'
              ? 'success'
              : r.status === 'failed'
                ? 'destructive'
                : 'warning'
          }
        >
          {r.status.toUpperCase()}
        </Badge>
      ),
    },
    {
      key: 'createdAt',
      header: 'Executed At',
      render: (r) => <span className="text-xs">{new Date(r.createdAt).toLocaleString()}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Report Execution History"
        description="Audit trail of manual, API, and scheduled report runs across all ERP modules."
        actions={
          <Button type="button" variant="outline" onClick={() => void execQuery.refetch()}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        isLoading={execQuery.isLoading}
        isError={execQuery.isError}
        errorMessage={execQuery.error?.message}
        onRetry={() => void execQuery.refetch()}
        queryState={queryState}
        onQueryChange={setQueryState}
        totalItems={execQuery.data?.meta?.pagination?.totalItems ?? rows.length}
        exportFilename="revotek-report-execution-history"
        renderRowActions={(row) => (
          <Button asChild size="sm" variant="outline">
            <Link to={`/reports/view/${row.reportId}`}>
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Open Report
            </Link>
          </Button>
        )}
        emptyTitle="No report executions logged yet"
        emptyDescription="Run any report from the Library or Dashboard to see execution history."
      />
    </div>
  );
}
