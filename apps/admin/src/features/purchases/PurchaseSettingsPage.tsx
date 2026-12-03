import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  purchaseSettingsSchema,
  type PurchaseSettingsInput,
  type PurchaseSettingsItem,
  type WarehouseItem,
} from '@revotek/shared';
import { Save } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { CheckboxField, SelectField, TextInputField } from '@/components/shared/FormFields';
import { ErrorState, PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiGet, apiPut } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { hasAnyPerm } from './purchase-helpers';

export function PurchaseSettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const settingsQuery = useQuery({
    queryKey: ['purchases', 'settings'],
    queryFn: ({ signal }) => apiGet<PurchaseSettingsItem>('/purchases/settings', undefined, { signal }),
  });
  const warehousesQuery = useQuery({
    queryKey: ['inventory', 'warehouses-purset'],
    queryFn: () => apiGet<WarehouseItem[]>('/inventory/warehouses'),
  });

  const form = useForm<PurchaseSettingsInput>({
    resolver: zodResolver(purchaseSettingsSchema) as unknown as Resolver<PurchaseSettingsInput>,
    defaultValues: {
      prPrefix: 'PR',
      rfqPrefix: 'RFQ',
      poPrefix: 'PO',
      returnPrefix: 'PRET',
      financialYear: '2026-27',
      defaultPaymentTerms: '30 Days Net',
      defaultDeliveryTerms: 'Door Delivery at Warehouse / Site',
      defaultGstRatePercent: 18,
      defaultWarehouseId: null,
      allowSelfApproval: false,
      autoCreateApprovalOnPrSubmit: true,
      autoCreateApprovalOnPoCreate: true,
      emergencyAutoEscalateRole: 'ceo_super_admin',
      budgetWarningPercent: 75,
      budgetCriticalPercent: 90,
      enforceBudgetLimit: true,
      sendEmailOnRfq: true,
      sendEmailOnPoApproval: true,
      poEmailTemplateSubject: 'Purchase Order {{poNumber}} — Revotek Elevators',
      rfqEmailTemplateSubject: 'Request for Quotation {{rfqNumber}} — Revotek Elevators',
    },
  });

  React.useEffect(() => {
    if (settingsQuery.data?.data) {
      form.reset(settingsQuery.data.data);
    }
  }, [settingsQuery.data, form]);

  const saveMutation = useMutation({
    mutationFn: (payload: PurchaseSettingsInput) =>
      apiPut('/purchases/settings', {
        ...payload,
        defaultWarehouseId: payload.defaultWarehouseId || null,
      }),
    onSuccess: () => {
      toast.success('Purchase settings saved');
      void queryClient.invalidateQueries({ queryKey: ['purchases', 'settings'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const canEdit = hasAnyPerm(hasPermission, ['purchase.settings.manage', 'purchases.approve']);
  const warehouses = (warehousesQuery.data?.data ?? []).filter((w) => w.isActive);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase Settings"
        description="Configure document prefixes, financial year, GST/payment defaults, self-approval policies, budget thresholds, and SMTP notifications."
      />

      {settingsQuery.isError ? (
        <ErrorState message={settingsQuery.error?.message || 'Unable to load settings'} onRetry={() => void settingsQuery.refetch()} />
      ) : settingsQuery.isLoading ? (
        <Skeleton className="h-96 w-full rounded-xl" />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Procurement Controls & Document Configuration</CardTitle>
            <CardDescription>Enforced transactionally across PRs, RFQs, POs, Budgets, and Returns.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="space-y-6" onSubmit={form.handleSubmit((d) => saveMutation.mutate(d))}>
              <div className="grid gap-4 sm:grid-cols-5">
                <TextInputField control={form.control} name="prPrefix" label="PR Prefix" required />
                <TextInputField control={form.control} name="rfqPrefix" label="RFQ Prefix" required />
                <TextInputField control={form.control} name="poPrefix" label="PO Prefix" required />
                <TextInputField control={form.control} name="returnPrefix" label="Return Prefix" required />
                <TextInputField control={form.control} name="financialYear" label="Financial Year" required />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <TextInputField control={form.control} name="defaultPaymentTerms" label="Default Payment Terms" />
                <TextInputField control={form.control} name="defaultDeliveryTerms" label="Default Delivery Terms" />
                <SelectField
                  control={form.control}
                  name="defaultWarehouseId"
                  label="Default Receiving Warehouse"
                  options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-4">
                <TextInputField control={form.control} name="defaultGstRatePercent" label="Default GST (%)" type="number" />
                <TextInputField control={form.control} name="budgetWarningPercent" label="Budget Warning (%)" type="number" />
                <TextInputField control={form.control} name="budgetCriticalPercent" label="Budget Critical (%)" type="number" />
                <TextInputField control={form.control} name="emergencyAutoEscalateRole" label="Emergency Escalation Role" />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <TextInputField control={form.control} name="rfqEmailTemplateSubject" label="RFQ Email Subject" />
                <TextInputField control={form.control} name="poEmailTemplateSubject" label="PO Email Subject" />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <CheckboxField control={form.control} name="allowSelfApproval" label="Allow Self-Approval of Own PR / PO" />
                <CheckboxField control={form.control} name="autoCreateApprovalOnPrSubmit" label="Auto-Create Workflow Approval on PR Submission" />
                <CheckboxField control={form.control} name="autoCreateApprovalOnPoCreate" label="Auto-Create Workflow Approval on PO Submission" />
                <CheckboxField control={form.control} name="enforceBudgetLimit" label="Enforce Purchase Budget Limit (Require Override Justification)" />
                <CheckboxField control={form.control} name="sendEmailOnRfq" label="Transmit Supplier RFQs Automatically via SMTP" />
                <CheckboxField control={form.control} name="sendEmailOnPoApproval" label="Send Approved PO Email Notice via SMTP" />
              </div>

              {canEdit && (
                <div className="flex justify-end">
                  <Button type="submit" disabled={saveMutation.isPending}>
                    <Save className="mr-1.5 h-4 w-4" />
                    {saveMutation.isPending ? 'Saving...' : 'Save Purchase Settings'}
                  </Button>
                </div>
              )}
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
