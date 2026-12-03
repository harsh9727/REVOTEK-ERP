import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  createCustomerContactSchema,
  type CreateCustomerContactInput,
  type CustomerContactItem,
  type CustomerItem,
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

export function CustomerContactsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CustomerContactItem | null>(null);
  const [viewing, setViewing] = React.useState<CustomerContactItem | null>(null);

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'fullName',
    sortOrder: 'asc',
  });
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    customerId: 'all',
    isActive: 'all',
    isArchived: 'false',
  });

  const contactsQuery = useQuery({
    queryKey: ['customers', 'contacts', queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<CustomerContactItem[]>(
        '/customers/contacts',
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

  const sitesQuery = useQuery({
    queryKey: ['customers', 'sites', 'lookup'],
    queryFn: () => apiGet<SiteItem[]>('/customers/sites', { page: 1, pageSize: 100 }),
  });

  const deleteState = useConfirmDeleteState<CustomerContactItem>({
    buildUrl: (c) => `/customers/contacts/${c.id}`,
    invalidateKeys: [['customers', 'contacts']],
    successTitle: 'Contact deleted',
    buildSuccessMessage: (c) => `${c.fullName} was removed.`,
  });

  const form = useForm<CreateCustomerContactInput>({
    resolver: zodResolver(createCustomerContactSchema) as unknown as Resolver<CreateCustomerContactInput>,
    defaultValues: {
      customerId: '',
      siteId: null,
      fullName: '',
      designation: '',
      department: '',
      phone: '',
      alternatePhone: '',
      whatsappNumber: '',
      email: '',
      preferredMethod: 'phone',
      isPrimary: false,
      isActive: true,
      remarks: '',
    },
  });

  const selectedCustomerId = form.watch('customerId');
  const customerSites = React.useMemo(
    () => (sitesQuery.data?.data ?? []).filter((s) => !selectedCustomerId || s.customerId === selectedCustomerId),
    [sitesQuery.data?.data, selectedCustomerId],
  );

  const createMutation = useMutation({
    mutationFn: (payload: CreateCustomerContactInput) =>
      editing
        ? apiPatch(`/customers/contacts/${editing.id}`, payload)
        : apiPost('/customers/contacts', payload),
    onSuccess: () => {
      toast.success(editing ? 'Contact updated' : 'Contact added');
      setOpen(false);
      setEditing(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['customers', 'contacts'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const setPrimaryMutation = useMutation({
    mutationFn: (contactId: string) => apiPost(`/customers/contacts/${contactId}/set-primary`),
    onSuccess: () => {
      toast.success('Primary contact updated');
      void queryClient.invalidateQueries({ queryKey: ['customers', 'contacts'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (contactId: string) => apiPost(`/customers/contacts/${contactId}/archive`),
    onSuccess: () => {
      toast.success('Contact archived');
      void queryClient.invalidateQueries({ queryKey: ['customers', 'contacts'] });
    },
    onError: (err) => toast.error('Archive failed', err.message),
  });

  const canManageContacts =
    hasPermission('customer_contacts.manage') ||
    hasPermission('customers.update') ||
    hasPermission('customers.create');

  const columns: DataTableColumn<CustomerContactItem>[] = [
    {
      key: 'fullName',
      header: 'Contact Name',
      exportValue: (r) => `${r.contactCode ?? ''} ${r.fullName}`.trim(),
      render: (r) => (
        <div>
          <p className="font-medium">{r.fullName}</p>
          <p className="font-mono text-xs text-muted-foreground">
            {r.contactCode ?? '—'} {r.department ? `• ${r.department}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer & Site',
      exportValue: (r) => `${r.customerName}${r.siteName ? ` / ${r.siteName}` : ''}`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.customerName}</p>
          <p className="text-xs text-muted-foreground">{r.siteName ?? 'All Sites'}</p>
        </div>
      ),
    },
    { key: 'designation', header: 'Designation', exportValue: (r) => r.designation ?? '', render: (r) => r.designation || '—' },
    {
      key: 'phone',
      header: 'Phone / Email',
      exportValue: (r) => `${r.phone}${r.email ? ` | ${r.email}` : ''}`,
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.phone}</p>
          <p className="text-muted-foreground">{r.email || 'No email'}</p>
        </div>
      ),
    },
    {
      key: 'isPrimary',
      header: 'Status',
      exportValue: (r) => (r.isPrimary ? 'Primary' : r.isActive === false ? 'Inactive' : 'Active'),
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          {r.isPrimary ? <Badge variant="success">Primary</Badge> : null}
          {r.isArchived ? (
            <Badge variant="outline">Archived</Badge>
          ) : (
            <Badge variant={r.isActive === false ? 'secondary' : 'outline'}>
              {r.isActive === false ? 'Inactive' : 'Active'}
            </Badge>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Contacts"
        description="Manage facility managers, society secretaries, billing contacts, and site points of contact."
        actions={
          hasPermission('customer_contacts.manage') || hasPermission('customers.create') ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                form.reset({
                  customerId: '',
                  siteId: null,
                  fullName: '',
                  designation: '',
                  department: '',
                  phone: '',
                  alternatePhone: '',
                  whatsappNumber: '',
                  email: '',
                  preferredMethod: 'phone',
                  isPrimary: false,
                  isActive: true,
                  remarks: '',
                });
                setOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Contact
            </Button>
          ) : null
        }
      />

      <DataTable
        data={contactsQuery.data?.data ?? []}
        columns={columns}
        isLoading={contactsQuery.isLoading}
        isFetching={contactsQuery.isFetching}
        isError={contactsQuery.isError}
        errorMessage={contactsQuery.error?.message}
        onRetry={() => void contactsQuery.refetch()}
        onRefresh={() => void contactsQuery.refetch()}
        searchPlaceholder="Search contact name, phone, email, or code..."
        queryState={queryState}
        onQueryChange={setQueryState}
        totalItems={contactsQuery.data?.meta.pagination?.totalItems ?? 0}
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
            allLabel: 'All',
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
              siteId: r.siteId ?? null,
              fullName: r.fullName,
              designation: r.designation ?? '',
              department: r.department ?? '',
              phone: r.phone,
              alternatePhone: r.alternatePhone ?? '',
              whatsappNumber: r.whatsappNumber ?? '',
              email: r.email ?? '',
              preferredMethod:
                (r.preferredMethod as 'phone' | 'whatsapp' | 'email' | undefined) ?? 'phone',
              isPrimary: r.isPrimary,
              isActive: r.isActive ?? true,
              remarks: r.remarks ?? '',
            });
            setOpen(true);
          },
          canEdit: canManageContacts,
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('customer_contacts.manage') || hasPermission('customers.delete'),
        }}
        rowActions={
          canManageContacts
            ? [
                {
                  label: 'Set as Primary',
                  disabled: (r) => r.isPrimary || Boolean(r.isArchived),
                  onClick: (r) => setPrimaryMutation.mutate(r.id),
                },
                {
                  label: 'Archive Contact',
                  disabled: (r) => Boolean(r.isArchived),
                  destructive: true,
                  onClick: (r) => archiveMutation.mutate(r.id),
                },
              ]
            : undefined
        }
        exportFilename="revotek-customer-contacts"
        emptyTitle="No customer contacts"
        emptyDescription="Add points of contact for customer billing and site coordination."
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
            <DialogTitle>{editing ? 'Edit Customer Contact' : 'Add Customer Contact'}</DialogTitle>
            <DialogDescription>Associate a contact person with a customer account and optional site.</DialogDescription>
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
              <SelectField
                control={form.control}
                name="siteId"
                label="Site (Optional)"
                options={customerSites.map((s) => ({
                  label: `${s.siteCode} — ${s.siteName}`,
                  value: s.id,
                }))}
              />
              <TextInputField control={form.control} name="fullName" label="Full Name" required />
              <TextInputField control={form.control} name="designation" label="Designation" />
              <TextInputField control={form.control} name="department" label="Department" />
              <SelectField
                control={form.control}
                name="preferredMethod"
                label="Preferred Channel"
                options={[
                  { label: 'Phone Call', value: 'phone' },
                  { label: 'WhatsApp', value: 'whatsapp' },
                  { label: 'Email', value: 'email' },
                ]}
              />
              <TextInputField control={form.control} name="phone" label="Phone" required />
              <TextInputField control={form.control} name="alternatePhone" label="Alternate Phone" />
              <TextInputField control={form.control} name="whatsappNumber" label="WhatsApp Number" />
              <TextInputField control={form.control} name="email" label="Email" type="email" />
            </div>
            <TextareaField control={form.control} name="remarks" label="Remarks" />
            <div className="flex flex-wrap gap-6">
              <CheckboxField control={form.control} name="isPrimary" label="Primary contact" />
              <CheckboxField control={form.control} name="isActive" label="Active contact" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Saving...' : 'Save Contact'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(next) => { if (!next) setViewing(null); }}
        title={viewing?.fullName ?? 'Contact'}
        subtitle={viewing ? `${viewing.contactCode ?? ''} • ${viewing.customerName}`.trim() : undefined}
        badge={viewing?.isPrimary ? <Badge variant="success">Primary</Badge> : undefined}
        sections={viewing ? [
          {
            title: 'Contact Overview',
            fields: [
              { label: 'Customer', value: viewing.customerName },
              { label: 'Site', value: viewing.siteName ?? 'All Sites' },
              { label: 'Designation', value: viewing.designation },
              { label: 'Department', value: viewing.department },
              { label: 'Phone', value: viewing.phone },
              { label: 'Alternate Phone', value: viewing.alternatePhone },
              { label: 'WhatsApp', value: viewing.whatsappNumber },
              { label: 'Email', value: viewing.email },
              { label: 'Preferred Method', value: viewing.preferredMethod },
              { label: 'Primary Contact', value: viewing.isPrimary ? 'Yes' : 'No' },
              { label: 'Status', value: viewing.isActive === false ? 'Inactive' : 'Active' },
              { label: 'Remarks', value: viewing.remarks, span: 2 },
            ],
          },
        ] : []}
      />

      <ConfirmDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(next) => { if (!next) deleteState.setTarget(null); }}
        title="Delete customer contact"
        description={`Remove ${deleteState.target?.fullName ?? 'this contact'} permanently?`}
        confirmLabel="Delete Contact"
        variant="destructive"
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
