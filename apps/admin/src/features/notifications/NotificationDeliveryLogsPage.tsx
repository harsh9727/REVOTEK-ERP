import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_CHANNEL_LABELS,
  NOTIFICATION_DELIVERY_STATUSES,
  type NotificationDeliveryLogItem,
} from '@revotek/shared';
import { RefreshCw } from 'lucide-react';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type DataTableRowAction,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { apiGet, apiPost } from '@/lib/api/client';

interface DeliveryLogsResponse {
  items: NotificationDeliveryLogItem[];
  totalItems: number;
  pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
}

export function NotificationDeliveryLogsPage({ failedOnly = false }: { failedOnly?: boolean }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: 25,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortOrder: 'desc',
  });
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({});

  const buildUrl = () => {
    const p = new URLSearchParams();
    p.set('page', String(queryState.page));
    p.set('pageSize', String(queryState.pageSize));
    if (failedOnly) p.set('failedOnly', 'true');
    if (queryState.search.trim()) p.set('search', queryState.search.trim());
    if (typeof filterValues.channel === 'string' && filterValues.channel !== 'all') {
      p.set('channel', filterValues.channel);
    }
    if (typeof filterValues.status === 'string' && filterValues.status !== 'all') {
      p.set('status', filterValues.status);
    }
    return `/notifications/delivery-logs?${p.toString()}`;
  };

  const query = useQuery({
    queryKey: ['notifications', 'delivery-logs', failedOnly, queryState, filterValues],
    queryFn: () => apiGet<DeliveryLogsResponse>(buildUrl()),
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) =>
      apiPost<{ status: string; failureReason: string | null }>(`/notifications/delivery-logs/${id}/retry`, {}),
    onSuccess: (res) => {
      if (res.data?.status === 'sent' || res.data?.status === 'delivered') {
        toast.success('Delivery retry succeeded');
      } else {
        toast.warning('Retry status: ' + (res.data?.status ?? 'failed'), res.data?.failureReason ?? undefined);
      }
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'delivery-logs'] });
    },
    onError: (err) => toast.error('Retry failed', err.message),
  });

  const columns: DataTableColumn<NotificationDeliveryLogItem>[] = [
    { key: 'notificationTitle', header: 'Notification', render: (r) => <span className="font-medium">{r.notificationTitle ?? r.notificationId}</span> },
    { key: 'recipientName', header: 'Recipient', render: (r) => r.recipientName ?? r.targetAddress ?? '—' },
    { key: 'channel', header: 'Channel', render: (r) => <Badge variant="outline">{NOTIFICATION_CHANNEL_LABELS[r.channel]}</Badge> },
    {
      key: 'status',
      header: 'Delivery Status',
      render: (r) => (
        <Badge
          variant={
            r.status === 'delivered' || r.status === 'read' || r.status === 'sent'
              ? 'success'
              : r.status === 'failed'
                ? 'destructive'
                : r.status === 'retrying'
                  ? 'warning'
                  : 'secondary'
          }
        >
          {r.status.toUpperCase()}
        </Badge>
      ),
    },
    { key: 'attempts', header: 'Attempts', render: (r) => `${r.attempts}/${r.maxAttempts}` },
    { key: 'providerMessageId', header: 'Provider ID', render: (r) => <span className="font-mono text-xs">{r.providerMessageId ?? '—'}</span> },
    { key: 'failureReason', header: 'Failure / Response', render: (r) => <span className="text-xs text-muted-foreground">{r.failureReason ?? '—'}</span> },
    { key: 'createdAt', header: 'Timestamp', render: (r) => <span className="font-mono text-xs">{r.createdAt.slice(0, 19)}</span> },
  ];

  const rowActions: DataTableRowAction<NotificationDeliveryLogItem>[] = [
    {
      label: 'Retry Delivery',
      disabled: (r) => r.status === 'delivered' || r.status === 'sent' || r.status === 'read',
      onClick: (r) => retryMutation.mutate(r.id),
    },
  ];

  const rows = query.data?.data?.items ?? [];
  const total = query.data?.data?.totalItems ?? rows.length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={failedOnly ? 'Failed Notifications Queue' : 'Notification Delivery Logs'}
        description={
          failedOnly
            ? 'Review failed channel attempts, inspect provider errors, and trigger controlled manual retries.'
            : 'Independent per-channel delivery audit across In-App, Email, WhatsApp, SMS, and Push.'
        }
        actions={
          <RefreshCw
            className="h-4 w-4 cursor-pointer text-muted-foreground"
            onClick={() => void query.refetch()}
          />
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        isLoading={query.isLoading}
        isFetching={query.isFetching}
        isError={query.isError}
        errorMessage={query.error?.message}
        onRetry={() => void query.refetch()}
        totalItems={total}
        queryState={queryState}
        onQueryChange={setQueryState}
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        searchPlaceholder="Search delivery logs..."
        filterConfig={[
          {
            key: 'channel',
            label: 'Channel',
            type: 'select',
            allLabel: 'All Channels',
            options: NOTIFICATION_CHANNELS.map((c) => ({ value: c, label: NOTIFICATION_CHANNEL_LABELS[c] })),
          },
          {
            key: 'status',
            label: 'Status',
            type: 'select',
            allLabel: 'All Statuses',
            options: NOTIFICATION_DELIVERY_STATUSES.map((s) => ({ value: s, label: s.toUpperCase() })),
          },
        ]}
        rowActions={rowActions}
        exportFilename={failedOnly ? 'revotek-failed-notifications' : 'revotek-delivery-logs'}
      />
    </div>
  );
}
