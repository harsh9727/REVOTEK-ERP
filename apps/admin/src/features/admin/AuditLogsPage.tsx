import * as React from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { APP_CONSTANTS, type AuditLogItem } from '@revotek/shared';
import { Download } from 'lucide-react';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { apiGet, apiGetBlob } from '@/lib/api/client';

function formatJsonBlock(data: unknown): string {
  if (data === null || data === undefined) return 'None';
  try {
    return JSON.stringify(data, null, 2);
  } catch {
    return String(data);
  }
}

export function AuditLogsPage() {
  const { toast } = useToast();
  const [viewing, setViewing] = React.useState<AuditLogItem | null>(null);
  const [exportingCsv, setExportingCsv] = React.useState(false);
  const handleRecordDownload = useRecordDownload();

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
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    module: '',
    action: '',
    entityType: '',
    requestId: '',
  });

  const logsQuery = useQuery({
    queryKey: ['admin', 'audit-logs', queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<AuditLogItem[]>(
        '/admin/audit-logs',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          module: typeof filterValues.module === 'string' && filterValues.module ? filterValues.module : undefined,
          action: typeof filterValues.action === 'string' && filterValues.action ? filterValues.action : undefined,
          entityType:
            typeof filterValues.entityType === 'string' && filterValues.entityType
              ? filterValues.entityType
              : undefined,
          requestId:
            typeof filterValues.requestId === 'string' && filterValues.requestId
              ? filterValues.requestId
              : undefined,
          dateFrom: queryState.fromDate || undefined,
          dateTo: queryState.toDate || undefined,
        },
        { signal },
      ),
  });

  const handleExportCsv = async () => {
    try {
      setExportingCsv(true);
      const params = new URLSearchParams();
      if (queryState.search) params.set('search', queryState.search);
      if (typeof filterValues.module === 'string' && filterValues.module) params.set('module', filterValues.module);
      if (typeof filterValues.action === 'string' && filterValues.action) params.set('action', filterValues.action);
      if (typeof filterValues.entityType === 'string' && filterValues.entityType) params.set('entityType', filterValues.entityType);
      if (queryState.fromDate) params.set('dateFrom', queryState.fromDate);
      if (queryState.toDate) params.set('dateTo', queryState.toDate);

      const { blob, filename } = await apiGetBlob(`/admin/audit-logs/export?${params.toString()}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename ?? 'revotek-audit-logs.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Audit export downloaded');
    } catch (err) {
      toast.error('Export failed', err instanceof Error ? err.message : 'Unable to export audit logs.');
    } finally {
      setExportingCsv(false);
    }
  };

  const columns: DataTableColumn<AuditLogItem>[] = [
    {
      key: 'createdAt',
      header: 'Timestamp',
      exportValue: (r) => r.createdAt,
      render: (r) => <span className="font-mono text-xs">{r.createdAt.slice(0, 19).replace('T', ' ')}</span>,
    },
    {
      key: 'actorEmail',
      header: 'Actor',
      exportValue: (r) => r.actorEmail ?? 'System',
      render: (r) => (
        <div>
          <p className="text-xs font-medium">{r.actorName ?? 'System'}</p>
          <p className="text-[11px] text-muted-foreground">{r.actorEmail ?? '—'}</p>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      exportValue: (r) => r.action,
      render: (r) => (
        <div className="space-y-0.5">
          <Badge variant="outline" className="font-mono text-[11px]">
            {r.action}
          </Badge>
          {r.module ? <p className="text-[10px] text-muted-foreground">{r.module}</p> : null}
        </div>
      ),
    },
    { key: 'entityType', header: 'Entity', exportValue: (r) => r.entityType, render: (r) => r.entityType },
    { key: 'entityId', header: 'Entity ID', exportValue: (r) => r.entityId ?? '', render: (r) => <span className="font-mono text-xs">{r.entityId ?? '—'}</span> },
    { key: 'ipAddress', header: 'IP Address', exportValue: (r) => r.ipAddress ?? '', render: (r) => <span className="font-mono text-xs">{r.ipAddress ?? '—'}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Logs"
        description="Append-only security and operational change trail across authentication, approvals, payroll, stock, and settings."
      />

      <DataTable
        data={logsQuery.data?.data ?? []}
        columns={columns}
        isLoading={logsQuery.isLoading}
        isFetching={logsQuery.isFetching}
        isError={logsQuery.isError}
        errorMessage={logsQuery.error?.message}
        onRetry={() => void logsQuery.refetch()}
        onRefresh={() => void logsQuery.refetch()}
        searchPlaceholder="Search action, actor, entity ID, or request ID..."
        enableDateRange
        filterConfig={[
          { key: 'module', label: 'Module', type: 'text', placeholder: 'e.g. admin, hr, finance' },
          { key: 'action', label: 'Action', type: 'text', placeholder: 'e.g. users., login, export' },
          { key: 'entityType', label: 'Entity Type', type: 'text', placeholder: 'e.g. employee, role' },
          { key: 'requestId', label: 'Request ID', type: 'text', placeholder: 'Exact trace ID' },
        ]}
        filterValues={filterValues}
        onFilterValuesChange={(next) => {
          setFilterValues(next);
          setQueryState((prev) => ({ ...prev, page: 1 }));
        }}
        canExport={false}
        toolbarActions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={exportingCsv}
            onClick={() => void handleExportCsv()}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {exportingCsv ? 'Exporting...' : 'Export CSV'}
          </Button>
        }
        crudActions={{
          onView: (r) => setViewing(r),
          onDownload: (r, format) =>
            handleRecordDownload('audit_log', r.id, format, `AuditLog_${r.action}_${r.id.slice(0, 8)}`),
        }}
        totalItems={logsQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        emptyTitle="No audit events recorded"
      />

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `Audit Event: ${viewing.action}` : 'Audit Log'}
        subtitle={viewing?.createdAt}
        maxWidthClassName="sm:max-w-3xl"
        badge={viewing ? <Badge variant="outline">{viewing.entityType}</Badge> : null}
        sections={
          viewing
            ? [
                {
                  title: 'Event Metadata',
                  fields: [
                    { label: 'Actor Name', value: viewing.actorName ?? 'System' },
                    { label: 'Actor Email', value: viewing.actorEmail },
                    { label: 'Action', value: viewing.action },
                    { label: 'Entity Type', value: viewing.entityType },
                    { label: 'Entity ID', value: viewing.entityId },
                    { label: 'IP Address', value: viewing.ipAddress },
                    { label: 'Request ID', value: viewing.requestId, span: 2 },
                  ],
                },
              ]
            : []
        }
      >
        {viewing && (viewing.beforeData !== undefined || viewing.afterData !== undefined) ? (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-border bg-muted/20 p-3">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Before State
              </h4>
              <pre className="max-h-60 overflow-auto rounded bg-background p-2.5 text-[11px] text-foreground">
                {formatJsonBlock(viewing.beforeData)}
              </pre>
            </div>
            <div className="rounded-lg border border-border bg-muted/20 p-3">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                After State
              </h4>
              <pre className="max-h-60 overflow-auto rounded bg-background p-2.5 text-[11px] text-foreground">
                {formatJsonBlock(viewing.afterData)}
              </pre>
            </div>
          </div>
        ) : null}
      </RecordDetailDialog>
    </div>
  );
}
