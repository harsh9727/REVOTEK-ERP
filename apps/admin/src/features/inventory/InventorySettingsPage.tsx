import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  INVENTORY_VALUATION_METHODS,
  inventorySettingsSchema,
  type InventorySettingsInput,
  type InventorySettingsItem,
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
import { hasAnyPerm } from './inventory-helpers';

export function InventorySettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const settingsQuery = useQuery({
    queryKey: ['inventory', 'settings'],
    queryFn: ({ signal }) => apiGet<InventorySettingsItem>('/inventory/settings', undefined, { signal }),
  });

  const form = useForm<InventorySettingsInput>({
    resolver: zodResolver(inventorySettingsSchema) as unknown as Resolver<InventorySettingsInput>,
    defaultValues: {
      valuationMethod: 'weighted_average',
      allowNegativeStock: false,
      autoUpdateUnitCostOnGrn: true,
      requireGrnVerificationBeforeStockPost: true,
      requireIssueApprovalBeforeDispatch: true,
      requireAdjustmentApproval: true,
      defaultTaxRatePercent: 18,
      lowStockReminderCooldownHours: 24,
      reservationExpiryDaysDefault: 30,
    },
  });

  React.useEffect(() => {
    if (settingsQuery.data?.data) {
      form.reset(settingsQuery.data.data);
    }
  }, [settingsQuery.data, form]);

  const saveMutation = useMutation({
    mutationFn: (payload: InventorySettingsInput) => apiPut('/inventory/settings', payload),
    onSuccess: () => {
      toast.success('Inventory settings updated');
      void queryClient.invalidateQueries({ queryKey: ['inventory', 'settings'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const canEdit = hasAnyPerm(hasPermission, ['inventory.settings.manage', 'inventory.write']);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory Settings"
        description="Configure stock valuation policies, negative stock protection, approval gates, GST defaults, and low-stock reminder cadence."
      />

      {settingsQuery.isError ? (
        <ErrorState
          message={settingsQuery.error?.message || 'Unable to load inventory settings'}
          onRetry={() => void settingsQuery.refetch()}
        />
      ) : settingsQuery.isLoading ? (
        <Skeleton className="h-80 w-full rounded-xl" />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Costing, Approval & Control Policy</CardTitle>
            <CardDescription>
              Enforced server-side across all stock movements, GRN verifications, issues, and adjustments.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-6"
              onSubmit={form.handleSubmit((data) => saveMutation.mutate(data))}
            >
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <SelectField
                  control={form.control}
                  name="valuationMethod"
                  label="Stock Valuation Method"
                  options={INVENTORY_VALUATION_METHODS.map((m) => ({
                    value: m,
                    label: m === 'weighted_average' ? 'Weighted Average Cost (WAC)' : 'FIFO',
                  }))}
                />
                <TextInputField
                  control={form.control}
                  name="defaultTaxRatePercent"
                  label="Default GST Rate (%)"
                  type="number"
                />
                <TextInputField
                  control={form.control}
                  name="lowStockReminderCooldownHours"
                  label="Alert Cooldown (Hours)"
                  type="number"
                />
                <TextInputField
                  control={form.control}
                  name="reservationExpiryDaysDefault"
                  label="Default Hold Expiry (Days)"
                  type="number"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <CheckboxField
                  control={form.control}
                  name="allowNegativeStock"
                  label="Allow Negative Stock (Not Recommended for Audit Control)"
                />
                <CheckboxField
                  control={form.control}
                  name="autoUpdateUnitCostOnGrn"
                  label="Auto-Update SKU Weighted Average Cost on Verified GRN"
                />
                <CheckboxField
                  control={form.control}
                  name="requireGrnVerificationBeforeStockPost"
                  label="Require QA Verification Before Posting GRN Stock"
                />
                <CheckboxField
                  control={form.control}
                  name="requireIssueApprovalBeforeDispatch"
                  label="Require Store Manager Approval Before Issuing Material"
                />
                <CheckboxField
                  control={form.control}
                  name="requireAdjustmentApproval"
                  label="Require Manager Approval Before Applying Stock Adjustments"
                />
              </div>

              {canEdit && (
                <div className="flex justify-end">
                  <Button type="submit" disabled={saveMutation.isPending}>
                    <Save className="mr-1.5 h-4 w-4" />
                    {saveMutation.isPending ? 'Saving...' : 'Save Inventory Policy'}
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
