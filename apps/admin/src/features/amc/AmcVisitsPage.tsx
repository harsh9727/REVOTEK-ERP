import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AmcVisitItem, AmcVisitStatus } from '@revotek/shared';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { apiGet, apiPatch } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const VISIT_BADGE: Record<AmcVisitStatus, 'outline' | 'success' | 'destructive' | 'warning'> = {
  scheduled: 'outline',
  completed: 'success',
  missed: 'destructive',
  rescheduled: 'warning',
};

export function AmcVisitsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const visitsQuery = useQuery({
    queryKey: ['amc', 'visits'],
    queryFn: () => apiGet<AmcVisitItem[]>('/amc/visits'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: AmcVisitStatus }) =>
      apiPatch(`/amc/visits/${id}`, { status }),
    onSuccess: () => {
      toast.success('Visit status updated');
      void queryClient.invalidateQueries({ queryKey: ['amc', 'visits'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const columns: DataTableColumn<AmcVisitItem>[] = [
    { key: 'scheduledDate', header: 'Scheduled Date', exportValue: (r) => r.scheduledDate, render: (r) => <span className="font-mono text-xs">{r.scheduledDate}</span> },
    { key: 'contractNumber', header: 'AMC #', exportValue: (r) => r.contractNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.contractNumber}</span> },
    { key: 'siteName', header: 'Site', exportValue: (r) => r.siteName, render: (r) => r.siteName },
    { key: 'elevatorCode', header: 'Elevator', exportValue: (r) => r.elevatorCode ?? '', render: (r) => r.elevatorCode || '—' },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={VISIT_BADGE[r.status]}>{r.status.toUpperCase()}</Badge> },
  ];

  const rowActions: DataTableRowAction<AmcVisitItem>[] = hasPermission('amc.update')
    ? [
        {
          label: 'Mark Completed',
          disabled: (r) => r.status === 'completed',
          onClick: (r) => updateMutation.mutate({ id: r.id, status: 'completed' }),
        },
        {
          label: 'Mark Missed',
          destructive: true,
          disabled: (r) => r.status === 'completed',
          onClick: (r) => updateMutation.mutate({ id: r.id, status: 'missed' }),
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="AMC Visit Schedule"
        description="Track scheduled preventive elevator maintenance visits and completion status."
      />

      <DataTable
        data={visitsQuery.data?.data ?? []}
        columns={columns}
        isLoading={visitsQuery.isLoading}
        isError={visitsQuery.isError}
        errorMessage={visitsQuery.error?.message}
        onRetry={() => void visitsQuery.refetch()}
        onRefresh={() => void visitsQuery.refetch()}
        exportFilename="revotek-amc-visits"
        rowActions={rowActions}
        emptyTitle="No AMC visits scheduled"
        emptyDescription="Create an AMC contract to automatically generate preventive visit dates."
      />
    </div>
  );
}
