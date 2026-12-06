import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  DMS_DOCUMENT_STATUSES,
  DMS_REPORT_TYPES,
  type DmsCategoryItem,
  type DmsReportResponse,
  type DmsReportType,
} from '@revotek/shared';
import { Download } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { clientEnv } from '@/config/env';
import { apiGet } from '@/lib/api/client';

export function DmsReportsPage() {
  const [reportType, setReportType] = React.useState<DmsReportType>('document_register');
  const [categoryId, setCategoryId] = React.useState('');
  const [status, setStatus] = React.useState('all');
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');

  const catsQuery = useQuery({
    queryKey: ['dms', 'categories'],
    queryFn: () => apiGet<DmsCategoryItem[]>('/dms/categories'),
  });

  const reportQuery = useQuery({
    queryKey: ['dms', 'reports', reportType, categoryId, status, fromDate, toDate],
    queryFn: () =>
      apiGet<DmsReportResponse>('/dms/reports', {
        reportType,
        categoryId: categoryId || undefined,
        status: status !== 'all' ? status : undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      }),
  });

  const report = reportQuery.data?.data;
  type ReportRow = Record<string, string | number | boolean | null> & { id: string };
  const rows: ReportRow[] = React.useMemo(
    () =>
      (report?.rows ?? []).map((r, i) => ({
        ...r,
        id: String(r.documentNumber ?? r.category ?? r.ext ?? i),
      })),
    [report?.rows],
  );

  const columns: DataTableColumn<ReportRow>[] = (report?.columns ?? []).map((col) => ({
    key: col.key,
    header: col.header,
    exportValue: (row) => String(row[col.key] ?? ''),
    render: (row) => <span>{String(row[col.key] ?? '—')}</span>,
  }));

  const pdfQueryUrl = `${clientEnv.VITE_API_BASE_URL}/dms/reports/pdf?reportType=${reportType}${
    categoryId ? `&categoryId=${categoryId}` : ''
  }${status !== 'all' ? `&status=${status}` : ''}${fromDate ? `&fromDate=${fromDate}` : ''}${
    toDate ? `&toDate=${toDate}` : ''
  }`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Document Management Reports"
        description="Export master document registers, category, employee, customer, expiry, approval, and Cloudinary storage analytics."
        actions={
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => window.open(pdfQueryUrl, '_blank', 'noopener,noreferrer')}
          >
            <Download className="h-4 w-4" />
            Export PDF Report
          </Button>
        }
      />

      <Card>
        <CardContent className="grid gap-3 pt-4 md:grid-cols-5">
          <div>
            <Label className="text-xs">Report Type</Label>
            <select
              className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={reportType}
              onChange={(e) => setReportType(e.target.value as DmsReportType)}
            >
              {DMS_REPORT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase())}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label className="text-xs">Category</Label>
            <select
              className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">All Categories</option>
              {(catsQuery.data?.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <Label className="text-xs">Status</Label>
            <select
              className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="all">All Statuses</option>
              {DMS_DOCUMENT_STATUSES.map((s) => (
                <option key={s} value={s}>{s.replace(/_/g, ' ').toUpperCase()}</option>
              ))}
            </select>
          </div>
          <div>
            <Label className="text-xs">From Date</Label>
            <Input type="date" className="mt-1 h-9" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">To Date</Label>
            <Input type="date" className="mt-1 h-9" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      {report?.summary?.length ? (
        <div className="grid gap-3 sm:grid-cols-3">
          {report.summary.map((s) => (
            <Card key={s.label}>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <p className="mt-1 text-xl font-bold">{s.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : null}

      <DataTable
        data={rows}
        columns={columns}
        isLoading={reportQuery.isLoading}
        exportFilename={`revotek-${reportType}`}
        emptyTitle="No matching report records"
        emptyDescription="Adjust filters or report type."
      />
    </div>
  );
}
