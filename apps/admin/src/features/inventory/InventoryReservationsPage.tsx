import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createMaterialReservationSchema,
  INVENTORY_RESERVATION_STATUSES,
  type CreateMaterialReservationInput,
  type InventoryItemRecord,
  type MaterialReservationRecord,
  type TaskItem,
  type WarehouseItem,
} from '@revotek/shared';

interface CustomerLookup {
  id: string;
  customerCode: string;
  companyName: string;
}
import { ArrowRightLeft, Lock, Plus, Trash2, Unlock } from 'lucide-react';
import { type Resolver, useFieldArray, useForm } from 'react-hook-form';
import {
  DataTable,
  type DataTableColumn,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { SelectField, TextInputField } from '@/components/shared/FormFields';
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
import { formatStatusLabel, hasAnyPerm, statusBadgeVariant } from './inventory-helpers';

export function InventoryReservationsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [openCreate, setOpenCreate] = React.useState(false);
  const [viewing, setViewing] = React.useState<MaterialReservationRecord | null>(null);
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({ status: 'all' });

  const resQuery = useQuery({
    queryKey: ['inventory', 'reservations', filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<MaterialReservationRecord[]>(
        '/inventory/reservations',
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
  const customersQuery = useQuery({
    queryKey: ['customers', 'lookup'],
    enabled: openCreate,
    queryFn: () => apiGet<CustomerLookup[]>('/customers', { pageSize: 200 }),
  });
  const tasksQuery = useQuery({
    queryKey: ['tasks', 'lookup-res'],
    enabled: openCreate,
    queryFn: () => apiGet<TaskItem[]>('/tasks', { pageSize: 100 }),
  });

  const warehouses = React.useMemo(
    () => (warehousesQuery.data?.data ?? []).filter((w) => w.isActive),
    [warehousesQuery.data],
  );
  const itemsList = React.useMemo(
    () => (itemsQuery.data?.data ?? []).filter((i) => i.isActive),
    [itemsQuery.data],
  );
  const customers = React.useMemo(() => customersQuery.data?.data ?? [], [customersQuery.data]);
  const tasks = React.useMemo(() => tasksQuery.data?.data ?? [], [tasksQuery.data]);

  const form = useForm<CreateMaterialReservationInput>({
    resolver: zodResolver(createMaterialReservationSchema) as unknown as Resolver<CreateMaterialReservationInput>,
    defaultValues: {
      warehouseId: '',
      customerId: null,
      taskId: null,
      expectedUsageDate: new Date().toISOString().slice(0, 10),
      expiryDate: '',
      notes: '',
      items: [{ itemId: '', requiredQuantity: 1 }],
    },
  });

  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' });

  const createMutation = useMutation({
    mutationFn: (payload: CreateMaterialReservationInput) =>
      apiPost('/inventory/reservations', payload),
    onSuccess: () => {
      toast.success('Stock reserved successfully');
      setOpenCreate(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Reservation failed', err.message),
  });

  const releaseMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/inventory/reservations/${id}/release`, {}),
    onSuccess: () => {
      toast.success('Reserved stock released back to available pool');
      setViewing(null);
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Release failed', err.message),
  });

  const convertMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/inventory/reservations/${id}/convert-to-issue`, {}),
    onSuccess: () => {
      toast.success('Reservation converted into dispatched Material Issue');
      setViewing(null);
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Conversion failed', err.message),
  });

  const columns: DataTableColumn<MaterialReservationRecord>[] = [
    {
      key: 'reservationNumber',
      header: 'Reservation #',
      exportValue: (r) => r.reservationNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.reservationNumber}</span>,
    },
    {
      key: 'warehouseName',
      header: 'Warehouse',
      exportValue: (r) => r.warehouseName,
      render: (r) => r.warehouseName,
    },
    {
      key: 'linked',
      header: 'Linked Job / Customer',
      exportValue: (r) => [r.taskNumber, r.customerName, r.siteName].filter(Boolean).join(' • ') || '—',
      render: (r) => (
        <span className="text-xs">
          {[r.taskNumber, r.customerName, r.siteName].filter(Boolean).join(' • ') || 'General Hold'}
        </span>
      ),
    },
    {
      key: 'expiryDate',
      header: 'Expected / Expiry',
      exportValue: (r) => `${r.expectedUsageDate || '—'} / ${r.expiryDate || '—'}`,
      render: (r) => (
        <span className="font-mono text-xs">
          Use: {r.expectedUsageDate || '—'} | Exp: {r.expiryDate || '—'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => formatStatusLabel(r.status),
      render: (r) => <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge>,
    },
  ];

  const canManage = hasAnyPerm(hasPermission, ['inventory.reservation.manage', 'inventory.write']);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Material Reservations"
        description="Lock stock for scheduled elevator installations, AMC renewals, or site jobs; release unused locks or convert directly to Material Issue."
        actions={
          canManage ? (
            <Button type="button" onClick={() => setOpenCreate(true)}>
              <Plus className="h-4 w-4" />
              Reserve Stock
            </Button>
          ) : null
        }
      />

      <DataTable
        data={resQuery.data?.data ?? []}
        columns={columns}
        isLoading={resQuery.isLoading}
        isFetching={resQuery.isFetching}
        isError={resQuery.isError}
        errorMessage={resQuery.error?.message}
        onRetry={() => void resQuery.refetch()}
        onRefresh={() => void resQuery.refetch()}
        searchPlaceholder="Search reservation #, task, customer..."
        filterConfig={
          [
            {
              key: 'status',
              label: 'Status',
              type: 'select',
              allLabel: 'All Statuses',
              options: INVENTORY_RESERVATION_STATUSES.map((s) => ({
                value: s,
                label: formatStatusLabel(s),
              })),
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        rowActions={[
          { label: 'View Items', onClick: (r) => setViewing(r) },
          {
            label: 'Convert to Material Issue',
            onClick: (r) => convertMutation.mutate(r.id),
            disabled: (r) => !(canManage && (r.status === 'active' || r.status === 'partially_issued')),
          },
          {
            label: 'Release Reservation',
            onClick: (r) => releaseMutation.mutate(r.id),
            disabled: (r) => !(canManage && (r.status === 'active' || r.status === 'partially_issued')),
          },
        ]}
        exportFilename="revotek-material-reservations"
        emptyTitle="No material reservations yet"
        emptyDescription="Reserve parts upfront so critical jobs never face last-minute shortages."
      />

      <Dialog open={openCreate} onOpenChange={setOpenCreate}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Reserve Warehouse Stock</DialogTitle>
            <DialogDescription>
              Locked quantity reduces Available Stock immediately while keeping Physical On-Hand intact.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((data) =>
              createMutation.mutate({
                ...data,
                customerId: data.customerId || null,
                taskId: data.taskId || null,
              }),
            )}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="warehouseId"
                label="Warehouse"
                required
                options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
              />
              <SelectField
                control={form.control}
                name="taskId"
                label="Task / Installation (Optional)"
                options={tasks.map((t) => ({ value: t.id, label: `${t.taskNumber} - ${t.title}` }))}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <SelectField
                control={form.control}
                name="customerId"
                label="Customer (Optional)"
                options={customers.map((c) => ({
                  value: c.id,
                  label: `${c.customerCode} - ${c.companyName}`,
                }))}
              />
              <TextInputField control={form.control} name="expectedUsageDate" label="Expected Use" type="date" />
              <TextInputField control={form.control} name="expiryDate" label="Hold Expiry" type="date" />
            </div>

            <div className="space-y-2 rounded-lg border p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Items to Reserve</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => append({ itemId: '', requiredQuantity: 1 })}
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
                      options={itemsList.map((i) => ({
                        value: i.id,
                        label: `${i.sku} - ${i.name} (Avail: ${i.totalAvailable ?? i.totalOnHand})`,
                      }))}
                    />
                  </div>
                  <TextInputField control={form.control} name={`items.${idx}.requiredQuantity`} label="Reserve Qty" type="number" required />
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

            <TextInputField control={form.control} name="notes" label="Notes" />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenCreate(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                <Lock className="mr-1.5 h-4 w-4" />
                {createMutation.isPending ? 'Reserving...' : 'Lock Stock'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.reservationNumber} — Stock Reservation` : 'Reservation'}
        sections={
          viewing
            ? [
                {
                  title: 'Reservation Header',
                  fields: [
                    { label: 'Reservation #', value: viewing.reservationNumber },
                    { label: 'Warehouse', value: viewing.warehouseName },
                    { label: 'Task', value: viewing.taskNumber || '—' },
                    { label: 'Customer', value: viewing.customerName || '—' },
                    { label: 'Status', value: formatStatusLabel(viewing.status) },
                  ],
                },
                {
                  title: 'Reserved Lines',
                  fields: viewing.items.map((i) => ({
                    label: `${i.itemSku} — ${i.itemName}`,
                    value: `Reserved: ${i.requiredQuantity} | Issued: ${i.issuedQuantity} | Released: ${i.releasedQuantity}`,
                  })),
                },
              ]
            : []
        }
      >
        {viewing && canManage && (viewing.status === 'active' || viewing.status === 'partially_issued') ? (
          <div className="mt-4 flex gap-2 border-t pt-4">
            <Button type="button" size="sm" variant="outline" onClick={() => releaseMutation.mutate(viewing.id)}>
              <Unlock className="mr-1 h-4 w-4" /> Release Hold
            </Button>
            <Button type="button" size="sm" onClick={() => convertMutation.mutate(viewing.id)}>
              <ArrowRightLeft className="mr-1 h-4 w-4" /> Convert to Material Issue
            </Button>
          </div>
        ) : null}
      </RecordDetailDialog>
    </div>
  );
}
