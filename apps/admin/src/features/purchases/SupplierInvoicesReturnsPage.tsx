import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createPurchaseReturnSchema,
  createSupplierInvoiceSchema,
  type CreatePurchaseReturnInput,
  type CreateSupplierInvoiceInput,
  type InventoryItemRecord,
  type PurchaseOrderItem,
  type PurchaseReturnItem,
  type SupplierInvoiceItem,
  type SupplierItem,
  type WarehouseItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { DatePickerField, SelectField, TextInputField } from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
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
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function SupplierInvoicesReturnsPage({ mode }: { mode: 'invoices' | 'returns' }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [viewingInv, setViewingInv] = React.useState<SupplierInvoiceItem | null>(null);
  const [viewingRet, setViewingRet] = React.useState<PurchaseReturnItem | null>(null);
  const handleRecordDownload = useRecordDownload();

  const invoicesQuery = useQuery({
    queryKey: ['purchases', 'invoices'],
    queryFn: () => apiGet<SupplierInvoiceItem[]>('/purchases/invoices'),
    enabled: mode === 'invoices',
  });

  const returnsQuery = useQuery({
    queryKey: ['purchases', 'returns'],
    queryFn: () => apiGet<PurchaseReturnItem[]>('/purchases/returns'),
    enabled: mode === 'returns',
  });

  const suppliersQuery = useQuery({
    queryKey: ['purchases', 'suppliers'],
    queryFn: () => apiGet<SupplierItem[]>('/purchases/suppliers'),
  });

  const ordersQuery = useQuery({
    queryKey: ['purchases', 'orders'],
    queryFn: () => apiGet<PurchaseOrderItem[]>('/purchases/orders'),
  });

  const warehousesQuery = useQuery({
    queryKey: ['inventory', 'warehouses'],
    queryFn: () => apiGet<WarehouseItem[]>('/inventory/warehouses'),
    enabled: mode === 'returns',
  });

  const itemsQuery = useQuery({
    queryKey: ['inventory', 'items'],
    queryFn: () => apiGet<InventoryItemRecord[]>('/inventory/items'),
    enabled: mode === 'returns',
  });

  const suppliers = React.useMemo(() => suppliersQuery.data?.data ?? [], [suppliersQuery.data]);
  const orders = React.useMemo(() => ordersQuery.data?.data ?? [], [ordersQuery.data]);
  const warehouses = React.useMemo(() => warehousesQuery.data?.data ?? [], [warehousesQuery.data]);
  const items = React.useMemo(() => itemsQuery.data?.data ?? [], [itemsQuery.data]);

  const today = new Date().toISOString().slice(0, 10);

  const invForm = useForm<CreateSupplierInvoiceInput>({
    resolver: zodResolver(createSupplierInvoiceSchema),
    defaultValues: {
      supplierId: '',
      purchaseOrderId: null,
      supplierBillNo: '',
      invoiceDate: today,
      dueDate: today,
      subtotalAmount: 0,
      taxAmount: 0,
      notes: '',
    },
  });

  const retForm = useForm<CreatePurchaseReturnInput>({
    resolver: zodResolver(createPurchaseReturnSchema),
    defaultValues: {
      supplierId: '',
      warehouseId: '',
      purchaseOrderId: null,
      returnDate: today,
      itemId: '',
      quantity: 1,
      unitCost: 0,
      reason: '',
    },
  });

  const createInv = useMutation({
    mutationFn: (payload: CreateSupplierInvoiceInput) => apiPost('/purchases/invoices', payload),
    onSuccess: () => {
      toast.success('Supplier invoice recorded');
      setOpen(false);
      invForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['purchases', 'invoices'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const createRet = useMutation({
    mutationFn: (payload: CreatePurchaseReturnInput) => apiPost('/purchases/returns', payload),
    onSuccess: () => {
      toast.success('Purchase return recorded and stock deducted');
      setOpen(false);
      retForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['purchases', 'returns'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Return failed', err.message),
  });

  const invColumns: DataTableColumn<SupplierInvoiceItem>[] = [
    { key: 'invoiceNumber', header: 'Voucher #', exportValue: (r) => r.invoiceNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.invoiceNumber}</span> },
    { key: 'supplierName', header: 'Supplier', exportValue: (r) => r.supplierName, render: (r) => r.supplierName },
    { key: 'supplierBillNo', header: 'Supplier Bill #', exportValue: (r) => r.supplierBillNo, render: (r) => <span className="font-mono text-xs">{r.supplierBillNo}</span> },
    { key: 'dueDate', header: 'Due Date', exportValue: (r) => r.dueDate, render: (r) => <span className="font-mono text-xs">{r.dueDate}</span> },
    { key: 'totalAmount', header: 'Total (INR)', exportValue: (r) => r.totalAmount, render: (r) => <span className="font-mono text-xs font-semibold">₹{Number(r.totalAmount).toLocaleString('en-IN')}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={r.status === 'paid' ? 'success' : 'warning'}>{r.status.replace('_', ' ').toUpperCase()}</Badge> },
  ];

  const retColumns: DataTableColumn<PurchaseReturnItem>[] = [
    { key: 'returnNumber', header: 'Return #', exportValue: (r) => r.returnNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.returnNumber}</span> },
    { key: 'supplierName', header: 'Supplier', exportValue: (r) => r.supplierName, render: (r) => r.supplierName },
    { key: 'itemName', header: 'Item', exportValue: (r) => `${r.itemSku} ${r.itemName}`, render: (r) => `${r.itemSku} — ${r.itemName}` },
    { key: 'warehouseName', header: 'Warehouse', exportValue: (r) => r.warehouseName, render: (r) => r.warehouseName },
    { key: 'quantity', header: 'Qty Returned', exportValue: (r) => r.quantity, render: (r) => <span className="font-mono text-xs">{r.quantity}</span> },
    { key: 'returnAmount', header: 'Value (INR)', exportValue: (r) => r.returnAmount, render: (r) => <span className="font-mono text-xs">₹{Number(r.returnAmount).toLocaleString('en-IN')}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'invoices' ? 'Supplier Invoices' : 'Purchase Returns'}
        description={
          mode === 'invoices'
            ? 'Record supplier tax invoices against Purchase Orders for accounts payable settlement.'
            : 'Return defective spares to suppliers and deduct warehouse stock automatically.'
        }
        actions={
          hasPermission('purchases.approve') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {mode === 'invoices' ? 'Record Supplier Invoice' : 'Record Purchase Return'}
            </Button>
          ) : null
        }
      />

      {mode === 'invoices' ? (
        <DataTable
          data={invoicesQuery.data?.data ?? []}
          columns={invColumns}
          isLoading={invoicesQuery.isLoading}
          isError={invoicesQuery.isError}
          errorMessage={invoicesQuery.error?.message}
          onRetry={() => void invoicesQuery.refetch()}
          onRefresh={() => void invoicesQuery.refetch()}
          crudActions={{
            onView: (r) => setViewingInv(r),
            onDownload: (r, format) =>
              handleRecordDownload('supplier_invoice', r.id, format, `${r.invoiceNumber}_Supplier_Invoice`),
            canDownload: hasPermission('purchases.read'),
          }}
          exportFilename="revotek-supplier-invoices"
          emptyTitle="No supplier invoices recorded"
        />
      ) : (
        <DataTable
          data={returnsQuery.data?.data ?? []}
          columns={retColumns}
          isLoading={returnsQuery.isLoading}
          isError={returnsQuery.isError}
          errorMessage={returnsQuery.error?.message}
          onRetry={() => void returnsQuery.refetch()}
          onRefresh={() => void returnsQuery.refetch()}
          crudActions={{
            onView: (r) => setViewingRet(r),
          }}
          exportFilename="revotek-purchase-returns"
          emptyTitle="No purchase returns recorded"
        />
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{mode === 'invoices' ? 'Record Supplier Invoice' : 'Record Purchase Return'}</DialogTitle>
            <DialogDescription>
              {mode === 'invoices' ? 'Log supplier billing details for accounts payable tracking.' : 'Deduct returned units from warehouse stock.'}
            </DialogDescription>
          </DialogHeader>

          {mode === 'invoices' ? (
            <form className="space-y-4" onSubmit={invForm.handleSubmit((data) => createInv.mutate(data))}>
              <SelectField
                control={invForm.control}
                name="supplierId"
                label="Supplier"
                required
                options={suppliers.map((s) => ({ value: s.id, label: `${s.supplierCode} - ${s.name}` }))}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <TextInputField control={invForm.control} name="supplierBillNo" label="Supplier Bill #" required />
                <SelectField
                  control={invForm.control}
                  name="purchaseOrderId"
                  label="Linked PO (Optional)"
                  options={orders.map((po) => ({ value: po.id, label: po.poNumber }))}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <DatePickerField control={invForm.control} name="invoiceDate" label="Invoice Date" required />
                <DatePickerField control={invForm.control} name="dueDate" label="Due Date" required />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <TextInputField control={invForm.control} name="subtotalAmount" label="Taxable Amount" type="number" required />
                <TextInputField control={invForm.control} name="taxAmount" label="GST Amount" type="number" required />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createInv.isPending}>Save Invoice</Button>
              </DialogFooter>
            </form>
          ) : (
            <form className="space-y-4" onSubmit={retForm.handleSubmit((data) => createRet.mutate(data))}>
              <SelectField
                control={retForm.control}
                name="supplierId"
                label="Supplier"
                required
                options={suppliers.map((s) => ({ value: s.id, label: `${s.supplierCode} - ${s.name}` }))}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  control={retForm.control}
                  name="warehouseId"
                  label="Warehouse"
                  required
                  options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
                />
                <SelectField
                  control={retForm.control}
                  name="itemId"
                  label="Item"
                  required
                  options={items.map((i) => ({ value: i.id, label: `${i.sku} - ${i.name}` }))}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <DatePickerField control={retForm.control} name="returnDate" label="Return Date" required />
                <TextInputField control={retForm.control} name="quantity" label="Qty" type="number" required />
                <TextInputField control={retForm.control} name="unitCost" label="Unit Cost" type="number" required />
              </div>
              <TextInputField control={retForm.control} name="reason" label="Return Reason" required />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createRet.isPending}>Submit Return</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewingInv)}
        onOpenChange={(o) => !o && setViewingInv(null)}
        title={viewingInv ? `Invoice ${viewingInv.invoiceNumber}` : 'Supplier Invoice'}
        subtitle={viewingInv?.supplierName}
        sections={
          viewingInv
            ? [
                {
                  title: 'Invoice Details',
                  fields: [
                    { label: 'Supplier Bill No', value: viewingInv.supplierBillNo },
                    { label: 'Invoice Date', value: viewingInv.invoiceDate },
                    { label: 'Due Date', value: viewingInv.dueDate },
                    { label: 'Total Amount', value: `INR ${Number(viewingInv.totalAmount).toFixed(2)}` },
                    { label: 'Paid Amount', value: `INR ${Number(viewingInv.paidAmount).toFixed(2)}` },
                    { label: 'Status', value: viewingInv.status },
                  ],
                },
              ]
            : []
        }
      />

      <RecordDetailDialog
        open={Boolean(viewingRet)}
        onOpenChange={(o) => !o && setViewingRet(null)}
        title={viewingRet ? `Return ${viewingRet.returnNumber}` : 'Purchase Return'}
        subtitle={viewingRet?.supplierName}
        sections={
          viewingRet
            ? [
                {
                  title: 'Return Details',
                  fields: [
                    { label: 'Item', value: viewingRet.itemName },
                    { label: 'Return Date', value: viewingRet.returnDate },
                    { label: 'Quantity', value: String(viewingRet.quantity) },
                    { label: 'Return Amount', value: `INR ${Number(viewingRet.returnAmount).toFixed(2)}` },
                    { label: 'Reason', value: viewingRet.reason, span: 2 },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
