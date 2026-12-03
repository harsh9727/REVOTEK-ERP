import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CUSTOMER_TYPES, type CustomerSettingsInput } from '@revotek/shared';
import { Plus, Settings2, X } from 'lucide-react';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiGet, apiPut } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { formatLabel } from '@/features/crm/CrmBadges';

export function CustomerSettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [newCustomType, setNewCustomType] = React.useState('');
  const [state, setState] = React.useState<CustomerSettingsInput>({
    checkDuplicatePhone: true,
    checkDuplicateGstin: true,
    checkDuplicateCompany: false,
    autoAlertAmcExpiryDays: 30,
    customCustomerTypes: [],
  });

  const settingsQuery = useQuery({
    queryKey: ['customers', 'settings'],
    queryFn: () => apiGet<CustomerSettingsInput>('/customers/settings'),
  });

  React.useEffect(() => {
    if (settingsQuery.data?.data) setState(settingsQuery.data.data);
  }, [settingsQuery.data?.data]);

  const saveMutation = useMutation({
    mutationFn: (payload: CustomerSettingsInput) => apiPut('/customers/settings', payload),
    onSuccess: () => {
      toast.success('Customer governance settings saved');
      void queryClient.invalidateQueries({ queryKey: ['customers', 'settings'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const canManage = hasPermission('customers.settings.manage');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Settings & Configurable Types"
        description="Configure duplicate-detection checks, AMC renewal alert threshold, and custom customer categories."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Settings2 className="h-4 w-4" />
              Duplicate Guard &amp; Reminder Policy
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {(
              [
                ['checkDuplicatePhone', 'Block duplicate active customers with identical primary phone'],
                ['checkDuplicateGstin', 'Flag duplicate GSTIN registration numbers during onboarding'],
                ['checkDuplicateCompany', 'Warn on duplicate Customer / Company names'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(state[key])}
                  disabled={!canManage}
                  onChange={(e) => setState((prev) => ({ ...prev, [key]: e.target.checked }))}
                />
                <span>{label}</span>
              </label>
            ))}

            <div className="pt-2">
              <Label className="text-xs">AMC Expiry Alert Window (Days)</Label>
              <Input
                type="number"
                className="mt-1 w-32"
                min={7}
                max={90}
                disabled={!canManage}
                value={state.autoAlertAmcExpiryDays}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    autoAlertAmcExpiryDays: Number(e.target.value) || 30,
                  }))
                }
              />
            </div>

            {canManage ? (
              <Button
                type="button"
                size="sm"
                disabled={saveMutation.isPending}
                onClick={() => saveMutation.mutate(state)}
              >
                {saveMutation.isPending ? 'Saving...' : 'Save Settings'}
              </Button>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Customer Types &amp; Categories</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Built-in Customer Types</p>
              <div className="flex flex-wrap gap-1.5">
                {CUSTOMER_TYPES.map((t) => (
                  <Badge key={t} variant="secondary">
                    {formatLabel(t)}
                  </Badge>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Custom Categories</p>
              <div className="flex flex-wrap gap-1.5">
                {state.customCustomerTypes.length === 0 ? (
                  <span className="text-xs text-muted-foreground">No custom categories added.</span>
                ) : (
                  state.customCustomerTypes.map((ct) => (
                    <Badge key={ct} variant="outline" className="gap-1">
                      {ct}
                      {canManage ? (
                        <button
                          type="button"
                          onClick={() =>
                            setState((prev) => ({
                              ...prev,
                              customCustomerTypes: prev.customCustomerTypes.filter((x) => x !== ct),
                            }))
                          }
                        >
                          <X className="h-3 w-3" />
                        </button>
                      ) : null}
                    </Badge>
                  ))
                )}
              </div>
              {canManage ? (
                <div className="mt-3 flex gap-2">
                  <Input
                    className="h-8 text-xs"
                    placeholder="Add custom category (e.g. Educational Campus)..."
                    value={newCustomType}
                    onChange={(e) => setNewCustomType(e.target.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const trimmed = newCustomType.trim();
                      if (trimmed.length >= 2 && !state.customCustomerTypes.includes(trimmed)) {
                        setState((prev) => ({
                          ...prev,
                          customCustomerTypes: [...prev.customCustomerTypes, trimmed],
                        }));
                        setNewCustomType('');
                      }
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </Button>
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
