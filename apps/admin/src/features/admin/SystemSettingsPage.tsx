import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { systemSettingsConfigSchema, type SystemSettingsConfigInput } from '@revotek/shared';
import { Settings } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { CheckboxField, TextInputField } from '@/components/shared/FormFields';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet, apiPatch } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function SystemSettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('settings.update');

  const configQuery = useQuery({
    queryKey: ['admin', 'system-settings'],
    queryFn: () => apiGet<SystemSettingsConfigInput>('/admin/system-settings'),
  });

  const form = useForm<SystemSettingsConfigInput>({
    resolver: zodResolver(systemSettingsConfigSchema) as Resolver<SystemSettingsConfigInput>,
    defaultValues: {
      applicationName: 'Revotek Elevators ERP',
      applicationVersion: '2.0.0',
      sessionTimeoutMinutes: 480,
      enforceStrongPasswords: true,
      enableAuditTrail: true,
      defaultPageSize: 25,
      amcReminderLeadDays: 30,
      maintenanceBanner: '',
      maintenanceMode: false,
      maxUploadSizeMb: 10,
      allowedFileExtensions: 'pdf,jpg,jpeg,png,webp,xlsx,csv,docx',
      defaultCurrencySymbol: '₹',
      defaultTimezone: 'Asia/Kolkata',
    },
  });

  const data = configQuery.data?.data;
  React.useEffect(() => {
    if (data && !Array.isArray(data)) {
      form.reset({
        ...data,
        applicationName: data.applicationName ?? 'Revotek Elevators ERP',
        applicationVersion: data.applicationVersion ?? '2.0.0',
        maintenanceMode: Boolean(data.maintenanceMode),
        maxUploadSizeMb: data.maxUploadSizeMb ?? 10,
        allowedFileExtensions:
          data.allowedFileExtensions ?? 'pdf,jpg,jpeg,png,webp,xlsx,csv,docx',
        defaultCurrencySymbol: data.defaultCurrencySymbol ?? '₹',
        defaultTimezone: data.defaultTimezone ?? 'Asia/Kolkata',
      });
    }
  }, [data, form]);

  const updateMutation = useMutation({
    mutationFn: (payload: SystemSettingsConfigInput) => apiPatch('/admin/system-settings', payload),
    onSuccess: () => {
      toast.success('System configuration saved');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'system-settings'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'public-config'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  if (configQuery.isLoading) {
    return <PageLoadingState rows={5} />;
  }

  if (configQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="System Settings"
          description="Manage ERP security policies, session timeouts, upload limits, pagination defaults, and maintenance notices."
        />
        <ErrorState message={configQuery.error.message} onRetry={() => void configQuery.refetch()} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings"
        description="Manage ERP application metadata, upload limits, pagination defaults, and system maintenance banners."
      />
      <Card className="max-w-4xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Settings className="h-4 w-4 text-primary" aria-hidden="true" />
            Application & Operational Defaults
          </CardTitle>
          <CardDescription>All changes are recorded in the Audit Trail and apply across the Admin Web Panel.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-5" onSubmit={form.handleSubmit((values) => updateMutation.mutate(values))}>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="applicationName" label="Application Name" disabled={!canEdit} />
              <TextInputField control={form.control} name="applicationVersion" label="Application Version" disabled={!canEdit} />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="sessionTimeoutMinutes" label="Session Timeout (mins)" type="number" required disabled={!canEdit} />
              <TextInputField control={form.control} name="defaultPageSize" label="Default Table Page Size" type="number" required disabled={!canEdit} />
              <TextInputField control={form.control} name="amcReminderLeadDays" label="AMC Reminder Lead (days)" type="number" required disabled={!canEdit} />
              <TextInputField control={form.control} name="maxUploadSizeMb" label="Max File Upload (MB)" type="number" disabled={!canEdit} />
              <TextInputField control={form.control} name="defaultCurrencySymbol" label="Currency Symbol" disabled={!canEdit} />
              <TextInputField control={form.control} name="defaultTimezone" label="System Timezone" disabled={!canEdit} />
            </div>

            <TextInputField
              control={form.control}
              name="allowedFileExtensions"
              label="Allowed Upload Extensions"
              helperText="Comma-separated list of safe extensions (e.g. pdf,jpg,jpeg,png,webp,xlsx,csv,docx)."
              disabled={!canEdit}
            />

            <TextInputField
              control={form.control}
              name="maintenanceBanner"
              label="System Announcement / Maintenance Banner"
              placeholder="Optional banner shown across all active sessions..."
              disabled={!canEdit}
            />

            <div className="space-y-2">
              <CheckboxField
                control={form.control}
                name="maintenanceMode"
                label="Enable Scheduled Maintenance Notice Mode"
                disabled={!canEdit}
              />
              <CheckboxField
                control={form.control}
                name="enforceStrongPasswords"
                label="Enforce Strong Password Policy (mixed case + digit rules)"
                disabled={!canEdit}
              />
              <CheckboxField
                control={form.control}
                name="enableAuditTrail"
                label="Enable Full Mutation Audit Trail"
                disabled={!canEdit}
              />
            </div>

            {canEdit ? (
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? 'Saving...' : 'Save System Settings'}
              </Button>
            ) : null}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
