import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  createSiteSchema,
  type CreateSiteInput,
  type CustomerItem,
  type EmployeeItem,
  type SiteItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { CheckboxField, SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState } from '@/components/shared/useCrudHelpers';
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

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'siteName',
    sortOrder: 'asc',
  });
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    customerId: 'all',
    isActive: 'all',
    isArchived: 'false',
  });

  const sitesQuery = useQuery({
    queryKey: ['customers', 'sites', queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<SiteItem[]>(
        '/customers/sites',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          customerId:
            typeof filterValues.customerId === 'string' && filterValues.customerId !== 'all'
              ? filterValues.customerId
              : undefined,
          isActive:
            typeof filterValues.isActive === 'string' && filterValues.isActive !== 'all'
              ? filterValues.isActive
              : undefined,
          isArchived:
            typeof filterValues.isArchived === 'string' ? filterValues.isArchived : 'false',
        },
        { signal },
      ),
  });

  const customersQuery = useQuery({
    queryKey: ['customers', 'lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const deleteState = useConfirmDeleteState<SiteItem>({
    buildUrl: (s) => `/customers/sites/${s.id}`,
    invalidateKeys: [['customers', 'sites']],
    successTitle: 'Site deleted',
    buildSuccessMessage: (s) => `${s.siteName} was removed.`,
  });

  const form = useForm<CreateSiteInput>({
    resolver: zodResolver(createSiteSchema) as unknown as Resolver<CreateSiteInput>,
    defaultValues: {
      customerId: '',
      siteName: '',
      buildingName: '',
      buildingType: '',
      address: '',
      area: '',
      city: 'Ahmedabad',
      state: 'Gujarat',
      postalCode: '',
      floorsCount: 5,
      buildingsCount: 1,
      contactPerson: '',
      contactPhone: '',
      siteManagerEmployeeId: null,
      remarks: '',
      isActive: true,
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateSiteInput) =>
      editing
        ? apiPatch(`/customers/sites/${editing.id}`, payload)
        : apiPost('/customers/sites', payload),
    onSuccess: () => {
      toast.success(editing ? 'Site updated' : 'Site registered');
      setOpen(false);
      setEditing(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['customers', 'sites'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: ({ siteId, restore }: { siteId: string; restore?: boolean }) =>
      apiPost(`/customers/sites/${siteId}/${restore ? 'restore' : 'archive'}`),
    onSuccess: (_data, vars) => {
      toast.success(vars.restore ? 'Site restored' : 'Site archived');
      void queryClient.invalidateQueries({ queryKey: ['customers', 'sites'] });
    },
    onError: (err) => toast.error('Action failed', err.message),
  });

  const columns: DataTableColumn<SiteItem>[] = [
    { key: 'siteCode', header: 'Site Code', exportValue: (r) => r.siteCode, render: (r) => <span className="font-mono text-xs font-semibold">{r.siteCode}</span> },
    {
      key: 'siteName',
      header: 'Site & Customer',
      exportValue: (r) => `${r.siteName} (${r.customerName})`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.siteName}</p>
          <p className="text-xs text-muted-foreground">
            {r.customerName}{r.buildingName ? ` • ${r.buildingName}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'city',
      header: 'Location',
      exportValue: (r) => `${r.area ? `${r.area}, ` : ''}${r.city}, ${r.state ?? ''}`,
      render: (r) => (
        <div className="text-xs">
          <p>{r.city}{r.state ? `, ${r.state}` : ''}</p>
          <p className="text-muted-foreground">{r.area ?? r.address}</p>
        </div>
      ),
    },
    {
      key: 'floorsCount',
      header: 'Floors / Bldgs',
      exportValue: (r) => `${r.floorsCount}F / ${r.buildingsCount ?? 1}B`,
      render: (r) => `${r.floorsCount}F • ${r.buildingsCount ?? 1} Bldg`,
    },
    { key: 'elevatorsCount', header: 'Lifts', exportValue: (r) => r.elevatorsCount, render: (r) => r.elevatorsCount },
    {
      key: 'isActive',
      header: 'Status',
      exportValue: (r) => (r.isArchived ? 'Archived' : r.isActive ? 'Active' : 'Inactive'),
      render: (r) =>
        r.isArchived ? (
          <Badge variant="outline">Archived</Badge>
        ) : (
          <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'Active' : 'Inactive'}</Badge>
        ),
    },
  ];

  const canManageArchive =
    hasPermission('sites.delete') || hasPermission('sites.update') || hasPermission('customers.restore');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sites & Buildings"
        description="Track customer installation buildings, addresses, floor heights, site managers, and elevator counts."
        actions={
          hasPermission('sites.create') ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                form.reset({
                  customerId: '',
                  siteName: '',
                  buildingName: '',
                  buildingType: '',
                  address: '',
                  area: '',
                  city: 'Ahmedabad',
                  state: 'Gujarat',
                  postalCode: '',
                  floorsCount: 5,
                  buildingsCount: 1,
                  contactPerson: '',
                  contactPhone: '',
                  siteManagerEmployeeId: null,
                  remarks: '',
                  isActive: true,
                });
                setOpen(true);
              }}
            >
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
        isFetching={sitesQuery.isFetching}
        isError={sitesQuery.isError}
        errorMessage={sitesQuery.error?.message}
        onRetry={() => void sitesQuery.refetch()}
        onRefresh={() => void sitesQuery.refetch()}
        searchPlaceholder="Search site code, building, area, or city..."
        queryState={queryState}
        onQueryChange={setQueryState}
        totalItems={sitesQuery.data?.meta.pagination?.totalItems ?? 0}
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
            type: 'select',
            allLabel: 'All Statuses',
            options: [
              { value: 'true', label: 'Active' },
              { value: 'false', label: 'Inactive' },
            ],
          },
          {
            key: 'isArchived',
            label: 'Archive View',
            type: 'select',
            allLabel: 'Active Only',
            options: [
              { value: 'false', label: 'Non-Archived' },
              { value: 'true', label: 'Archived Only' },
              { value: 'all', label: 'Include Archived' },
            ],
          },
        ]}
        filterValues={filterValues}
        onFilterValuesChange={(next) => {
          setFilterValues(next);
          setQueryState((p) => ({ ...p, page: 1 }));
        }}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              customerId: r.customerId,
              siteName: r.siteName,
              buildingName: r.buildingName ?? '',
              buildingType: r.buildingType ?? '',
              address: r.address,
              area: r.area ?? '',
              city: r.city,
              state: r.state ?? '',
              postalCode: r.postalCode ?? '',
              floorsCount: r.floorsCount,
              buildingsCount: r.buildingsCount ?? 1,
              contactPerson: r.contactPerson ?? '',
              contactPhone: r.contactPhone ?? '',
              siteManagerEmployeeId: r.siteManagerEmployeeId ?? null,
              remarks: r.remarks ?? '',
              isActive: r.isActive,
            });
            setOpen(true);
          },
          canEdit: hasPermission('sites.update') || hasPermission('sites.create'),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('sites.delete') || hasPermission('customers.delete'),
        }}
        rowActions={
          canManageArchive
            ? [
                {
                  label: 'Archive Site',
                  disabled: (r) => Boolean(r.isArchived),
                  destructive: true,
                  onClick: (r) => archiveMutation.mutate({ siteId: r.id }),
                },
                {
                  label: 'Restore Site',
                  disabled: (r) => !r.isArchived,
                  onClick: (r) => archiveMutation.mutate({ siteId: r.id, restore: true }),
                },
              ]
            : undefined
        }
        exportFilename="revotek-sites"
        emptyTitle="No sites registered"
        emptyDescription="Register a customer installation building to add elevator units."
      />

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setEditing(null);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.siteCode}` : 'Add Customer Site'}</DialogTitle>
            <DialogDescription>Capture installation site location, building structure, and site supervisor.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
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
              <TextInputField control={form.control} name="siteName" label="Site Name" required />
              <TextInputField control={form.control} name="buildingName" label="Building / Tower Name" />
              <TextInputField control={form.control} name="buildingType" label="Building Type (e.g. Residential)" />
              <TextInputField control={form.control} name="area" label="Area / Locality" />
              <TextInputField control={form.control} name="city" label="City" required />
              <TextInputField control={form.control} name="state" label="State" />
              <TextInputField control={form.control} name="postalCode" label="PIN Code" />
              <TextInputField control={form.control} name="floorsCount" label="Number of Floors" type="number" required />
              <TextInputField control={form.control} name="buildingsCount" label="Buildings / Wings Count" type="number" />
              <TextInputField control={form.control} name="contactPerson" label="Site Contact Person" />
              <TextInputField control={form.control} name="contactPhone" label="Site Contact Phone" />
              <div className="sm:col-span-2">
                <SelectField
                  control={form.control}
                  name="siteManagerEmployeeId"
                  label="Assigned Site Supervisor / Manager"
                  options={(employeesQuery.data?.data ?? []).map((e) => ({
                    label: `${e.employeeCode} — ${e.fullName}`,
                    value: e.id,
                  }))}
                />
              </div>
              <div className="sm:col-span-2">
                <TextareaField control={form.control} name="address" label="Full Address" required />
              </div>
              <div className="sm:col-span-2">
                <TextareaField control={form.control} name="remarks" label="Site Notes / Access Instructions" />
              </div>
            </div>
            <CheckboxField control={form.control} name="isActive" label="Site active" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Saving...' : 'Save Site'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(next) => { if (!next) setViewing(null); }}
        title={viewing?.siteName ?? 'Site'}
        subtitle={viewing ? `${viewing.siteCode} • ${viewing.customerName}` : undefined}
        sections={viewing ? [
          {
            title: 'Site & Building Details',
            fields: [
              { label: 'Site Code', value: viewing.siteCode },
              { label: 'Customer', value: viewing.customerName },
              { label: 'Building Name', value: viewing.buildingName },
              { label: 'Building Type', value: viewing.buildingType },
              { label: 'Address', value: viewing.address, span: 2 },
              { label: 'Area', value: viewing.area },
              { label: 'City', value: viewing.city },
              { label: 'State', value: viewing.state },
              { label: 'PIN Code', value: viewing.postalCode },
              { label: 'Floors', value: viewing.floorsCount },
              { label: 'Buildings Count', value: viewing.buildingsCount ?? 1 },
              { label: 'Site Contact', value: viewing.contactPerson },
              { label: 'Site Phone', value: viewing.contactPhone },
              { label: 'Site Manager', value: viewing.siteManagerName },
              { label: 'Registered Elevators', value: viewing.elevatorsCount },
              { label: 'Status', value: viewing.isArchived ? 'Archived' : viewing.isActive ? 'Active' : 'Inactive' },
              { label: 'Remarks', value: viewing.remarks, span: 2 },
            ],
          },
        ] : []}
      />

      <ConfirmDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(next) => { if (!next) deleteState.setTarget(null); }}
        title="Delete customer site"
        description={`Delete ${deleteState.target?.siteName ?? 'this site'}? Linked elevators without active AMCs may block deletion.`}
        confirmLabel="Delete Site"
        variant="destructive"
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
