import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ReportExportItem } from '@revotek/shared';
import { Download, RefreshCw } from 'lucide-react';
import { DataTable, type DataTableColumn, type DataTableQueryState } from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { apiGet, apiGetBlob } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

type ExportRow = ReportExportItem & Record<string, unknown>;

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ExportHistoryPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const isCeo = user?.roles.some((r) => r.code === 'ceo_super_admin') ?? false;
  const canDownload = (requestedByUserId: string) => isCeo || requestedByUserId === user?.id;
  const [downloadingId, setDownloadingId] = React.useState<string | null>(null);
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

  const exportsQuery = useQuery({
    queryKey: ['reports', 'exports', queryState.page, queryState.pageSize],
    queryFn: () =>
      apiGet<ReportExportItem[]>('/reports/exports', {
        page: queryState.page,
        pageSize: queryState.pageSize,
      }),
  });

  const handleDownload = async (item: ReportExportItem) => {
    setDownloadingId(item.id);
    try {
      const { blob, filename } = await apiGetBlob(`/reports/exports/${item.id}/download`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || item.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast({ title: `Downloaded ${item.fileName}`, variant: 'success' });
      void exportsQuery.refetch();
    } catch (err) {
      toast({
        title: 'Download failed',
        description: err instanceof Error ? err.message : 'Unable to download export file',
        variant: 'error',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const rows: ExportRow[] = React.useMemo(
    () => (exportsQuery.data?.data ?? []).map((r) => ({ ...r })),
    [exportsQuery.data?.data],
  );

  const columns: DataTableColumn<ExportRow>[] = [
    {
      key: 'fileName',
      header: 'File Name',
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.fileName}</p>
          <p className="text-xs text-muted-foreground">
            {r.reportCode} • {r.reportName}
          </p>
        </div>
      ),
    },
    {
      key: 'exportFormat',
      header: 'Format',
      render: (r) => <Badge variant="outline">{r.exportFormat.toUpperCase()}</Badge>,
    },
    {
      key: 'exportScope',
      header: 'Scope',
      render: (r) => <span className="capitalize text-xs">{r.exportScope.replaceAll('_', ' ')}</span>,
    },
    {
      key: 'fileSizeBytes',
      header: 'Size',
      render: (r) => <span className="font-mono text-xs">{formatBytes(r.fileSizeBytes)}</span>,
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
      key: 'requestedByName',
      header: 'Requested By',
      render: (r) => <span>{r.requestedByName ?? '—'}</span>,
    },
    {
      key: 'downloadCount',
      header: 'Downloads',
      render: (r) => <span className="font-mono text-xs">{r.downloadCount}</span>,
    },
    {
      key: 'createdAt',
      header: 'Generated At',
      render: (r) => <span className="text-xs">{new Date(r.createdAt).toLocaleString()}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Export History"
        description="Track synchronous and background report exports with secure download links."
        actions={
          <Button type="button" variant="outline" onClick={() => void exportsQuery.refetch()}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh Status
          </Button>
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        isLoading={exportsQuery.isLoading}
        isError={exportsQuery.isError}
        errorMessage={exportsQuery.error?.message}
        onRetry={() => void exportsQuery.refetch()}
        queryState={queryState}
        onQueryChange={setQueryState}
        totalItems={exportsQuery.data?.meta?.pagination?.totalItems ?? rows.length}
        exportFilename="revotek-export-history"
        renderRowActions={(row) => (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={
              row.status !== 'completed' || downloadingId === row.id || !canDownload(row.requestedByUserId)
            }
            title={
              canDownload(row.requestedByUserId)
                ? undefined
                : 'Only the person who created this export can download it'
            }
            onClick={() => void handleDownload(row)}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {downloadingId === row.id ? 'Downloading...' : 'Download'}
          </Button>
        )}
        emptyTitle="No report exports yet"
        emptyDescription="Generate a PDF, Excel, or CSV export from any report to see it here."
      />
    </div>
  );
}
