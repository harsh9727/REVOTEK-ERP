import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createQuotationSchema,
  type CreateQuotationInput,
  type InventoryItemRecord,
  type PurchaseRfqRecord,
  type SupplierItem,
  type SupplierQuotationRecord,
} from '@revotek/shared';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { type Resolver, useFieldArray, useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, SelectField, TextInputField } from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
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
import { formatInr, formatStatusLabel, hasAnyPerm, statusBadgeVariant } from './purchase-helpers';

export function SupplierQuotationsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [viewing, setViewing] = React.useState<SupplierQuotationRecord | null>(null);

  const quotesQuery = useQuery({
    queryKey: ['purchases', 'quotations'],
    queryFn: () => apiGet<SupplierQuotationRecord[]>('/purchases/quotations'),
  });
  const rfqsQuery = useQuery({
    queryKey: ['purchases', 'rfqs-lookup'],
    enabled: open,
    queryFn: () => apiGet<PurchaseRfqRecord[]>('/purchases/rfqs'),
  });
  const suppliersQuery = useQuery({
    queryKey: ['purchases', 'suppliers-lookup'],
    enabled: open,
    queryFn: () => apiGet<SupplierItem[]>('/purchases/suppliers'),
  });
  const itemsQuery = useQuery({
    queryKey: ['inventory', 'items-quote'],
    enabled: open,
    queryFn: () => apiGet<InventoryItemRecord[]>('/inventory/items'),
  });

  const rfqs = React.useMemo(() => rfqsQuery.data?.data ?? [], [rfqsQuery.data]);
  const suppliers = React.useMemo(() => (suppliersQuery.data?.data ?? []).filter((s) => s.isActive), [suppliersQuery.data]);
  const itemsList = React.useMemo(() => itemsQuery.data?.data ?? [], [itemsQuery.data]);

  const today = new Date().toISOString().slice(0, 10);
  const form = useForm<CreateQuotationInput>({
    resolver: zodResolver(createQuotationSchema) as unknown as Resolver<CreateQuotationInput>,
    defaultValues: {
      rfqId: null,
      supplierId: '',
      quotationNumber: '',
      quotationDate: today,
      validUntil: '',
      shippingCharges: 0,
      additionalCharges: 0,
      deliveryDays: 7,
      warrantyTerms: '',
      paymentTerms: '30 Days Net',
      submitNow: true,
      items: [{ itemId: null, itemName: '', offeredQuantity: 1, unitPrice: 0, discountPercent: 0, taxRate: 18 }],
    },
  });

  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' });

  const createMutation = useMutation({
    mutationFn: (payload: CreateQuotationInput) => apiPost('/purchases/quotations', payload),
    onSuccess: () => {
      toast.success('Supplier quotation recorded');
      setOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const canManage = hasAnyPerm(hasPermission, ['purchases.approve', 'purchase.quotation.manage']);

  const columns: DataTableColumn<SupplierQuotationRecord>[] = [
    { key: 'quotationCode', header: 'Code', exportValue: (r) => r.quotationCode, render: (r) => <span className="font-mono text-xs font-semibold">{r.quotationCode}</span> },
    { key: 'supplierName', header: 'Supplier & Ref #', exportValue: (r) => `${r.supplierName} (${r.quotationNumber})`, render: (r) => <div><p className="font-medium">{r.supplierName}</p><p className="font-mono text-xs text-muted-foreground">Ref: {r.quotationNumber}</p></div> },
    { key: 'rfqNumber', header: 'RFQ #', exportValue: (r) => r.rfqNumber ?? 'Direct', render: (r) => <span className="font-mono text-xs">{r.rfqNumber || 'Direct'}</span> },
    { key: 'deliveryDays', header: 'Lead Time / Valid', exportValue: (r) => `${r.deliveryDays}d`, render: (r) => <span className="text-xs">{r.deliveryDays}d • Valid: {r.validUntil || '—'}</span> },
    { key: 'totalAmount', header: 'Total Quote (INR)', exportValue: (r) => r.totalAmount, render: (r) => <span className="font-mono text-xs font-semibold">{formatInr(r.totalAmount)}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => formatStatusLabel(r.status), render: (r) => <div className="flex items-center gap-1"><Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge>{r.selectionLocked && <Lock className="h-3 w-3 text-muted-foreground" />}</div> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Supplier Quotations"
        description="Record vendor bids against RFQs or direct enquiries with item pricing, GST, shipping, warranty, and selection locks."
        actions={
          canManage ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Record Quotation
            </Button>
          ) : null
        }
      />

      <DataTable
        data={quotesQuery.data?.data ?? []}
        columns={columns}
        isLoading={quotesQuery.isLoading}
        isError={quotesQuery.isError}
        errorMessage={quotesQuery.error?.message}
        onRetry={() => void quotesQuery.refetch()}
        onRefresh={() => void quotesQuery.refetch()}
        rowActions={[{ label: 'View Quoted Lines', onClick: (r) => setViewing(r) }]}
        exportFilename="revotek-supplier-quotations"
        emptyTitle="No supplier quotations yet"
        emptyDescription="Record incoming supplier quotes to unlock side-by-side comparison and selection."
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Record Supplier Quotation</DialogTitle>
            <DialogDescription>Enter commercial pricing, tax rates, shipping, and delivery lead time.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((data) =>
              createMutation.mutate({ ...data, rfqId: data.rfqId || null }),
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
                name="rfqId"
                label="RFQ Reference (Optional)"
                options={rfqs.map((r) => ({ value: r.id, label: `${r.rfqNumber} (${r.rfqDate})` }))}
              />
              <TextInputField control={form.control} name="quotationNumber" label="Supplier Quote #" required />
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              <TextInputField control={form.control} name="quotationDate" label="Quote Date" type="date" required />
              <TextInputField control={form.control} name="validUntil" label="Valid Until" type="date" />
              <TextInputField control={form.control} name="deliveryDays" label="Delivery Days" type="number" />
              <TextInputField control={form.control} name="shippingCharges" label="Freight (INR)" type="number" />
            </div>

            <div className="space-y-2 rounded-lg border p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Quoted Line Items</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    append({ itemId: null, itemName: '', offeredQuantity: 1, unitPrice: 0, discountPercent: 0, taxRate: 18 })
                  }
                >
                  <Plus className="mr-1 h-3 w-3" /> Add Item
                </Button>
              </div>
              {fields.map((f, idx) => (
                <div key={f.id} className="grid items-end gap-2 sm:grid-cols-7">
                  <div className="sm:col-span-2">
                    <SelectField
                      control={form.control}
                      name={`items.${idx}.itemId`}
                      label="Catalog SKU"
                      options={itemsList.map((i) => ({ value: i.id, label: `${i.sku} - ${i.name}` }))}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <TextInputField control={form.control} name={`items.${idx}.itemName`} label="Item Name" required />
                  </div>
                  <TextInputField control={form.control} name={`items.${idx}.offeredQuantity`} label="Qty" type="number" required />
                  <TextInputField control={form.control} name={`items.${idx}.unitPrice`} label="Unit Price" type="number" required />
                  <div>
                    <Button type="button" size="icon" variant="ghost" disabled={fields.length <= 1} onClick={() => remove(idx)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="warrantyTerms" label="Warranty Terms" />
              <TextInputField control={form.control} name="paymentTerms" label="Payment Terms" />
            </div>
            <CheckboxField control={form.control} name="submitNow" label="Submit Quotation Immediately" />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Save Quotation</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.quotationCode} — ${viewing.supplierName}` : 'Quotation'}
        sections={
          viewing
            ? [
                {
                  title: 'Quotation Summary',
                  fields: [
                    { label: 'Code', value: viewing.quotationCode },
                    { label: 'Supplier Ref', value: viewing.quotationNumber },
                    { label: 'RFQ', value: viewing.rfqNumber || 'Direct' },
                    { label: 'Shipping / Additional', value: `${formatInr(viewing.shippingCharges)} / ${formatInr(viewing.additionalCharges)}` },
                    { label: 'Total Quote', value: formatInr(viewing.totalAmount) },
                    { label: 'Payment / Warranty', value: `${viewing.paymentTerms || 'Standard'} | ${viewing.warrantyTerms || 'OEM'}` },
                  ],
                },
                {
                  title: 'Line Pricing',
                  fields: viewing.items.map((l) => ({
                    label: l.itemName,
                    value: `Qty ${l.offeredQuantity} × ${formatInr(l.unitPrice)} (Disc ${l.discountPercent}%, GST ${l.taxRate}%) = ${formatInr(l.lineTotal)}`,
                  })),
                },
              ]
            : []
        }
      />
    </div>
  );
}
