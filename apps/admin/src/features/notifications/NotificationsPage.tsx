import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_PRIORITIES,
  updateNotificationPreferencesSchema,
  type BulkNotificationActionInput,
  type NotificationFeedResponse,
  type NotificationItem,
  type NotificationPreferenceItem,
  type UpdateNotificationPreferencesInput,
} from '@revotek/shared';
import { BellRing, CheckCheck, RefreshCw } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import {
  DataTable,
  type DataTableBulkAction,
  type DataTableColumn,
  type DataTableQueryState,
  type DataTableRowAction,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { CheckboxField } from '@/components/shared/FormFields';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { NotificationDetailDialog } from './NotificationDetailDialog';
import {
  broadcastNotificationSync,
  formatNotificationTime,
  getCategoryLabel,
  getEffectivePriority,
  getPriorityBadgeVariant,
  subscribeNotificationSync,
} from './notification-helpers';

export function NotificationsPage({ mode }: { mode: 'all' | 'my' | 'history' | 'settings' }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const canSyncReminders = hasPermission('notifications.sync');

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: 25,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({});
  const [selectedNotification, setSelectedNotification] = React.useState<NotificationItem | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<NotificationItem | null>(null);

  React.useEffect(() => {
    setQueryState((prev) => ({ ...prev, page: 1 }));
    setFilterValues({});
  }, [mode]);

  React.useEffect(() => {
    return subscribeNotificationSync(() => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    });
  }, [queryClient]);

  const scopeParam = mode === 'history' ? 'archived' : mode === 'my' ? 'my' : 'all';

  const buildFeedUrl = React.useCallback(() => {
    const params = new URLSearchParams();
    params.set('scope', scopeParam);
    params.set('page', String(queryState.page));
    params.set('pageSize', String(queryState.pageSize));
    params.set('sortOrder', queryState.sortOrder);
    if (
      queryState.sortBy &&
      ['createdAt', 'priority', 'category', 'isRead'].includes(queryState.sortBy)
    ) {
      params.set('sortBy', queryState.sortBy);
    }
    if (queryState.search.trim()) params.set('search', queryState.search.trim());
    if (typeof filterValues.category === 'string' && filterValues.category !== 'all') {
      params.set('category', filterValues.category);
    }
    if (typeof filterValues.priority === 'string' && filterValues.priority !== 'all') {
      params.set('priority', filterValues.priority);
    }
    if (typeof filterValues.isRead === 'string' && filterValues.isRead !== 'all') {
      params.set('isRead', filterValues.isRead);
    }
    if (queryState.fromDate) params.set('fromDate', queryState.fromDate);
    if (queryState.toDate) params.set('toDate', queryState.toDate);
    return `/notifications?${params.toString()}`;
  }, [scopeParam, queryState, filterValues]);

  const feedQuery = useQuery({
    queryKey: ['notifications', 'feed', mode, scopeParam, queryState, filterValues],
    queryFn: () => apiGet<NotificationFeedResponse>(buildFeedUrl()),
    enabled: mode !== 'settings',
  });

  const detailIdParam = searchParams.get('detail');
  const detailQuery = useQuery({
    queryKey: ['notifications', 'detail', detailIdParam],
    queryFn: () => apiGet<NotificationItem>(`/notifications/${detailIdParam}`),
    enabled: Boolean(detailIdParam) && mode !== 'settings',
  });

  React.useEffect(() => {
    if (detailQuery.data?.data && detailIdParam) {
      setSelectedNotification(detailQuery.data.data);
    }
  }, [detailQuery.data, detailIdParam]);

  const prefsQuery = useQuery({
    queryKey: ['notifications', 'preferences'],
    queryFn: () => apiGet<NotificationPreferenceItem>('/notifications/preferences'),
    enabled: mode === 'settings',
  });

  const form = useForm<UpdateNotificationPreferencesInput>({
    resolver: zodResolver(
      updateNotificationPreferencesSchema,
    ) as Resolver<UpdateNotificationPreferencesInput>,
    defaultValues: {
      amcExpiryAlerts: true,
      amcVisitAlerts: true,
      overdueTaskAlerts: true,
      lowStockAlerts: true,
      inventoryWorkflowAlerts: true,
      purchaseWorkflowAlerts: true,
      paymentDueAlerts: true,
      hrLeaveAlerts: true,
      hrExpiryAlerts: true,
      payrollAlerts: true,
      documentAlerts: true,
      emailDigestEnabled: false,
    },
  });

  const prefData = prefsQuery.data?.data;
  React.useEffect(() => {
    if (prefData) form.reset(prefData);
  }, [prefData, form]);

  const refreshAll = React.useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    broadcastNotificationSync();
  }, [queryClient]);

  const syncMutation = useMutation({
    mutationFn: () => apiPost<{ createdCount: number }>('/notifications/sync-reminders', {}),
    onSuccess: (res) => {
      toast.success('Alerts refreshed', `Generated ${res.data?.createdCount ?? 0} new reminders.`);
      refreshAll();
    },
    onError: (err) => toast.error('Sync failed', err.message),
  });

  const toggleReadMutation = useMutation({
    mutationFn: ({ id, isRead }: { id: string; isRead: boolean }) =>
      apiPatch(`/notifications/${id}/${isRead ? 'read' : 'unread'}`, {}),
    onSuccess: (_, vars) => {
      setSelectedNotification((prev) =>
        prev && prev.id === vars.id ? { ...prev, isRead: vars.isRead } : prev,
      );
      refreshAll();
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) =>
      apiPatch(`/notifications/${id}/archive`, { archived }),
    onSuccess: (_, vars) => {
      toast.success(vars.archived ? 'Notification archived' : 'Notification restored');
      setSelectedNotification(null);
      refreshAll();
    },
    onError: (err) => toast.error('Archive failed', err.message),
  });

  const bulkActionMutation = useMutation({
    mutationFn: (payload: BulkNotificationActionInput) =>
      apiPost<{ updatedCount: number }>('/notifications/bulk-action', payload),
    onSuccess: (res, vars) => {
      toast.success('Updated notifications', `${res.data?.updatedCount ?? vars.ids.length} item(s) updated.`);
      refreshAll();
    },
    onError: (err) => toast.error('Bulk update failed', err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiDelete(`/notifications/${id}`),
    onSuccess: () => {
      toast.success('Notification deleted');
      setDeleteTarget(null);
      setSelectedNotification(null);
      refreshAll();
    },
    onError: (err) => toast.error('Delete failed', err.message),
  });

  const markAllMutation = useMutation({
    mutationFn: () => apiPatch('/notifications/read-all', {}),
    onSuccess: () => {
      toast.success('All notifications marked read');
      refreshAll();
    },
    onError: (err) => toast.error('Failed to mark all read', err.message),
  });

  const savePrefs = useMutation({
    mutationFn: (payload: UpdateNotificationPreferencesInput) =>
      apiPut('/notifications/preferences', payload),
    onSuccess: () => {
      toast.success('Notification preferences saved');
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'preferences'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const items = feedQuery.data?.data?.items ?? [];
  const totalItems = feedQuery.data?.data?.totalItems ?? feedQuery.data?.data?.pagination?.totalItems ?? items.length;

  const handleOpenRecord = (item: NotificationItem) => {
    if (!item.isRead) {
      toggleReadMutation.mutate({ id: item.id, isRead: true });
    }
    if (item.actionPath && item.canOpenRelatedRecord !== false) {
      navigate(item.actionPath);
    } else {
      toast.warning(
        'Access restricted',
        'You do not have permission to open the linked ERP record.',
      );
    }
  };

  const columns: DataTableColumn<NotificationItem>[] = [
    {
      key: 'priority',
      header: 'Priority',
      sortable: true,
      exportValue: (r) => getEffectivePriority(r),
      render: (r) => {
        const priority = getEffectivePriority(r);
        return (
          <Badge variant={getPriorityBadgeVariant(priority)}>{priority.toUpperCase()}</Badge>
        );
      },
    },
    {
      key: 'category',
      header: 'Module',
      sortable: true,
      exportValue: (r) => getCategoryLabel(r.module ?? r.category),
      render: (r) => (
        <Badge variant="outline">{getCategoryLabel(r.module ?? r.category)}</Badge>
      ),
    },
    {
      key: 'title',
      header: 'Notification',
      exportValue: (r) => `${r.title} — ${r.message}`,
      render: (r) => (
        <button
          type="button"
          className="max-w-md text-left hover:underline"
          onClick={() => setSelectedNotification(r)}
        >
          <p className={`text-sm ${r.isRead ? 'font-normal text-foreground' : 'font-semibold text-foreground'}`}>
            {r.title}
          </p>
          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{r.message}</p>
        </button>
      ),
    },
    {
      key: 'createdAt',
      header: 'Date & Time',
      sortable: true,
      exportValue: (r) => r.createdAt,
      render: (r) => (
        <span className="whitespace-nowrap font-mono text-xs text-muted-foreground">
          {formatNotificationTime(r.createdAt)}
        </span>
      ),
    },
    {
      key: 'isRead',
      header: 'Status',
      sortable: true,
      exportValue: (r) => (r.isArchived ? 'Archived' : r.isRead ? 'Read' : 'Unread'),
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          <Badge variant={r.isRead ? 'secondary' : 'default'}>
            {r.isRead ? 'Read' : 'Unread'}
          </Badge>
          {r.isArchived ? <Badge variant="outline">Archived</Badge> : null}
        </div>
      ),
    },
  ];

  const rowActions: DataTableRowAction<NotificationItem>[] = [
    { label: 'View Details', onClick: (r) => setSelectedNotification(r) },
    {
      label: 'Mark Read',
      disabled: (r) => r.isRead,
      onClick: (r) => toggleReadMutation.mutate({ id: r.id, isRead: true }),
    },
    {
      label: 'Mark Unread',
      disabled: (r) => !r.isRead,
      onClick: (r) => toggleReadMutation.mutate({ id: r.id, isRead: false }),
    },
    {
      label: mode === 'history' ? 'Restore' : 'Archive',
      onClick: (r) => archiveMutation.mutate({ id: r.id, archived: !r.isArchived }),
    },
    {
      label: 'Open Record',
      disabled: (r) => !r.actionPath || r.canOpenRelatedRecord === false,
      onClick: (r) => handleOpenRecord(r),
    },
    {
      label: 'Delete',
      destructive: true,
      onClick: (r) => setDeleteTarget(r),
    },
  ];

  const bulkActions: DataTableBulkAction<NotificationItem>[] = [
    {
      label: 'Mark Read',
      onClick: (rows) =>
        bulkActionMutation.mutate({ ids: rows.map((r) => r.id), action: 'mark_read' }),
    },
    {
      label: 'Mark Unread',
      onClick: (rows) =>
        bulkActionMutation.mutate({ ids: rows.map((r) => r.id), action: 'mark_unread' }),
    },
    {
      label: mode === 'history' ? 'Restore Selected' : 'Archive Selected',
      onClick: (rows) =>
        bulkActionMutation.mutate({
          ids: rows.map((r) => r.id),
          action: mode === 'history' ? 'unarchive' : 'archive',
        }),
    },
  ];

  if (mode === 'settings') {
    if (prefsQuery.isLoading) return <PageLoadingState rows={5} />;
    if (prefsQuery.isError) {
      return (
        <ErrorState
          message={prefsQuery.error.message}
          onRetry={() => void prefsQuery.refetch()}
        />
      );
    }

    return (
      <div className="space-y-6">
        <PageHeader
          title="Notification Settings"
          description="Control automated operational, HR, inventory, purchase, finance, and document alerts per user account."
        />
        <Card className="max-w-3xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BellRing className="h-4 w-4 text-primary" /> Module & Alert Preferences
            </CardTitle>
            <CardDescription>
              All 12 module-level alert preferences are synchronized directly with your PostgreSQL profile.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={form.handleSubmit((v) => savePrefs.mutate(v))} className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <CheckboxField
                  control={form.control}
                  name="amcExpiryAlerts"
                  label="AMC contract expiry & renewal alerts"
                />
                <CheckboxField
                  control={form.control}
                  name="amcVisitAlerts"
                  label="AMC scheduled & overdue PM visit alerts"
                />
                <CheckboxField
                  control={form.control}
                  name="overdueTaskAlerts"
                  label="Overdue service & installation task alerts"
                />
                <CheckboxField
                  control={form.control}
                  name="lowStockAlerts"
                  label="Inventory low-stock & out-of-stock alerts"
                />
                <CheckboxField
                  control={form.control}
                  name="inventoryWorkflowAlerts"
                  label="Inventory GRN, issues, returns & tool alerts"
                />
                <CheckboxField
                  control={form.control}
                  name="purchaseWorkflowAlerts"
                  label="Purchase PR/PO approvals, bills & budget alerts"
                />
                <CheckboxField
                  control={form.control}
                  name="paymentDueAlerts"
                  label="Customer invoice & supplier bill payment alerts"
                />
                <CheckboxField
                  control={form.control}
                  name="hrLeaveAlerts"
                  label="HR leave & attendance regularization alerts"
                />
                <CheckboxField
                  control={form.control}
                  name="hrExpiryAlerts"
                  label="HR document, certification & probation alerts"
                />
                <CheckboxField
                  control={form.control}
                  name="payrollAlerts"
                  label="Payroll run draft, approval & disbursement alerts"
                />
                <CheckboxField
                  control={form.control}
                  name="documentAlerts"
                  label="Document approval, sharing & expiry alerts"
                />
                <CheckboxField
                  control={form.control}
                  name="emailDigestEnabled"
                  label="Enable daily summary email digest (SMTP)"
                />
              </div>
              <div className="pt-2">
                <Button type="submit" disabled={savePrefs.isPending}>
                  {savePrefs.isPending ? 'Saving...' : 'Save Preferences'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  const pageTitle =
    mode === 'history'
      ? 'Notification History & Archive'
      : mode === 'my'
        ? 'My Notifications'
        : 'All Notifications';

  const pageDescription =
    mode === 'history'
      ? 'Archived alerts and historical operational, HR, and finance reminders.'
      : mode === 'my'
        ? 'Notifications assigned specifically to your user account.'
        : `${feedQuery.data?.data?.unreadCount ?? 0} unread alerts across authorized ERP modules.`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={pageTitle}
        description={pageDescription}
        actions={
          <div className="flex flex-wrap gap-2">
            {canSyncReminders && mode !== 'history' ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => syncMutation.mutate()}
                disabled={syncMutation.isPending}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" /> Sync Live Alerts
              </Button>
            ) : null}
            {mode !== 'history' ? (
              <Button
                type="button"
                onClick={() => markAllMutation.mutate()}
                disabled={markAllMutation.isPending}
              >
                <CheckCheck className="h-4 w-4" aria-hidden="true" /> Mark All Read
              </Button>
            ) : null}
          </div>
        }
      />

      <DataTable
        data={items}
        columns={columns}
        isLoading={feedQuery.isLoading}
        isFetching={feedQuery.isFetching}
        isError={feedQuery.isError}
        errorMessage={feedQuery.error?.message}
        onRetry={() => void feedQuery.refetch()}
        onRefresh={() => void feedQuery.refetch()}
        searchPlaceholder="Search notifications, titles, or details..."
        searchDebounceMs={300}
        enableDateRange
        totalItems={totalItems}
        queryState={queryState}
        onQueryChange={setQueryState}
        filterValues={filterValues}
        onFilterValuesChange={(next) => {
          setFilterValues(next);
          setQueryState((prev) => ({ ...prev, page: 1 }));
        }}
        filterConfig={[
          {
            key: 'category',
            label: 'Module',
            type: 'select',
            allLabel: 'All Modules',
            options: NOTIFICATION_CATEGORIES.map((c) => ({
              value: c,
              label: getCategoryLabel(c),
            })),
          },
          {
            key: 'priority',
            label: 'Priority',
            type: 'select',
            allLabel: 'All Priorities',
            options: NOTIFICATION_PRIORITIES.map((p) => ({
              value: p,
              label: p.charAt(0).toUpperCase() + p.slice(1),
            })),
          },
          {
            key: 'isRead',
            label: 'Read Status',
            type: 'boolean',
            allLabel: 'All Alerts',
          },
        ]}
        rowActions={rowActions}
        bulkActions={bulkActions}
        exportFilename={`revotek-notifications-${mode}`}
        emptyTitle={mode === 'history' ? 'No archived notifications' : 'All caught up — no alerts'}
        emptyDescription={
          mode === 'history'
            ? 'Archived notifications will appear here.'
            : 'New operational alerts and task notifications will appear here automatically.'
        }
      />

      <NotificationDetailDialog
        notification={selectedNotification}
        open={Boolean(selectedNotification)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedNotification(null);
            if (searchParams.has('detail')) {
              const next = new URLSearchParams(searchParams);
              next.delete('detail');
              setSearchParams(next, { replace: true });
            }
          }
        }}
        onToggleRead={(item) =>
          toggleReadMutation.mutate({ id: item.id, isRead: !item.isRead })
        }
        onArchive={(item) =>
          archiveMutation.mutate({ id: item.id, archived: !item.isArchived })
        }
        onDelete={(item) => setDeleteTarget(item)}
        onOpenRecord={handleOpenRecord}
        isBusy={
          toggleReadMutation.isPending ||
          archiveMutation.isPending ||
          deleteMutation.isPending
        }
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete Notification?"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.title}" from your notification center?`
            : 'Remove this notification?'
        }
        confirmLabel="Delete"
        variant="destructive"
        isLoading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
