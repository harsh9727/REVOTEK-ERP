import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createPurchaseReturnSchema,
  createSupplierInvoiceSchema,
  PURCHASE_RETURN_REASONS,
  type CreatePurchaseReturnInput,
  type CreateSupplierInvoiceInput,
  type GoodsReceiptItemRecord,
  type InventoryItemRecord,
  type PurchaseOrderItem,
  type PurchaseReturnItem,
  type SupplierInvoiceItem,
  type SupplierItem,
  type WarehouseItem,
} from '@revotek/shared';
import { CheckCircle2, FileWarning, Plus } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, DatePickerField, SelectField, TextInputField } from '@/components/shared/FormFields';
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
import {
  formatInr,
  formatStatusLabel,
  hasAnyPerm,
  RETURN_REASON_LABELS,
  statusBadgeVariant,
} from './purchase-helpers';

export function SupplierInvoicesReturnsPage({ mode }: { mode: 'invoices' | 'returns' }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [viewingInv, setViewingInv] = React.useState<SupplierInvoiceItem | null>(null);
  const [viewingRet, setViewingRet] = React.useState<PurchaseReturnItem | null>(null);
  const [creditNoteInput, setCreditNoteInput] = React.useState('');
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
  const grnQuery = useQuery({
    queryKey: ['purchases', 'receipts-ref'],
    enabled: open,
    queryFn: () => apiGet<GoodsReceiptItemRecord[]>('/purchases/receipts'),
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
  const grns = React.useMemo(() => grnQuery.data?.data ?? [], [grnQuery.data]);
  const warehouses = React.useMemo(() => warehousesQuery.data?.data ?? [], [warehousesQuery.data]);
  const items = React.useMemo(() => itemsQuery.data?.data ?? [], [itemsQuery.data]);

  const today = new Date().toISOString().slice(0, 10);

  const invForm = useForm<CreateSupplierInvoiceInput>({
    resolver: zodResolver(createSupplierInvoiceSchema) as unknown as Resolver<CreateSupplierInvoiceInput>,
    defaultValues: {
      supplierId: '',
      purchaseOrderId: null,
      grnId: null,
      supplierBillNo: '',
      invoiceDate: today,
      dueDate: today,
      subtotalAmount: 0,
      discountAmount: 0,
      taxAmount: 0,
      otherCharges: 0,
      notes: '',
    },
  });

  const retForm = useForm<CreatePurchaseReturnInput>({
    resolver: zodResolver(createPurchaseReturnSchema) as unknown as Resolver<CreatePurchaseReturnInput>,
    defaultValues: {
      supplierId: '',
      warehouseId: '',
      purchaseOrderId: null,
      grnId: null,
      returnDate: today,
      itemId: '',
      quantity: 1,
      unitCost: 0,
      reasonCode: 'damaged_material',
      returnCondition: 'Damaged / Defective',
      challanNumber: '',
      reason: '',
      submitForApproval: false,
    },
  });

  const createInv = useMutation({
    mutationFn: (payload: CreateSupplierInvoiceInput) => apiPost('/purchases/invoices', payload),
    onSuccess: () => {
      toast.success('Supplier invoice recorded with 3-way match verification');
      setOpen(false);
      invForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const verifyInvMut = useMutation({
    mutationFn: ({ id, verificationStatus }: { id: string; verificationStatus: 'verified' | 'discrepancy' | 'sent_to_finance' }) =>
      apiPost(`/purchases/invoices/${id}/verify`, { verificationStatus }),
    onSuccess: () => {
      toast.success('Invoice verification status updated');
      setViewingInv(null);
      void queryClient.invalidateQueries({ queryKey: ['purchases', 'invoices'] });
    },
    onError: (err) => toast.error('Verification failed', err.message),
  });

  const createRet = useMutation({
    mutationFn: (payload: CreatePurchaseReturnInput) => apiPost('/purchases/returns', payload),
    onSuccess: () => {
      toast.success('Purchase return recorded');
      setOpen(false);
      retForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Return failed', err.message),
  });

  const transitionRetMut = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: 'approved' | 'dispatched' | 'completed' }) =>
      apiPost(`/purchases/returns/${id}/transition`, {
        nextStatus,
        creditNoteReference: creditNoteInput || undefined,
      }),
    onSuccess: () => {
      toast.success('Purchase return updated');
      setViewingRet(null);
      setCreditNoteInput('');
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Transition failed', err.message),
  });

  const invoiceColumns: DataTableColumn<SupplierInvoiceItem>[] = [
    { key: 'invoiceNumber', header: 'Invoice #', exportValue: (r) => r.invoiceNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.invoiceNumber}</span> },
    { key: 'supplierName', header: 'Supplier', exportValue: (r) => r.supplierName, render: (r) => <div><p className="font-medium">{r.supplierName}</p><p className="font-mono text-xs text-muted-foreground">Bill: {r.supplierBillNo}</p></div> },
    { key: 'poGrn', header: 'PO / GRN Ref', exportValue: (r) => r.poNumber ?? 'Direct', render: (r) => <span className="font-mono text-xs">{r.poNumber || 'Direct'}{r.grnNumber ? ` • ${r.grnNumber}` : ''}</span> },
    { key: 'dueDate', header: 'Due Date', exportValue: (r) => r.dueDate, render: (r) => <span className="font-mono text-xs">{r.dueDate}</span> },
    { key: 'totalAmount', header: 'Total / Paid', exportValue: (r) => `${r.totalAmount} / ${r.paidAmount}`, render: (r) => <div className="font-mono text-xs"><p className="font-semibold">{formatInr(r.totalAmount)}</p><p className="text-muted-foreground">Paid: {formatInr(r.paidAmount)}</p></div> },
    { key: 'verificationStatus', header: '3-Way Match', exportValue: (r) => r.verificationStatus ?? 'pending_verification', render: (r) => <Badge variant={statusBadgeVariant(r.verificationStatus ?? 'pending_verification')}>{formatStatusLabel(r.verificationStatus ?? 'pending_verification')}</Badge> },
    { key: 'status', header: 'Payment Status', exportValue: (r) => formatStatusLabel(r.status), render: (r) => <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge> },
  ];

  const returnColumns: DataTableColumn<PurchaseReturnItem>[] = [
    { key: 'returnNumber', header: 'Return #', exportValue: (r) => r.returnNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.returnNumber}</span> },
    { key: 'supplierName', header: 'Supplier & PO', exportValue: (r) => r.supplierName, render: (r) => <div><p className="font-medium">{r.supplierName}</p>{r.poNumber && <p className="font-mono text-xs text-muted-foreground">PO: {r.poNumber}</p>}</div> },
    { key: 'itemName', header: 'Returned Item', exportValue: (r) => r.itemName, render: (r) => `${r.itemSku} — ${r.itemName}` },
    { key: 'quantity', header: 'Qty / Value', exportValue: (r) => `${r.quantity}`, render: (r) => <span className="font-mono text-xs">{r.quantity} ({formatInr(r.returnAmount)})</span> },
    { key: 'creditNoteReference', header: 'Credit Note #', exportValue: (r) => r.creditNoteReference ?? 'Pending', render: (r) => <span className="font-mono text-xs">{r.creditNoteReference || 'Pending'}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => formatStatusLabel(r.status), render: (r) => <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge> },
  ];

  const canWrite = hasAnyPerm(hasPermission, ['purchases.approve', 'expenses.approve', 'purchase.return.manage']);

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'invoices' ? 'Supplier Invoices & 3-Way Match' : 'Purchase Returns'}
        description={
          mode === 'invoices'
            ? 'Record supplier bills with automated PO–GRN–Invoice 3-way matching and Finance AP payment tracking.'
            : 'Return damaged or non-conforming supplier goods with approval gating, Inventory stock deduction, and Finance Credit Note reference.'
        }
        actions={
          canWrite ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {mode === 'invoices' ? 'Add Supplier Bill' : 'Record Purchase Return'}
            </Button>
          ) : null
        }
      />

      {mode === 'invoices' ? (
        <DataTable
          data={invoicesQuery.data?.data ?? []}
          columns={invoiceColumns}
          isLoading={invoicesQuery.isLoading}
          isError={invoicesQuery.isError}
          errorMessage={invoicesQuery.error?.message}
          onRetry={() => void invoicesQuery.refetch()}
          onRefresh={() => void invoicesQuery.refetch()}
          crudActions={{
            onView: (r) => setViewingInv(r),
            onDownload: (r, format) =>
              handleRecordDownload('supplier_invoice', r.id, format, `${r.invoiceNumber}_Supplier_Bill`),
            canDownload: hasPermission('purchases.read'),
          }}
          exportFilename="revotek-supplier-invoices"
          emptyTitle="No supplier invoices recorded"
        />
      ) : (
        <DataTable
          data={returnsQuery.data?.data ?? []}
          columns={returnColumns}
          isLoading={returnsQuery.isLoading}
          isError={returnsQuery.isError}
          errorMessage={returnsQuery.error?.message}
          onRetry={() => void returnsQuery.refetch()}
          onRefresh={() => void returnsQuery.refetch()}
          crudActions={{
            onView: (r) => {
              setViewingRet(r);
              setCreditNoteInput(r.creditNoteReference ?? '');
            },
            onDownload: (r, format) =>
              handleRecordDownload('purchase_return', r.id, format, `${r.returnNumber}_Purchase_Return`),
            canDownload: hasPermission('purchases.read'),
          }}
          exportFilename="revotek-purchase-returns"
          emptyTitle="No purchase returns recorded"
        />
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{mode === 'invoices' ? 'Record Supplier Bill' : 'Record Purchase Return'}</DialogTitle>
            <DialogDescription>
              {mode === 'invoices'
                ? 'Automatically validates bill subtotal & tax against linked PO and verified GRN.'
                : 'Posts outward inventory movement via Store Inventory and tracks supplier credit note settlement.'}
            </DialogDescription>
          </DialogHeader>

          {mode === 'invoices' ? (
            <form
              className="space-y-4"
              onSubmit={invForm.handleSubmit((data) =>
                createInv.mutate({
                  ...data,
                  purchaseOrderId: data.purchaseOrderId || null,
                  grnId: data.grnId || null,
                }),
              )}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  control={invForm.control}
                  name="supplierId"
                  label="Supplier"
                  required
                  options={suppliers.map((s) => ({ value: s.id, label: `${s.supplierCode} - ${s.name}` }))}
                />
                <TextInputField control={invForm.control} name="supplierBillNo" label="Supplier Bill No" required />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  control={invForm.control}
                  name="purchaseOrderId"
                  label="Purchase Order (For 3-Way Match)"
                  options={orders.map((o) => ({ value: o.id, label: `${o.poNumber} - ₹${o.totalAmount}` }))}
                />
                <SelectField
                  control={invForm.control}
                  name="grnId"
                  label="Verified GRN Reference"
                  options={grns.map((g) => ({ value: g.id, label: `${g.grnNumber} (${g.poNumber})` }))}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <DatePickerField control={invForm.control} name="invoiceDate" label="Invoice Date" required />
                <DatePickerField control={invForm.control} name="dueDate" label="Due Date" required />
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <TextInputField control={invForm.control} name="subtotalAmount" label="Subtotal (INR)" type="number" required />
                <TextInputField control={invForm.control} name="taxAmount" label="GST / Tax (INR)" type="number" required />
                <TextInputField control={invForm.control} name="otherCharges" label="Other Charges" type="number" />
              </div>
              <TextInputField control={invForm.control} name="notes" label="Notes" />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createInv.isPending}>Save Supplier Bill</Button>
              </DialogFooter>
            </form>
          ) : (
            <form
              className="space-y-4"
              onSubmit={retForm.handleSubmit((data) =>
                createRet.mutate({ ...data, purchaseOrderId: data.purchaseOrderId || null, grnId: data.grnId || null }),
              )}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  control={retForm.control}
                  name="supplierId"
                  label="Supplier"
                  required
                  options={suppliers.map((s) => ({ value: s.id, label: `${s.supplierCode} - ${s.name}` }))}
                />
                <SelectField
                  control={retForm.control}
                  name="warehouseId"
                  label="Warehouse"
                  required
                  options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  control={retForm.control}
                  name="itemId"
                  label="Item SKU"
                  required
                  options={items.map((i) => ({ value: i.id, label: `${i.sku} - ${i.name}` }))}
                />
                <SelectField
                  control={retForm.control}
                  name="reasonCode"
                  label="Return Category"
                  options={PURCHASE_RETURN_REASONS.map((rc) => ({ value: rc, label: RETURN_REASON_LABELS[rc] }))}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <DatePickerField control={retForm.control} name="returnDate" label="Return Date" required />
                <TextInputField control={retForm.control} name="quantity" label="Return Qty" type="number" required />
                <TextInputField control={retForm.control} name="unitCost" label="Unit Cost (INR)" type="number" required />
              </div>
              <TextInputField control={retForm.control} name="reason" label="Detailed Return Reason" required />
              <CheckboxField control={retForm.control} name="submitForApproval" label="Submit for Manager Approval Before Stock Deduction" />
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
        title={viewingInv ? `${viewingInv.invoiceNumber} — 3-Way Match & Bill` : 'Supplier Invoice'}
        sections={
          viewingInv
            ? [
                {
                  title: 'Invoice & Matching Status',
                  fields: [
                    { label: 'Internal Invoice #', value: viewingInv.invoiceNumber },
                    { label: 'Vendor Bill #', value: viewingInv.supplierBillNo },
                    { label: 'Supplier', value: viewingInv.supplierName },
                    { label: 'Linked PO / GRN', value: `${viewingInv.poNumber || 'Direct'} / ${viewingInv.grnNumber || '—'}` },
                    { label: 'Total / Paid', value: `${formatInr(viewingInv.totalAmount)} / ${formatInr(viewingInv.paidAmount)}` },
                    { label: '3-Way Match Status', value: formatStatusLabel(viewingInv.verificationStatus ?? 'pending_verification') },
                    { label: 'Discrepancy Notes', value: viewingInv.discrepancyNotes || 'No variances detected' },
                  ],
                },
              ]
            : []
        }
      >
        {viewingInv && canWrite && (
          <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
            <Button type="button" size="sm" onClick={() => verifyInvMut.mutate({ id: viewingInv.id, verificationStatus: 'verified' })}>
              <CheckCircle2 className="mr-1.5 h-4 w-4" /> Mark Verified
            </Button>
            <Button type="button" size="sm" variant="destructive" onClick={() => verifyInvMut.mutate({ id: viewingInv.id, verificationStatus: 'discrepancy' })}>
              <FileWarning className="mr-1.5 h-4 w-4" /> Flag Discrepancy
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => verifyInvMut.mutate({ id: viewingInv.id, verificationStatus: 'sent_to_finance' })}>
              Send to Finance AP
            </Button>
          </div>
        )}
      </RecordDetailDialog>

      <RecordDetailDialog
        open={Boolean(viewingRet)}
        onOpenChange={(o) => !o && setViewingRet(null)}
        title={viewingRet ? `${viewingRet.returnNumber} — Purchase Return` : 'Purchase Return'}
        sections={
          viewingRet
            ? [
                {
                  title: 'Return & Credit Note Summary',
                  fields: [
                    { label: 'Return #', value: viewingRet.returnNumber },
                    { label: 'Supplier', value: viewingRet.supplierName },
                    { label: 'Item', value: `${viewingRet.itemSku} — ${viewingRet.itemName}` },
                    { label: 'Qty / Return Amount', value: `${viewingRet.quantity} (${formatInr(viewingRet.returnAmount)})` },
                    { label: 'Status', value: formatStatusLabel(viewingRet.status) },
                    { label: 'Credit Note Ref', value: viewingRet.creditNoteReference || 'Pending' },
                    { label: 'Reason', value: viewingRet.reason },
                  ],
                },
              ]
            : []
        }
      >
        {viewingRet && canWrite && (
          <div className="mt-4 space-y-3 border-t pt-4">
            <input
              type="text"
              className="w-full rounded-md border px-3 py-1.5 text-sm"
              placeholder="Credit Note Reference # (optional)..."
              value={creditNoteInput}
              onChange={(e) => setCreditNoteInput(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              {viewingRet.status === 'pending_approval' && (
                <Button type="button" size="sm" onClick={() => transitionRetMut.mutate({ id: viewingRet.id, nextStatus: 'approved' })}>
                  Approve & Deduct Stock
                </Button>
              )}
              <Button type="button" size="sm" variant="outline" onClick={() => transitionRetMut.mutate({ id: viewingRet.id, nextStatus: 'completed' })}>
                Mark Credit Note Settled
              </Button>
            </div>
          </div>
        )}
      </RecordDetailDialog>
    </div>
  );
}
