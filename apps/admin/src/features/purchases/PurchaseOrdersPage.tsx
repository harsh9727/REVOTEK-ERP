import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createPurchaseOrderSchema,
  type CreatePurchaseOrderInput,
  type InventoryItemRecord,
  type PurchaseOrderItem,
  type PurchaseOrderStatus,
  type PurchaseRequestItem,
  type SupplierItem,
} from '@revotek/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useFieldArray, useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import { DatePickerField, SelectField, TextInputField } from '@/components/shared/FormFields';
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
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const PO_BADGE: Record<PurchaseOrderStatus, 'outline' | 'warning' | 'success' | 'destructive' | 'secondary'> = {
  draft: 'outline',
  pending_approval: 'warning',
  approved: 'success',
  partially_received: 'warning',
  received: 'secondary',
  cancelled: 'destructive',
};

export function PurchaseOrdersPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

  const ordersQuery = useQuery({
    queryKey: ['purchases', 'orders'],
    queryFn: () => apiGet<PurchaseOrderItem[]>('/purchases/orders'),
  });

  const suppliersQuery = useQuery({
    queryKey: ['purchases', 'suppliers'],
    queryFn: () => apiGet<SupplierItem[]>('/purchases/suppliers'),
  });

  const itemsQuery = useQuery({
    queryKey: ['inventory', 'items'],
    queryFn: () => apiGet<InventoryItemRecord[]>('/inventory/items'),
  });

  const requestsQuery = useQuery({
    queryKey: ['purchases', 'requests'],
    queryFn: () => apiGet<PurchaseRequestItem[]>('/purchases/requests'),
  });

  const suppliers = React.useMemo(
    () => (suppliersQuery.data?.data ?? []).filter((s) => s.isActive),
    [suppliersQuery.data],
  );
  const invItems = React.useMemo(() => itemsQuery.data?.data ?? [], [itemsQuery.data]);
  const approvedPrs = React.useMemo(
    () => (requestsQuery.data?.data ?? []).filter((pr) => pr.status === 'approved'),
    [requestsQuery.data],
  );

  const today = new Date().toISOString().slice(0, 10);
  const form = useForm<CreatePurchaseOrderInput>({
    resolver: zodResolver(createPurchaseOrderSchema),
    defaultValues: {
      supplierId: '',
      purchaseRequestId: null,
      orderDate: today,
      expectedDate: today,
      notes: '',
      items: [{ itemId: '', orderedQuantity: 1, unitCost: 0, taxRate: 18 }],
    },
  });

  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' });

  const createMutation = useMutation({
    mutationFn: (payload: CreatePurchaseOrderInput) => apiPost('/purchases/orders', payload),
    onSuccess: () => {
      toast.success('Purchase Order created');
      setOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiPatch(`/purchases/orders/${id}/approve`, {}),
    onSuccess: () => {
      toast.success('Purchase Order approved for receiving');
      void queryClient.invalidateQueries({ queryKey: ['purchases', 'orders'] });
    },
    onError: (err) => toast.error('Approval failed', err.message),
  });

  const columns: DataTableColumn<PurchaseOrderItem>[] = [
    { key: 'poNumber', header: 'PO #', exportValue: (r) => r.poNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.poNumber}</span> },
    { key: 'supplierName', header: 'Supplier', exportValue: (r) => r.supplierName, render: (r) => <span className="font-medium">{r.supplierName}</span> },
    { key: 'orderDate', header: 'Order Date', exportValue: (r) => r.orderDate, render: (r) => <span className="font-mono text-xs">{r.orderDate}</span> },
    { key: 'itemsCount', header: 'Lines', exportValue: (r) => r.items.length, render: (r) => `${r.items.length} item(s)` },
    { key: 'totalAmount', header: 'Total (INR)', exportValue: (r) => r.totalAmount, render: (r) => <span className="font-mono text-xs font-semibold">₹{Number(r.totalAmount).toLocaleString('en-IN')}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={PO_BADGE[r.status]}>{r.status.replace('_', ' ').toUpperCase()}</Badge> },
  ];

  const rowActions: DataTableRowAction<PurchaseOrderItem>[] = hasPermission('purchases.approve')
    ? [
        {
          label: 'Approve PO',
          disabled: (r) => r.status !== 'pending_approval' && r.status !== 'draft',
          onClick: (r) => approveMutation.mutate(r.id),
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase Orders"
        description="Issue supplier purchase orders with GST calculation and approval workflow."
        actions={
          hasPermission('purchases.approve') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Purchase Order
            </Button>
          ) : null
        }
      />

      <DataTable
        data={ordersQuery.data?.data ?? []}
        columns={columns}
        isLoading={ordersQuery.isLoading}
        isError={ordersQuery.isError}
        errorMessage={ordersQuery.error?.message}
        onRetry={() => void ordersQuery.refetch()}
        onRefresh={() => void ordersQuery.refetch()}
        exportFilename="revotek-purchase-orders"
        rowActions={rowActions}
        emptyTitle="No purchase orders yet"
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Create Purchase Order</DialogTitle>
            <DialogDescription>Select supplier and SKU line items. Totals and GST are verified server-side.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={form.handleSubmit((data) => createMutation.mutate(data))}>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="supplierId"
                label="Supplier"
                required
                options={suppliers.map((s) => ({ value: s.id, label: `${s.supplierCode} - ${s.name}` }))}
              />
              <SelectField
                control={form.control}
                name="purchaseRequestId"
                label="Linked Purchase Request (Optional)"
                options={approvedPrs.map((pr) => ({ value: pr.id, label: `${pr.requestNumber} - ${pr.notes.slice(0, 32)}` }))}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <DatePickerField control={form.control} name="orderDate" label="Order Date" required />
              <DatePickerField control={form.control} name="expectedDate" label="Expected Delivery" />
            </div>

            <div className="space-y-2 rounded-md border border-border p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Order Line Items</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => append({ itemId: '', orderedQuantity: 1, unitCost: 0, taxRate: 18 })}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Line
                </Button>
              </div>
              {fields.map((field, index) => (
                <div key={field.id} className="grid items-end gap-2 sm:grid-cols-12">
                  <div className="sm:col-span-5">
                    <SelectField
                      control={form.control}
                      name={`items.${index}.itemId`}
                      label="SKU Item"
                      required
                      options={invItems.map((i) => ({ value: i.id, label: `${i.sku} - ${i.name}` }))}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <TextInputField
                      control={form.control}
                      name={`items.${index}.orderedQuantity`}
                      label="Qty"
                      type="number"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <TextInputField
                      control={form.control}
                      name={`items.${index}.unitCost`}
                      label="Cost"
                      type="number"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <TextInputField
                      control={form.control}
                      name={`items.${index}.taxRate`}
                      label="GST %"
                      type="number"
                      required
                    />
                  </div>
                  <div className="sm:col-span-1">
                    {fields.length > 1 ? (
                      <Button type="button" size="icon" variant="ghost" onClick={() => remove(index)}>
                        <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>

            <TextInputField control={form.control} name="notes" label="Delivery Instructions" />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Issue Purchase Order</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
