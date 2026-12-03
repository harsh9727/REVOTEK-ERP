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
import { ExternalLink, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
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
import { formatStatusLabel, statusBadgeVariant } from './purchase-helpers';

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
      (ordersQuery.data?.data ?? []).filter((po) =>
        ['approved', 'sent_to_supplier', 'acknowledged', 'in_progress', 'partially_received'].includes(po.status),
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

  const grnMutation = useMutation({
    mutationFn: (payload: CreateGoodsReceiptInput) => apiPost('/purchases/receipts', payload),
    onSuccess: () => {
      toast.success('Goods receipt recorded & inventory updated');
      setOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Receipt failed', err.message),
  });

  const columns: DataTableColumn<GoodsReceiptItemRecord>[] = [
    { key: 'grnNumber', header: 'GRN #', exportValue: (r) => r.grnNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.grnNumber}</span> },
    { key: 'poNumber', header: 'PO #', exportValue: (r) => r.poNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.poNumber}</span> },
    { key: 'supplierName', header: 'Supplier', exportValue: (r) => r.supplierName, render: (r) => <span className="font-medium">{r.supplierName}</span> },
    { key: 'warehouseName', header: 'Warehouse', exportValue: (r) => r.warehouseName, render: (r) => r.warehouseName },
    { key: 'receivedDate', header: 'Receipt Date', exportValue: (r) => r.receivedDate, render: (r) => <span className="font-mono text-xs">{r.receivedDate}</span> },
    {
      key: 'totalQuantity',
      header: 'QA Summary (Acc / Rej / Dmg)',
      exportValue: (r) => `${r.totalQuantity}`,
      render: (r) => (
        <span className="font-mono text-xs">
          Rec: {r.totalQuantity} (Acc: {r.acceptedQuantity ?? r.totalQuantity} / Rej: {r.rejectedQuantity ?? 0} / Dmg: {r.damagedQuantity ?? 0})
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Verification',
      exportValue: (r) => formatStatusLabel(r.status ?? 'completed'),
      render: (r) => (
        <Badge variant={statusBadgeVariant(r.status ?? 'completed')}>
          {formatStatusLabel(r.status ?? 'completed')}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Goods Receipts / GRN References"
        description="Track Inventory GRN QA inspection statuses (accepted, rejected, damaged) against Purchase Orders."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" asChild>
              <Link to="/inventory/grn">
                <ExternalLink className="mr-1.5 h-4 w-4" /> Open Inventory GRN QA
              </Link>
            </Button>
            {hasPermission('purchases.approve') && (
              <Button type="button" onClick={() => setOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Record Direct Receipt
              </Button>
            )}
          </div>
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
        emptyTitle="No goods receipts recorded"
        emptyDescription="GRNs posted in Inventory Store Verification appear here automatically against Purchase Orders."
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Record Direct Goods Receipt (GRN)</DialogTitle>
            <DialogDescription>Posts receipt quantities through the centralized Inventory stock engine.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={form.handleSubmit((data) => grnMutation.mutate(data))}>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="purchaseOrderId"
                label="Approved PO"
                required
                options={receivableOrders.map((p) => ({
                  value: p.id,
                  label: `${p.poNumber} - ${p.supplierName}`,
                }))}
              />
              <SelectField
                control={form.control}
                name="warehouseId"
                label="Receiving Warehouse"
                required
                options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <DatePickerField control={form.control} name="receivedDate" label="Received Date" required />
              <TextInputField control={form.control} name="challanNumber" label="Challan / Waybill #" />
            </div>

            {selectedPo && (
              <div className="space-y-2 rounded-lg border p-3">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Pending Items on {selectedPo.poNumber}</p>
                {form.watch('items').map((line, idx) => {
                  const poLine = selectedPo.items.find((l) => l.id === line.purchaseOrderItemId);
                  if (!poLine) return null;
                  return (
                    <div key={line.purchaseOrderItemId} className="grid items-end gap-3 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <p className="text-sm font-medium">{poLine.itemName}</p>
                        <p className="text-xs text-muted-foreground">
                          Ordered: {poLine.orderedQuantity} | Received: {poLine.receivedQuantity}
                        </p>
                      </div>
                      <TextInputField
                        control={form.control}
                        name={`items.${idx}.receivedQuantity`}
                        label="Receive Qty"
                        type="number"
                        required
                      />
                    </div>
                  );
                })}
              </div>
            )}

            <TextInputField control={form.control} name="notes" label="Inspection Remarks" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={grnMutation.isPending}>
                {grnMutation.isPending ? 'Posting Stock...' : 'Record Receipt'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.grnNumber} — Goods Receipt` : 'Goods Receipt'}
        sections={
          viewing
            ? [
                {
                  title: 'GRN & QA Breakdown',
                  fields: [
                    { label: 'GRN #', value: viewing.grnNumber },
                    { label: 'PO #', value: viewing.poNumber },
                    { label: 'Supplier', value: viewing.supplierName },
                    { label: 'Warehouse', value: viewing.warehouseName },
                    { label: 'Received Date', value: viewing.receivedDate },
                    { label: 'Received / Accepted / Rejected / Damaged', value: `${viewing.totalQuantity} / ${viewing.acceptedQuantity ?? viewing.totalQuantity} / ${viewing.rejectedQuantity ?? 0} / ${viewing.damagedQuantity ?? 0}` },
                    { label: 'Status', value: formatStatusLabel(viewing.status ?? 'completed') },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
