import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createSerialBatchSchema,
  INVENTORY_SERIAL_STATUSES,
  updateSerialBatchStatusSchema,
  type CreateSerialBatchInput,
  type InventoryItemRecord,
  type SerialBatchRecord,
  type UpdateSerialBatchStatusInput,
  type WarehouseItem,
} from '@revotek/shared';
import { Plus, QrCode } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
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
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { formatStatusLabel, hasAnyPerm, statusBadgeVariant } from './inventory-helpers';

export function InventorySerialBatchPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [openCreate, setOpenCreate] = React.useState(false);
  const [updating, setUpdating] = React.useState<SerialBatchRecord | null>(null);
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({ status: 'all' });

  const serialQuery = useQuery({
    queryKey: ['inventory', 'serial-numbers', filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<SerialBatchRecord[]>(
        '/inventory/serial-numbers',
        {
          status:
            typeof filterValues.status === 'string' && filterValues.status !== 'all'
              ? filterValues.status
              : undefined,
        },
        { signal },
      ),
  });

  const itemsQuery = useQuery({
    queryKey: ['inventory', 'items-lookup'],
    enabled: openCreate,
    queryFn: () => apiGet<InventoryItemRecord[]>('/inventory/items', { pageSize: 200 }),
  });
  const warehousesQuery = useQuery({
    queryKey: ['inventory', 'warehouses'],
    queryFn: () => apiGet<WarehouseItem[]>('/inventory/warehouses'),
  });

  const itemsList = React.useMemo(() => itemsQuery.data?.data ?? [], [itemsQuery.data]);
  const warehouses = React.useMemo(
    () => (warehousesQuery.data?.data ?? []).filter((w) => w.isActive),
    [warehousesQuery.data],
  );

  const createForm = useForm<CreateSerialBatchInput>({
    resolver: zodResolver(createSerialBatchSchema) as unknown as Resolver<CreateSerialBatchInput>,
    defaultValues: {
      itemId: '',
      serialNumber: '',
      batchNumber: '',
      warehouseId: null,
      purchaseDate: new Date().toISOString().slice(0, 10),
      warrantyStartDate: new Date().toISOString().slice(0, 10),
      warrantyEndDate: '',
      status: 'in_stock',
      notes: '',
    },
  });

  const statusForm = useForm<UpdateSerialBatchStatusInput>({
    resolver: zodResolver(updateSerialBatchStatusSchema) as unknown as Resolver<UpdateSerialBatchStatusInput>,
    defaultValues: {
      status: 'in_stock',
      warehouseId: null,
      installationDate: '',
      notes: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateSerialBatchInput) => apiPost('/inventory/serial-numbers', payload),
    onSuccess: () => {
      toast.success('Serial / Batch registered');
      setOpenCreate(false);
      createForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory', 'serial-numbers'] });
    },
    onError: (err) => toast.error('Registration failed', err.message),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: UpdateSerialBatchStatusInput) =>
      apiPatch(`/inventory/serial-numbers/${updating!.id}/status`, payload),
    onSuccess: () => {
      toast.success('Lifecycle status updated');
      setUpdating(null);
      void queryClient.invalidateQueries({ queryKey: ['inventory', 'serial-numbers'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const columns: DataTableColumn<SerialBatchRecord>[] = [
    {
      key: 'serialNumber',
      header: 'Serial / Batch #',
      exportValue: (r) => r.serialNumber || r.batchNumber || '—',
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold">{r.serialNumber || '—'}</p>
          {r.batchNumber && <p className="font-mono text-xs text-muted-foreground">Batch: {r.batchNumber}</p>}
        </div>
      ),
    },
    {
      key: 'itemName',
      header: 'Item SKU',
      exportValue: (r) => `${r.itemSku} - ${r.itemName}`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.itemName}</p>
          <p className="font-mono text-xs text-muted-foreground">{r.itemSku}</p>
        </div>
      ),
    },
    {
      key: 'location',
      header: 'Location / Site / Elevator',
      exportValue: (r) => r.warehouseName || r.customerName || '—',
      render: (r) => (
        <span className="text-xs">
          {[r.warehouseName, r.assignedEmployeeName, r.customerName, r.siteName, r.elevatorCode]
            .filter(Boolean)
            .join(' • ') || '—'}
        </span>
      ),
    },
    {
      key: 'warrantyEndDate',
      header: 'Warranty Expiry',
      exportValue: (r) => r.warrantyEndDate || '—',
      render: (r) => <span className="font-mono text-xs">{r.warrantyEndDate || '—'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => formatStatusLabel(r.status),
      render: (r) => <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge>,
    },
  ];

  const canManage = hasAnyPerm(hasPermission, ['inventory.items.manage', 'inventory.stock.inward', 'inventory.write']);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Serial & Batch Tracking"
        description="Trace individual serialized motors, VVVF drives, ARD batteries, PCB boards, and cable batches from store receipt to elevator installation & warranty expiry."
        actions={
          canManage ? (
            <Button type="button" onClick={() => setOpenCreate(true)}>
              <Plus className="h-4 w-4" />
              Register Serial / Batch
            </Button>
          ) : null
        }
      />

      <DataTable
        data={serialQuery.data?.data ?? []}
        columns={columns}
        isLoading={serialQuery.isLoading}
        isFetching={serialQuery.isFetching}
        isError={serialQuery.isError}
        errorMessage={serialQuery.error?.message}
        onRetry={() => void serialQuery.refetch()}
        onRefresh={() => void serialQuery.refetch()}
        searchPlaceholder="Search serial #, batch #, SKU, elevator..."
        filterConfig={
          [
            {
              key: 'status',
              label: 'Status',
              type: 'select',
              allLabel: 'All Statuses',
              options: INVENTORY_SERIAL_STATUSES.map((s) => ({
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
            label: 'Update Lifecycle Status',
            onClick: (r) => {
              setUpdating(r);
              statusForm.reset({
                status: r.status,
                warehouseId: r.warehouseId,
                installationDate: '',
                notes: '',
              });
            },
            disabled: () => !canManage,
          },
        ]}
        exportFilename="revotek-serial-batch-tracking"
        emptyTitle="No serial or batch numbers tracked yet"
        emptyDescription="Register high-value serialized components or receive PO items with serial numbers."
      />

      <Dialog open={openCreate} onOpenChange={setOpenCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <QrCode className="h-4 w-4" /> Register Serial / Batch Number
            </DialogTitle>
            <DialogDescription>Duplicate serial numbers per SKU are automatically blocked.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={createForm.handleSubmit((d) =>
              createMutation.mutate({ ...d, warehouseId: d.warehouseId || null }),
            )}
          >
            <SelectField
              control={createForm.control}
              name="itemId"
              label="Item SKU"
              required
              options={itemsList.map((i) => ({ value: i.id, label: `${i.sku} - ${i.name}` }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={createForm.control} name="serialNumber" label="Serial Number" />
              <TextInputField control={createForm.control} name="batchNumber" label="Batch / Lot Number" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={createForm.control}
                name="warehouseId"
                label="Warehouse"
                options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
              />
              <TextInputField control={createForm.control} name="warrantyEndDate" label="Warranty End Date" type="date" />
            </div>
            <TextInputField control={createForm.control} name="notes" label="Notes" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenCreate(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Register</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(updating)} onOpenChange={(o) => !o && setUpdating(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update Component Lifecycle</DialogTitle>
            <DialogDescription>
              {updating ? `${updating.itemSku} — ${updating.serialNumber || updating.batchNumber}` : ''}
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={statusForm.handleSubmit((d) => updateMutation.mutate(d))}>
            <SelectField
              control={statusForm.control}
              name="status"
              label="Lifecycle Status"
              required
              options={INVENTORY_SERIAL_STATUSES.map((s) => ({
                value: s,
                label: formatStatusLabel(s),
              }))}
            />
            <TextInputField control={statusForm.control} name="installationDate" label="Installation Date (Optional)" type="date" />
            <TextInputField control={statusForm.control} name="notes" label="Lifecycle Remarks" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setUpdating(null)}>Cancel</Button>
              <Button type="submit" disabled={updateMutation.isPending}>Save Status</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
