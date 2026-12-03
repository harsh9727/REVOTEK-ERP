import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AMC_PLAN_TYPES,
  AMC_REPORT_TYPES,
  type AmcPlanType,
  type AmcReportType,
} from '@revotek/shared';
import { Download, FileSpreadsheet } from 'lucide-react';
import { ErrorState, PageHeader } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { apiGet, apiGetBlob } from '@/lib/api/client';

interface AmcReportResponse {
  reportType: string;
  title: string;
  description: string;
  columns: Array<{ key: string; header: string }>;
  rows: Array<Record<string, string | number>>;
  summary: Array<{ label: string; value: string }>;
}

export function AmcReportsPage() {
  const [reportType, setReportType] = React.useState<AmcReportType>('active_contracts');
  const [planType, setPlanType] = React.useState<'all' | AmcPlanType>('all');
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');

  const reportQuery = useQuery({
    queryKey: ['amc', 'reports', reportType, planType, fromDate, toDate],
    queryFn: ({ signal }) =>
      apiGet<AmcReportResponse>(
        '/amc/reports',
        {
          reportType,
          planType,
          ...(fromDate ? { fromDate } : {}),
          ...(toDate ? { toDate } : {}),
        },
        { signal },
      ),
  });

  const data = reportQuery.data?.data;

  const handleExportCsv = () => {
    if (!data) return;
    const headers = data.columns.map((c) => c.header).join(',');
    const lines = data.rows.map((r) =>
      data.columns.map((c) => `"${String(r[c.key] ?? '').replace(/"/g, '""')}"`).join(','),
    );
    const blob = new Blob([[headers, ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `revotek-amc-${reportType}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = async () => {
    const search = new URLSearchParams({
      reportType,
      planType,
      format: 'pdf',
      ...(fromDate ? { fromDate } : {}),
      ...(toDate ? { toDate } : {}),
    });
    const { blob } = await apiGetBlob(`/amc/reports/export?${search.toString()}`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `revotek-amc-${reportType}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="AMC Intelligence & Compliance Reports"
        description="20 specialized reports across contract portfolio, GST & billing, profitability, PM SLA, technician workload & spares."
        actions={
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleExportCsv} disabled={!data}>
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              CSV
            </Button>
            <Button type="button" size="sm" onClick={() => void handleExportPdf()} disabled={!data}>
              <Download className="h-4 w-4" aria-hidden="true" />
              PDF
            </Button>
          </div>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Report Parameters</CardTitle>
          <CardDescription>Select one of 20 AMC operational, renewal, or profitability datasets.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <Label className="text-xs">Report Dataset</Label>
              <Select value={reportType} onValueChange={(v) => setReportType(v as AmcReportType)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {AMC_REPORT_TYPES.map((rt) => (
                    <SelectItem key={rt} value={rt}>
                      {rt.replace(/_/g, ' ').toUpperCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Plan Type Filter</Label>
              <Select value={planType} onValueChange={(v) => setPlanType(v as typeof planType)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Plans</SelectItem>
                  {AMC_PLAN_TYPES.map((p) => (
                    <SelectItem key={p} value={p}>{p.replace(/_/g, ' ').toUpperCase()}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">From Date</Label>
              <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">To Date</Label>
              <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
            </div>
          </div>
        </CardContent>
      </Card>

      {reportQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : reportQuery.isError ? (
        <ErrorState message={reportQuery.error.message} onRetry={() => void reportQuery.refetch()} />
      ) : data ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>{data.title}</CardTitle>
                <CardDescription>{data.description}</CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                {data.summary.map((s) => (
                  <Badge key={s.label} variant="secondary">
                    {s.label}: {s.value}
                  </Badge>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {data.rows.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No records matched this report.</p>
            ) : (
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40">
                    {data.columns.map((c) => (
                      <th key={c.key} className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {c.header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-muted/20">
                      {data.columns.map((c) => (
                        <td key={c.key} className="px-3 py-2 text-xs">
                          {String(row[c.key] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
