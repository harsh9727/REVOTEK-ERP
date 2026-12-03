import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createStockTransferSchema,
  INVENTORY_TRANSFER_STATUSES,
  type CreateStockTransferInput,
  type InventoryItemRecord,
  type StockTransferRecord,
  type WarehouseItem,
} from '@revotek/shared';
import { ArrowRight, PackageCheck, Plus, Trash2, Truck } from 'lucide-react';
import { type Resolver, useFieldArray, useForm } from 'react-hook-form';
import {
  DataTable,
  type DataTableColumn,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { SelectField, TextInputField } from '@/components/shared/FormFields';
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
import { formatStatusLabel, hasAnyPerm, statusBadgeVariant } from './inventory-helpers';

export function InventoryTransfersPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [openCreate, setOpenCreate] = React.useState(false);
  const [receiving, setReceiving] = React.useState<StockTransferRecord | null>(null);
  const [receiveLines, setReceiveLines] = React.useState<
    Array<{
      transferItemId: string;
      itemSku: string;
      itemName: string;
      pendingQty: number;
      receivedQuantity: number;
      damagedQuantity: number;
      shortageQuantity: number;
    }>
  >([]);
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({ status: 'all' });

  const transfersQuery = useQuery({
    queryKey: ['inventory', 'transfers', filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<StockTransferRecord[]>(
        '/inventory/transfers',
        {
          status:
            typeof filterValues.status === 'string' && filterValues.status !== 'all'
              ? filterValues.status
              : undefined,
        },
        { signal },
      ),
  });

  const warehousesQuery = useQuery({
    queryKey: ['inventory', 'warehouses'],
    queryFn: () => apiGet<WarehouseItem[]>('/inventory/warehouses'),
  });
  const itemsQuery = useQuery({
    queryKey: ['inventory', 'items-lookup'],
    enabled: openCreate,
    queryFn: () => apiGet<InventoryItemRecord[]>('/inventory/items', { pageSize: 200 }),
  });

  const warehouses = React.useMemo(
    () => (warehousesQuery.data?.data ?? []).filter((w) => w.isActive),
    [warehousesQuery.data],
  );
  const itemsList = React.useMemo(
    () => (itemsQuery.data?.data ?? []).filter((i) => i.isActive),
    [itemsQuery.data],
  );

  const form = useForm<CreateStockTransferInput>({
    resolver: zodResolver(createStockTransferSchema) as unknown as Resolver<CreateStockTransferInput>,
    defaultValues: {
      sourceWarehouseId: '',
      destinationWarehouseId: '',
      transferDate: new Date().toISOString().slice(0, 10),
      transportDetails: '',
      remarks: '',
      items: [{ itemId: '', transferQuantity: 1, serialNumber: '', batchNumber: '' }],
    },
  });

  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' });

  const createMutation = useMutation({
    mutationFn: (payload: CreateStockTransferInput) => apiPost('/inventory/transfers', payload),
    onSuccess: () => {
      toast.success('Warehouse transfer drafted');
      setOpenCreate(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Transfer creation failed', err.message),
  });

  const dispatchMutation = useMutation({
    mutationFn: (transferId: string) => apiPost(`/inventory/transfers/${transferId}/dispatch`, {}),
    onSuccess: () => {
      toast.success('Transfer dispatched to in-transit');
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Dispatch failed', err.message),
  });

  const receiveMutation = useMutation({
    mutationFn: (transferId: string) =>
      apiPost(`/inventory/transfers/${transferId}/receive`, {
        items: receiveLines.map((l) => ({
          transferItemId: l.transferItemId,
          receivedQuantity: l.receivedQuantity,
          damagedQuantity: l.damagedQuantity,
          shortageQuantity: l.shortageQuantity,
        })),
      }),
    onSuccess: () => {
      toast.success('Destination warehouse receipt posted');
      setReceiving(null);
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Receipt failed', err.message),
  });

  const openReceiveModal = (tr: StockTransferRecord) => {
    setReceiving(tr);
    setReceiveLines(
      tr.items.map((l) => {
        const pending = Math.max(
          0,
          Number(l.transferQuantity) -
            (Number(l.receivedQuantity) + Number(l.damagedQuantity) + Number(l.shortageQuantity)),
        );
        return {
          transferItemId: l.id,
          itemSku: l.itemSku,
          itemName: l.itemName,
          pendingQty: pending,
          receivedQuantity: pending,
          damagedQuantity: 0,
          shortageQuantity: 0,
        };
      }),
    );
  };

  const columns: DataTableColumn<StockTransferRecord>[] = [
    {
      key: 'transferNumber',
      header: 'Transfer #',
      exportValue: (r) => r.transferNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.transferNumber}</span>,
    },
    {
      key: 'route',
      header: 'Warehouse Route',
      exportValue: (r) => `${r.sourceWarehouseName} -> ${r.destinationWarehouseName}`,
      render: (r) => (
        <div className="flex items-center gap-1.5 text-sm">
          <span className="font-medium">{r.sourceWarehouseName}</span>
          <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="font-medium">{r.destinationWarehouseName}</span>
        </div>
      ),
    },
    {
      key: 'transferDate',
      header: 'Date',
      exportValue: (r) => r.transferDate,
      render: (r) => <span className="font-mono text-xs">{r.transferDate}</span>,
    },
    {
      key: 'itemsCount',
      header: 'Lines',
      exportValue: (r) => r.items.length,
      render: (r) => <Badge variant="outline">{r.items.length} item(s)</Badge>,
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => formatStatusLabel(r.status),
      render: (r) => <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge>,
    },
  ];

  const canManage = hasAnyPerm(hasPermission, ['inventory.transfer.manage', 'inventory.write']);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Warehouse Transfers"
        description="Controlled multi-step inter-warehouse transfers: Draft, Dispatch to In-Transit, and Partial or Full Destination Receipt."
        actions={
          canManage ? (
            <Button type="button" onClick={() => setOpenCreate(true)}>
              <Plus className="h-4 w-4" />
              New Transfer
            </Button>
          ) : null
        }
      />

      <DataTable
        data={transfersQuery.data?.data ?? []}
        columns={columns}
        isLoading={transfersQuery.isLoading}
        isFetching={transfersQuery.isFetching}
        isError={transfersQuery.isError}
        errorMessage={transfersQuery.error?.message}
        onRetry={() => void transfersQuery.refetch()}
        onRefresh={() => void transfersQuery.refetch()}
        searchPlaceholder="Search transfer #, warehouse..."
        filterConfig={
          [
            {
              key: 'status',
              label: 'Status',
              type: 'select',
              allLabel: 'All Statuses',
              options: INVENTORY_TRANSFER_STATUSES.map((s) => ({
                value: s,
                label: formatStatusLabel(s),
              })),
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        rowActions={[
          {
            label: 'Dispatch Stock',
            onClick: (r) => dispatchMutation.mutate(r.id),
            disabled: (r) => !(canManage && (r.status === 'draft' || r.status === 'approved' || r.status === 'pending_approval')),
          },
          {
            label: 'Receive at Destination',
            onClick: (r) => openReceiveModal(r),
            disabled: (r) => !(canManage && (r.status === 'dispatched' || r.status === 'partially_received')),
          },
          {
            label: 'View Details',
            onClick: (r) => openReceiveModal(r),
          },
        ]}
        exportFilename="revotek-warehouse-transfers"
        emptyTitle="No warehouse transfers yet"
        emptyDescription="Create an inter-warehouse transfer to relocate spares safely with in-transit tracking."
      />

      <Dialog open={openCreate} onOpenChange={setOpenCreate}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Warehouse Transfer</DialogTitle>
            <DialogDescription>Select source store, destination store, and items to relocate.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((data) => createMutation.mutate(data))}
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <SelectField
                control={form.control}
                name="sourceWarehouseId"
                label="From Warehouse"
                required
                options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
              />
              <SelectField
                control={form.control}
                name="destinationWarehouseId"
                label="To Warehouse"
                required
                options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
              />
              <TextInputField control={form.control} name="transferDate" label="Transfer Date" type="date" required />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="transportDetails" label="Courier / Vehicle Details" />
              <TextInputField control={form.control} name="remarks" label="Notes" />
            </div>

            <div className="space-y-2 rounded-lg border p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Items to Transfer</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => append({ itemId: '', transferQuantity: 1, serialNumber: '', batchNumber: '' })}
                >
                  <Plus className="mr-1 h-3 w-3" /> Add Item
                </Button>
              </div>
              {fields.map((field, idx) => (
                <div key={field.id} className="grid items-end gap-2 sm:grid-cols-5">
                  <div className="sm:col-span-3">
                    <SelectField
                      control={form.control}
                      name={`items.${idx}.itemId`}
                      label="SKU"
                      required
                      options={itemsList.map((i) => ({ value: i.id, label: `${i.sku} - ${i.name}` }))}
                    />
                  </div>
                  <TextInputField control={form.control} name={`items.${idx}.transferQuantity`} label="Qty" type="number" required />
                  <div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={fields.length <= 1}
                      onClick={() => remove(idx)}
                      aria-label="Remove item row"
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenCreate(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Creating...' : 'Save Transfer Draft'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(receiving)} onOpenChange={(o) => !o && setReceiving(null)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Truck className="h-5 w-5" />
              {receiving ? `${receiving.transferNumber} — Transfer Receipt` : 'Transfer Details'}
            </DialogTitle>
            <DialogDescription>
              {receiving
                ? `${receiving.sourceWarehouseName} -> ${receiving.destinationWarehouseName} (${formatStatusLabel(receiving.status)})`
                : ''}
            </DialogDescription>
          </DialogHeader>
          {receiving && (
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-900 text-left text-xs uppercase text-white">
                      <th className="px-3 py-2">Item</th>
                      <th className="px-3 py-2 text-right">Pending</th>
                      <th className="px-3 py-2 text-right">Receive Good</th>
                      <th className="px-3 py-2 text-right">Damaged</th>
                      <th className="px-3 py-2 text-right">Shortage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receiveLines.map((line, i) => (
                      <tr key={line.transferItemId} className="border-b last:border-b-0">
                        <td className="px-3 py-2">
                          <span className="font-mono text-xs">{line.itemSku}</span> — {line.itemName}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">{line.pendingQty}</td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            className="w-20 rounded border px-2 py-1 text-right font-mono text-xs"
                            value={line.receivedQuantity}
                            disabled={receiving.status !== 'dispatched' && receiving.status !== 'partially_received'}
                            onChange={(e) => {
                              const next = [...receiveLines];
                              next[i] = { ...line, receivedQuantity: Number(e.target.value) };
                              setReceiveLines(next);
                            }}
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            className="w-20 rounded border px-2 py-1 text-right font-mono text-xs"
                            value={line.damagedQuantity}
                            disabled={receiving.status !== 'dispatched' && receiving.status !== 'partially_received'}
                            onChange={(e) => {
                              const next = [...receiveLines];
                              next[i] = { ...line, damagedQuantity: Number(e.target.value) };
                              setReceiveLines(next);
                            }}
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            className="w-20 rounded border px-2 py-1 text-right font-mono text-xs"
                            value={line.shortageQuantity}
                            disabled={receiving.status !== 'dispatched' && receiving.status !== 'partially_received'}
                            onChange={(e) => {
                              const next = [...receiveLines];
                              next[i] = { ...line, shortageQuantity: Number(e.target.value) };
                              setReceiveLines(next);
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {canManage && (receiving.status === 'dispatched' || receiving.status === 'partially_received') && (
                <DialogFooter>
                  <Button
                    type="button"
                    disabled={receiveMutation.isPending}
                    onClick={() => receiveMutation.mutate(receiving.id)}
                  >
                    <PackageCheck className="mr-1.5 h-4 w-4" />
                    Confirm Receipt in Destination Store
                  </Button>
                </DialogFooter>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
