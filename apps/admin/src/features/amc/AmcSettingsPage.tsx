import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AMC_SERVICE_SCHEDULE_MODES,
  amcSettingsSchema,
  type AmcSettingsInput,
  type AmcSettingsItem,
} from '@revotek/shared';
import { Save } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { CheckboxField, SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
import { PageHeader, ErrorState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiGet, apiPut } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function AmcSettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('amc.settings.manage');

  const settingsQuery = useQuery({
    queryKey: ['amc', 'settings'],
    queryFn: ({ signal }) => apiGet<AmcSettingsItem>('/amc/settings', undefined, { signal }),
  });

  const form = useForm<AmcSettingsInput>({
    resolver: zodResolver(amcSettingsSchema) as unknown as Resolver<AmcSettingsInput>,
    defaultValues: {
      defaultTaxRatePercent: 18,
      defaultResponseSlaHours: 4,
      defaultResolutionSlaHours: 24,
      defaultGraceDaysAfterExpiry: 7,
      reminderLeadDays: [60, 30, 15, 7, 1],
      autoGenerateVisitsOnActivation: true,
      autoDispatchTaskDaysBefore: 7,
      skipSundaysOnSchedule: true,
      skipCompanyHolidaysOnSchedule: true,
      requireApprovalForDiscountPercentAbove: 15,
      defaultScheduleMode: 'per_elevator',
      defaultTermsAndConditions: '',
    },
  });

  React.useEffect(() => {
    if (settingsQuery.data?.data) {
      form.reset(settingsQuery.data.data);
    }
  }, [settingsQuery.data, form]);

  const saveMutation = useMutation({
    mutationFn: (payload: AmcSettingsInput) => apiPut('/amc/settings', payload),
    onSuccess: () => {
      toast.success('AMC Settings saved');
      void queryClient.invalidateQueries({ queryKey: ['amc', 'settings'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  if (settingsQuery.isLoading) {
    return <Skeleton className="h-64 w-full" />;
  }
  if (settingsQuery.isError) {
    return <ErrorState message={settingsQuery.error.message} onRetry={() => void settingsQuery.refetch()} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="AMC Module Settings"
        description="Configure GST defaults, SLA hours, holiday-aware PM visit scheduling, and expiry alert lead days."
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Operational Defaults & Governance</CardTitle>
          <CardDescription>Changes apply immediately to new contracts and automated notification syncs.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit((vals) => saveMutation.mutate(vals))} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="defaultTaxRatePercent" label="Default GST (%)" type="number" />
              <TextInputField control={form.control} name="defaultResponseSlaHours" label="Default Response SLA (Hours)" type="number" />
              <TextInputField control={form.control} name="defaultResolutionSlaHours" label="Default Resolution SLA (Hours)" type="number" />
              <TextInputField control={form.control} name="defaultGraceDaysAfterExpiry" label="Expiry Grace Period (Days)" type="number" />
              <TextInputField control={form.control} name="autoDispatchTaskDaysBefore" label="Auto-Dispatch Field Task Horizon (Days)" type="number" />
              <TextInputField control={form.control} name="requireApprovalForDiscountPercentAbove" label="Discount Approval Threshold (%)" type="number" />
              <SelectField
                control={form.control}
                name="defaultScheduleMode"
                label="Multi-Elevator Scheduling Mode"
                options={AMC_SERVICE_SCHEDULE_MODES.map((m) => ({ label: m.replace(/_/g, ' ').toUpperCase(), value: m }))}
              />
            </div>

            <div className="flex flex-wrap gap-6">
              <CheckboxField control={form.control} name="autoGenerateVisitsOnActivation" label="Auto-generate PM Visits on Activation" />
              <CheckboxField control={form.control} name="skipSundaysOnSchedule" label="Shift Scheduled Visits Off Sundays" />
              <CheckboxField control={form.control} name="skipCompanyHolidaysOnSchedule" label="Shift Scheduled Visits Off Company Holidays" />
            </div>

            <TextareaField control={form.control} name="defaultTermsAndConditions" label="Default AMC Terms & Conditions" />

            {canEdit ? (
              <Button type="submit" disabled={saveMutation.isPending}>
                <Save className="h-4 w-4" aria-hidden="true" />
                Save AMC Settings
              </Button>
            ) : null}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
