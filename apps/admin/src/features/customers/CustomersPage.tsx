import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  createCustomerSchema,
  CUSTOMER_TYPES,
  type CreateCustomerInput,
  type CustomerItem,
} from '@revotek/shared';
import { Building2, Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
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

export function CustomersPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CustomerItem | null>(null);
  const [viewing, setViewing] = React.useState<CustomerItem | null>(null);
  const handleRecordDownload = useRecordDownload();
  const deleteState = useConfirmDeleteState<CustomerItem>({
    buildUrl: (r) => `/customers/${r.id}`,
    invalidateKeys: [['customers']],
    successTitle: 'Customer deleted',
  });

  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    customerType: 'all',
    isActive: 'all',
    city: '',
  });

  const customersQuery = useQuery({
    queryKey: ['customers', 'list', queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<CustomerItem[]>(
        '/customers',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          customerType:
            typeof filterValues.customerType === 'string' && filterValues.customerType !== 'all'
              ? filterValues.customerType
              : undefined,
          isActive:
            typeof filterValues.isActive === 'string' && filterValues.isActive !== 'all'
              ? filterValues.isActive
              : undefined,
          city: typeof filterValues.city === 'string' && filterValues.city.trim()
            ? filterValues.city.trim()
            : undefined,
        },
        { signal },
      ),
  });

  const form = useForm<CreateCustomerInput>({
    resolver: zodResolver(createCustomerSchema),
    defaultValues: {
      companyName: '',
      customerType: 'commercial',
      gstin: '',
      primaryPhone: '',
      email: '',
      billingAddress: '',
      city: '',
      state: '',
      isActive: true,
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateCustomerInput) =>
      editing ? apiPatch(`/customers/${editing.id}`, payload) : apiPost('/customers', payload),
    onSuccess: () => {
      toast.success(editing ? 'Customer updated' : 'Customer created');
      setOpen(false);
      setEditing(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const handleEditCustomer = async (r: CustomerItem) => {
    setEditing(r);
    let billingAddress = '';
    try {
      const detail = await apiGet<{ billingAddress?: string | null }>(`/customers/${r.id}`);
      billingAddress = detail.data.billingAddress ?? '';
    } catch {
      billingAddress = '';
    }
    form.reset({
      companyName: r.companyName,
      customerType: r.customerType,
      gstin: r.gstin ?? '',
      primaryPhone: r.primaryPhone,
      email: r.email ?? '',
      billingAddress,
      city: r.city ?? '',
      state: r.state ?? '',
      isActive: r.isActive,
    });
    setOpen(true);
  };

  const columns: DataTableColumn<CustomerItem>[] = [
    {
      key: 'customerCode',
      header: 'Code',
      exportValue: (r) => r.customerCode,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.customerCode}</span>,
    },
    {
      key: 'companyName',
      header: 'Customer',
      exportValue: (r) => r.companyName,
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.companyName}</p>
          <p className="text-xs text-muted-foreground">{r.city || r.email || r.primaryPhone}</p>
        </div>
      ),
    },
    {
      key: 'customerType',
      header: 'Segment',
      exportValue: (r) => r.customerType,
      render: (r) => <Badge variant="outline">{r.customerType.toUpperCase()}</Badge>,
    },
    {
      key: 'primaryPhone',
      header: 'Phone',
      exportValue: (r) => r.primaryPhone,
      render: (r) => r.primaryPhone,
    },
    {
      key: 'assets',
      header: 'Sites / Lifts',
      exportValue: (r) => `${r.sitesCount} sites / ${r.elevatorsCount} lifts`,
      render: (r) => `${r.sitesCount} sites • ${r.elevatorsCount} lifts`,
    },
    {
      key: 'isActive',
      header: 'Status',
      exportValue: (r) => (r.isActive ? 'Active' : 'Inactive'),
      render: (r) => <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'Active' : 'Inactive'}</Badge>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers"
        description="Manage builders, housing societies, hospitals, and commercial accounts."
        actions={
          hasPermission('customers.create') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Customer
            </Button>
          ) : null
        }
      />

      <DataTable
        data={customersQuery.data?.data ?? []}
        columns={columns}
        isLoading={customersQuery.isLoading}
        isFetching={customersQuery.isFetching}
        isError={customersQuery.isError}
        errorMessage={customersQuery.error?.message}
        onRetry={() => void customersQuery.refetch()}
        onRefresh={() => void customersQuery.refetch()}
        searchPlaceholder="Search code, company, phone, GSTIN, or city..."
        filterConfig={
          [
            {
              key: 'customerType',
              label: 'Customer Type',
              type: 'select',
              allLabel: 'All Types',
              options: CUSTOMER_TYPES.map((t) => ({ label: t.toUpperCase(), value: t })),
            },
            {
              key: 'isActive',
              label: 'Active Account',
              type: 'boolean',
              allLabel: 'All Customers',
            },
            {
              key: 'city',
              label: 'City',
              type: 'text',
              placeholder: 'Filter by city...',
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        exportFilename="revotek-customers"
        totalItems={customersQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => void handleEditCustomer(r),
          canEdit: hasPermission('customers.create'),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('customers.create'),
          onDownload: (r, format) =>
            handleRecordDownload('customer', r.id, format, `${r.customerCode}_Customer_Profile`),
          canDownload: hasPermission('customers.read'),
        }}
        emptyTitle="No customers found"
        emptyDescription="Add a customer manually or convert a won CRM lead."
        emptyAction={
          hasPermission('customers.create') ? (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditing(null);
                setOpen(true);
              }}
            >
              <Building2 className="h-4 w-4" aria-hidden="true" />
              Add Customer
            </Button>
          ) : null
        }
      />

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setEditing(null);
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.customerCode}` : 'Add Customer'}</DialogTitle>
            <DialogDescription>Customer code (CUST-XXXX) is generated automatically.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="companyName" label="Customer / Company Name" required />
              <SelectField
                control={form.control}
                name="customerType"
                label="Customer Type"
                required
                options={CUSTOMER_TYPES.map((t) => ({ label: t.toUpperCase(), value: t }))}
              />
              <TextInputField control={form.control} name="primaryPhone" label="Primary Phone" required />
              <TextInputField control={form.control} name="email" label="Email" type="email" />
              <TextInputField control={form.control} name="gstin" label="GSTIN" />
              <TextInputField control={form.control} name="city" label="City" />
              <TextareaField control={form.control} name="billingAddress" label="Billing Address" />
            </div>
            <CheckboxField control={form.control} name="isActive" label="Active customer account" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Save Customer</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing?.companyName ?? 'Customer Profile'}
        subtitle={viewing ? `Code: ${viewing.customerCode} • ${viewing.customerType.toUpperCase()}` : undefined}
        sections={
          viewing
            ? [
                {
                  title: 'Customer Details',
                  fields: [
                    { label: 'Customer Code', value: viewing.customerCode },
                    { label: 'Type', value: viewing.customerType },
                    { label: 'Primary Phone', value: viewing.primaryPhone },
                    { label: 'Email', value: viewing.email },
                    { label: 'GSTIN', value: viewing.gstin },
                    { label: 'City / State', value: [viewing.city, viewing.state].filter(Boolean).join(', ') },
                    { label: 'Sites', value: String(viewing.sitesCount) },
                    { label: 'Elevators', value: String(viewing.elevatorsCount) },
                  ],
                },
              ]
            : []
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(o) => !o && deleteState.setTarget(null)}
        entityName="customer"
        recordLabel={deleteState.target?.companyName}
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
