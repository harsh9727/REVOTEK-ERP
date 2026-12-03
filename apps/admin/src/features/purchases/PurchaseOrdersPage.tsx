import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createPurchaseOrderSchema,
  PO_STATUSES,
  type CreatePurchaseOrderInput,
  type DepartmentItem,
  type InventoryItemRecord,
  type PurchaseBudgetRecord,
  type PurchaseOrderItem,
  type PurchaseRequestItem,
  type SupplierItem,
  type WarehouseItem,
} from '@revotek/shared';
import { Plus, Trash2 } from 'lucide-react';
import { type Resolver, useFieldArray, useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import {
  DataTable,
  type DataTableColumn,
  type DataTableRowAction,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { isDateRangeValue } from '@/components/shared/filter-types';
import {
  CheckboxField,
  DatePickerField,
  SelectField,
  TextInputField,
} from '@/components/shared/FormFields';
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
import { formatInr, formatStatusLabel, hasAnyPerm, statusBadgeVariant } from './purchase-helpers';
import { PurchaseOrderDetailDialog } from './PurchaseOrderDetailDialog';

export function PurchaseOrdersPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [detailPoId, setDetailPoId] = React.useState<string | null>(null);
  const [editingOrder, setEditingOrder] = React.useState<PurchaseOrderItem | null>(null);
  const [editNotes, setEditNotes] = React.useState('');
  const [editExpectedDate, setEditExpectedDate] = React.useState('');
  const handleRecordDownload = useRecordDownload();
  const deleteState = useConfirmDeleteState<PurchaseOrderItem>({
    buildUrl: (r) => `/purchases/orders/${r.id}`,
    invalidateKeys: [['purchases', 'orders']],
    successTitle: 'Purchase order deleted',
  });

  const updatePoMutation = useMutation({
    mutationFn: ({ id, expectedDate, notes }: { id: string; expectedDate: string; notes: string }) =>
      apiPatch(`/purchases/orders/${id}`, { expectedDate: expectedDate || null, notes }),
    onSuccess: () => {
      toast.success('Purchase Order updated');
      setEditingOrder(null);
      void queryClient.invalidateQueries({ queryKey: ['purchases', 'orders'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    status: 'all',
    supplierId: 'all',
    orderDate: { from: '', to: '' },
  });

  const ordersQuery = useQuery({
    queryKey: ['purchases', 'orders', filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => {
      const range = isDateRangeValue(filterValues.orderDate)
        ? filterValues.orderDate
        : { from: '', to: '' };
      return apiGet<PurchaseOrderItem[]>(
        '/purchases/orders',
        {
          status:
            typeof filterValues.status === 'string' && filterValues.status !== 'all'
              ? filterValues.status
              : undefined,
          supplierId:
            typeof filterValues.supplierId === 'string' && filterValues.supplierId !== 'all'
              ? filterValues.supplierId
              : undefined,
          orderFrom: range.from || undefined,
          orderTo: range.to || undefined,
        },
        { signal },
      );
    },
  });

  const suppliersQuery = useQuery({
    queryKey: ['purchases', 'suppliers'],
    queryFn: () => apiGet<SupplierItem[]>('/purchases/suppliers'),
  });
  const itemsQuery = useQuery({
    queryKey: ['inventory', 'items-po'],
    enabled: open,
    queryFn: () => apiGet<InventoryItemRecord[]>('/inventory/items'),
  });
  const requestsQuery = useQuery({
    queryKey: ['purchases', 'requests-po'],
    enabled: open,
    queryFn: () => apiGet<PurchaseRequestItem[]>('/purchases/requests'),
  });
  const warehousesQuery = useQuery({
    queryKey: ['inventory', 'warehouses-po'],
    enabled: open,
    queryFn: () => apiGet<WarehouseItem[]>('/inventory/warehouses'),
  });
  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments-po'],
    enabled: open,
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });
  const budgetsQuery = useQuery({
    queryKey: ['purchases', 'budgets-po'],
    enabled: open,
    queryFn: () => apiGet<PurchaseBudgetRecord[]>('/purchases/budgets'),
  });

  const suppliers = React.useMemo(
    () => (suppliersQuery.data?.data ?? []).filter((s) => s.isActive),
    [suppliersQuery.data],
  );
  const inventoryItems = React.useMemo(
    () => (itemsQuery.data?.data ?? []).filter((i) => i.isActive),
    [itemsQuery.data],
  );
  const approvedRequests = React.useMemo(
    () =>
      (requestsQuery.data?.data ?? []).filter(
        (r) => r.status === 'approved' || r.status === 'partially_converted',
      ),
    [requestsQuery.data],
  );
  const warehouses = (warehousesQuery.data?.data ?? []).filter((w) => w.isActive);
  const departments = departmentsQuery.data?.data ?? [];
  const budgets = (budgetsQuery.data?.data ?? []).filter(
    (b) => b.status === 'approved' || b.status === 'revised',
  );

  const today = new Date().toISOString().slice(0, 10);
  const form = useForm<CreatePurchaseOrderInput>({
    resolver: zodResolver(createPurchaseOrderSchema) as unknown as Resolver<CreatePurchaseOrderInput>,
    defaultValues: {
      supplierId: '',
      purchaseRequestId: null,
      warehouseId: null,
      departmentId: null,
      budgetId: null,
      projectCode: '',
      projectName: '',
      orderDate: today,
      expectedDate: today,
      deliveryAddress: '',
      shippingCharges: 0,
      otherCharges: 0,
      isInterstateTax: false,
      paymentTerms: '30 Days Net',
      deliveryTerms: 'Door Delivery',
      notes: '',
      saveAsDraft: false,
      items: [
        {
          itemId: '',
          orderedQuantity: 1,
          unitCost: 0,
          discountPercent: 0,
          taxRate: 18,
          additionalCharges: 0,
        },
      ],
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
      toast.success('Purchase Order approved for GRN receiving');
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Approval failed', err.message),
  });

  const canCreate = hasAnyPerm(hasPermission, ['purchases.approve', 'purchase.order.create']);
  const canApprove = hasAnyPerm(hasPermission, ['purchases.approve', 'purchase.order.approve']);

  const columns: DataTableColumn<PurchaseOrderItem>[] = [
    {
      key: 'poNumber',
      header: 'PO #',
      exportValue: (r) => r.poNumber,
      render: (r) => (
        <button
          type="button"
          className="font-mono text-xs font-semibold text-primary hover:underline"
          onClick={() => setDetailPoId(r.id)}
        >
          {r.poNumber}
        </button>
      ),
    },
    {
      key: 'supplierName',
      header: 'Supplier',
      exportValue: (r) => r.supplierName,
      render: (r) => <span className="font-medium">{r.supplierName}</span>,
    },
    {
      key: 'orderDate',
      header: 'Order Date',
      exportValue: (r) => r.orderDate,
      render: (r) => <span className="font-mono text-xs">{r.orderDate}</span>,
    },
    {
      key: 'items',
      header: 'Line Items',
      exportValue: (r) => `${r.items.length} item(s)`,
      render: (r) => <Badge variant="outline">{r.items.length} item(s)</Badge>,
    },
    {
      key: 'totalAmount',
      header: 'Total Amount (INR)',
      exportValue: (r) => r.totalAmount,
      render: (r) => <span className="font-mono text-xs font-semibold">{formatInr(r.totalAmount)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => formatStatusLabel(r.status),
      render: (r) => <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge>,
    },
  ];

  const rowActions: DataTableRowAction<PurchaseOrderItem>[] = canApprove
    ? [
        {
          label: 'Approve PO',
          onClick: (r) => approveMutation.mutate(r.id),
          disabled: (r) => r.status !== 'pending_approval' && r.status !== 'draft',
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase Orders"
        description="Issue supplier purchase orders with GST breakup, budget checks, amendments, supplier dispatch, and GRN tracking."
        actions={
          canCreate ? (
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
        isFetching={ordersQuery.isFetching}
        isError={ordersQuery.isError}
        errorMessage={ordersQuery.error?.message}
        onRetry={() => void ordersQuery.refetch()}
        onRefresh={() => void ordersQuery.refetch()}
        searchPlaceholder="Search PO #, supplier, project..."
        filterConfig={
          [
            {
              key: 'status',
              label: 'Status',
              type: 'select',
              allLabel: 'All Statuses',
              options: PO_STATUSES.map((s) => ({ value: s, label: formatStatusLabel(s) })),
            },
            {
              key: 'supplierId',
              label: 'Supplier',
              type: 'select',
              allLabel: 'All Suppliers',
              options: suppliers.map((s) => ({ value: s.id, label: s.name })),
            },
            {
              key: 'orderDate',
              label: 'Order Date Range',
              type: 'date_range',
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        rowActions={rowActions}
        crudActions={{
          onView: (r) => setDetailPoId(r.id),
          onEdit: (r) => {
            setEditingOrder(r);
            setEditExpectedDate(r.expectedDate ?? '');
            setEditNotes(r.notes ?? '');
          },
          canEdit: (r) => canCreate && (r.status === 'draft' || r.status === 'pending_approval'),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: (r) => canCreate && (r.status === 'draft' || r.status === 'pending_approval'),
          onDownload: (r, format) =>
            handleRecordDownload('purchase_order', r.id, format, `${r.poNumber}_Purchase_Order`),
          canDownload: hasPermission('purchases.read'),
        }}
        exportFilename="revotek-purchase-orders"
        emptyTitle="No purchase orders yet"
        emptyDescription="Create a Purchase Order once a vendor quotation or Purchase Request is approved."
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Purchase Order</DialogTitle>
            <DialogDescription>Configure vendor, warehouse delivery, tax split, budget link, and item pricing.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((data) =>
              createMutation.mutate({
                ...data,
                purchaseRequestId: data.purchaseRequestId || null,
                warehouseId: data.warehouseId || null,
                departmentId: data.departmentId || null,
                budgetId: data.budgetId || null,
              }),
            )}
          >
            <div className="grid gap-4 sm:grid-cols-3">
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
                label="Purchase Request (Optional)"
                options={approvedRequests.map((r) => ({ value: r.id, label: `${r.requestNumber} - ${r.notes.slice(0, 25)}` }))}
              />
              <SelectField
                control={form.control}
                name="warehouseId"
                label="Delivery Warehouse"
                options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              <DatePickerField control={form.control} name="orderDate" label="Order Date" required />
              <DatePickerField control={form.control} name="expectedDate" label="Expected Delivery" />
              <SelectField
                control={form.control}
                name="departmentId"
                label="Department"
                options={departments.map((d) => ({ value: d.id, label: d.name }))}
              />
              <SelectField
                control={form.control}
                name="budgetId"
                label="Purchase Budget"
                options={budgets.map((b) => ({
                  value: b.id,
                  label: `${b.budgetNumber} (${formatInr(b.remainingAmount)} left)`,
                }))}
              />
            </div>

            <div className="space-y-3 rounded-lg border p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Order Line Items</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    append({
                      itemId: '',
                      orderedQuantity: 1,
                      unitCost: 0,
                      discountPercent: 0,
                      taxRate: 18,
                      additionalCharges: 0,
                    })
                  }
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add Item
                </Button>
              </div>
              {fields.map((field, idx) => (
                <div key={field.id} className="grid items-end gap-2 sm:grid-cols-7">
                  <div className="sm:col-span-2">
                    <SelectField
                      control={form.control}
                      name={`items.${idx}.itemId`}
                      label="Item"
                      required
                      options={inventoryItems.map((i) => ({ value: i.id, label: `${i.sku} - ${i.name}` }))}
                    />
                  </div>
                  <TextInputField control={form.control} name={`items.${idx}.orderedQuantity`} label="Qty" type="number" required />
                  <TextInputField control={form.control} name={`items.${idx}.unitCost`} label="Rate (INR)" type="number" required />
                  <TextInputField control={form.control} name={`items.${idx}.discountPercent`} label="Disc %" type="number" />
                  <TextInputField control={form.control} name={`items.${idx}.taxRate`} label="GST (%)" type="number" required />
                  <div className="pb-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={fields.length <= 1}
                      onClick={() => remove(idx)}
                      aria-label="Remove PO line item"
                    >
                      <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="shippingCharges" label="Freight / Shipping (INR)" type="number" />
              <TextInputField control={form.control} name="paymentTerms" label="Payment Terms" />
              <TextInputField control={form.control} name="budgetOverrideReason" label="Budget Override Justification (If Exceeded)" />
            </div>

            <TextInputField control={form.control} name="notes" label="Notes & Terms" />
            <div className="flex flex-wrap gap-6">
              <CheckboxField control={form.control} name="isInterstateTax" label="Interstate Supply (IGST)" />
              <CheckboxField control={form.control} name="saveAsDraft" label="Save Draft Only" />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Submitting...' : 'Submit PO'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <PurchaseOrderDetailDialog
        poId={detailPoId}
        open={Boolean(detailPoId)}
        onOpenChange={(o) => !o && setDetailPoId(null)}
      />

      <Dialog open={Boolean(editingOrder)} onOpenChange={(o) => !o && setEditingOrder(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit {editingOrder?.poNumber}</DialogTitle>
            <DialogDescription>Update expected delivery date or order notes before approval.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!editingOrder) return;
              updatePoMutation.mutate({
                id: editingOrder.id,
                expectedDate: editExpectedDate,
                notes: editNotes,
              });
            }}
          >
            <div>
              <label className="text-xs font-medium text-muted-foreground">Expected Delivery Date</label>
              <input
                type="date"
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={editExpectedDate}
                onChange={(e) => setEditExpectedDate(e.target.value)}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Notes</label>
              <input
                type="text"
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingOrder(null)}>Cancel</Button>
              <Button type="submit" disabled={updatePoMutation.isPending}>
                {updatePoMutation.isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(o) => !o && deleteState.setTarget(null)}
        entityName="purchase order"
        recordLabel={deleteState.target?.poNumber}
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
