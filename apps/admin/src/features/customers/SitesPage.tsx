import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createSiteSchema, type CreateSiteInput, type CustomerItem, type SiteItem } from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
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
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function SitesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

  const sitesQuery = useQuery({
    queryKey: ['customers', 'sites'],
    queryFn: () => apiGet<SiteItem[]>('/customers/sites'),
  });

  const customersQuery = useQuery({
    queryKey: ['customers', 'lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });

  const form = useForm<CreateSiteInput>({
    resolver: zodResolver(createSiteSchema),
    defaultValues: {
      customerId: '',
      siteName: '',
      address: '',
      city: '',
      state: '',
      postalCode: '',
      floorsCount: 5,
      isActive: true,
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateSiteInput) => apiPost('/customers/sites', payload),
    onSuccess: () => {
      toast.success('Site added');
      setOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['customers', 'sites'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

  const columns: DataTableColumn<SiteItem>[] = [
    { key: 'siteCode', header: 'Site Code', exportValue: (r) => r.siteCode, render: (r) => <span className="font-mono text-xs font-semibold">{r.siteCode}</span> },
    { key: 'siteName', header: 'Site / Building', exportValue: (r) => r.siteName, render: (r) => <span className="font-medium">{r.siteName}</span> },
    { key: 'customerName', header: 'Customer', exportValue: (r) => r.customerName, render: (r) => r.customerName },
    { key: 'city', header: 'City', exportValue: (r) => r.city, render: (r) => r.city },
    { key: 'floorsCount', header: 'Floors', exportValue: (r) => r.floorsCount, render: (r) => `${r.floorsCount} floors` },
    { key: 'elevatorsCount', header: 'Elevators', exportValue: (r) => r.elevatorsCount, render: (r) => <Badge variant="outline">{r.elevatorsCount}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sites & Buildings"
        description="Track residential towers, hospitals, and commercial buildings where Revotek elevators operate."
        actions={
          hasPermission('sites.create') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Site
            </Button>
          ) : null
        }
      />

      <DataTable
        data={sitesQuery.data?.data ?? []}
        columns={columns}
        isLoading={sitesQuery.isLoading}
        isError={sitesQuery.isError}
        errorMessage={sitesQuery.error?.message}
        onRetry={() => void sitesQuery.refetch()}
        exportFilename="revotek-sites"
        emptyTitle="No sites registered"
        emptyDescription="Add customer buildings/sites before registering individual elevator assets."
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Building Site</DialogTitle>
            <DialogDescription>Site code (SITE-XXXX) is generated automatically.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <SelectField
              control={form.control}
              name="customerId"
              label="Customer"
              required
              options={(customersQuery.data?.data ?? []).map((c) => ({
                label: `${c.customerCode} — ${c.companyName}`,
                value: c.id,
              }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="siteName" label="Site / Building Name" required />
              <TextInputField control={form.control} name="floorsCount" label="Floors" type="number" required />
              <TextInputField control={form.control} name="city" label="City" required />
              <TextInputField control={form.control} name="state" label="State" />
              <TextareaField control={form.control} name="address" label="Full Address" required />
            </div>
            <CheckboxField control={form.control} name="isActive" label="Active site" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Save Site</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
