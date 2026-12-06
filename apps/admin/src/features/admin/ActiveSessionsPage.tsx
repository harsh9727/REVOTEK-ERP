import * as React from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { APP_CONSTANTS, type UserSessionItem } from '@revotek/shared';
import { Laptop, ShieldOff } from 'lucide-react';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
} from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { apiDelete, apiGet } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function ActiveSessionsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const canRevoke = hasPermission('sessions.revoke') || hasPermission('users.update');

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'active',
    fromDate: '',
    toDate: '',
    sortBy: 'lastSeenAt',
    sortOrder: 'desc',
  });

  const sessionsQuery = useQuery({
    queryKey: ['admin', 'sessions', queryState],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<UserSessionItem[]>(
        '/admin/sessions',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          includeRevoked: queryState.status === 'all' || queryState.status === 'revoked',
        },
        { signal },
      ),
  });

  const revokeMutation = useMutation({
    mutationFn: (sessionId: string) => apiDelete(`/admin/sessions/${sessionId}`),
    onSuccess: () => {
      toast.success('Session revoked', 'User session was terminated immediately.');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'sessions'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    },
    onError: (err) => toast.error('Revoke failed', err.message),
  });

  const columns: DataTableColumn<UserSessionItem>[] = [
    {
      key: 'userName',
      header: 'User',
      exportValue: (r) => `${r.userName ?? ''} (${r.userEmail ?? ''})`,
      render: (r) => (
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-foreground">{r.userName ?? 'User'}</span>
            {r.isCurrent ? <Badge variant="success">Current Session</Badge> : null}
          </div>
          <p className="text-xs text-muted-foreground">{r.userEmail}</p>
        </div>
      ),
    },
    {
      key: 'deviceLabel',
      header: 'Client & IP',
      exportValue: (r) => `${r.deviceLabel ?? r.deviceType} (${r.ipAddress ?? ''})`,
      render: (r) => (
        <div className="flex items-start gap-2 text-xs">
          <Laptop className="mt-0.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          <div>
            <p className="font-medium text-foreground">{r.deviceLabel || r.deviceType}</p>
            <p className="font-mono text-[11px] text-muted-foreground">{r.ipAddress ?? 'Unknown IP'}</p>
          </div>
        </div>
      ),
    },
    {
      key: 'lastSeenAt',
      header: 'Last Active / Expires',
      exportValue: (r) => new Date(r.lastSeenAt).toLocaleString(),
      render: (r) => (
        <div className="text-xs">
          <p>Seen: {new Date(r.lastSeenAt).toLocaleString()}</p>
          <p className="text-muted-foreground">
            Expires: {new Date(r.expiresAt).toLocaleDateString()}
          </p>
        </div>
      ),
    },
    {
      key: 'revokedAt',
      header: 'State',
      exportValue: (r) => (r.revokedAt ? 'Revoked' : 'Active'),
      render: (r) => (
        <div>
          <Badge variant={r.revokedAt ? 'secondary' : 'success'}>
            {r.revokedAt ? 'Revoked' : 'Active'}
          </Badge>
          {r.revokeReason ? (
            <p className="mt-0.5 text-[11px] text-muted-foreground">{r.revokeReason}</p>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Active Session Management"
        description="Monitor authenticated user sessions across desktop and mobile clients and force-terminate compromised tokens."
      />

      <DataTable
        data={sessionsQuery.data?.data ?? []}
        columns={columns}
        isLoading={sessionsQuery.isLoading}
        isFetching={sessionsQuery.isFetching}
        isError={sessionsQuery.isError}
        errorMessage={sessionsQuery.error?.message}
        onRetry={() => void sessionsQuery.refetch()}
        onRefresh={() => void sessionsQuery.refetch()}
        searchPlaceholder="Search user name, email, or IP address..."
        statusOptions={[
          { label: 'Active Only', value: 'active' },
          { label: 'Include Revoked', value: 'all' },
        ]}
        exportFilename="revotek-active-sessions"
        crudActions={{
          extraActions: canRevoke
            ? [
                {
                  label: 'Revoke Session',
                  destructive: true,
                  onClick: (row) => revokeMutation.mutate(row.id),
                  disabled: (row) => Boolean(row.revokedAt),
                },
              ]
            : [],
        }}
        totalItems={sessionsQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        emptyTitle="No active sessions found"
        emptyDescription="No sessions match your active filter criteria."
      />

      {canRevoke ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Revoking a session immediately invalidates the user cookie/token and logs the termination in Login History.</span>
        </div>
      ) : null}
    </div>
  );
}
