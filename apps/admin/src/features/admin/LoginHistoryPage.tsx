import * as React from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  type LoginEventItem,
  type SecurityEventItem,
} from '@revotek/shared';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
} from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const EVENT_BADGE_MAP: Record<
  LoginEventItem['eventType'],
  'success' | 'destructive' | 'secondary' | 'warning'
> = {
  login_success: 'success',
  login_failed: 'destructive',
  logout: 'secondary',
  session_revoked: 'warning',
};

export function LoginHistoryPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const canManageSecurity = hasPermission('security.manage') || hasPermission('settings.update');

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

  const eventsQuery = useQuery({
    queryKey: ['admin', 'login-events', queryState],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<LoginEventItem[]>(
        '/admin/login-events',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          eventType: queryState.status !== 'all' ? queryState.status : undefined,
          fromDate: queryState.fromDate || undefined,
          toDate: queryState.toDate || undefined,
        },
        { signal },
      ),
  });

  const securityEventsQuery = useQuery({
    queryKey: ['admin', 'security-events'],
    queryFn: () => apiGet<SecurityEventItem[]>('/admin/security-events', { isResolved: 'false', pageSize: 10 }),
  });

  const resolveMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/admin/security-events/${id}/resolve`, {}),
    onSuccess: () => {
      toast.success('Alert resolved', 'Security alert marked as resolved.');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'security-events'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    },
    onError: (err) => toast.error('Action failed', err.message),
  });

  const columns: DataTableColumn<LoginEventItem>[] = [
    {
      key: 'createdAt',
      header: 'Timestamp',
      exportValue: (r) => new Date(r.createdAt).toLocaleString(),
      render: (r) => (
        <span className="text-xs text-muted-foreground">
          {new Date(r.createdAt).toLocaleString()}
        </span>
      ),
    },
    {
      key: 'email',
      header: 'User / Email',
      exportValue: (r) => r.email,
      render: (r) => (
        <div>
          <p className="text-xs font-medium text-foreground">{r.userName || 'Unknown User'}</p>
          <p className="text-[11px] text-muted-foreground">{r.email}</p>
        </div>
      ),
    },
    {
      key: 'eventType',
      header: 'Event',
      exportValue: (r) => r.eventType,
      render: (r) => (
        <Badge variant={EVENT_BADGE_MAP[r.eventType]}>
          {r.eventType.replace(/_/g, ' ')}
        </Badge>
      ),
    },
    {
      key: 'ipAddress',
      header: 'IP Address',
      exportValue: (r) => r.ipAddress ?? '',
      render: (r) => <span className="font-mono text-xs">{r.ipAddress ?? '—'}</span>,
    },
    {
      key: 'failureReason',
      header: 'Details / Agent',
      exportValue: (r) => r.failureReason ?? r.userAgent ?? '',
      render: (r) => (
        <div className="max-w-xs truncate text-xs text-muted-foreground">
          {r.failureReason ? (
            <span className="font-medium text-destructive">{r.failureReason}</span>
          ) : (
            r.userAgent || '—'
          )}
        </div>
      ),
    },
  ];

  const openAlerts = securityEventsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Login History & Security Events"
        description="Review ERP authentication telemetry, failed sign-in attempts, account lockouts, and open security alerts."
      />

      {openAlerts.length > 0 ? (
        <Card className="border-amber-300 bg-amber-50/40">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base text-amber-900">
              <ShieldAlert className="h-4 w-4 text-amber-700" aria-hidden="true" />
              Open Security Alerts ({openAlerts.length})
            </CardTitle>
            <CardDescription>
              High-priority anomalies triggered by lockouts or policy guardrails.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {openAlerts.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-background p-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Badge variant={ev.severity === 'critical' || ev.severity === 'high' ? 'destructive' : 'warning'}>
                      <AlertTriangle className="mr-1 h-3 w-3" aria-hidden="true" />
                      {ev.severity.toUpperCase()}
                    </Badge>
                    <span className="font-semibold text-foreground">{ev.eventType}</span>
                    {ev.ipAddress ? (
                      <span className="font-mono text-muted-foreground">({ev.ipAddress})</span>
                    ) : null}
                  </div>
                  <p className="text-foreground">{ev.description}</p>
                </div>
                {canManageSecurity ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={resolveMutation.isPending}
                    onClick={() => resolveMutation.mutate(ev.id)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    Mark Resolved
                  </Button>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <DataTable
        data={eventsQuery.data?.data ?? []}
        columns={columns}
        isLoading={eventsQuery.isLoading}
        isFetching={eventsQuery.isFetching}
        isError={eventsQuery.isError}
        errorMessage={eventsQuery.error?.message}
        onRetry={() => void eventsQuery.refetch()}
        onRefresh={() => void eventsQuery.refetch()}
        searchPlaceholder="Search email, user name, IP, or failure reason..."
        enableDateRange
        statusOptions={[
          { label: 'Login Success', value: 'login_success' },
          { label: 'Login Failed', value: 'login_failed' },
          { label: 'Logout', value: 'logout' },
          { label: 'Session Revoked', value: 'session_revoked' },
        ]}
        exportFilename="revotek-login-history"
        totalItems={eventsQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        emptyTitle="No login events recorded"
        emptyDescription="Authentication activity will appear here once users sign in."
      />
    </div>
  );
}
