import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { FINANCE_REPORT_TYPES, type FinanceReportDataset, type FinanceReportType } from '@revotek/shared';
import { FileDown, Printer, RefreshCw } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { apiGet } from '@/lib/api/client';
import { formatStatusLabel } from './finance-helpers';

export function FinanceReportsPage() {
  const [reportType, setReportType] = React.useState<FinanceReportType>('profit_loss');
  const [fromDate, setFromDate] = React.useState('2026-04-01');
  const [toDate, setToDate] = React.useState(new Date().toISOString().slice(0, 10));

  const reportQuery = useQuery({
    queryKey: ['finance', 'reports', reportType, fromDate, toDate],
    queryFn: ({ signal }) =>
      apiGet<FinanceReportDataset>(
        '/finance/reports',
        { reportType, fromDate, toDate },
        { signal },
      ),
  });

  const rep = reportQuery.data?.data;
  const rowsWithId = React.useMemo(
    () => (rep?.rows ?? []).map((r, idx) => ({ ...r, id: `${reportType}-${idx}` })),
    [rep?.rows, reportType],
  );

  const columns: DataTableColumn<Record<string, string | number> & { id: string }>[] = React.useMemo(
    () =>
      (rep?.columns ?? []).map((col) => ({
        key: col.key,
        header: col.header,
        exportValue: (r) => String(r[col.key] ?? ''),
        render: (r) => <span className="text-xs">{String(r[col.key] ?? '—')}</span>,
      })),
    [rep?.columns],
  );

  function exportCsv() {
    if (!rep) return;
    const header = rep.columns.map((c) => `"${c.header}"`).join(',');
    const body = rep.rows
      .map((r) => rep.columns.map((c) => `"${String(r[c.key] ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([`${header}\n${body}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `revotek-${rep.reportType}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financial Reports"
        description="25 database-driven financial statements, ledgers, GST summaries, ageing schedules, and AMC/Project profitability reports."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => void reportQuery.refetch()} disabled={reportQuery.isFetching}>
              <RefreshCw className={`mr-1.5 h-4 w-4 ${reportQuery.isFetching ? 'animate-spin' : ''}`} /> Refresh
            </Button>
            <Button type="button" variant="outline" onClick={() => window.print()}>
              <Printer className="mr-1.5 h-4 w-4" /> Print
            </Button>
            {rep && (
              <Button type="button" onClick={exportCsv}>
                <FileDown className="mr-1.5 h-4 w-4" /> Export CSV
              </Button>
            )}
          </div>
        }
      />

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Report Type (25 Reports)</label>
            <select
              className="w-full rounded-md border bg-background px-3 py-1.5 text-sm"
              value={reportType}
              onChange={(e) => setReportType(e.target.value as FinanceReportType)}
            >
              {FINANCE_REPORT_TYPES.map((rt) => (
                <option key={rt} value={rt}>{formatStatusLabel(rt)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">From Date</label>
            <input type="date" className="w-full rounded-md border bg-background px-3 py-1.5 text-sm" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">To Date</label>
            <input type="date" className="w-full rounded-md border bg-background px-3 py-1.5 text-sm" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      {rep && (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            {rep.summary.map((s) => (
              <Card key={s.label}>
                <CardContent className="p-3.5">
                  <p className="text-xs text-muted-foreground">{s.label}</p>
                  <p className="font-mono text-base font-bold">{s.value}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <DataTable
            data={rowsWithId}
            columns={columns}
            isLoading={reportQuery.isLoading}
            isError={reportQuery.isError}
            errorMessage={reportQuery.error?.message}
            onRetry={() => void reportQuery.refetch()}
            exportFilename={`revotek-${rep.reportType}`}
            emptyTitle="No rows matched for the selected period"
          />
        </>
      )}
    </div>
  );
}
