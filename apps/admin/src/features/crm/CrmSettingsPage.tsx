import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createServiceCatalogueSchema,
  ENQUIRY_CATEGORIES,
  type CreateServiceCatalogueInput,
  type CrmSettingsInput,
  type ServiceCatalogueItem,
} from '@revotek/shared';
import { Plus, Settings2 } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet, apiPost, apiPut } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { CrmSourcesPage } from './CrmSourcesPage';
import { formatLabel, INR_FORMATTER } from './CrmBadges';

export function CrmSettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [tab, setTab] = React.useState<'sources' | 'services' | 'rules'>('sources');

  const servicesQuery = useQuery({
    queryKey: ['crm', 'services'],
    queryFn: () => apiGet<ServiceCatalogueItem[]>('/crm/services'),
  });

  const settingsQuery = useQuery({
    queryKey: ['crm', 'settings'],
    queryFn: () => apiGet<CrmSettingsInput>('/crm/settings'),
  });

  const [rules, setRules] = React.useState<CrmSettingsInput>({
    checkDuplicatePhone: true,
    checkDuplicateEmail: true,
    checkDuplicateCompany: false,
    autoAlertOverdueFollowUps: true,
  });

  React.useEffect(() => {
    if (settingsQuery.data?.data) setRules(settingsQuery.data.data);
  }, [settingsQuery.data?.data]);

  const serviceForm = useForm<CreateServiceCatalogueInput>({
    resolver: zodResolver(createServiceCatalogueSchema) as unknown as Resolver<CreateServiceCatalogueInput>,
    defaultValues: {
      code: '',
      name: '',
      category: 'new_installation',
      description: '',
      defaultPriceReference: 0,
      isActive: true,
    },
  });

  const createServiceMutation = useMutation({
    mutationFn: (payload: CreateServiceCatalogueInput) => apiPost('/crm/services', payload),
    onSuccess: () => {
      toast.success('Service catalogue item added');
      serviceForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['crm', 'services'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const saveRulesMutation = useMutation({
    mutationFn: (payload: CrmSettingsInput) => apiPut('/crm/settings', payload),
    onSuccess: () => {
      toast.success('CRM governance rules updated');
      void queryClient.invalidateQueries({ queryKey: ['crm', 'settings'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="CRM Settings & Master Configuration"
        description="Configure lead sources, elevator service catalogue, duplicate-detection guardrails, and alerts."
      />

      <div className="flex gap-2 border-b pb-2">
        {[
          { id: 'sources', label: 'Lead Sources' },
          { id: 'services', label: 'Elevator Service Catalogue' },
          { id: 'rules', label: 'Duplicate & Alert Rules' },
        ].map((item) => (
          <Button
            key={item.id}
            type="button"
            size="sm"
            variant={tab === item.id ? 'default' : 'outline'}
            onClick={() => setTab(item.id as 'sources' | 'services' | 'rules')}
          >
            {item.label}
          </Button>
        ))}
      </div>

      {tab === 'sources' ? <CrmSourcesPage /> : null}

      {tab === 'services' ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-sm">Elevator Service Catalogue</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {(servicesQuery.data?.data ?? []).map((srv) => (
                <div key={srv.id} className="flex items-center justify-between rounded border p-3 text-xs">
                  <div>
                    <p className="font-semibold">
                      {srv.code} — {srv.name}
                    </p>
                    <p className="text-muted-foreground">
                      {formatLabel(srv.category)}{' '}
                      {srv.defaultPriceReference
                        ? `• Ref: ${INR_FORMATTER.format(Number(srv.defaultPriceReference))}`
                        : ''}
                    </p>
                  </div>
                  <Badge variant={srv.isActive ? 'success' : 'secondary'}>
                    {srv.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          {hasPermission('crm.settings.manage') ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Add Service Offering</CardTitle>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={serviceForm.handleSubmit((v) => createServiceMutation.mutate(v))}
                  className="space-y-3"
                >
                  <TextInputField control={serviceForm.control} name="code" label="Code" required />
                  <TextInputField control={serviceForm.control} name="name" label="Service Name" required />
                  <SelectField
                    control={serviceForm.control}
                    name="category"
                    label="Category"
                    options={ENQUIRY_CATEGORIES.map((c) => ({ label: formatLabel(c), value: c }))}
                  />
                  <TextInputField
                    control={serviceForm.control}
                    name="defaultPriceReference"
                    label="Reference Price (INR)"
                    type="number"
                  />
                  <TextareaField control={serviceForm.control} name="description" label="Description" />
                  <Button type="submit" size="sm" disabled={createServiceMutation.isPending}>
                    <Plus className="h-4 w-4" />
                    Add Service
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === 'rules' ? (
        <Card className="max-w-xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Settings2 className="h-4 w-4" />
              Duplicate Lead Guard &amp; Follow-up Alert Settings
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {(
              [
                ['checkDuplicatePhone', 'Block / warn on duplicate open lead Mobile Number'],
                ['checkDuplicateEmail', 'Detect duplicate open lead Email Address'],
                ['checkDuplicateCompany', 'Warn on duplicate Company + Site Name combination'],
                ['autoAlertOverdueFollowUps', 'Send automated daily alerts for overdue CRM follow-ups'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(rules[key])}
                  onChange={(e) =>
                    setRules((prev) => ({ ...prev, [key]: e.target.checked }))
                  }
                />
                <span>{label}</span>
              </label>
            ))}
            {hasPermission('crm.settings.manage') ? (
              <Button
                type="button"
                size="sm"
                disabled={saveRulesMutation.isPending}
                onClick={() => saveRulesMutation.mutate(rules)}
              >
                Save CRM Rules
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
