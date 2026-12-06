import * as React from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { APP_CONSTANTS } from '@revotek/shared';
import { Download } from 'lucide-react';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
} from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { apiGet } from '@/lib/api/client';

interface ImportExportMonitorItem {
  id: string;
  source: 'report_export' | 'audit_activity';
  operationType: 'export' | 'import';
  module: string;
  title: string;
  format: string;
  status: string;
  actorName: string | null;
  fileSizeBytes: number | null;
  createdAt: string;
}

export function ImportExportMonitorPage() {
  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });

  const monitorQuery = useQuery({
    queryKey: ['admin', 'import-export', queryState],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<ImportExportMonitorItem[]>(
        '/admin/import-export',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
        },
        { signal },
      ),
  });

  const columns: DataTableColumn<ImportExportMonitorItem>[] = [
    {
      key: 'createdAt',
      header: 'Timestamp',
      exportValue: (r) => new Date(r.createdAt).toLocaleString(),
      render: (r) => (
        <span className="text-xs text-muted-foreground">
          {new Date(r.createdAt).toLocaleString()}
        </span>
      ),
    },
    {
      key: 'title',
      header: 'Operation / Report',
      exportValue: (r) => r.title,
      render: (r) => (
        <div className="flex items-center gap-2">
          <Download className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          <div>
            <p className="text-xs font-medium text-foreground">{r.title}</p>
            <p className="text-[11px] text-muted-foreground">{r.module}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'format',
      header: 'Type / Format',
      exportValue: (r) => `${r.operationType} (${r.format})`,
      render: (r) => (
        <Badge variant="outline" className="font-mono text-[11px]">
          {r.operationType.toUpperCase()} • {r.format}
        </Badge>
      ),
    },
    {
      key: 'actorName',
      header: 'Triggered By',
      exportValue: (r) => r.actorName ?? 'System',
      render: (r) => <span className="text-xs">{r.actorName ?? 'System'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => (
        <Badge
          variant={
            r.status === 'completed' || r.status === 'success'
              ? 'success'
              : r.status === 'failed'
                ? 'destructive'
                : 'secondary'
          }
        >
          {r.status}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Import & Export Monitor"
        description="Unified telemetry across ERP report exports, directory downloads, and bulk data operations."
      />

      <DataTable
        data={monitorQuery.data?.data ?? []}
        columns={columns}
        isLoading={monitorQuery.isLoading}
        isFetching={monitorQuery.isFetching}
        isError={monitorQuery.isError}
        errorMessage={monitorQuery.error?.message}
        onRetry={() => void monitorQuery.refetch()}
        onRefresh={() => void monitorQuery.refetch()}
        searchPlaceholder="Search operation, module, or user..."
        exportFilename="revotek-import-export-monitor"
        totalItems={monitorQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        emptyTitle="No import/export activity yet"
        emptyDescription="Generated PDF, Excel, and CSV exports will appear here automatically."
      />
    </div>
  );
}
