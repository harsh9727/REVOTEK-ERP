import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { type CrmReportResult, type EmployeeItem } from '@revotek/shared';
import { BarChart3, RefreshCw } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiGet } from '@/lib/api/client';

const CRM_REPORT_TYPES = [
  { value: 'lead_register', label: '1. Lead Register Report' },
  { value: 'lead_source', label: '2. Lead Source Performance Report' },
  { value: 'lead_conversion', label: '3. Lead Conversion Report' },
  { value: 'lost_leads', label: '4. Lost Lead Reasons Report' },
  { value: 'sales_pipeline', label: '5. Sales Pipeline & Weighted Forecast' },
  { value: 'won_opportunities', label: '6. Won Opportunities / Order Report' },
  { value: 'lost_opportunities', label: '7. Lost Opportunities Report' },
  { value: 'employee_performance', label: '8. Employee Sales Performance Report' },
  { value: 'enquiry_register', label: '9. Enquiry Register Report' },
  { value: 'enquiry_conversion', label: '10. Enquiry Conversion Report' },
  { value: 'daily_followups', label: '11. Daily Follow-up Activity Report' },
  { value: 'overdue_followups', label: '12. Overdue Follow-ups Report' },
  { value: 'customer_master', label: '13. Customer Master Report' },
  { value: 'amc_opportunities', label: '14. AMC Opportunities Report' },
  { value: 'upcoming_amc_renewals', label: '15. Upcoming AMC Renewals Report' },
] as const;

export function CrmReportsPage() {
  const [reportType, setReportType] = React.useState('lead_register');
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');
  const [employeeId, setEmployeeId] = React.useState('');

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'crm-rep'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const reportQuery = useQuery({
    queryKey: ['crm', 'reports', reportType, fromDate, toDate, employeeId],
    queryFn: ({ signal }) =>
      apiGet<CrmReportResult>(
        '/crm/reports',
        {
          reportType,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          employeeId: employeeId || undefined,
        },
        { signal },
      ),
  });

  const report = reportQuery.data?.data;
  const rows = (report?.rows ?? []).map((r, i) => ({ ...r, id: `${reportType}-${i}` }));
  const columns: DataTableColumn<Record<string, unknown> & { id: string }>[] = (
    report?.columns ?? []
  ).map((c) => ({
    key: c.key,
    header: c.header,
    exportValue: (row) => String(row[c.key] ?? ''),
    render: (row) => String(row[c.key] ?? '—'),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="CRM & Sales Intelligence Reports"
        description="Run conversion, lead source, pipeline, enquiry, follow-up, and AMC renewal analytics with Excel/CSV export."
        actions={
          <Button type="button" variant="outline" size="sm" onClick={() => void reportQuery.refetch()}>
            <RefreshCw className={`h-4 w-4 ${reportQuery.isFetching ? 'animate-spin' : ''}`} />
            Regenerate
          </Button>
        }
      />

      <Card>
        <CardContent className="grid gap-3 pt-4 md:grid-cols-4">
          <div>
            <Label className="text-xs">Report Type</Label>
            <select
              className="mt-1 h-9 w-full rounded-md border px-2 text-sm"
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
            >
              {CRM_REPORT_TYPES.map((rt) => (
                <option key={rt.value} value={rt.value}>
                  {rt.label}
                </option>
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
          <div>
            <Label className="text-xs">Sales Employee</Label>
            <select
              className="mt-1 h-9 w-full rounded-md border px-2 text-sm"
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
            >
              <option value="">All Sales Staff</option>
              {(employeesQuery.data?.data ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employeeCode} — {e.fullName}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      {report ? (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            {report.summary.map((s) => (
              <Card key={s.label}>
                <CardContent className="pt-4">
                  <p className="text-xs text-muted-foreground">{s.label}</p>
                  <p className="text-xl font-bold">{s.value}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <DataTable
            data={rows}
            columns={columns}
            isLoading={reportQuery.isLoading}
            isFetching={reportQuery.isFetching}
            onRefresh={() => void reportQuery.refetch()}
            exportFilename={`revotek-crm-${reportType}`}
            emptyTitle="No data for selected filters"
            emptyDescription="Adjust the date range or employee filter to view CRM analytics."
            emptyAction={<BarChart3 className="h-5 w-5 text-muted-foreground" />}
          />
        </>
      ) : null}
    </div>
  );
}
