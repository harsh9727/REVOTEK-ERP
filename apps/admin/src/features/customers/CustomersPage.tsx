import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  createCustomerSchema,
  CUSTOMER_TYPES,
  type CreateCustomerInput,
  type CustomerItem,
} from '@revotek/shared';
import { Building2, Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn, type DataTableQueryState } from '@/components/shared/DataTable';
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

  const customersQuery = useQuery({
    queryKey: ['customers', 'list', queryState],
    queryFn: () =>
      apiGet<CustomerItem[]>('/customers', {
        page: queryState.page,
        pageSize: queryState.pageSize,
        search: queryState.search || undefined,
      }),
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
    mutationFn: (payload: CreateCustomerInput) => apiPost('/customers', payload),
    onSuccess: () => {
      toast.success('Customer created');
      setOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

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
        isError={customersQuery.isError}
        errorMessage={customersQuery.error?.message}
        onRetry={() => void customersQuery.refetch()}
        onRefresh={() => void customersQuery.refetch()}
        searchPlaceholder="Search customer code, name, phone, or city..."
        exportFilename="revotek-customers"
        totalItems={customersQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        emptyTitle="No customers found"
        emptyDescription="Add a customer manually or convert a won CRM lead."
        emptyAction={
          hasPermission('customers.create') ? (
            <Button type="button" size="sm" onClick={() => setOpen(true)}>
              <Building2 className="h-4 w-4" aria-hidden="true" />
              Add Customer
            </Button>
          ) : null
        }
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Add Customer</DialogTitle>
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
    </div>
  );
}
