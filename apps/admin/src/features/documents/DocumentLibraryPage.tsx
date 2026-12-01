import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { APP_CONSTANTS, type CommercialDocumentItem } from '@revotek/shared';
import { FileDown } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
import { Badge } from '@/components/ui/badge';
import { clientEnv } from '@/config/env';
import { apiGet } from '@/lib/api/client';

export function DocumentLibraryPage() {
  const [viewing, setViewing] = React.useState<CommercialDocumentItem | null>(null);
  const handleRecordDownload = useRecordDownload();
  const docsQuery = useQuery({
    queryKey: ['documents', 'library'],
    queryFn: () =>
      apiGet<CommercialDocumentItem[]>('/documents', {
        page: 1,
        pageSize: APP_CONSTANTS.maxPageSize,
      }),
  });

  const columns: DataTableColumn<CommercialDocumentItem>[] = [
    { key: 'documentNumber', header: 'Doc #', exportValue: (r) => r.documentNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.documentNumber}</span> },
    { key: 'documentType', header: 'Type', exportValue: (r) => r.documentType, render: (r) => <Badge variant="outline">{r.documentType.replace(/_/g, ' ').toUpperCase()}</Badge> },
    { key: 'subject', header: 'Subject', exportValue: (r) => r.subject, render: (r) => r.subject },
    { key: 'customerName', header: 'Customer', exportValue: (r) => r.customerName, render: (r) => r.customerName },
    { key: 'issueDate', header: 'Date', exportValue: (r) => r.issueDate, render: (r) => r.issueDate },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Document Library"
        description="Central repository of all commercial estimates, contracts, invoices, receipts, and service reports."
        actions={<Badge variant="outline"><FileDown className="mr-1 h-3.5 w-3.5" /> PDF &amp; Excel Ready</Badge>}
      />

      <DataTable
        data={docsQuery.data?.data ?? []}
        columns={columns}
        isLoading={docsQuery.isLoading}
        isError={docsQuery.isError}
        errorMessage={docsQuery.error?.message}
        onRetry={() => void docsQuery.refetch()}
        onRefresh={() => void docsQuery.refetch()}
        searchPlaceholder="Search all documents..."
        exportFilename="revotek-document-library"
        crudActions={{
          onView: (r) => setViewing(r),
          onDownload: (r, format) =>
            handleRecordDownload('commercial_document', r.id, format, `${r.documentNumber}_${r.documentType}`),
          extraActions: [
            {
              label: 'Open Formatted Commercial PDF',
              onClick: (row) => {
                window.open(`${clientEnv.VITE_API_BASE_URL}/documents/${row.id}/pdf`, '_blank');
              },
            },
          ],
        }}
        emptyTitle="No documents in library"
        emptyDescription="Generated estimates, contracts, invoices, and reports appear here automatically."
      />

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.documentNumber} — ${viewing.subject}` : 'Document Details'}
        subtitle={viewing?.customerName}
        sections={
          viewing
            ? [
                {
                  title: 'Document Details',
                  fields: [
                    { label: 'Document #', value: viewing.documentNumber },
                    { label: 'Type', value: viewing.documentType.replace(/_/g, ' ') },
                    { label: 'Customer', value: viewing.customerName },
                    { label: 'Issue Date', value: viewing.issueDate },
                    { label: 'Status', value: viewing.status },
                    { label: 'Total Amount', value: `INR ${Number(viewing.totalAmount).toLocaleString('en-IN')}` },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
