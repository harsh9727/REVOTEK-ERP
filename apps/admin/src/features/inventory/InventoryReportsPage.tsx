import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  INVENTORY_REPORT_TYPES,
  type InventoryReportResult,
  type WarehouseItem,
} from '@revotek/shared';
import { Download, RefreshCw } from 'lucide-react';
import { ErrorState, PageHeader } from '@/components/shared/StateViews';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiGet } from '@/lib/api/client';
import { downloadCsvFile, formatStatusLabel } from './inventory-helpers';

export function InventoryReportsPage() {
  const [reportType, setReportType] =
    React.useState<(typeof INVENTORY_REPORT_TYPES)[number]>('current_stock');
  const [warehouseId, setWarehouseId] = React.useState<string>('all');
  const [fromDate, setFromDate] = React.useState<string>('');
  const [toDate, setToDate] = React.useState<string>('');

  const warehousesQuery = useQuery({
    queryKey: ['inventory', 'warehouses'],
    queryFn: () => apiGet<WarehouseItem[]>('/inventory/warehouses'),
  });

  const reportQuery = useQuery({
    queryKey: ['inventory', 'reports', reportType, warehouseId, fromDate, toDate],
    queryFn: ({ signal }) =>
      apiGet<InventoryReportResult>(
        '/inventory/reports',
        {
          reportType,
          warehouseId: warehouseId !== 'all' ? warehouseId : undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
        },
        { signal },
      ),
  });

  const report = reportQuery.data?.data;
  const warehouses = warehousesQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory Reports"
        description="29 real-time operational, valuation, procurement, AMC spare usage, warranty, and audit ledger reports."
        actions={
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void reportQuery.refetch()}
              disabled={reportQuery.isFetching}
            >
              <RefreshCw className={`mr-1.5 h-4 w-4 ${reportQuery.isFetching ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            {report && (
              <Button
                type="button"
                onClick={() =>
                  downloadCsvFile(`revotek-inventory-${report.reportType}`, report.columns, report.rows)
                }
              >
                <Download className="mr-1.5 h-4 w-4" />
                Export CSV
              </Button>
            )}
          </div>
        }
      />

      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Report</label>
            <select
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              value={reportType}
              onChange={(e) =>
                setReportType(e.target.value as (typeof INVENTORY_REPORT_TYPES)[number])
              }
            >
              {INVENTORY_REPORT_TYPES.map((rt) => (
                <option key={rt} value={rt}>
                  {formatStatusLabel(rt)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Warehouse Filter</label>
            <select
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
            >
              <option value="all">All Warehouses</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {w.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">From Date</label>
            <input
              type="date"
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">To Date</label>
            <input
              type="date"
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      {reportQuery.isError ? (
        <ErrorState
          message={reportQuery.error?.message || 'Unable to generate report'}
          onRetry={() => void reportQuery.refetch()}
        />
      ) : reportQuery.isLoading || !report ? (
        <Skeleton className="h-72 w-full rounded-xl" />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{report.title}</CardTitle>
            <CardDescription>{report.description}</CardDescription>
            {report.summary.length > 0 && (
              <div className="flex flex-wrap gap-3 pt-2">
                {report.summary.map((s) => (
                  <div key={s.label} className="rounded-md border bg-muted/40 px-3 py-1.5 text-xs">
                    <span className="text-muted-foreground">{s.label}: </span>
                    <span className="font-semibold">{s.value}</span>
                  </div>
                ))}
              </div>
            )}
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-900 text-left text-xs uppercase text-white">
                    {report.columns.map((col) => (
                      <th key={col.key} className="px-3 py-2.5">
                        {col.header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {report.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="border-b last:border-b-0">
                      {report.columns.map((col) => (
                        <td key={col.key} className="px-3 py-2">
                          {String(row[col.key] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {report.rows.length === 0 && (
                    <tr>
                      <td
                        colSpan={report.columns.length}
                        className="px-3 py-8 text-center text-muted-foreground"
                      >
                        No data found for the selected report parameters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
