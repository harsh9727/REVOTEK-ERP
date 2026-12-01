import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AuditLogItem } from '@revotek/shared';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
import { Badge } from '@/components/ui/badge';
import { apiGet } from '@/lib/api/client';

export function AuditLogsPage() {
  const [viewing, setViewing] = React.useState<AuditLogItem | null>(null);
  const handleRecordDownload = useRecordDownload();

  const logsQuery = useQuery({
    queryKey: ['admin', 'audit-logs'],
    queryFn: () => apiGet<AuditLogItem[]>('/admin/audit-logs?pageSize=100'),
  });

  const columns: DataTableColumn<AuditLogItem>[] = [
    {
      key: 'createdAt',
      header: 'Timestamp',
      exportValue: (r) => r.createdAt,
      render: (r) => <span className="font-mono text-xs">{r.createdAt.slice(0, 19).replace('T', ' ')}</span>,
    },
    {
      key: 'actorEmail',
      header: 'Actor',
      exportValue: (r) => r.actorEmail ?? 'System',
      render: (r) => (
        <div>
          <p className="text-xs font-medium">{r.actorName ?? 'System'}</p>
          <p className="text-[11px] text-muted-foreground">{r.actorEmail ?? '—'}</p>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      exportValue: (r) => r.action,
      render: (r) => <Badge variant="outline">{r.action}</Badge>,
    },
    { key: 'entityType', header: 'Entity', exportValue: (r) => r.entityType, render: (r) => r.entityType },
    { key: 'entityId', header: 'Entity ID', exportValue: (r) => r.entityId ?? '', render: (r) => <span className="font-mono text-xs">{r.entityId ?? '—'}</span> },
    { key: 'ipAddress', header: 'IP Address', exportValue: (r) => r.ipAddress ?? '', render: (r) => <span className="font-mono text-xs">{r.ipAddress ?? '—'}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Logs"
        description="Immutable security and operational change trail across authentication, approvals, payroll, stock, and settings."
      />

      <DataTable
        data={logsQuery.data?.data ?? []}
        columns={columns}
        isLoading={logsQuery.isLoading}
        isError={logsQuery.isError}
        errorMessage={logsQuery.error?.message}
        onRetry={() => void logsQuery.refetch()}
        onRefresh={() => void logsQuery.refetch()}
        searchPlaceholder="Search action, actor, or entity..."
        filterConfig={[
          {
            key: 'action',
            label: 'Action',
            type: 'text',
            placeholder: 'e.g. hr., login, export',
          },
          {
            key: 'entityType',
            label: 'Entity Type',
            type: 'text',
            placeholder: 'e.g. employee, payroll_run',
          },
          {
            key: 'createdAt',
            label: 'Event Date',
            type: 'date_range',
          },
        ]}
        crudActions={{
          onView: (r) => setViewing(r),
          onDownload: (r, format) =>
            handleRecordDownload('audit_log', r.id, format, `AuditLog_${r.action}_${r.id.slice(0, 8)}`),
        }}
        exportFilename="revotek-audit-logs"
        emptyTitle="No audit events recorded"
      />

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `Audit Event: ${viewing.action}` : 'Audit Log'}
        subtitle={viewing?.createdAt}
        badge={viewing ? <Badge variant="outline">{viewing.entityType}</Badge> : null}
        sections={
          viewing
            ? [
                {
                  title: 'Event Metadata',
                  fields: [
                    { label: 'Actor Name', value: viewing.actorName ?? 'System' },
                    { label: 'Actor Email', value: viewing.actorEmail },
                    { label: 'Action', value: viewing.action },
                    { label: 'Entity Type', value: viewing.entityType },
                    { label: 'Entity ID', value: viewing.entityId },
                    { label: 'IP Address', value: viewing.ipAddress },
                    { label: 'Request ID', value: viewing.requestId, span: 2 },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
