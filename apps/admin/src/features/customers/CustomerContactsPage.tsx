import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createCustomerContactSchema,
  type CreateCustomerContactInput,
  type CustomerContactItem,
  type CustomerItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, SelectField, TextInputField } from '@/components/shared/FormFields';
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
  const deleteState = useConfirmDeleteState<CustomerContactItem>({
    buildUrl: (r) => `/customers/contacts/${r.id}`,
    invalidateKeys: [['customers', 'contacts']],
    successTitle: 'Contact deleted',
  });

  const contactsQuery = useQuery({
    queryKey: ['customers', 'contacts'],
    queryFn: () => apiGet<CustomerContactItem[]>('/customers/contacts'),
  });

  const customersQuery = useQuery({
    queryKey: ['customers', 'lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });

  const form = useForm<CreateCustomerContactInput>({
    resolver: zodResolver(createCustomerContactSchema),
    defaultValues: {
      customerId: '',
      fullName: '',
      designation: '',
      phone: '',
      email: '',
      isPrimary: false,
    },
  });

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

  const columns: DataTableColumn<CustomerContactItem>[] = [
    { key: 'fullName', header: 'Contact Name', exportValue: (r) => r.fullName, render: (r) => <span className="font-medium">{r.fullName}</span> },
    { key: 'customerName', header: 'Customer', exportValue: (r) => r.customerName, render: (r) => r.customerName },
    { key: 'designation', header: 'Designation', exportValue: (r) => r.designation ?? '', render: (r) => r.designation || '—' },
    { key: 'phone', header: 'Phone', exportValue: (r) => r.phone, render: (r) => r.phone },
    { key: 'isPrimary', header: 'Primary', exportValue: (r) => (r.isPrimary ? 'Yes' : 'No'), render: (r) => (r.isPrimary ? <Badge variant="success">Primary</Badge> : '—') },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Contacts"
        description="Manage facility managers, society secretaries, and site points of contact."
        actions={
          hasPermission('customers.create') ? (
            <Button type="button" onClick={() => setOpen(true)}>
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
        isError={contactsQuery.isError}
        errorMessage={contactsQuery.error?.message}
        onRetry={() => void contactsQuery.refetch()}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              customerId: r.customerId,
              fullName: r.fullName,
              designation: r.designation ?? '',
              phone: r.phone,
              email: r.email ?? '',
              isPrimary: r.isPrimary,
            });
            setOpen(true);
          },
          canEdit: hasPermission('customers.create'),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('customers.create'),
        }}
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
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Customer Contact' : 'Add Customer Contact'}</DialogTitle>
            <DialogDescription>Associate a contact person with a customer account.</DialogDescription>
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
              <TextInputField control={form.control} name="fullName" label="Full Name" required />
              <TextInputField control={form.control} name="designation" label="Designation" />
              <TextInputField control={form.control} name="phone" label="Phone" required />
              <TextInputField control={form.control} name="email" label="Email" type="email" />
            </div>
            <CheckboxField control={form.control} name="isPrimary" label="Primary contact" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Save Contact</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing?.fullName ?? 'Contact Details'}
        subtitle={viewing?.customerName}
        sections={
          viewing
            ? [
                {
                  title: 'Contact Information',
                  fields: [
                    { label: 'Full Name', value: viewing.fullName },
                    { label: 'Customer', value: viewing.customerName },
                    { label: 'Designation', value: viewing.designation },
                    { label: 'Phone', value: viewing.phone },
                    { label: 'Email', value: viewing.email },
                    { label: 'Primary Contact', value: viewing.isPrimary ? 'Yes' : 'No' },
                  ],
                },
              ]
            : []
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(o) => !o && deleteState.setTarget(null)}
        entityName="customer contact"
        recordLabel={deleteState.target?.fullName}
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
