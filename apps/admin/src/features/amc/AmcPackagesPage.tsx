import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AMC_BILLING_FREQUENCIES,
  AMC_PLAN_TYPES,
  AMC_VISIT_FREQUENCIES,
  createAmcPackageSchema,
  type AmcPackageItem,
  type CreateAmcPackageInput,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function AmcPackagesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<AmcPackageItem | null>(null);

  const packagesQuery = useQuery({
    queryKey: ['amc', 'packages'],
    queryFn: ({ signal }) => apiGet<AmcPackageItem[]>('/amc/packages', undefined, { signal }),
  });

  const form = useForm<CreateAmcPackageInput>({
    resolver: zodResolver(createAmcPackageSchema) as unknown as Resolver<CreateAmcPackageInput>,
    defaultValues: {
      code: '',
      name: '',
      planType: 'comprehensive',
      defaultBillingFrequency: 'quarterly',
      defaultVisitFrequency: 'monthly',
      defaultDurationMonths: 12,
      defaultPricePerElevator: 30000,
      defaultTaxRatePercent: 18,
      sparePartsIncluded: true,
      emergencyCalloutIncluded: true,
      includedCalloutsCount: 0,
      responseSlaHours: 4,
      resolutionSlaHours: 24,
      scopeSummary: '',
      exclusionsSummary: '',
      termsAndConditions: '',
      defaultChecklistItems: [],
      isActive: true,
    },
  });

  const saveMutation = useMutation({
    mutationFn: (payload: CreateAmcPackageInput) =>
      editing ? apiPatch(`/amc/packages/${editing.id}`, payload) : apiPost('/amc/packages', payload),
    onSuccess: () => {
      toast.success(editing ? 'AMC package updated' : 'AMC package created');
      setOpen(false);
      setEditing(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['amc', 'packages'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const columns: DataTableColumn<AmcPackageItem>[] = [
    { key: 'code', header: 'Code', render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span> },
    { key: 'name', header: 'Package Name', render: (r) => r.name },
    { key: 'planType', header: 'Plan Type', render: (r) => r.planType.replace(/_/g, ' ').toUpperCase() },
    { key: 'defaultPricePerElevator', header: 'Price / Elevator', render: (r) => `₹${Number(r.defaultPricePerElevator).toLocaleString('en-IN')}` },
    { key: 'responseSlaHours', header: 'SLA (Resp/Res)', render: (r) => `${r.responseSlaHours}h / ${r.resolutionSlaHours}h` },
    { key: 'sparePartsIncluded', header: 'Spares', render: (r) => <Badge variant={r.sparePartsIncluded ? 'success' : 'secondary'}>{r.sparePartsIncluded ? 'Included' : 'Chargeable'}</Badge> },
    { key: 'isActive', header: 'Status', render: (r) => <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'ACTIVE' : 'INACTIVE'}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="AMC Packages & Plans"
        description="Standardized Comprehensive, Semi-Comprehensive, and Non-Comprehensive maintenance tiers."
        actions={
          hasPermission('amc.settings.manage') ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                form.reset();
                setOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Package
            </Button>
          ) : null
        }
      />

      <DataTable
        data={packagesQuery.data?.data ?? []}
        columns={columns}
        isLoading={packagesQuery.isLoading}
        isError={packagesQuery.isError}
        errorMessage={packagesQuery.error?.message}
        onRetry={() => void packagesQuery.refetch()}
        onRefresh={() => void packagesQuery.refetch()}
        crudActions={{
          canEdit: hasPermission('amc.settings.manage'),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              code: r.code,
              name: r.name,
              planType: r.planType,
              defaultBillingFrequency: r.defaultBillingFrequency,
              defaultVisitFrequency: r.defaultVisitFrequency,
              defaultDurationMonths: r.defaultDurationMonths,
              defaultPricePerElevator: Number(r.defaultPricePerElevator),
              defaultTaxRatePercent: Number(r.defaultTaxRatePercent),
              sparePartsIncluded: r.sparePartsIncluded,
              emergencyCalloutIncluded: r.emergencyCalloutIncluded,
              includedCalloutsCount: r.includedCalloutsCount,
              responseSlaHours: r.responseSlaHours,
              resolutionSlaHours: r.resolutionSlaHours,
              scopeSummary: r.scopeSummary ?? '',
              exclusionsSummary: r.exclusionsSummary ?? '',
              termsAndConditions: r.termsAndConditions ?? '',
              defaultChecklistItems: r.defaultChecklistItems ?? [],
              isActive: r.isActive,
            });
            setOpen(true);
          },
        }}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit Package: ${editing.code}` : 'Create AMC Package'}</DialogTitle>
            <DialogDescription>Pre-fills pricing, SLA, callouts, and terms during contract creation.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => saveMutation.mutate(vals))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="code" label="Package Code" required />
              <TextInputField control={form.control} name="name" label="Package Name" required />
              <SelectField
                control={form.control}
                name="planType"
                label="Plan Type"
                required
                options={AMC_PLAN_TYPES.map((p) => ({ label: p.replace(/_/g, ' '), value: p }))}
              />
              <SelectField
                control={form.control}
                name="defaultBillingFrequency"
                label="Default Billing"
                required
                options={AMC_BILLING_FREQUENCIES.map((b) => ({ label: b.replace(/_/g, ' '), value: b }))}
              />
              <SelectField
                control={form.control}
                name="defaultVisitFrequency"
                label="Default PM Frequency"
                required
                options={AMC_VISIT_FREQUENCIES.map((v) => ({ label: v.replace(/_/g, ' '), value: v }))}
              />
              <TextInputField control={form.control} name="defaultPricePerElevator" label="Price / Elevator (INR)" type="number" required />
              <TextInputField control={form.control} name="defaultDurationMonths" label="Duration (Months)" type="number" />
              <TextInputField control={form.control} name="defaultTaxRatePercent" label="Tax Rate (%)" type="number" />
              <TextInputField control={form.control} name="responseSlaHours" label="Response SLA (Hours)" type="number" />
              <TextInputField control={form.control} name="resolutionSlaHours" label="Resolution SLA (Hours)" type="number" />
              <TextInputField control={form.control} name="includedCalloutsCount" label="Included Callouts (0 = Unlimited)" type="number" />
            </div>
            <div className="flex flex-wrap gap-6">
              <CheckboxField control={form.control} name="sparePartsIncluded" label="Spare Parts Included" />
              <CheckboxField control={form.control} name="emergencyCalloutIncluded" label="Emergency Callouts Covered" />
              <CheckboxField control={form.control} name="isActive" label="Active" />
            </div>
            <TextareaField control={form.control} name="scopeSummary" label="Scope Summary" />
            <TextareaField control={form.control} name="exclusionsSummary" label="Exclusions Summary" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMutation.isPending}>Save Package</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
