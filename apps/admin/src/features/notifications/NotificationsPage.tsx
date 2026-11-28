import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  updateNotificationPreferencesSchema,
  type NotificationFeedResponse,
  type NotificationItem,
  type NotificationPreferenceItem,
  type UpdateNotificationPreferencesInput,
} from '@revotek/shared';
import { BellRing, CheckCheck, RefreshCw } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import { CheckboxField } from '@/components/shared/FormFields';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';

export function NotificationsPage({ mode }: { mode: 'all' | 'history' | 'settings' }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { toast } = useToast();

  const feedQuery = useQuery({
    queryKey: ['notifications', 'feed', mode],
    queryFn: () => apiGet<NotificationFeedResponse>('/notifications'),
    enabled: mode !== 'settings',
  });

  const prefsQuery = useQuery({
    queryKey: ['notifications', 'preferences'],
    queryFn: () => apiGet<NotificationPreferenceItem>('/notifications/preferences'),
    enabled: mode === 'settings',
  });

  const form = useForm<UpdateNotificationPreferencesInput>({
    resolver: zodResolver(updateNotificationPreferencesSchema),
    defaultValues: {
      amcExpiryAlerts: true,
      overdueTaskAlerts: true,
      lowStockAlerts: true,
      paymentDueAlerts: true,
      emailDigestEnabled: false,
    },
  });

  const prefData = prefsQuery.data?.data;
  React.useEffect(() => {
    if (prefData) form.reset(prefData);
  }, [prefData, form]);

  const syncMutation = useMutation({
    mutationFn: () => apiPost<{ createdCount: number }>('/notifications/sync-reminders', {}),
    onSuccess: (res) => {
      toast.success('Alerts refreshed', `Generated ${res.data?.createdCount ?? 0} new reminders.`);
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err) => toast.error('Sync failed', err.message),
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => apiPatch(`/notifications/${id}/read`, {}),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllMutation = useMutation({
    mutationFn: () => apiPost('/notifications/read-all', {}),
    onSuccess: () => {
      toast.success('All notifications marked read');
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const savePrefs = useMutation({
    mutationFn: (payload: UpdateNotificationPreferencesInput) =>
      apiPatch('/notifications/preferences', payload),
    onSuccess: () => {
      toast.success('Notification preferences saved');
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'preferences'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const items = React.useMemo(() => {
    const all = feedQuery.data?.data?.items ?? [];
    if (mode === 'history') return all.filter((i) => i.isRead);
    return all;
  }, [feedQuery.data, mode]);

  const columns: DataTableColumn<NotificationItem>[] = [
    {
      key: 'severity',
      header: 'Severity',
      exportValue: (r) => r.severity,
      render: (r) => (
        <Badge
          variant={
            r.severity === 'critical' ? 'destructive' : r.severity === 'warning' ? 'warning' : 'outline'
          }
        >
          {r.severity.toUpperCase()}
        </Badge>
      ),
    },
    { key: 'category', header: 'Module', exportValue: (r) => r.category, render: (r) => <Badge variant="secondary">{r.category.toUpperCase()}</Badge> },
    { key: 'title', header: 'Alert', exportValue: (r) => r.title, render: (r) => <span className={r.isRead ? 'text-muted-foreground' : 'font-semibold'}>{r.title}</span> },
    { key: 'message', header: 'Details', exportValue: (r) => r.message, render: (r) => r.message },
    { key: 'isRead', header: 'State', exportValue: (r) => (r.isRead ? 'Read' : 'Unread'), render: (r) => <Badge variant={r.isRead ? 'outline' : 'default'}>{r.isRead ? 'Read' : 'Unread'}</Badge> },
  ];

  const rowActions: DataTableRowAction<NotificationItem>[] = [
    {
      label: 'Mark as Read',
      disabled: (r) => r.isRead,
      onClick: (r) => markReadMutation.mutate(r.id),
    },
    {
      label: 'Open Record',
      disabled: (r) => !r.actionPath,
      onClick: (r) => {
        if (r.actionPath) navigate(r.actionPath);
      },
    },
  ];

  if (mode === 'settings') {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Notification Settings"
          description="Configure automated ERP reminders and alert channels for your account."
        />
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BellRing className="h-4 w-4 text-primary" aria-hidden="true" />
              Alert Subscriptions
            </CardTitle>
            <CardDescription>Choose which operational alerts appear in your notification center.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={form.handleSubmit((data) => savePrefs.mutate(data))}>
              <CheckboxField control={form.control} name="amcExpiryAlerts" label="AMC Contract Expiry Reminders (30 days before expiry)" />
              <CheckboxField control={form.control} name="overdueTaskAlerts" label="Overdue Elevator Task Alerts" />
              <CheckboxField control={form.control} name="lowStockAlerts" label="Low Stock & Reorder Threshold Alerts" />
              <CheckboxField control={form.control} name="paymentDueAlerts" label="Customer & Supplier Payment Due Alerts" />
              <CheckboxField control={form.control} name="emailDigestEnabled" label="Daily Email Summary Digest" />
              <Button type="submit" disabled={savePrefs.isPending}>
                {savePrefs.isPending ? 'Saving...' : 'Save Preferences'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'history' ? 'Notification History' : 'All Notifications'}
        description={
          mode === 'history'
            ? 'Archive of acknowledged alerts and system notifications.'
            : 'Real-time operational reminders across AMC renewals, overdue tasks, stock alerts, and payments.'
        }
        actions={
          mode === 'all' ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => syncMutation.mutate()} disabled={syncMutation.isPending}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Check Operational Reminders
              </Button>
              <Button type="button" onClick={() => markAllMutation.mutate()} disabled={markAllMutation.isPending}>
                <CheckCheck className="h-4 w-4" aria-hidden="true" />
                Mark All Read
              </Button>
            </div>
          ) : null
        }
      />

      <DataTable
        data={items}
        columns={columns}
        isLoading={feedQuery.isLoading}
        isError={feedQuery.isError}
        errorMessage={feedQuery.error?.message}
        onRetry={() => void feedQuery.refetch()}
        onRefresh={() => void feedQuery.refetch()}
        exportFilename={`revotek-notifications-${mode}`}
        rowActions={rowActions}
        emptyTitle={mode === 'history' ? 'No read notifications yet' : 'You are all caught up'}
        emptyDescription="Click Check Operational Reminders to scan for expiring AMCs, overdue tasks, low stock, or overdue invoices."
      />
    </div>
  );
}
