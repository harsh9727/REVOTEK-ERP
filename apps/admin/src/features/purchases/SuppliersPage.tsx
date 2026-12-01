import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createSupplierSchema,
  type CreateSupplierInput,
  type SupplierItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, TextInputField } from '@/components/shared/FormFields';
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

export function SuppliersPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<SupplierItem | null>(null);
  const [viewing, setViewing] = React.useState<SupplierItem | null>(null);
  const handleRecordDownload = useRecordDownload();
  const deleteState = useConfirmDeleteState<SupplierItem>({
    buildUrl: (r) => `/purchases/suppliers/${r.id}`,
    invalidateKeys: [['purchases', 'suppliers']],
    successTitle: 'Supplier deleted',
  });

  const suppliersQuery = useQuery({
    queryKey: ['purchases', 'suppliers'],
    queryFn: () => apiGet<SupplierItem[]>('/purchases/suppliers'),
  });

  const form = useForm<CreateSupplierInput>({
    resolver: zodResolver(createSupplierSchema),
    defaultValues: {
      name: '',
      contactPerson: '',
      email: '',
      phone: '',
      gstin: '',
      address: '',
      isActive: true,
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateSupplierInput) =>
      editing
        ? apiPatch(`/purchases/suppliers/${editing.id}`, payload)
        : apiPost('/purchases/suppliers', payload),
    onSuccess: () => {
      toast.success(editing ? 'Supplier updated' : 'Supplier created');
      setOpen(false);
      setEditing(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['purchases', 'suppliers'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const columns: DataTableColumn<SupplierItem>[] = [
    { key: 'supplierCode', header: 'Code', exportValue: (r) => r.supplierCode, render: (r) => <span className="font-mono text-xs font-semibold">{r.supplierCode}</span> },
    { key: 'name', header: 'Supplier Name', exportValue: (r) => r.name, render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'contactPerson', header: 'Contact Person', exportValue: (r) => r.contactPerson ?? '', render: (r) => r.contactPerson || '—' },
    { key: 'phone', header: 'Phone', exportValue: (r) => r.phone, render: (r) => r.phone },
    { key: 'gstin', header: 'GSTIN', exportValue: (r) => r.gstin ?? '', render: (r) => <span className="font-mono text-xs">{r.gstin || '—'}</span> },
    { key: 'isActive', header: 'Status', exportValue: (r) => (r.isActive ? 'Active' : 'Inactive'), render: (r) => <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'Active' : 'Inactive'}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suppliers"
        description="Manage elevator motor, wire rope, guide rail, and controller OEM vendors."
        actions={
          hasPermission('purchases.approve') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Supplier
            </Button>
          ) : null
        }
      />

      <DataTable
        data={suppliersQuery.data?.data ?? []}
        columns={columns}
        isLoading={suppliersQuery.isLoading}
        isError={suppliersQuery.isError}
        errorMessage={suppliersQuery.error?.message}
        onRetry={() => void suppliersQuery.refetch()}
        onRefresh={() => void suppliersQuery.refetch()}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              name: r.name,
              contactPerson: r.contactPerson ?? '',
              email: r.email ?? '',
              phone: r.phone,
              gstin: r.gstin ?? '',
              address: r.address ?? '',
              isActive: r.isActive,
            });
            setOpen(true);
          },
          canEdit: hasPermission('purchases.approve'),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('purchases.approve'),
          onDownload: (r, format) =>
            handleRecordDownload('supplier', r.id, format, `${r.supplierCode}_Supplier_Profile`),
          canDownload: hasPermission('suppliers.read') || hasPermission('purchases.read'),
        }}
        exportFilename="revotek-suppliers"
        emptyTitle="No suppliers registered"
        emptyDescription="Add OEM or spare-part suppliers before issuing purchase orders."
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
            <DialogTitle>
              {editing ? `Edit ${editing.supplierCode}` : 'Register Supplier'}
            </DialogTitle>
            <DialogDescription>Add vendor contact and GST billing details.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={form.handleSubmit((data) => createMutation.mutate(data))}>
            <TextInputField control={form.control} name="name" label="Supplier Legal Name" required />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="contactPerson" label="Contact Person" />
              <TextInputField control={form.control} name="phone" label="Phone" required />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="email" label="Email" type="email" />
              <TextInputField control={form.control} name="gstin" label="GSTIN" />
            </div>
            <TextInputField control={form.control} name="address" label="Registered Address" />
            <CheckboxField control={form.control} name="isActive" label="Active Supplier" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Saving...' : 'Save Supplier'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.supplierCode} — ${viewing.name}` : 'Supplier Details'}
        sections={
          viewing
            ? [
                {
                  title: 'Supplier Information',
                  fields: [
                    { label: 'Code', value: viewing.supplierCode },
                    { label: 'Contact Person', value: viewing.contactPerson },
                    { label: 'Phone', value: viewing.phone },
                    { label: 'Email', value: viewing.email },
                    { label: 'GSTIN', value: viewing.gstin },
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
        entityName="supplier"
        recordLabel={deleteState.target?.name}
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
