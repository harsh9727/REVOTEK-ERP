import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createGoodsReceiptSchema,
  type CreateGoodsReceiptInput,
  type GoodsReceiptItemRecord,
  type PurchaseOrderItem,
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

export function GoodsReceiptsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [viewing, setViewing] = React.useState<GoodsReceiptItemRecord | null>(null);
  const handleRecordDownload = useRecordDownload();

  const receiptsQuery = useQuery({
    queryKey: ['purchases', 'receipts'],
    queryFn: () => apiGet<GoodsReceiptItemRecord[]>('/purchases/receipts'),
  });

  const ordersQuery = useQuery({
    queryKey: ['purchases', 'orders'],
    queryFn: () => apiGet<PurchaseOrderItem[]>('/purchases/orders'),
  });

  const warehousesQuery = useQuery({
    queryKey: ['inventory', 'warehouses'],
    queryFn: () => apiGet<WarehouseItem[]>('/inventory/warehouses'),
  });

  const receivableOrders = React.useMemo(
    () =>
      (ordersQuery.data?.data ?? []).filter(
        (po) => po.status === 'approved' || po.status === 'partially_received',
      ),
    [ordersQuery.data],
  );
  const warehouses = React.useMemo(
    () => (warehousesQuery.data?.data ?? []).filter((w) => w.isActive),
    [warehousesQuery.data],
  );

  const today = new Date().toISOString().slice(0, 10);
  const form = useForm<CreateGoodsReceiptInput>({
    resolver: zodResolver(createGoodsReceiptSchema),
    defaultValues: {
      purchaseOrderId: '',
      warehouseId: '',
      receivedDate: today,
      challanNumber: '',
      notes: '',
      items: [],
    },
  });

  const selectedPoId = form.watch('purchaseOrderId');
  const selectedPo = React.useMemo(
    () => receivableOrders.find((p) => p.id === selectedPoId) ?? null,
    [receivableOrders, selectedPoId],
  );

  React.useEffect(() => {
    if (!selectedPo) {
      form.setValue('items', []);
      return;
    }
    const pendingLines = selectedPo.items
      .map((l) => ({
        purchaseOrderItemId: l.id,
        receivedQuantity: Math.max(0, Number(l.orderedQuantity) - Number(l.receivedQuantity)),
      }))
      .filter((l) => l.receivedQuantity > 0);
    form.setValue('items', pendingLines);
  }, [selectedPo, form]);

  const createMutation = useMutation({
    mutationFn: (payload: CreateGoodsReceiptInput) => apiPost('/purchases/receipts', payload),
    onSuccess: () => {
      toast.success('Goods receipt posted and warehouse stock updated');
      setOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('GRN failed', err.message),
  });

  const columns: DataTableColumn<GoodsReceiptItemRecord>[] = [
    { key: 'grnNumber', header: 'GRN #', exportValue: (r) => r.grnNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.grnNumber}</span> },
    { key: 'poNumber', header: 'PO #', exportValue: (r) => r.poNumber, render: (r) => <span className="font-mono text-xs">{r.poNumber}</span> },
    { key: 'supplierName', header: 'Supplier', exportValue: (r) => r.supplierName, render: (r) => r.supplierName },
    { key: 'warehouseName', header: 'Warehouse', exportValue: (r) => r.warehouseName, render: (r) => r.warehouseName },
    { key: 'receivedDate', header: 'Received Date', exportValue: (r) => r.receivedDate, render: (r) => <span className="font-mono text-xs">{r.receivedDate}</span> },
    { key: 'totalQuantity', header: 'Qty Received', exportValue: (r) => r.totalQuantity, render: (r) => <Badge variant="success">+{r.totalQuantity}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Goods Receipt (GRN)"
        description="Receive goods against approved Purchase Orders and automatically credit warehouse stock balances."
        actions={
          hasPermission('purchases.approve') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Record Goods Receipt
            </Button>
          ) : null
        }
      />

      <DataTable
        data={receiptsQuery.data?.data ?? []}
        columns={columns}
        isLoading={receiptsQuery.isLoading}
        isError={receiptsQuery.isError}
        errorMessage={receiptsQuery.error?.message}
        onRetry={() => void receiptsQuery.refetch()}
        onRefresh={() => void receiptsQuery.refetch()}
        crudActions={{
          onView: (r) => setViewing(r),
          onDownload: (r, format) =>
            handleRecordDownload('goods_receipt', r.id, format, `${r.grnNumber}_Goods_Receipt`),
          canDownload: hasPermission('purchases.read'),
        }}
        exportFilename="revotek-goods-receipts"
        emptyTitle="No goods receipts yet"
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Record Goods Receipt (GRN)</DialogTitle>
            <DialogDescription>Posting a GRN updates PO fulfillment status and adds stock into Inventory automatically.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={form.handleSubmit((data) => createMutation.mutate(data))}>
            <SelectField
              control={form.control}
              name="purchaseOrderId"
              label="Approved Purchase Order"
              required
              options={receivableOrders.map((po) => ({ value: po.id, label: `${po.poNumber} - ${po.supplierName}` }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="warehouseId"
                label="Receiving Warehouse"
                required
                options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
              />
              <DatePickerField control={form.control} name="receivedDate" label="Received Date" required />
            </div>
            <TextInputField control={form.control} name="challanNumber" label="Supplier Challan / LR #" />
            {selectedPo ? (
              <div className="space-y-2 rounded-md border border-border p-3 text-xs">
                <p className="font-semibold text-foreground">Receiving Line Quantities</p>
                {selectedPo.items.map((line, idx) => (
                  <div key={line.id} className="grid items-center gap-2 sm:grid-cols-3">
                    <span className="col-span-2">{line.itemSku} — {line.itemName}</span>
                    <TextInputField
                      control={form.control}
                      name={`items.${idx}.receivedQuantity`}
                      label="Receive Qty"
                      type="number"
                      required
                    />
                  </div>
                ))}
              </div>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Post GRN & Update Stock</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `GRN ${viewing.grnNumber}` : 'Goods Receipt Note'}
        subtitle={viewing ? `${viewing.poNumber} • ${viewing.warehouseName}` : undefined}
        sections={
          viewing
            ? [
                {
                  title: 'Receipt Details',
                  fields: [
                    { label: 'GRN Number', value: viewing.grnNumber },
                    { label: 'PO Number', value: viewing.poNumber },
                    { label: 'Warehouse', value: viewing.warehouseName },
                    { label: 'Received Date', value: viewing.receivedDate },
                    { label: 'Challan Number', value: viewing.challanNumber },
                    { label: 'Total Quantity', value: String(viewing.totalQuantity) },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
