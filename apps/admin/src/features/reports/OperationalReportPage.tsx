import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ReportDataset, ReportDomain } from '@revotek/shared';
import { Download } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { apiGet } from '@/lib/api/client';

type ReportRow = Record<string, string | number> & { id: string };

export function OperationalReportPage({ domain }: { domain: ReportDomain }) {
  const reportQuery = useQuery({
    queryKey: ['reports', domain],
    queryFn: () => apiGet<ReportDataset>(`/reports/${domain}`),
  });

  const dataset = reportQuery.data?.data;

  const rows: ReportRow[] = React.useMemo(
    () => (dataset?.rows ?? []).map((r, idx) => ({ ...r, id: `${domain}-${idx}` })),
    [dataset, domain],
  );

  const columns: DataTableColumn<ReportRow>[] = React.useMemo(
    () =>
      (dataset?.columns ?? []).map((col) => ({
        key: col.key,
        header: col.header,
        exportValue: (row) => String(row[col.key] ?? ''),
        render: (row) => <span>{String(row[col.key] ?? '—')}</span>,
      })),
    [dataset],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={dataset?.title ?? `${domain.toUpperCase()} Report`}
        description={
          dataset?.description ??
          'Filterable operational register with Excel, CSV, Print, and PDF executive export.'
        }
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => window.open(`/api/v1/reports/${domain}/pdf`, '_blank', 'noopener,noreferrer')}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export PDF
          </Button>
        }
      />

      {dataset?.summary && dataset.summary.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {dataset.summary.map((s) => (
            <Card key={s.label}>
              <CardContent className="pt-5">
                <p className="text-xs font-medium text-muted-foreground">{s.label}</p>
                <p className="mt-1 text-xl font-bold text-foreground">{s.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}

      <DataTable
        data={rows}
        columns={columns}
        isLoading={reportQuery.isLoading}
        isError={reportQuery.isError}
        errorMessage={reportQuery.error?.message}
        onRetry={() => void reportQuery.refetch()}
        onRefresh={() => void reportQuery.refetch()}
        exportFilename={`revotek-${domain}-report`}
        emptyTitle="No report records available"
        emptyDescription="Records created in this module will automatically appear in this report."
      />
    </div>
  );
}
