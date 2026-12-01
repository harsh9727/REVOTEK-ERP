import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  stockMovementActionSchema,
  type InventoryItemRecord,
  type StockLedgerEntry,
  type StockMovementActionInput,
  type StockMovementType,
  type TaskItem,
  type WarehouseItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { SelectField, TextInputField } from '@/components/shared/FormFields';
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

export type InventoryMovementMode = 'stock_in' | 'stock_out' | 'transfer' | 'allocation' | 'ledger';

const MODE_META: Record<
  InventoryMovementMode,
  { title: string; desc: string; buttonLabel: string; filterType?: StockMovementType }
> = {
  stock_in: {
    title: 'Stock In',
    desc: 'Receive parts and materials into an inventory warehouse with full ledger tracking.',
    buttonLabel: 'Record Stock In',
    filterType: 'stock_in',
  },
  stock_out: {
    title: 'Stock Out',
    desc: 'Issue materials or spare parts from warehouse stock.',
    buttonLabel: 'Record Stock Out',
    filterType: 'stock_out',
  },
  transfer: {
    title: 'Stock Transfers',
    desc: 'Transfer stock atomically between source and destination warehouses.',
    buttonLabel: 'Transfer Stock',
    filterType: 'transfer_out',
  },
  allocation: {
    title: 'Material Allocation',
    desc: 'Allocate spare parts and installation materials directly to an active field task.',
    buttonLabel: 'Allocate Material',
    filterType: 'allocation',
  },
  ledger: {
    title: 'Stock Ledger',
    desc: 'Immutable audit ledger of all inventory additions, deductions, transfers, and allocations.',
    buttonLabel: 'Record Movement',
  },
};

const TYPE_VARIANT: Record<StockMovementType, 'success' | 'destructive' | 'warning' | 'outline'> = {
  stock_in: 'success',
  stock_out: 'destructive',
  transfer_out: 'warning',
  transfer_in: 'outline',
  allocation: 'warning',
  adjustment: 'outline',
  reversal: 'outline',
};

export function InventoryMovementsPage({ mode }: { mode: InventoryMovementMode }) {
  const queryClient = useQueryClient();
  const [viewing, setViewing] = React.useState<StockLedgerEntry | null>(null);
  const handleRecordDownload = useRecordDownload();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

  const ledgerQuery = useQuery({
    queryKey: ['inventory', 'ledger'],
    queryFn: () => apiGet<StockLedgerEntry[]>('/inventory/ledger'),
  });

  const itemsQuery = useQuery({
    queryKey: ['inventory', 'items'],
    queryFn: () => apiGet<InventoryItemRecord[]>('/inventory/items'),
  });

  const warehousesQuery = useQuery({
    queryKey: ['inventory', 'warehouses'],
    queryFn: () => apiGet<WarehouseItem[]>('/inventory/warehouses'),
  });

  const tasksQuery = useQuery({
    queryKey: ['tasks', 'list-lookup'],
    queryFn: () => apiGet<TaskItem[]>('/tasks'),
    enabled: mode === 'allocation' || mode === 'ledger',
  });

  const items = React.useMemo(() => itemsQuery.data?.data ?? [], [itemsQuery.data]);
  const warehouses = React.useMemo(
    () => (warehousesQuery.data?.data ?? []).filter((w) => w.isActive),
    [warehousesQuery.data],
  );
  const tasks = React.useMemo(() => tasksQuery.data?.data ?? [], [tasksQuery.data]);

  const defaultType: StockMovementActionInput['movementType'] =
    mode === 'ledger' ? 'stock_in' : mode;

  const form = useForm<StockMovementActionInput>({
    resolver: zodResolver(stockMovementActionSchema),
    defaultValues: {
      movementType: defaultType,
      itemId: '',
      warehouseId: '',
      targetWarehouseId: null,
      taskId: null,
      quantity: 1,
      unitCost: 0,
      referenceNo: '',
      reason: '',
    },
  });

  React.useEffect(() => {
    form.setValue('movementType', mode === 'ledger' ? 'stock_in' : mode);
  }, [mode, form]);

  const movementType = form.watch('movementType');

  const movementMutation = useMutation({
    mutationFn: (payload: StockMovementActionInput) => apiPost('/inventory/movements', payload),
    onSuccess: () => {
      toast.success('Stock movement posted');
      setOpen(false);
      form.reset({
        movementType: defaultType,
        itemId: '',
        warehouseId: '',
        targetWarehouseId: null,
        taskId: null,
        quantity: 1,
        unitCost: 0,
        referenceNo: '',
        reason: '',
      });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Movement failed', err.message),
  });

  const rows = React.useMemo(() => {
    const all = ledgerQuery.data?.data ?? [];
    const filter = MODE_META[mode].filterType;
    if (!filter) return all;
    if (mode === 'transfer') {
      return all.filter((r) => r.movementType === 'transfer_out' || r.movementType === 'transfer_in');
    }
    return all.filter((r) => r.movementType === filter);
  }, [ledgerQuery.data, mode]);

  const columns: DataTableColumn<StockLedgerEntry>[] = [
    { key: 'movementNumber', header: 'Movement #', exportValue: (r) => r.movementNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.movementNumber}</span> },
    { key: 'movementType', header: 'Type', exportValue: (r) => r.movementType, render: (r) => <Badge variant={TYPE_VARIANT[r.movementType]}>{r.movementType.replace('_', ' ').toUpperCase()}</Badge> },
    { key: 'itemSku', header: 'Item', exportValue: (r) => `${r.itemSku} ${r.itemName}`, render: (r) => <span><span className="font-mono text-xs">{r.itemSku}</span> — {r.itemName}</span> },
    { key: 'warehouseName', header: 'Warehouse', exportValue: (r) => r.warehouseName, render: (r) => r.warehouseName },
    { key: 'quantity', header: 'Qty Delta', exportValue: (r) => r.quantity, render: (r) => <span className="font-mono text-xs font-semibold">{r.quantity}</span> },
    { key: 'balanceAfter', header: 'Balance After', exportValue: (r) => r.balanceAfter, render: (r) => <span className="font-mono text-xs">{r.balanceAfter}</span> },
    { key: 'referenceNo', header: 'Ref #', exportValue: (r) => r.referenceNo ?? '', render: (r) => r.referenceNo || '—' },
    { key: 'reason', header: 'Reason / Notes', exportValue: (r) => r.reason ?? '', render: (r) => r.reason || '—' },
  ];

  const meta = MODE_META[mode];

  return (
    <div className="space-y-6">
      <PageHeader
        title={meta.title}
        description={meta.desc}
        actions={
          hasPermission('inventory.write') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {meta.buttonLabel}
            </Button>
          ) : null
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        isLoading={ledgerQuery.isLoading}
        isError={ledgerQuery.isError}
        errorMessage={ledgerQuery.error?.message}
        onRetry={() => void ledgerQuery.refetch()}
        onRefresh={() => void ledgerQuery.refetch()}
        crudActions={{
          onView: (r) => setViewing(r),
          onDownload: (r, format) =>
            handleRecordDownload('stock_movement', r.id, format, `${r.movementNumber}_Stock_Movement`),
          canDownload: hasPermission('inventory.read'),
        }}
        exportFilename={`revotek-inventory-${mode}`}
        emptyTitle="No stock movements recorded"
        emptyDescription="Post a stock movement to record changes in warehouse quantities."
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{meta.buttonLabel}</DialogTitle>
            <DialogDescription>{meta.desc}</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((data) => movementMutation.mutate(data))}
          >
            {mode === 'ledger' ? (
              <SelectField
                control={form.control}
                name="movementType"
                label="Movement Type"
                required
                options={[
                  { value: 'stock_in', label: 'Stock In' },
                  { value: 'stock_out', label: 'Stock Out' },
                  { value: 'transfer', label: 'Warehouse Transfer' },
                  { value: 'allocation', label: 'Material Allocation to Task' },
                ]}
              />
            ) : null}

            <SelectField
              control={form.control}
              name="itemId"
              label="Inventory Item"
              required
              options={items.map((i) => ({
                value: i.id,
                label: `${i.sku} - ${i.name} (On Hand: ${i.totalOnHand} ${i.unitCode})`,
              }))}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="warehouseId"
                label={movementType === 'transfer' ? 'Source Warehouse' : 'Warehouse'}
                required
                options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
              />
              {movementType === 'transfer' ? (
                <SelectField
                  control={form.control}
                  name="targetWarehouseId"
                  label="Destination Warehouse"
                  required
                  options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
                />
              ) : movementType === 'allocation' ? (
                <SelectField
                  control={form.control}
                  name="taskId"
                  label="Target Task"
                  required
                  options={tasks.map((t) => ({ value: t.id, label: `${t.taskNumber} - ${t.title}` }))}
                />
              ) : (
                <TextInputField
                  control={form.control}
                  name="referenceNo"
                  label="Reference / Challan #"
                />
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField
                control={form.control}
                name="quantity"
                label="Quantity"
                type="number"
                required
              />
              {movementType === 'stock_in' ? (
                <TextInputField
                  control={form.control}
                  name="unitCost"
                  label="Unit Cost (INR)"
                  type="number"
                />
              ) : (
                <TextInputField
                  control={form.control}
                  name="referenceNo"
                  label="Reference / Job #"
                />
              )}
            </div>

            <TextInputField
              control={form.control}
              name="reason"
              label="Reason / Remarks"
              required
              placeholder="e.g., Issued for Horizon Towers shaft commissioning"
            />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={movementMutation.isPending}>
                {movementMutation.isPending ? 'Posting...' : 'Post Movement'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `Movement ${viewing.movementNumber}` : 'Stock Movement'}
        subtitle={viewing ? `${viewing.itemSku} • ${viewing.itemName}` : undefined}
        sections={
          viewing
            ? [
                {
                  title: 'Ledger Entry Details',
                  fields: [
                    { label: 'Movement Type', value: viewing.movementType.replace(/_/g, ' ') },
                    { label: 'Warehouse', value: viewing.warehouseName },
                    { label: 'Quantity', value: String(viewing.quantity) },
                    { label: 'Balance After', value: String(viewing.balanceAfter) },
                    { label: 'Reference No', value: viewing.referenceNo },
                    { label: 'Reason', value: viewing.reason, span: 2 },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
