import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, Settings2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { CheckboxField, TextInputField } from '@/components/shared/FormFields';
import { PageHeader, PageLoadingState, ErrorState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet, apiPatch } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const hrSettingsSchema = z.object({
  probationDefaultDays: z.coerce.number().int().min(0).max(365),
  noticePeriodDefaultDays: z.coerce.number().int().min(0).max(180),
  documentExpiryReminderDays: z.coerce.number().int().min(1).max(180),
  certificationExpiryReminderDays: z.coerce.number().int().min(1).max(180),
  birthdayAlertsEnabled: z.boolean(),
  anniversaryAlertsEnabled: z.boolean(),
  autoMarkAbsentCutoffTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM 24h format'),
  fieldVisitGpsRequired: z.boolean(),
});

type HrSettingsForm = z.infer<typeof hrSettingsSchema>;

export function HrSettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('hr.settings.update');

  const settingsQuery = useQuery({
    queryKey: ['hr', 'settings'],
    queryFn: () => apiGet<HrSettingsForm>('/hr/settings'),
  });

  const form = useForm<HrSettingsForm>({
    resolver: zodResolver(hrSettingsSchema),
    defaultValues: {
      probationDefaultDays: 90,
      noticePeriodDefaultDays: 30,
      documentExpiryReminderDays: 30,
      certificationExpiryReminderDays: 45,
      birthdayAlertsEnabled: true,
      anniversaryAlertsEnabled: true,
      autoMarkAbsentCutoffTime: '12:00',
      fieldVisitGpsRequired: false,
    },
  });

  const data = settingsQuery.data?.data;
  React.useEffect(() => {
    if (data) form.reset(data);
  }, [data, form]);

  const saveMutation = useMutation({
    mutationFn: (payload: HrSettingsForm) => apiPatch('/hr/settings', payload),
    onSuccess: () => {
      toast.success('HR policy settings saved');
      void queryClient.invalidateQueries({ queryKey: ['hr', 'settings'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  if (settingsQuery.isLoading) return <PageLoadingState rows={4} />;
  if (settingsQuery.isError) {
    return (
      <ErrorState
        message={settingsQuery.error.message}
        onRetry={() => void settingsQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="HR Settings & Policies"
        description="Configure probation periods, notice durations, document expiry reminders, and field attendance rules."
      />

      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Settings2 className="h-4 w-4 text-primary" /> Global HR Defaults
          </CardTitle>
          <CardDescription>Applied across employee onboarding, attendance, and automated reminders.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField
                control={form.control}
                name="probationDefaultDays"
                label="Default Probation Duration (Days)"
                type="number"
                disabled={!canEdit}
              />
              <TextInputField
                control={form.control}
                name="noticePeriodDefaultDays"
                label="Default Notice Period (Days)"
                type="number"
                disabled={!canEdit}
              />
              <TextInputField
                control={form.control}
                name="documentExpiryReminderDays"
                label="Document Expiry Alert Window (Days)"
                type="number"
                disabled={!canEdit}
              />
              <TextInputField
                control={form.control}
                name="certificationExpiryReminderDays"
                label="Certification Expiry Alert Window (Days)"
                type="number"
                disabled={!canEdit}
              />
              <TextInputField
                control={form.control}
                name="autoMarkAbsentCutoffTime"
                label="Absent Cutoff Time (HH:MM)"
                placeholder="12:00"
                disabled={!canEdit}
              />
            </div>

            <div className="space-y-2 rounded-md border border-border p-4">
              <CheckboxField
                control={form.control}
                name="birthdayAlertsEnabled"
                label="Enable upcoming birthday highlights on HR Dashboard"
                disabled={!canEdit}
              />
              <CheckboxField
                control={form.control}
                name="anniversaryAlertsEnabled"
                label="Enable work anniversary reminders"
                disabled={!canEdit}
              />
              <CheckboxField
                control={form.control}
                name="fieldVisitGpsRequired"
                label="Require GPS coordinates for Field Technician site check-ins (Mobile App ready)"
                disabled={!canEdit}
              />
            </div>

            {canEdit ? (
              <div className="flex justify-end">
                <Button type="submit" disabled={saveMutation.isPending}>
                  <Save className="h-4 w-4" /> Save Policy Settings
                </Button>
              </div>
            ) : null}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
