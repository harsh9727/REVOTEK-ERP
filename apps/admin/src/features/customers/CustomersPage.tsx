import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  createCustomerSchema,
  CUSTOMER_STATUSES,
  CUSTOMER_TYPES,
  type CreateCustomerInput,
  type CustomerItem,
  type EmployeeItem,
} from '@revotek/shared';
import { Building2, Plus } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import {
  DataTable,
  type DataTableBulkAction,
  type DataTableColumn,
  type DataTableQueryState,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { isDateRangeValue } from '@/components/shared/filter-types';
import {
  CheckboxField,
  DatePickerField,
  SelectField,
  TextareaField,
  TextInputField,
} from '@/components/shared/FormFields';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { formatLabel } from '@/features/crm/CrmBadges';
import { Customer360Modal } from './Customer360Modal';

export type CustomersPageMode = 'all' | 'active' | 'inactive';

export function CustomersPage({ mode = 'all' }: { mode?: CustomersPageMode }) {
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
  const [archiveTarget, setArchiveTarget] = React.useState<CustomerItem | null>(null);
  const [archiveReason, setArchiveReason] = React.useState('');

  const [bulkActionOpen, setBulkActionOpen] = React.useState<
    null | { action: 'update_status' | 'assign_manager' | 'archive'; rows: CustomerItem[] }
  >(null);
  const [bulkStatus, setBulkStatus] = React.useState('active');
  const [bulkManagerId, setBulkManagerId] = React.useState('');
  const [bulkReason, setBulkReason] = React.useState('');

  const handleRecordDownload = useRecordDownload();

  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    customerType: 'all',
    customerStatus: mode === 'active' ? 'active' : mode === 'inactive' ? 'inactive' : 'all',
    amcStatus: 'all',
    city: '',
    state: '',
    postalCode: '',
    accountManagerEmployeeId: 'all',
    customerSource: '',
    isArchived: 'false',
    registrationDateRange: undefined,
  });

  React.useEffect(() => {
    setFilterValues((prev) => ({
      ...prev,
      customerStatus: mode === 'active' ? 'active' : mode === 'inactive' ? 'inactive' : 'all',
    }));
    setQueryState((prev) => ({ ...prev, page: 1 }));
  }, [mode]);

  const customersQuery = useQuery({
    queryKey: ['customers', 'list', mode, queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => {
      const regRange = isDateRangeValue(filterValues.registrationDateRange)
        ? filterValues.registrationDateRange
        : undefined;
      return apiGet<CustomerItem[]>(
        '/customers',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          sortBy: queryState.sortBy,
          sortOrder: queryState.sortOrder,
          customerType:
            typeof filterValues.customerType === 'string' && filterValues.customerType !== 'all'
              ? filterValues.customerType
              : undefined,
          customerStatus:
            typeof filterValues.customerStatus === 'string' && filterValues.customerStatus !== 'all'
              ? filterValues.customerStatus
              : undefined,
          amcStatus:
            typeof filterValues.amcStatus === 'string' && filterValues.amcStatus !== 'all'
              ? filterValues.amcStatus
              : undefined,
          city:
            typeof filterValues.city === 'string' && filterValues.city.trim()
              ? filterValues.city.trim()
              : undefined,
          state:
            typeof filterValues.state === 'string' && filterValues.state.trim()
              ? filterValues.state.trim()
              : undefined,
          postalCode:
            typeof filterValues.postalCode === 'string' && filterValues.postalCode.trim()
              ? filterValues.postalCode.trim()
              : undefined,
          accountManagerEmployeeId:
            typeof filterValues.accountManagerEmployeeId === 'string' &&
            filterValues.accountManagerEmployeeId !== 'all'
              ? filterValues.accountManagerEmployeeId
              : undefined,
          customerSource:
            typeof filterValues.customerSource === 'string' && filterValues.customerSource.trim()
              ? filterValues.customerSource.trim()
              : undefined,
          isArchived:
            typeof filterValues.isArchived === 'string' ? filterValues.isArchived : 'false',
          fromDate: regRange?.from || undefined,
          toDate: regRange?.to || undefined,
        },
        { signal },
      );
    },
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'cust-mgr'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const form = useForm<CreateCustomerInput>({
    resolver: zodResolver(createCustomerSchema) as unknown as Resolver<CreateCustomerInput>,
    defaultValues: {
      companyName: '',
      customerType: 'commercial',
      customerCategory: '',
      customerStatus: 'active',
      registrationDate: new Date().toISOString().slice(0, 10),
      contactPersonName: '',
      contactDesignation: '',
      gstin: '',
      pan: '',
      businessRegDetails: '',
      taxCategory: '',
      primaryPhone: '',
      alternatePhone: '',
      whatsappNumber: '',
      email: '',
      alternateEmail: '',
      preferredMethod: 'phone',
      billingAddress: '',
      communicationAddress: '',
      sameAsBillingAddress: true,
      city: '',
      state: '',
      postalCode: '',
      country: 'India',
      accountManagerEmployeeId: null,
      customerSource: '',
      notes: '',
      isActive: true,
      ignoreDuplicateWarning: false,
    },
  });

  const sameAsBilling = form.watch('sameAsBillingAddress');
  const billingAddressVal = form.watch('billingAddress');
  React.useEffect(() => {
    if (sameAsBilling) {
      form.setValue('communicationAddress', billingAddressVal ?? '');
    }
  }, [sameAsBilling, billingAddressVal, form]);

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

  const archiveMutation = useMutation({
    mutationFn: () =>
      archiveTarget?.isArchived
        ? apiPost(`/customers/${archiveTarget.id}/restore`)
        : apiPost(`/customers/${archiveTarget?.id}/archive`, {
            reason: archiveReason.trim() || 'Archived from customer register',
          }),
    onSuccess: () => {
      toast.success(archiveTarget?.isArchived ? 'Customer restored' : 'Customer archived');
      setArchiveTarget(null);
      setArchiveReason('');
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err) => toast.error('Operation failed', err.message),
  });

  const bulkMutation = useMutation({
    mutationFn: () =>
      apiPost<{ succeededCount: number; skippedCount: number }>('/customers/bulk', {
        customerIds: bulkActionOpen?.rows.map((r) => r.id) ?? [],
        action: bulkActionOpen?.action,
        status: bulkActionOpen?.action === 'update_status' ? bulkStatus : undefined,
        accountManagerEmployeeId:
          bulkActionOpen?.action === 'assign_manager' ? bulkManagerId : undefined,
        reason: bulkReason.trim() || undefined,
      }),
    onSuccess: (res) => {
      toast.success(
        'Bulk action completed',
        `${res.data.succeededCount} updated${res.data.skippedCount > 0 ? `, ${res.data.skippedCount} skipped` : ''}.`,
      );
      setBulkActionOpen(null);
      setBulkReason('');
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err) => toast.error('Bulk action failed', err.message),
  });

  const handleEditCustomer = async (r: CustomerItem) => {
    setEditing(r);
    let billingAddress = r.billingAddress ?? '';
    let communicationAddress = r.communicationAddress ?? '';
    try {
      const detail = await apiGet<{ billingAddress?: string | null; communicationAddress?: string | null }>(
        `/customers/${r.id}`,
      );
      billingAddress = detail.data.billingAddress ?? '';
      communicationAddress = detail.data.communicationAddress ?? '';
    } catch {
      // fallback to list row fields
    }
    form.reset({
      companyName: r.companyName,
      customerType: r.customerType,
      customerCategory: r.customerCategory ?? '',
      customerStatus: r.customerStatus ?? (r.isActive ? 'active' : 'inactive'),
      registrationDate: r.registrationDate ?? '',
      contactPersonName: r.contactPersonName ?? '',
      contactDesignation: r.contactDesignation ?? '',
      gstin: r.gstin ?? '',
      pan: r.pan ?? '',
      businessRegDetails: r.businessRegDetails ?? '',
      taxCategory: r.taxCategory ?? '',
      primaryPhone: r.primaryPhone,
      alternatePhone: r.alternatePhone ?? '',
      whatsappNumber: r.whatsappNumber ?? '',
      email: r.email ?? '',
      alternateEmail: r.alternateEmail ?? '',
      preferredMethod: (r.preferredMethod as 'phone' | 'whatsapp' | 'email') ?? 'phone',
      billingAddress,
      communicationAddress,
      sameAsBillingAddress: r.sameAsBillingAddress ?? true,
      city: r.city ?? '',
      state: r.state ?? '',
      postalCode: r.postalCode ?? '',
      country: r.country ?? 'India',
      accountManagerEmployeeId: r.accountManagerEmployeeId ?? null,
      customerSource: r.customerSource ?? '',
      notes: r.notes ?? '',
      isActive: r.isActive,
      ignoreDuplicateWarning: false,
    });
    setOpen(true);
  };

  const columns: DataTableColumn<CustomerItem>[] = [
    {
      key: 'customerCode',
      header: 'Code',
      sortable: true,
      exportValue: (r) => r.customerCode,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.customerCode}</span>,
    },
    {
      key: 'companyName',
      header: 'Customer',
      sortable: true,
      exportValue: (r) => r.companyName,
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.companyName}</p>
          <p className="text-xs text-muted-foreground">
            {r.contactPersonName ? `${r.contactPersonName} • ` : ''}
            {r.city || r.email || r.primaryPhone}
          </p>
        </div>
      ),
    },
    {
      key: 'customerType',
      header: 'Segment',
      exportValue: (r) => r.customerType,
      render: (r) => <Badge variant="outline">{formatLabel(r.customerType)}</Badge>,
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
      key: 'amcSummary',
      header: 'AMC',
      exportValue: (r) => r.amcSummary ?? 'None',
      render: (r) => (
        <Badge
          variant={
            r.amcSummary === 'Active'
              ? 'success'
              : r.amcSummary === 'Expiring Soon'
                ? 'warning'
                : 'outline'
          }
        >
          {r.amcSummary ?? 'None'}
        </Badge>
      ),
    },
    {
      key: 'customerStatus',
      header: 'Status',
      exportValue: (r) => r.customerStatus ?? (r.isActive ? 'active' : 'inactive'),
      render: (r) => {
        const st = r.customerStatus ?? (r.isActive ? 'active' : 'inactive');
        return (
          <Badge variant={st === 'active' ? 'success' : st === 'blacklisted' ? 'destructive' : 'secondary'}>
            {formatLabel(st)}
          </Badge>
        );
      },
    },
  ];

  const bulkActions: DataTableBulkAction<CustomerItem>[] =
    hasPermission('customers.bulk') || hasPermission('customers.update')
      ? [
          {
            label: 'Bulk Status Update',
            onClick: (rows) => setBulkActionOpen({ action: 'update_status', rows }),
          },
          {
            label: 'Assign Account Manager',
            onClick: (rows) => setBulkActionOpen({ action: 'assign_manager', rows }),
          },
          ...(hasPermission('customers.delete')
            ? [
                {
                  label: 'Bulk Archive',
                  destructive: true,
                  onClick: (rows: CustomerItem[]) => setBulkActionOpen({ action: 'archive', rows }),
                },
              ]
            : []),
        ]
      : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          mode === 'active'
            ? 'Active Customers'
            : mode === 'inactive'
              ? 'Inactive Customers'
              : 'All Customers'
        }
        description="Centralized Customer 360° Master across builders, housing societies, hospitals, and commercial accounts."
        actions={
          hasPermission('customers.create') ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                form.reset();
                setOpen(true);
              }}
            >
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
        canExport={hasPermission('customers.export') || hasPermission('customers.read')}
        bulkActions={bulkActions}
        filterConfig={
          [
            {
              key: 'customerType',
              label: 'Customer Type',
              type: 'select',
              allLabel: 'All Types',
              options: CUSTOMER_TYPES.map((t) => ({ label: formatLabel(t), value: t })),
            },
            {
              key: 'customerStatus',
              label: 'Customer Status',
              type: 'select',
              allLabel: 'All Statuses',
              options: CUSTOMER_STATUSES.map((s) => ({ label: formatLabel(s), value: s })),
            },
            {
              key: 'amcStatus',
              label: 'AMC Coverage',
              type: 'select',
              allLabel: 'All AMC States',
              options: [
                { label: 'With Active AMC', value: 'with_amc' },
                { label: 'Without AMC', value: 'without_amc' },
                { label: 'Expiring Within 30d', value: 'expiring' },
              ],
            },
            { key: 'city', label: 'City', type: 'text', placeholder: 'Filter city...' },
            { key: 'state', label: 'State', type: 'text', placeholder: 'Filter state...' },
            { key: 'postalCode', label: 'PIN Code', type: 'text', placeholder: 'Filter PIN...' },
            {
              key: 'accountManagerEmployeeId',
              label: 'Account Manager',
              type: 'select',
              allLabel: 'All Managers',
              options: (employeesQuery.data?.data ?? []).map((e) => ({
                label: e.fullName,
                value: e.id,
              })),
            },
            { key: 'customerSource', label: 'Source', type: 'text', placeholder: 'e.g. CRM Lead' },
            { key: 'registrationDateRange', label: 'Registration Date', type: 'date_range' },
            { key: 'isArchived', label: 'Archived Records', type: 'boolean', allLabel: 'All Records' },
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
          canEdit: hasPermission('customers.update'),
          onDownload: (r, format) =>
            handleRecordDownload('customer', r.id, format, `${r.customerCode}_Customer_Profile`),
          canDownload: hasPermission('customers.export') || hasPermission('customers.read'),
          extraActions: hasPermission('customers.delete') || hasPermission('customers.update')
            ? [
                {
                  label: 'Archive / Restore',
                  onClick: (r) => setArchiveTarget(r),
                },
              ]
            : [],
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
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.customerCode}` : 'Register Customer'}</DialogTitle>
            <DialogDescription>
              Duplicate phones and GSTINs are checked automatically. All related sites &amp; AMCs stay preserved.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="companyName" label="Customer / Company Name" required />
              <SelectField
                control={form.control}
                name="customerType"
                label="Customer Type"
                required
                options={CUSTOMER_TYPES.map((t) => ({ label: formatLabel(t), value: t }))}
              />
              <TextInputField control={form.control} name="customerCategory" label="Category (Optional)" />
              <SelectField
                control={form.control}
                name="customerStatus"
                label="Account Status"
                options={CUSTOMER_STATUSES.map((s) => ({ label: formatLabel(s), value: s }))}
              />
              <DatePickerField control={form.control} name="registrationDate" label="Registration Date" />
              <SelectField
                control={form.control}
                name="accountManagerEmployeeId"
                label="Account Manager"
                options={(employeesQuery.data?.data ?? []).map((e) => ({
                  label: `${e.employeeCode} — ${e.fullName}`,
                  value: e.id,
                }))}
              />
              <TextInputField control={form.control} name="contactPersonName" label="Primary Contact Name" />
              <TextInputField control={form.control} name="contactDesignation" label="Contact Designation" />
              <TextInputField control={form.control} name="primaryPhone" label="Primary Phone" required />
              <TextInputField control={form.control} name="alternatePhone" label="Alternate Phone" />
              <TextInputField control={form.control} name="whatsappNumber" label="WhatsApp Number" />
              <TextInputField control={form.control} name="email" label="Email" type="email" />
              <TextInputField control={form.control} name="alternateEmail" label="Alternate Email" type="email" />
              <TextInputField control={form.control} name="gstin" label="GSTIN" />
              <TextInputField control={form.control} name="pan" label="PAN" />
              <TextInputField control={form.control} name="taxCategory" label="Tax Category" />
              <TextInputField control={form.control} name="businessRegDetails" label="Business Reg #" />
              <TextInputField control={form.control} name="customerSource" label="Acquisition Source" />
              <TextInputField control={form.control} name="city" label="City" />
              <TextInputField control={form.control} name="state" label="State" />
              <TextInputField control={form.control} name="postalCode" label="PIN Code" />
              <div className="sm:col-span-3">
                <TextareaField control={form.control} name="billingAddress" label="Billing Address" />
              </div>
              <div className="sm:col-span-3">
                <CheckboxField control={form.control} name="sameAsBillingAddress" label="Same as Billing Address" />
              </div>
              {!sameAsBilling ? (
                <div className="sm:col-span-3">
                  <TextareaField control={form.control} name="communicationAddress" label="Communication Address" />
                </div>
              ) : null}
              <div className="sm:col-span-3">
                <TextareaField control={form.control} name="notes" label="Internal Remarks" />
              </div>
            </div>
            <CheckboxField control={form.control} name="isActive" label="Active customer account" />
            {!editing ? (
              <CheckboxField
                control={form.control}
                name="ignoreDuplicateWarning"
                label="Override duplicate GSTIN / company warning if deliberate"
              />
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Saving...' : 'Save Customer'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Customer360Modal
        customerId={viewing?.id ?? null}
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
      />

      {/* Archive / Restore Confirmation */}
      <Dialog open={Boolean(archiveTarget)} onOpenChange={(o) => !o && setArchiveTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {archiveTarget?.isArchived ? 'Restore Customer' : 'Archive Customer'}:{' '}
              {archiveTarget?.companyName}
            </DialogTitle>
            <DialogDescription>
              {archiveTarget?.isArchived
                ? 'Restoring will re-enable active account workflows.'
                : "Are you sure you want to archive this customer? The customer's linked sites, elevators, AMC contracts, complaints, invoices, payments, and service history will be preserved."}
            </DialogDescription>
          </DialogHeader>
          {!archiveTarget?.isArchived ? (
            <div>
              <Label>Archive Reason *</Label>
              <Input
                className="mt-1"
                value={archiveReason}
                onChange={(e) => setArchiveReason(e.target.value)}
                placeholder="Reason for archiving account..."
              />
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setArchiveTarget(null)}>Cancel</Button>
            <Button
              type="button"
              variant={archiveTarget?.isArchived ? 'default' : 'destructive'}
              disabled={archiveMutation.isPending || (!archiveTarget?.isArchived && archiveReason.trim().length < 3)}
              onClick={() => archiveMutation.mutate()}
            >
              {archiveTarget?.isArchived ? 'Restore Account' : 'Archive Account'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Operations Modal */}
      <Dialog open={Boolean(bulkActionOpen)} onOpenChange={(o) => !o && setBulkActionOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Bulk Action ({bulkActionOpen?.rows.length ?? 0} selected customers)
            </DialogTitle>
            <DialogDescription>
              Permission and ownership checks are applied individually to each selected customer.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            {bulkActionOpen?.action === 'update_status' ? (
              <div>
                <Label>New Customer Status</Label>
                <select
                  className="mt-1 h-9 w-full rounded-md border px-2"
                  value={bulkStatus}
                  onChange={(e) => setBulkStatus(e.target.value)}
                >
                  {CUSTOMER_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {formatLabel(s)}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            {bulkActionOpen?.action === 'assign_manager' ? (
              <div>
                <Label>Account Manager</Label>
                <select
                  className="mt-1 h-9 w-full rounded-md border px-2"
                  value={bulkManagerId}
                  onChange={(e) => setBulkManagerId(e.target.value)}
                >
                  <option value="">Select Employee...</option>
                  {(employeesQuery.data?.data ?? []).map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.employeeCode} — {e.fullName}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <div>
              <Label>Remarks / Reason</Label>
              <Input
                className="mt-1"
                value={bulkReason}
                onChange={(e) => setBulkReason(e.target.value)}
                placeholder="Audit note for bulk update..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setBulkActionOpen(null)}>Cancel</Button>
            <Button
              type="button"
              variant={bulkActionOpen?.action === 'archive' ? 'destructive' : 'default'}
              disabled={bulkMutation.isPending}
              onClick={() => bulkMutation.mutate()}
            >
              Execute Bulk Action
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
