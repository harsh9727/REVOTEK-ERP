import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { companySettingsSchema, type CompanySettingsInput } from '@revotek/shared';
import { Building2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { TextInputField } from '@/components/shared/FormFields';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet, apiPatch } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function CompanySettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('settings.update');

  const settingsQuery = useQuery({
    queryKey: ['admin', 'company-settings'],
    queryFn: () => apiGet<CompanySettingsInput>('/admin/company-settings'),
  });

  const form = useForm<CompanySettingsInput>({
    resolver: zodResolver(companySettingsSchema),
    defaultValues: {
      companyName: 'Revotek Elevators',
      legalName: 'Revotek Elevators Pvt. Ltd.',
      gstin: '',
      pan: '',
      email: 'info@revotek.in',
      phone: '',
      address: '',
      currencyCode: 'INR',
      financialYearStartMonth: 4,
    },
  });

  const data = settingsQuery.data?.data;
  React.useEffect(() => {
    if (data) form.reset(data);
  }, [data, form]);

  const updateMutation = useMutation({
    mutationFn: (payload: CompanySettingsInput) => apiPatch('/admin/company-settings', payload),
    onSuccess: () => {
      toast.success('Company settings updated');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'company-settings'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company Settings"
        description="Configure Revotek Elevators legal identity, GST/PAN registration, and financial calendar."
      />
      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
            Corporate Profile
          </CardTitle>
          <CardDescription>Displayed across official invoices, estimates, AMC contracts, and payslips.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={form.handleSubmit((values) => updateMutation.mutate(values))}>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="companyName" label="Brand Name" required disabled={!canEdit} />
              <TextInputField control={form.control} name="legalName" label="Registered Legal Name" required disabled={!canEdit} />
              <TextInputField control={form.control} name="gstin" label="GSTIN" disabled={!canEdit} />
              <TextInputField control={form.control} name="pan" label="PAN" disabled={!canEdit} />
              <TextInputField control={form.control} name="email" label="Official Email" type="email" required disabled={!canEdit} />
              <TextInputField control={form.control} name="phone" label="Support Phone" required disabled={!canEdit} />
              <TextInputField control={form.control} name="currencyCode" label="Currency" required disabled={!canEdit} />
              <TextInputField control={form.control} name="financialYearStartMonth" label="FY Start Month (1-12)" type="number" required disabled={!canEdit} />
            </div>
            <TextInputField control={form.control} name="address" label="Headquarters Address" required disabled={!canEdit} />
            {canEdit ? (
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? 'Saving...' : 'Save Company Profile'}
              </Button>
            ) : null}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
