import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createSiteSchema, type CreateSiteInput, type CustomerItem, type SiteItem } from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState, useRecordDownload } from '@/components/shared/useCrudHelpers';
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

export function SitesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<SiteItem | null>(null);
  const [viewing, setViewing] = React.useState<SiteItem | null>(null);
  const handleRecordDownload = useRecordDownload();
  const deleteState = useConfirmDeleteState<SiteItem>({
    buildUrl: (r) => `/customers/sites/${r.id}`,
    invalidateKeys: [['customers', 'sites']],
    successTitle: 'Site deleted',
  });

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
    mutationFn: (payload: CreateSiteInput) =>
      editing
        ? apiPatch(`/customers/sites/${editing.id}`, payload)
        : apiPost('/customers/sites', payload),
    onSuccess: () => {
      toast.success(editing ? 'Site updated' : 'Site added');
      setOpen(false);
      setEditing(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['customers', 'sites'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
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
        onRefresh={() => void sitesQuery.refetch()}
        searchPlaceholder="Search site code, name, or city..."
        filterConfig={[
          {
            key: 'customerId',
            label: 'Customer',
            type: 'select',
            allLabel: 'All Customers',
            options: (customersQuery.data?.data ?? []).map((c) => ({
              value: c.id,
              label: c.companyName,
            })),
          },
          {
            key: 'isActive',
            label: 'Status',
            type: 'boolean',
            allLabel: 'All Sites',
          },
        ]}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              customerId: r.customerId,
              siteName: r.siteName,
              address: r.address,
              city: r.city,
              state: '',
              postalCode: '',
              floorsCount: r.floorsCount,
              isActive: r.isActive,
            });
            setOpen(true);
          },
          canEdit: hasPermission('sites.create'),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('sites.create'),
          onDownload: (r, format) =>
            handleRecordDownload('site', r.id, format, `${r.siteCode}_Site_Profile`),
          canDownload: hasPermission('sites.read'),
        }}
        exportFilename="revotek-sites"
        emptyTitle="No sites registered"
        emptyDescription="Add customer buildings/sites before registering individual elevator assets."
      />

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setEditing(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.siteCode}` : 'Add Building Site'}</DialogTitle>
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

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing?.siteName ?? 'Site Details'}
        subtitle={viewing ? `${viewing.siteCode} • ${viewing.customerName}` : undefined}
        sections={
          viewing
            ? [
                {
                  title: 'Building Information',
                  fields: [
                    { label: 'Site Code', value: viewing.siteCode },
                    { label: 'Customer', value: viewing.customerName },
                    { label: 'City', value: viewing.city },
                    { label: 'Floors', value: String(viewing.floorsCount) },
                    { label: 'Elevators', value: String(viewing.elevatorsCount) },
                    { label: 'Status', value: viewing.isActive ? 'Active' : 'Inactive' },
                    { label: 'Address', value: viewing.address, span: 2 },
                  ],
                },
              ]
            : []
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(o) => !o && deleteState.setTarget(null)}
        entityName="site"
        recordLabel={deleteState.target?.siteName}
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
