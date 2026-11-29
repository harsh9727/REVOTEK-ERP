import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ReportDataset, ReportDomain } from '@revotek/shared';
import { Download } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { clientEnv } from '@/config/env';
import { apiGet } from '@/lib/api/client';

type ReportRow = Record<string, string | number> & { id: string };

const HR_SUBTYPES = [
  { value: 'employees', label: 'Employee Directory' },
  { value: 'leave_balances', label: 'Leave Balances' },
  { value: 'document_expiry', label: 'Document Expiry & Compliance' },
  { value: 'recruitment', label: 'Recruitment Pipeline' },
  { value: 'onboarding', label: 'Onboarding Progress' },
  { value: 'exits', label: 'Exits & F&F Settlement' },
  { value: 'training', label: 'Training & Certifications' },
  { value: 'assets', label: 'Asset & Tool Allocations' },
] as const;

export function OperationalReportPage({ domain }: { domain: ReportDomain }) {
  const [hrSubType, setHrSubType] = React.useState<string>('employees');
  const activeSubType = domain === 'hr' && hrSubType !== 'employees' ? hrSubType : undefined;

  const reportQuery = useQuery({
    queryKey: ['reports', domain, activeSubType ?? 'default'],
    queryFn: () =>
      apiGet<ReportDataset>(
        `/reports/${domain}`,
        activeSubType ? { subType: activeSubType } : undefined,
      ),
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

  const pdfUrl = `${clientEnv.VITE_API_BASE_URL}/reports/${domain}/pdf${
    activeSubType ? `?subType=${encodeURIComponent(activeSubType)}` : ''
  }`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={dataset?.title ?? `${domain.toUpperCase()} Report`}
        description={
          dataset?.description ??
          'Filterable operational register with Excel, CSV, Print, and PDF executive export.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {domain === 'hr' ? (
              <Select value={hrSubType} onValueChange={setHrSubType}>
                <SelectTrigger className="w-56" aria-label="Select HR report dataset">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {HR_SUBTYPES.map((st) => (
                    <SelectItem key={st.value} value={st.value}>
                      {st.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            <Button
              type="button"
              variant="outline"
              onClick={() => window.open(pdfUrl, '_blank', 'noopener,noreferrer')}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Export PDF
            </Button>
          </div>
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
        exportFilename={`revotek-${activeSubType || domain}-report`}
        emptyTitle="No report records available"
        emptyDescription="Records created in this module will automatically appear in this report."
      />
    </div>
  );
}
