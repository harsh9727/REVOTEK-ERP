import * as React from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { APP_CONSTANTS, type CustomerActivityItem } from '@revotek/shared';
import { History } from 'lucide-react';
import { DataTable, type DataTableColumn, type DataTableQueryState } from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { apiGet } from '@/lib/api/client';

export function CustomerActivityPage() {
  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });

  const activityQuery = useQuery({
    queryKey: ['customers', 'activity', queryState],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<CustomerActivityItem[]>(
        '/customers/activity',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
        },
        { signal },
      ),
  });

  const columns: DataTableColumn<CustomerActivityItem>[] = [
    {
      key: 'createdAt',
      header: 'Timestamp',
      exportValue: (r) => r.createdAt,
      render: (r) => <span className="font-mono text-xs">{r.createdAt.slice(0, 16).replace('T', ' ')}</span>,
    },
    {
      key: 'customerName',
      header: 'Customer',
      exportValue: (r) => r.customerName ?? '—',
      render: (r) => <span className="font-medium">{r.customerName ?? '—'}</span>,
    },
    {
      key: 'action',
      header: 'Event Action',
      exportValue: (r) => r.action,
      render: (r) => <Badge variant="outline">{r.action}</Badge>,
    },
    {
      key: 'remarks',
      header: 'Details',
      exportValue: (r) => r.remarks ?? '—',
      render: (r) => r.remarks ?? '—',
    },
    {
      key: 'actorName',
      header: 'Performed By',
      exportValue: (r) => r.actorName ?? 'System',
      render: (r) => r.actorName ?? 'System',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Activity Timeline"
        description="Immutable audit trail across customer registrations, status transitions, contacts, sites, elevators, and documents."
      />

      <DataTable
        data={activityQuery.data?.data ?? []}
        columns={columns}
        isLoading={activityQuery.isLoading}
        isFetching={activityQuery.isFetching}
        onRefresh={() => void activityQuery.refetch()}
        searchPlaceholder="Search action, customer name, or remarks..."
        totalItems={activityQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        exportFilename="revotek-customer-activity-log"
        emptyTitle="No activity logged yet"
        emptyDescription="Customer lifecycle changes automatically appear here."
        emptyAction={<History className="h-5 w-5 text-muted-foreground" />}
      />
    </div>
  );
}
