import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminModuleSettingsSchema, type AdminModuleSettings } from '@revotek/shared';
import { SlidersHorizontal } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { CheckboxField, TextInputField } from '@/components/shared/FormFields';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet, apiPut } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function AdministrationSettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('settings.update');

  const settingsQuery = useQuery({
    queryKey: ['admin', 'module-settings'],
    queryFn: () => apiGet<AdminModuleSettings>('/admin/settings'),
  });

  const form = useForm<AdminModuleSettings>({
    resolver: zodResolver(adminModuleSettingsSchema) as Resolver<AdminModuleSettings>,
    defaultValues: {
      auditRetentionDays: 365,
      loginHistoryRetentionDays: 180,
      accessRequestRequireCeoForSensitive: true,
      allowSelfServiceAccessRequests: true,
      defaultTemporaryAccessHours: 48,
      enableSecurityAlertEmails: true,
      backupRetentionDays: 90,
    },
  });

  const data = settingsQuery.data?.data;
  React.useEffect(() => {
    if (data && !Array.isArray(data)) {
      form.reset(data);
    }
  }, [data, form]);

  const saveMutation = useMutation({
    mutationFn: (payload: AdminModuleSettings) => apiPut('/admin/settings', payload),
    onSuccess: () => {
      toast.success('Administration settings saved');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'module-settings'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  if (settingsQuery.isLoading) {
    return <PageLoadingState rows={5} />;
  }

  if (settingsQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Administration Module Settings"
          description="Configure data retention windows, access request governance rules, and alert policies."
        />
        <ErrorState message={settingsQuery.error.message} onRetry={() => void settingsQuery.refetch()} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Administration Module Settings"
        description="Configure retention policies for audit trails, login events, backups, and access request governance."
      />

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
            Governance & Retention Policies
          </CardTitle>
          <CardDescription>
            Applied across the Administration dashboard, background cleanup jobs, and approval stages.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-5"
            onSubmit={form.handleSubmit((vals) => saveMutation.mutate(vals))}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField
                control={form.control}
                name="auditRetentionDays"
                label="Audit Log Retention (days)"
                type="number"
                required
                disabled={!canEdit}
              />
              <TextInputField
                control={form.control}
                name="loginHistoryRetentionDays"
                label="Login History Retention (days)"
                type="number"
                required
                disabled={!canEdit}
              />
              <TextInputField
                control={form.control}
                name="backupRetentionDays"
                label="Backup Metadata Retention (days)"
                type="number"
                required
                disabled={!canEdit}
              />
              <TextInputField
                control={form.control}
                name="defaultTemporaryAccessHours"
                label="Default Temporary Access (hours)"
                type="number"
                required
                disabled={!canEdit}
              />
            </div>

            <div className="space-y-2">
              <CheckboxField
                control={form.control}
                name="accessRequestRequireCeoForSensitive"
                label="Require CEO / Super Admin sign-off for sensitive roles & permissions"
                disabled={!canEdit}
              />
              <CheckboxField
                control={form.control}
                name="allowSelfServiceAccessRequests"
                label="Allow employees to submit self-service access elevation requests"
                disabled={!canEdit}
              />
              <CheckboxField
                control={form.control}
                name="enableSecurityAlertEmails"
                label="Dispatch email alerts to admins when critical security events occur"
                disabled={!canEdit}
              />
            </div>

            {canEdit ? (
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Saving...' : 'Save Administration Settings'}
              </Button>
            ) : null}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
