import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { OutstandingItem } from '@revotek/shared';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { apiGet } from '@/lib/api/client';

export function OutstandingReportsPage({ mode }: { mode: 'outstanding' | 'reports' }) {
  const [viewing, setViewing] = React.useState<OutstandingItem | null>(null);
  const outstandingQuery = useQuery({
    queryKey: ['finance', 'outstanding'],
    queryFn: () => apiGet<OutstandingItem[]>('/finance/outstanding'),
  });

  const columns: DataTableColumn<OutstandingItem>[] = [
    {
      key: 'kind',
      header: 'Type',
      exportValue: (r) => r.kind,
      render: (r) => (
        <Badge variant={r.kind === 'receivable' ? 'success' : 'warning'}>
          {r.kind === 'receivable' ? 'RECEIVABLE' : 'PAYABLE'}
        </Badge>
      ),
    },
    { key: 'documentNumber', header: 'Invoice #', exportValue: (r) => r.documentNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.documentNumber}</span> },
    { key: 'partyName', header: 'Customer / Supplier', exportValue: (r) => r.partyName, render: (r) => r.partyName },
    { key: 'dueDate', header: 'Due Date', exportValue: (r) => r.dueDate, render: (r) => <span className="font-mono text-xs">{r.dueDate}</span> },
    { key: 'totalAmount', header: 'Total', exportValue: (r) => r.totalAmount, render: (r) => <span className="font-mono text-xs">₹{Number(r.totalAmount).toLocaleString('en-IN')}</span> },
    { key: 'balanceDue', header: 'Balance Due', exportValue: (r) => r.balanceDue, render: (r) => <span className="font-mono text-xs font-semibold">₹{r.balanceDue.toLocaleString('en-IN')}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant="outline">{r.status.replace('_', ' ').toUpperCase()}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'reports' ? 'Financial Reports' : 'Outstanding Payments'}
        description={
          mode === 'reports'
            ? 'Export receivables, payables, and cash-flow exposure statements to Excel or CSV.'
            : 'Monitor pending customer invoice receivables and supplier payables.'
        }
      />

      <DataTable
        data={outstandingQuery.data?.data ?? []}
        columns={columns}
        isLoading={outstandingQuery.isLoading}
        isError={outstandingQuery.isError}
        errorMessage={outstandingQuery.error?.message}
        onRetry={() => void outstandingQuery.refetch()}
        onRefresh={() => void outstandingQuery.refetch()}
        exportFilename={mode === 'reports' ? 'revotek-financial-report' : 'revotek-outstanding-payments'}
        crudActions={{
          onView: (r) => setViewing(r),
        }}
        emptyTitle="No outstanding balances"
        emptyDescription="All customer and supplier invoices are currently settled."
      />

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.documentNumber} — ${viewing.partyName}` : 'Outstanding Balance'}
        sections={
          viewing
            ? [
                {
                  title: 'Receivable / Payable Summary',
                  fields: [
                    { label: 'Type', value: viewing.kind.toUpperCase() },
                    { label: 'Due Date', value: viewing.dueDate },
                    { label: 'Total Amount', value: `INR ${Number(viewing.totalAmount).toLocaleString('en-IN')}` },
                    { label: 'Paid Amount', value: `INR ${Number(viewing.paidAmount).toLocaleString('en-IN')}` },
                    { label: 'Balance Due', value: `INR ${viewing.balanceDue.toLocaleString('en-IN')}` },
                    { label: 'Status', value: viewing.status },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
