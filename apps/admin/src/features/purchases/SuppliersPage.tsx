import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createSupplierSchema,
  type CreateSupplierInput,
  type SupplierItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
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
    resolver: zodResolver(createSupplierSchema) as unknown as Resolver<CreateSupplierInput>,
    defaultValues: {
      name: '',
      companyName: '',
      contactPerson: '',
      email: '',
      phone: '',
      alternatePhone: '',
      gstin: '',
      panNumber: '',
      address: '',
      city: '',
      state: '',
      pinCode: '',
      paymentTerms: '30 Days Net',
      creditPeriodDays: 30,
      supplierCategory: '',
      bankName: '',
      bankAccountNumber: '',
      bankIfscCode: '',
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
    { key: 'name', header: 'Supplier Name', exportValue: (r) => r.name, render: (r) => <div><p className="font-medium">{r.name}</p>{r.supplierCategory && <p className="text-xs text-muted-foreground">{r.supplierCategory}</p>}</div> },
    { key: 'contactPerson', header: 'Contact & Phone', exportValue: (r) => `${r.contactPerson ?? ''} ${r.phone}`, render: (r) => <div className="text-xs"><p>{r.contactPerson || '—'}</p><p className="font-mono text-muted-foreground">{r.phone}</p></div> },
    { key: 'gstin', header: 'GSTIN / City', exportValue: (r) => r.gstin ?? '', render: (r) => <div className="text-xs"><p className="font-mono">{r.gstin || '—'}</p><p className="text-muted-foreground">{[r.city, r.state].filter(Boolean).join(', ') || '—'}</p></div> },
    { key: 'creditPeriodDays', header: 'Credit Terms', exportValue: (r) => r.paymentTerms ?? `${r.creditPeriodDays ?? 30}d`, render: (r) => <span className="text-xs">{r.paymentTerms || `${r.creditPeriodDays ?? 30} days`}</span> },
    { key: 'isActive', header: 'Status', exportValue: (r) => (r.isActive ? 'Active' : 'Inactive'), render: (r) => <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'Active' : 'Inactive'}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suppliers"
        description="Central vendor master for elevator traction motors, ropes, doors, controllers, GST/PAN, and payment terms."
        actions={
          hasPermission('purchases.approve') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Add Supplier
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
              companyName: r.companyName ?? r.name,
              contactPerson: r.contactPerson ?? '',
              email: r.email ?? '',
              phone: r.phone,
              alternatePhone: r.alternatePhone ?? '',
              gstin: r.gstin ?? '',
              panNumber: r.panNumber ?? '',
              address: r.address ?? '',
              city: r.city ?? '',
              state: r.state ?? '',
              pinCode: r.pinCode ?? '',
              paymentTerms: r.paymentTerms ?? '30 Days Net',
              creditPeriodDays: r.creditPeriodDays ?? 30,
              supplierCategory: r.supplierCategory ?? '',
              bankName: r.bankName ?? '',
              bankAccountNumber: r.bankAccountNumber ?? '',
              bankIfscCode: r.bankIfscCode ?? '',
              isActive: r.isActive,
            });
            setOpen(true);
          },
          canEdit: hasPermission('purchases.approve'),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('purchases.approve'),
          onDownload: (r, format) =>
            handleRecordDownload('supplier', r.id, format, `${r.supplierCode}_Supplier`),
          canDownload: hasPermission('suppliers.read') || hasPermission('purchases.read'),
        }}
        exportFilename="revotek-suppliers"
        emptyTitle="No suppliers registered"
        emptyDescription="Add OEM parts suppliers before creating Purchase Orders."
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
            <DialogTitle>{editing ? `Edit ${editing.supplierCode}` : 'Add Supplier'}</DialogTitle>
            <DialogDescription>Register supplier contact, statutory GST/PAN, credit period, and authorized bank details.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={form.handleSubmit((data) => createMutation.mutate(data))}>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="name" label="Supplier Name" required />
              <TextInputField control={form.control} name="supplierCategory" label="Category (Motors / Doors / Cables)" />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="contactPerson" label="Contact Person" />
              <TextInputField control={form.control} name="phone" label="Phone" required />
              <TextInputField control={form.control} name="email" label="Email" type="email" />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="gstin" label="GSTIN" />
              <TextInputField control={form.control} name="panNumber" label="PAN Number" />
              <TextInputField control={form.control} name="creditPeriodDays" label="Credit Days" type="number" />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="city" label="City" />
              <TextInputField control={form.control} name="state" label="State" />
              <TextInputField control={form.control} name="paymentTerms" label="Payment Terms" />
            </div>
            <TextInputField control={form.control} name="address" label="Address" />
            <div className="grid gap-4 rounded-lg border bg-muted/30 p-3 sm:grid-cols-3">
              <TextInputField control={form.control} name="bankName" label="Bank Name" />
              <TextInputField control={form.control} name="bankAccountNumber" label="Account #" />
              <TextInputField control={form.control} name="bankIfscCode" label="IFSC Code" />
            </div>
            <CheckboxField control={form.control} name="isActive" label="Active Supplier" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Save Supplier'}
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
                  title: 'Supplier Profile & Terms',
                  fields: [
                    { label: 'Code', value: viewing.supplierCode },
                    { label: 'Category', value: viewing.supplierCategory || '—' },
                    { label: 'Contact', value: `${viewing.contactPerson || '—'} (${viewing.phone})` },
                    { label: 'Email', value: viewing.email || '—' },
                    { label: 'GSTIN / PAN', value: `${viewing.gstin || '—'} / ${viewing.panNumber || '—'}` },
                    { label: 'Credit Period', value: `${viewing.paymentTerms || 'Std'} (${viewing.creditPeriodDays ?? 30} days)` },
                    { label: 'Bank Account', value: viewing.bankAccountNumber ? `${viewing.bankName} — ${viewing.bankAccountNumber} (${viewing.bankIfscCode})` : 'Restricted / Not Provided' },
                    { label: 'Address', value: viewing.address || '—' },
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
