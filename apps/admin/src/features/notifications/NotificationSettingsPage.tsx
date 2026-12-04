import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  NOTIFICATION_PRIORITIES,
  updateNotificationPreferencesSchema,
  type NotificationPreferenceItem,
  type NotificationSettingsItem,
  type NotificationUserDeviceItem,
  type UpdateNotificationPreferencesInput,
  type UpdateNotificationSettingsInput,
} from '@revotek/shared';
import { BellRing, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { CheckboxField } from '@/components/shared/FormFields';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiDelete, apiGet, apiPost, apiPut } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

function parseDayList(raw: string, fallback: number[]): number[] {
  const nums = raw
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 365);
  return nums.length > 0 ? nums : fallback;
}

export function NotificationSettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const canViewAdminSettings =
    hasPermission('notifications.settings.manage') ||
    hasPermission('notifications.view_all') ||
    hasPermission('settings.update');
  const canEditAdminSettings =
    hasPermission('notifications.settings.manage') || hasPermission('settings.update');

  const prefsQuery = useQuery({
    queryKey: ['notifications', 'preferences'],
    queryFn: () => apiGet<NotificationPreferenceItem>('/notifications/preferences'),
  });

  const devicesQuery = useQuery({
    queryKey: ['notifications', 'devices'],
    queryFn: () => apiGet<NotificationUserDeviceItem[]>('/notifications/devices'),
  });

  const adminSettingsQuery = useQuery({
    queryKey: ['notifications', 'admin-settings'],
    queryFn: () => apiGet<NotificationSettingsItem>('/notifications/settings'),
    enabled: canViewAdminSettings,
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
      inAppEnabled: true,
      emailEnabled: true,
      whatsappEnabled: false,
      smsEnabled: false,
      pushEnabled: false,
      weeklySummaryEnabled: false,
      reminderAlertsEnabled: true,
      soundEnabled: true,
      quietHoursEnabled: false,
      quietHoursStart: '22:00',
      quietHoursEnd: '08:00',
      modulePreferences: {},
      eventPreferences: {},
      priorityPreferences: {},
    },
  });

  const prefData = prefsQuery.data?.data;
  React.useEffect(() => {
    if (prefData) {
      form.reset({
        ...form.getValues(),
        ...prefData,
        inAppEnabled: prefData.inAppEnabled ?? true,
        emailEnabled: prefData.emailEnabled ?? true,
        whatsappEnabled: prefData.whatsappEnabled ?? false,
        smsEnabled: prefData.smsEnabled ?? false,
        pushEnabled: prefData.pushEnabled ?? false,
        weeklySummaryEnabled: prefData.weeklySummaryEnabled ?? false,
        reminderAlertsEnabled: prefData.reminderAlertsEnabled ?? true,
        soundEnabled: prefData.soundEnabled ?? true,
        quietHoursEnabled: prefData.quietHoursEnabled ?? false,
        quietHoursStart: prefData.quietHoursStart ?? '22:00',
        quietHoursEnd: prefData.quietHoursEnd ?? '08:00',
        modulePreferences: prefData.modulePreferences ?? {},
        eventPreferences: prefData.eventPreferences ?? {},
        priorityPreferences: prefData.priorityPreferences ?? {},
      });
    }
  }, [prefData, form]);

  const [adminState, setAdminState] = React.useState<NotificationSettingsItem | null>(null);
  const [amcDaysText, setAmcDaysText] = React.useState('30, 15, 7, 1, 0');
  const [invDaysText, setInvDaysText] = React.useState('7, 3, 1');

  React.useEffect(() => {
    if (adminSettingsQuery.data?.data) {
      const s = adminSettingsQuery.data.data;
      setAdminState(s);
      setAmcDaysText((s.amcReminderDays ?? [30, 15, 7, 1, 0]).join(', '));
      setInvDaysText((s.invoiceReminderDays ?? [7, 3, 1]).join(', '));
    }
  }, [adminSettingsQuery.data]);

  const savePrefs = useMutation({
    mutationFn: (payload: UpdateNotificationPreferencesInput) =>
      apiPut('/notifications/preferences', payload),
    onSuccess: () => {
      toast.success('Notification preferences saved');
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'preferences'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const saveAdminSettings = useMutation({
    mutationFn: (payload: UpdateNotificationSettingsInput) =>
      apiPut('/notifications/settings', payload),
    onSuccess: () => {
      toast.success('Global notification policy updated');
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'admin-settings'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const registerDeviceMutation = useMutation({
    mutationFn: (payload: { platform: 'web_push' | 'android' | 'ios'; deviceLabel: string; endpoint?: string }) =>
      apiPost('/notifications/devices', payload),
    onSuccess: () => {
      toast.success('Browser push device registered');
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'devices'] });
    },
    onError: (err) => toast.error('Device registration failed', err.message),
  });

  const revokeDeviceMutation = useMutation({
    mutationFn: (id: string) => apiDelete(`/notifications/devices/${id}`),
    onSuccess: () => {
      toast.info('Device revoked');
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'devices'] });
    },
    onError: (err) => toast.error('Revoke failed', err.message),
  });

  const handleEnableBrowserPush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      toast.warning('Not supported', 'Browser notifications are unavailable in this browser.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      toast.warning('Permission denied', 'Allow notifications in your browser settings.');
      return;
    }
    let endpoint = `browser://${window.location.host}/${navigator.userAgent.slice(0, 32)}`;
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.register('/sw.js').catch(() => null);
      const sub = await reg?.pushManager?.getSubscription().catch(() => null);
      if (sub?.endpoint) endpoint = sub.endpoint;
    }
    registerDeviceMutation.mutate({
      platform: 'web_push',
      deviceLabel: `Browser (${navigator.platform || 'Web'})`,
      endpoint,
    });
  };

  if (prefsQuery.isLoading) return <PageLoadingState rows={5} />;
  if (prefsQuery.isError) {
    return (
      <ErrorState
        message={prefsQuery.error.message}
        onRetry={() => void prefsQuery.refetch()}
      />
    );
  }

  const registeredDevices = Array.isArray(devicesQuery.data?.data) ? devicesQuery.data.data : [];
  const browserPermissionStatus =
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'default';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notification Settings"
        description="Manage personal channel/module preferences, quiet hours, registered devices, and company-wide notification policies."
      />

      <Tabs defaultValue="preferences">
        <TabsList>
          <TabsTrigger value="preferences">My Preferences & Devices</TabsTrigger>
          {canViewAdminSettings ? (
            <TabsTrigger value="admin">Admin Policy & Providers</TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="preferences" className="space-y-6 pt-2">
          <form onSubmit={form.handleSubmit((v) => savePrefs.mutate(v))} className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <BellRing className="h-4 w-4 text-primary" /> Channels, Digest & Quiet Hours
                </CardTitle>
                <CardDescription>
                  Select preferred delivery channels and Do Not Disturb schedules. Critical security alerts follow company policy.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <CheckboxField control={form.control} name="inAppEnabled" label="In-App Bell & Real-Time Popups" />
                  <CheckboxField control={form.control} name="emailEnabled" label="Email Notifications (SMTP)" />
                  <CheckboxField control={form.control} name="whatsappEnabled" label="WhatsApp Notifications" />
                  <CheckboxField control={form.control} name="smsEnabled" label="SMS Alerts" />
                  <CheckboxField control={form.control} name="pushEnabled" label="Browser / Mobile Push" />
                  <CheckboxField control={form.control} name="soundEnabled" label="Notification Chime Sound" />
                  <CheckboxField control={form.control} name="emailDigestEnabled" label="Daily Summary Email Digest" />
                  <CheckboxField control={form.control} name="weeklySummaryEnabled" label="Weekly Summary Digest" />
                  <CheckboxField control={form.control} name="quietHoursEnabled" label="Enable Quiet Hours / DND" />
                </div>

                <div className="grid max-w-md grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Quiet Hours Start</Label>
                    <Input
                      type="time"
                      value={form.watch('quietHoursStart') ?? '22:00'}
                      onChange={(e) => form.setValue('quietHoursStart', e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Quiet Hours End</Label>
                    <Input
                      type="time"
                      value={form.watch('quietHoursEnd') ?? '08:00'}
                      onChange={(e) => form.setValue('quietHoursEnd', e.target.value)}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Module & Alert Categories</CardTitle>
                <CardDescription>All 12 module-level alert preferences are stored per user in PostgreSQL.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <CheckboxField control={form.control} name="amcExpiryAlerts" label="AMC contract expiry & renewal alerts" />
                  <CheckboxField control={form.control} name="amcVisitAlerts" label="AMC scheduled & overdue PM visit alerts" />
                  <CheckboxField control={form.control} name="overdueTaskAlerts" label="Overdue service & installation task alerts" />
                  <CheckboxField control={form.control} name="lowStockAlerts" label="Inventory low-stock & out-of-stock alerts" />
                  <CheckboxField control={form.control} name="inventoryWorkflowAlerts" label="Inventory GRN, issues, returns & tool alerts" />
                  <CheckboxField control={form.control} name="purchaseWorkflowAlerts" label="Purchase PR/PO approvals, bills & budget alerts" />
                  <CheckboxField control={form.control} name="paymentDueAlerts" label="Customer invoice & supplier bill payment alerts" />
                  <CheckboxField control={form.control} name="hrLeaveAlerts" label="HR leave & attendance regularization alerts" />
                  <CheckboxField control={form.control} name="hrExpiryAlerts" label="HR document, certification & probation alerts" />
                  <CheckboxField control={form.control} name="payrollAlerts" label="Payroll run draft, approval & disbursement alerts" />
                  <CheckboxField control={form.control} name="documentAlerts" label="Document approval, sharing & expiry alerts" />
                  <CheckboxField control={form.control} name="reminderAlertsEnabled" label="Automated background reminder notifications" />
                </div>
                <div className="pt-2">
                  <Button type="submit" disabled={savePrefs.isPending}>
                    {savePrefs.isPending ? 'Saving...' : 'Save Preferences'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </form>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Smartphone className="h-4 w-4 text-primary" /> Browser Push & Registered Devices
                  </CardTitle>
                  <CardDescription>
                    Browser permission: <Badge variant="outline">{browserPermissionStatus.toUpperCase()}</Badge>
                  </CardDescription>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => void handleEnableBrowserPush()}>
                  Subscribe This Browser
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {registeredDevices.length === 0 ? (
                <p className="text-xs text-muted-foreground">No active push devices registered for your account.</p>
              ) : (
                <div className="divide-y divide-border">
                  {registeredDevices.map((dev) => (
                    <div key={dev.id} className="flex items-center justify-between py-2 text-sm">
                      <div>
                        <p className="font-medium">{dev.deviceLabel ?? dev.platform.toUpperCase()}</p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {dev.platform} • {dev.endpointMasked ?? 'Registered'}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive"
                        onClick={() => revokeDeviceMutation.mutate(dev.id)}
                      >
                        <Trash2 className="h-4 w-4" /> Revoke
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {canViewAdminSettings && adminState ? (
          <TabsContent value="admin" className="space-y-6 pt-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="h-4 w-4 text-primary" /> External Channel Provider Status
                </CardTitle>
                <CardDescription>
                  Credentials are loaded strictly from environment variables (`process.env`); delivery never simulates provider confirmation.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Badge variant={adminState.providers?.smtpConfigured ? 'success' : 'secondary'}>
                  SMTP Email: {adminState.providers?.smtpConfigured ? 'Configured' : 'Unconfigured'}
                </Badge>
                <Badge variant={adminState.providers?.whatsappConfigured ? 'success' : 'secondary'}>
                  WhatsApp API: {adminState.providers?.whatsappConfigured ? 'Configured' : 'Unconfigured'}
                </Badge>
                <Badge variant={adminState.providers?.smsConfigured ? 'success' : 'secondary'}>
                  SMS Gateway: {adminState.providers?.smsConfigured ? 'Configured' : 'Unconfigured'}
                </Badge>
                <Badge variant={adminState.providers?.browserPushConfigured ? 'success' : 'secondary'}>
                  VAPID Web Push: {adminState.providers?.browserPushConfigured ? 'Configured' : 'Unconfigured'}
                </Badge>
                <Badge variant={adminState.providers?.mobilePushConfigured ? 'success' : 'secondary'}>
                  Mobile Push Relay: {adminState.providers?.mobilePushConfigured ? 'Configured' : 'Unconfigured'}
                </Badge>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Company-Wide Notification & Reminder Policy</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={adminState.globalEnabled}
                      onCheckedChange={(v) => setAdminState((s) => (s ? { ...s, globalEnabled: Boolean(v) } : s))}
                    />
                    Global Dispatch Enabled
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={adminState.emailEnabled}
                      onCheckedChange={(v) => setAdminState((s) => (s ? { ...s, emailEnabled: Boolean(v) } : s))}
                    />
                    Email Channel Allowed
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={adminState.whatsappEnabled}
                      onCheckedChange={(v) => setAdminState((s) => (s ? { ...s, whatsappEnabled: Boolean(v) } : s))}
                    />
                    WhatsApp Channel Allowed
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={adminState.smsEnabled}
                      onCheckedChange={(v) => setAdminState((s) => (s ? { ...s, smsEnabled: Boolean(v) } : s))}
                    />
                    SMS Channel Allowed
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={adminState.browserPushEnabled}
                      onCheckedChange={(v) => setAdminState((s) => (s ? { ...s, browserPushEnabled: Boolean(v) } : s))}
                    />
                    Browser Push Allowed
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={adminState.enforceCriticalSecurityAlerts}
                      onCheckedChange={(v) =>
                        setAdminState((s) => (s ? { ...s, enforceCriticalSecurityAlerts: Boolean(v) } : s))
                      }
                    />
                    Lock Critical Security Alerts
                  </label>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label>Default Priority</Label>
                    <select
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                      value={adminState.defaultPriority}
                      onChange={(e) =>
                        setAdminState((s) =>
                          s ? { ...s, defaultPriority: e.target.value as NotificationSettingsItem['defaultPriority'] } : s,
                        )
                      }
                    >
                      {NOTIFICATION_PRIORITIES.map((p) => (
                        <option key={p} value={p}>{p.toUpperCase()}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label>Retry Max Attempts</Label>
                    <Input
                      type="number"
                      value={adminState.retryMaxAttempts}
                      onChange={(e) =>
                        setAdminState((s) => (s ? { ...s, retryMaxAttempts: Number(e.target.value) || 3 } : s))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Retention Period (Days)</Label>
                    <Input
                      type="number"
                      value={adminState.retentionDays}
                      onChange={(e) =>
                        setAdminState((s) => (s ? { ...s, retentionDays: Number(e.target.value) || 180 } : s))
                      }
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label>AMC Expiry Reminder Schedule (Days Before)</Label>
                    <Input value={amcDaysText} onChange={(e) => setAmcDaysText(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label>Invoice / Bill Due Days</Label>
                    <Input value={invDaysText} onChange={(e) => setInvDaysText(e.target.value)} />
                  </div>
                </div>

                {canEditAdminSettings ? (
                  <Button
                    type="button"
                    disabled={saveAdminSettings.isPending}
                    onClick={() =>
                      saveAdminSettings.mutate({
                        ...adminState,
                        amcReminderDays: parseDayList(amcDaysText, [30, 15, 7, 1, 0]),
                        invoiceReminderDays: parseDayList(invDaysText, [7, 3, 1]),
                      })
                    }
                  >
                    {saveAdminSettings.isPending ? 'Saving...' : 'Save Admin Notification Policy'}
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}
