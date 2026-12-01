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
import { useForm, type Resolver } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import { CheckboxField } from '@/components/shared/FormFields';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet, apiPost, apiPut } from '@/lib/api/client';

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
    resolver: zodResolver(updateNotificationPreferencesSchema) as Resolver<UpdateNotificationPreferencesInput>,
    defaultValues: {
      amcExpiryAlerts: true,
      overdueTaskAlerts: true,
      lowStockAlerts: true,
      paymentDueAlerts: true,
      hrLeaveAlerts: true,
      hrExpiryAlerts: true,
      payrollAlerts: true,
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
    mutationFn: (id: string) => apiPost(`/notifications/${id}/read`, {}),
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
      apiPut('/notifications/preferences', payload),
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
            r.severity === 'critical'
              ? 'destructive'
              : r.severity === 'warning'
                ? 'warning'
                : 'secondary'
          }
        >
          {r.severity.toUpperCase()}
        </Badge>
      ),
    },
    { key: 'category', header: 'Module', exportValue: (r) => r.category, render: (r) => r.category.toUpperCase() },
    { key: 'title', header: 'Alert', exportValue: (r) => r.title, render: (r) => <span className="font-medium">{r.title}</span> },
    { key: 'message', header: 'Details', exportValue: (r) => r.message, render: (r) => <span className="text-xs text-muted-foreground">{r.message}</span> },
    { key: 'createdAt', header: 'Date', exportValue: (r) => r.createdAt, render: (r) => <span className="font-mono text-xs">{r.createdAt.slice(0, 10)}</span> },
    { key: 'isRead', header: 'State', exportValue: (r) => (r.isRead ? 'Read' : 'Unread'), render: (r) => <Badge variant={r.isRead ? 'secondary' : 'outline'}>{r.isRead ? 'Read' : 'Unread'}</Badge> },
  ];

  const rowActions: DataTableRowAction<NotificationItem>[] = [
    { label: 'Mark Read', disabled: (r) => r.isRead, onClick: (r) => markReadMutation.mutate(r.id) },
    { label: 'Open Module', disabled: (r) => !r.actionPath, onClick: (r) => { if (r.actionPath) navigate(r.actionPath); } },
  ];

  if (mode === 'settings') {
    if (prefsQuery.isLoading) return <PageLoadingState rows={4} />;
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
        <PageHeader title="Notification Settings" description="Control automated operational, HR, and payroll reminder alerts." />
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BellRing className="h-4 w-4 text-primary" /> Alert Categories
            </CardTitle>
            <CardDescription>Stored per user account in PostgreSQL.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={form.handleSubmit((v) => savePrefs.mutate(v))} className="space-y-4">
              <CheckboxField control={form.control} name="amcExpiryAlerts" label="AMC contract expiry alerts (within 30 days)" />
              <CheckboxField control={form.control} name="overdueTaskAlerts" label="Overdue service & installation task alerts" />
              <CheckboxField control={form.control} name="lowStockAlerts" label="Inventory low-stock threshold warnings" />
              <CheckboxField control={form.control} name="paymentDueAlerts" label="Customer invoice overdue & payment reminders" />
              <CheckboxField control={form.control} name="hrLeaveAlerts" label="HR leave & attendance correction approval alerts" />
              <CheckboxField control={form.control} name="hrExpiryAlerts" label="HR document, probation, certification & interview alerts" />
              <CheckboxField control={form.control} name="payrollAlerts" label="Payroll draft approval & disbursement alerts" />
              <CheckboxField control={form.control} name="emailDigestEnabled" label="Enable daily summary email digest (SMTP)" />
              <div className="pt-2">
                <Button type="submit" disabled={savePrefs.isPending}>Save Preferences</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'history' ? 'Alert History' : 'Notifications Center'}
        description={
          mode === 'history'
            ? 'Previously read alerts and historical operational/HR reminders.'
            : `${feedQuery.data?.data?.unreadCount ?? 0} unread alerts across ERP operations, HR, and payroll.`
        }
        actions={
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => syncMutation.mutate()} disabled={syncMutation.isPending}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> Sync Live Alerts
            </Button>
            <Button type="button" onClick={() => markAllMutation.mutate()} disabled={markAllMutation.isPending}>
              <CheckCheck className="h-4 w-4" aria-hidden="true" /> Mark All Read
            </Button>
          </div>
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
        searchPlaceholder="Search alerts, modules, or messages..."
        filterConfig={[
          {
            key: 'severity',
            label: 'Severity',
            type: 'select',
            allLabel: 'All Severities',
            options: [
              { value: 'info', label: 'Info' },
              { value: 'warning', label: 'Warning' },
              { value: 'critical', label: 'Critical' },
            ],
          },
          {
            key: 'isRead',
            label: 'Read Status',
            type: 'boolean',
            allLabel: 'All Alerts',
          },
        ]}
        rowActions={rowActions}
        exportFilename="revotek-notifications"
        emptyTitle="All caught up — no alerts"
      />
    </div>
  );
}
