import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { companySettingsSchema, type CompanySettingsInput } from '@revotek/shared';
import { Building2, CalendarDays, Trash2 } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { FileUploadField, SelectField, TextInputField } from '@/components/shared/FormFields';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { apiGet, apiPatch } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { uploadFileViaSignedCloudinary } from '@/lib/media/cloudinary-upload';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function CompanySettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('settings.update');
  const [logoUploading, setLogoUploading] = React.useState(false);

  const settingsQuery = useQuery({
    queryKey: ['admin', 'company-settings'],
    queryFn: () => apiGet<CompanySettingsInput>('/admin/company-settings'),
  });

  const form = useForm<CompanySettingsInput>({
    resolver: zodResolver(companySettingsSchema) as Resolver<CompanySettingsInput>,
    defaultValues: {
      companyName: 'Revotek Elevators',
      legalName: 'Revotek Elevators Pvt. Ltd.',
      gstin: '',
      pan: '',
      cin: '',
      email: 'revotekservices@gmail.com',
      phone: '+91 92659 99898',
      alternatePhone: '+91 98981 82761',
      website: 'https://www.revotekelevators.com',
      address: '',
      registeredAddress: '',
      currencyCode: 'INR',
      financialYearStartMonth: 4,
      timezone: 'Asia/Kolkata',
      dateFormat: 'DD MMM YYYY',
      timeFormat: '12h',
      defaultLanguage: 'en-IN',
      workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      officeHoursStart: '09:30',
      officeHoursEnd: '18:30',
      logoMediaId: null,
      logoUrl: null,
    },
  });

  const data = settingsQuery.data?.data;
  React.useEffect(() => {
    if (data && !Array.isArray(data)) {
      form.reset({
        ...data,
        workingDays: data.workingDays ?? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        timezone: data.timezone ?? 'Asia/Kolkata',
        dateFormat: data.dateFormat ?? 'DD MMM YYYY',
        timeFormat: data.timeFormat ?? '12h',
        defaultLanguage: data.defaultLanguage ?? 'en-IN',
        officeHoursStart: data.officeHoursStart ?? '09:30',
        officeHoursEnd: data.officeHoursEnd ?? '18:30',
      });
    }
  }, [data, form]);

  const updateMutation = useMutation({
    mutationFn: (payload: CompanySettingsInput) => apiPatch('/admin/company-settings', payload),
    onSuccess: () => {
      toast.success('Company settings updated');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'company-settings'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'public-config'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const handleLogoUpload = async (file: File | null) => {
    if (!file) return;
    try {
      setLogoUploading(true);
      const asset = await uploadFileViaSignedCloudinary({
        file,
        category: 'company_logo',
        relatedEntityType: 'system_setting',
        relatedEntityId: '00000000-0000-0000-0000-000000000001',
      });
      form.setValue('logoMediaId', asset.id);
      form.setValue('logoUrl', asset.secureUrl);
      toast.success('Logo uploaded', 'Save Company Profile to persist the updated branding.');
    } catch (err) {
      toast.error('Upload failed', err instanceof Error ? err.message : 'Could not upload company logo.');
    } finally {
      setLogoUploading(false);
    }
  };

  if (settingsQuery.isLoading) {
    return <PageLoadingState rows={5} />;
  }

  if (settingsQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Company Settings"
          description="Configure Revotek Elevators branding, legal identity, GST/PAN/CIN registration, and working calendar."
        />
        <ErrorState message={settingsQuery.error.message} onRetry={() => void settingsQuery.refetch()} />
      </div>
    );
  }

  const currentLogoUrl = form.watch('logoUrl');
  const workingDays = form.watch('workingDays') ?? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const toggleDay = (day: string) => {
    if (!canEdit) return;
    const next = workingDays.includes(day)
      ? workingDays.filter((d) => d !== day)
      : [...workingDays, day];
    form.setValue('workingDays', next);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company Settings"
        description="Configure Revotek Elevators branding, legal identity, GST/PAN/CIN registration, and operating calendar."
        actions={
          <Button type="button" variant="outline" size="sm" asChild>
            <Link to="/attendance/holidays">
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              Holiday Calendar
            </Link>
          </Button>
        }
      />

      <form className="space-y-6 max-w-4xl" onSubmit={form.handleSubmit((values) => updateMutation.mutate(values))}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
              Brand Identity & Logo
            </CardTitle>
            <CardDescription>Displayed on login, PDF exports, invoices, estimates, AMC contracts, and payslips.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-4">
              {currentLogoUrl ? (
                <div className="flex items-center gap-3 rounded-md border border-border bg-muted/30 p-2">
                  <img
                    src={currentLogoUrl}
                    alt="Company logo preview"
                    className="h-14 w-auto max-w-[160px] object-contain"
                  />
                  {canEdit ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remove logo"
                      onClick={() => {
                        form.setValue('logoMediaId', null);
                        form.setValue('logoUrl', null);
                      }}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  ) : null}
                </div>
              ) : (
                <div className="flex h-14 w-40 items-center justify-center rounded-md border border-dashed border-border text-xs text-muted-foreground">
                  No logo uploaded
                </div>
              )}
              {canEdit ? (
                <div className="min-w-[240px] flex-1">
                  <FileUploadField
                    id="company-logo-upload"
                    label={logoUploading ? 'Uploading Logo...' : 'Upload Company Logo (PNG/JPG/WEBP, <500 KB)'}
                    accept="image/png,image/jpeg,image/webp"
                    onFileSelect={(f) => void handleLogoUpload(f)}
                  />
                </div>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="companyName" label="Brand Name" required disabled={!canEdit} />
              <TextInputField control={form.control} name="legalName" label="Registered Legal Name" required disabled={!canEdit} />
              <TextInputField control={form.control} name="email" label="Official Email" type="email" required disabled={!canEdit} />
              <TextInputField control={form.control} name="website" label="Corporate Website" disabled={!canEdit} />
              <TextInputField control={form.control} name="phone" label="Primary Support Phone" required disabled={!canEdit} />
              <TextInputField control={form.control} name="alternatePhone" label="Alternate Phone" disabled={!canEdit} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Statutory Registration & Addresses</CardTitle>
            <CardDescription>Tax identifiers and office locations used in GST billing and compliance exports.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="gstin" label="GSTIN" disabled={!canEdit} />
              <TextInputField control={form.control} name="pan" label="PAN" disabled={!canEdit} />
              <TextInputField control={form.control} name="cin" label="CIN" disabled={!canEdit} />
            </div>
            <TextInputField control={form.control} name="address" label="Headquarters Address" required disabled={!canEdit} />
            <TextInputField control={form.control} name="registeredAddress" label="Registered Office Address" disabled={!canEdit} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Regional & Operating Schedule</CardTitle>
            <CardDescription>Currency, financial year, formatting, and standard business hours.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="currencyCode" label="Currency Code" required disabled={!canEdit} />
              <TextInputField control={form.control} name="financialYearStartMonth" label="FY Start Month (1-12)" type="number" required disabled={!canEdit} />
              <TextInputField control={form.control} name="timezone" label="Default Timezone" disabled={!canEdit} />
              <SelectField
                control={form.control}
                name="dateFormat"
                label="Date Format"
                disabled={!canEdit}
                options={[
                  { label: 'DD MMM YYYY', value: 'DD MMM YYYY' },
                  { label: 'DD/MM/YYYY', value: 'DD/MM/YYYY' },
                  { label: 'YYYY-MM-DD', value: 'YYYY-MM-DD' },
                ]}
              />
              <SelectField
                control={form.control}
                name="timeFormat"
                label="Time Format"
                disabled={!canEdit}
                options={[
                  { label: '12-hour (AM/PM)', value: '12h' },
                  { label: '24-hour', value: '24h' },
                ]}
              />
              <TextInputField control={form.control} name="defaultLanguage" label="Locale / Language" disabled={!canEdit} />
              <TextInputField control={form.control} name="officeHoursStart" label="Office Hours Start" disabled={!canEdit} />
              <TextInputField control={form.control} name="officeHoursEnd" label="Office Hours End" disabled={!canEdit} />
            </div>

            <div className="space-y-2">
              <Label>Working Days</Label>
              <div className="flex flex-wrap gap-3">
                {WEEKDAYS.map((day) => (
                  <label key={day} className="relative flex items-center gap-1.5 text-sm cursor-pointer">
                    <Checkbox
                      checked={workingDays.includes(day)}
                      disabled={!canEdit}
                      onCheckedChange={() => toggleDay(day)}
                    />
                    <span>{day}</span>
                  </label>
                ))}
              </div>
            </div>

            {canEdit ? (
              <div className="pt-2">
                <Button type="submit" disabled={updateMutation.isPending || logoUploading}>
                  {updateMutation.isPending ? 'Saving...' : 'Save Company Profile'}
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
