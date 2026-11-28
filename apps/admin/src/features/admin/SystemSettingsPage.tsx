import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { systemSettingsConfigSchema, type SystemSettingsConfigInput } from '@revotek/shared';
import { Settings } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { CheckboxField, TextInputField } from '@/components/shared/FormFields';
import { PageHeader } from '@/components/shared/StateViews';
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
    resolver: zodResolver(systemSettingsConfigSchema),
    defaultValues: {
      sessionTimeoutMinutes: 480,
      enforceStrongPasswords: true,
      enableAuditTrail: true,
      defaultPageSize: 25,
      amcReminderLeadDays: 30,
      maintenanceBanner: '',
    },
  });

  const data = configQuery.data?.data;
  React.useEffect(() => {
    if (data) form.reset(data);
  }, [data, form]);

  const updateMutation = useMutation({
    mutationFn: (payload: SystemSettingsConfigInput) => apiPatch('/admin/system-settings', payload),
    onSuccess: () => {
      toast.success('System configuration saved');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'system-settings'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings"
        description="Manage ERP security policies, session timeouts, pagination defaults, and automated alert windows."
      />
      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Settings className="h-4 w-4 text-primary" aria-hidden="true" />
            Security & Operational Defaults
          </CardTitle>
          <CardDescription>Changes are logged in the Security Audit Trail.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={form.handleSubmit((values) => updateMutation.mutate(values))}>
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="sessionTimeoutMinutes" label="Session Timeout (mins)" type="number" required disabled={!canEdit} />
              <TextInputField control={form.control} name="defaultPageSize" label="Default Table Page Size" type="number" required disabled={!canEdit} />
              <TextInputField control={form.control} name="amcReminderLeadDays" label="AMC Reminder Lead (days)" type="number" required disabled={!canEdit} />
            </div>
            <TextInputField control={form.control} name="maintenanceBanner" label="System Announcement Banner" disabled={!canEdit} />
            <CheckboxField control={form.control} name="enforceStrongPasswords" label="Enforce Strong Password Policy (12+ chars mixed case)" disabled={!canEdit} />
            <CheckboxField control={form.control} name="enableAuditTrail" label="Enable Full Mutation Audit Trail" disabled={!canEdit} />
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
