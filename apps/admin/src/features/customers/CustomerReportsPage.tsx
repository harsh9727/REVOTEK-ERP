import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CUSTOMER_REPORT_TYPES,
  CUSTOMER_TYPES,
  type CustomerItem,
  type CustomerReportResult,
} from '@revotek/shared';
import { BarChart3, RefreshCw } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiGet } from '@/lib/api/client';
import { formatLabel } from '@/features/crm/CrmBadges';

export function CustomerReportsPage() {
  const [reportType, setReportType] = React.useState('customer_master');
  const [customerType, setCustomerType] = React.useState('all');
  const [customerId, setCustomerId] = React.useState('');
  const [city, setCity] = React.useState('');

  const customersQuery = useQuery({
    queryKey: ['customers', 'rep-lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });

  const reportQuery = useQuery({
    queryKey: ['customers', 'reports', reportType, customerType, customerId, city],
    queryFn: ({ signal }) =>
      apiGet<CustomerReportResult>(
        '/customers/reports',
        {
          reportType,
          customerType: customerType !== 'all' ? customerType : undefined,
          customerId: customerId || undefined,
          city: city.trim() || undefined,
        },
        { signal },
      ),
  });

  const report = reportQuery.data?.data;
  const rows = (report?.rows ?? []).map((r, idx) => ({ ...r, id: `${reportType}-${idx}` }));
  const columns: DataTableColumn<Record<string, unknown> & { id: string }>[] = (
    report?.columns ?? []
  ).map((col) => ({
    key: col.key,
    header: col.header,
    exportValue: (row) => String(row[col.key] ?? ''),
    render: (row) => String(row[col.key] ?? '—'),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer, Site, AMC & Financial Reports"
        description="Permission-aware analytics across customer master, sites, elevators, AMC renewals, billing, and complaints."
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
              className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
            >
              {CUSTOMER_REPORT_TYPES.map((rt) => (
                <option key={rt} value={rt}>
                  {formatLabel(rt)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label className="text-xs">Customer Filter</Label>
            <select
              className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            >
              <option value="">All Customers</option>
              {(customersQuery.data?.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.customerCode} — {c.companyName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label className="text-xs">Customer Segment</Label>
            <select
              className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={customerType}
              onChange={(e) => setCustomerType(e.target.value)}
            >
              <option value="all">All Segments</option>
              {CUSTOMER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {formatLabel(t)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label className="text-xs">City</Label>
            <Input
              className="mt-1 h-9"
              placeholder="Filter city..."
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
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
            exportFilename={`revotek-${reportType}`}
            emptyTitle="No report records"
            emptyDescription="Adjust filters to view matching customer metrics."
            emptyAction={<BarChart3 className="h-5 w-5 text-muted-foreground" />}
          />
        </>
      ) : null}
    </div>
  );
}
