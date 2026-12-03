import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createStockAdjustmentSchema,
  INVENTORY_ADJUSTMENT_REASONS,
  INVENTORY_ADJUSTMENT_STATUSES,
  type CreateStockAdjustmentInput,
  type InventoryItemRecord,
  type StockAdjustmentRecord,
  type WarehouseItem,
} from '@revotek/shared';
import { CheckCircle2, Plus, RotateCcw, XCircle } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import {
  DataTable,
  type DataTableColumn,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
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
import {
  ADJUSTMENT_REASON_LABELS,
  formatStatusLabel,
  hasAnyPerm,
  statusBadgeVariant,
} from './inventory-helpers';

export function InventoryAdjustmentsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [openCreate, setOpenCreate] = React.useState(false);
  const [viewing, setViewing] = React.useState<StockAdjustmentRecord | null>(null);
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({ status: 'all' });

  const adjQuery = useQuery({
    queryKey: ['inventory', 'adjustments', filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<StockAdjustmentRecord[]>(
        '/inventory/adjustments',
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

  const form = useForm<CreateStockAdjustmentInput>({
    resolver: zodResolver(createStockAdjustmentSchema) as unknown as Resolver<CreateStockAdjustmentInput>,
    defaultValues: {
      warehouseId: '',
      itemId: '',
      physicalQuantity: 0,
      reasonCode: 'physical_stock_difference',
      reasonNotes: '',
      autoApproveNow: false,
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateStockAdjustmentInput) => apiPost('/inventory/adjustments', payload),
    onSuccess: () => {
      toast.success('Stock adjustment recorded');
      setOpenCreate(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Adjustment failed', err.message),
  });

  const decideMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approve' | 'reject' | 'reverse' }) =>
      apiPost(`/inventory/adjustments/${id}/decision`, { decision }),
    onSuccess: (_, vars) => {
      toast.success(`Adjustment ${vars.decision}d`);
      setViewing(null);
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Decision failed', err.message),
  });

  const columns: DataTableColumn<StockAdjustmentRecord>[] = [
    {
      key: 'adjustmentNumber',
      header: 'Adjustment #',
      exportValue: (r) => r.adjustmentNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.adjustmentNumber}</span>,
    },
    {
      key: 'itemName',
      header: 'Item & Warehouse',
      exportValue: (r) => `${r.itemSku} - ${r.itemName}`,
      render: (r) => (
        <div>
          <p className="font-medium">
            <span className="font-mono text-xs">{r.itemSku}</span> — {r.itemName}
          </p>
          <p className="text-xs text-muted-foreground">{r.warehouseName}</p>
        </div>
      ),
    },
    {
      key: 'variance',
      header: 'System -> Physical (Diff)',
      exportValue: (r) => `${r.systemQuantity} -> ${r.physicalQuantity} (${r.differenceQuantity})`,
      render: (r) => {
        const diff = Number(r.differenceQuantity);
        return (
          <div className="font-mono text-xs">
            {r.systemQuantity} → {r.physicalQuantity}{' '}
            <span className={diff >= 0 ? 'font-semibold text-emerald-700' : 'font-semibold text-destructive'}>
              ({diff >= 0 ? `+${r.differenceQuantity}` : r.differenceQuantity})
            </span>
          </div>
        );
      },
    },
    {
      key: 'reasonCode',
      header: 'Reason',
      exportValue: (r) => ADJUSTMENT_REASON_LABELS[r.reasonCode],
      render: (r) => <span className="text-xs">{ADJUSTMENT_REASON_LABELS[r.reasonCode]}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => formatStatusLabel(r.status),
      render: (r) => <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge>,
    },
  ];

  const canApprove = hasAnyPerm(hasPermission, ['inventory.approve', 'inventory.write']);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stock Adjustments"
        description="Audited physical vs system stock reconciliations with approval gates and compensating ledger reversals."
        actions={
          hasAnyPerm(hasPermission, ['inventory.adjustment.manage', 'inventory.write']) ? (
            <Button type="button" onClick={() => setOpenCreate(true)}>
              <Plus className="h-4 w-4" />
              New Stock Adjustment
            </Button>
          ) : null
        }
      />

      <DataTable
        data={adjQuery.data?.data ?? []}
        columns={columns}
        isLoading={adjQuery.isLoading}
        isFetching={adjQuery.isFetching}
        isError={adjQuery.isError}
        errorMessage={adjQuery.error?.message}
        onRetry={() => void adjQuery.refetch()}
        onRefresh={() => void adjQuery.refetch()}
        searchPlaceholder="Search adjustment #, SKU, warehouse..."
        filterConfig={
          [
            {
              key: 'status',
              label: 'Status',
              type: 'select',
              allLabel: 'All Statuses',
              options: INVENTORY_ADJUSTMENT_STATUSES.map((s) => ({
                value: s,
                label: formatStatusLabel(s),
              })),
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        rowActions={[
          { label: 'View Details', onClick: (r) => setViewing(r) },
          {
            label: 'Approve',
            onClick: (r) => decideMutation.mutate({ id: r.id, decision: 'approve' }),
            disabled: (r) => !(canApprove && r.status === 'pending_approval'),
          },
          {
            label: 'Reject',
            onClick: (r) => decideMutation.mutate({ id: r.id, decision: 'reject' }),
            disabled: (r) => !(canApprove && r.status === 'pending_approval'),
          },
          {
            label: 'Reverse Adjustment',
            onClick: (r) => decideMutation.mutate({ id: r.id, decision: 'reverse' }),
            disabled: (r) => !(canApprove && r.status === 'approved'),
          },
        ]}
        exportFilename="revotek-stock-adjustments"
        emptyTitle="No stock adjustments recorded"
        emptyDescription="Submit a cycle-count adjustment whenever physical warehouse stock differs from system balance."
      />

      <Dialog open={openCreate} onOpenChange={setOpenCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Stock Adjustment</DialogTitle>
            <DialogDescription>
              Never edits stock silently — posts an audited adjustment request and ledger movement upon approval.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((data) => createMutation.mutate(data))}
          >
            <SelectField
              control={form.control}
              name="warehouseId"
              label="Warehouse"
              required
              options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
            />
            <SelectField
              control={form.control}
              name="itemId"
              label="Item SKU"
              required
              options={itemsList.map((i) => ({ value: i.id, label: `${i.sku} - ${i.name}` }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField
                control={form.control}
                name="physicalQuantity"
                label="Physical Counted Qty"
                type="number"
                required
              />
              <SelectField
                control={form.control}
                name="reasonCode"
                label="Adjustment Reason"
                required
                options={INVENTORY_ADJUSTMENT_REASONS.map((r) => ({
                  value: r,
                  label: ADJUSTMENT_REASON_LABELS[r],
                }))}
              />
            </div>
            <TextInputField
              control={form.control}
              name="reasonNotes"
              label="Audit Justification"
              required
            />
            {canApprove && (
              <CheckboxField control={form.control} name="autoApproveNow" label="Approve & Post Immediately" />
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenCreate(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Submitting...' : 'Submit Adjustment'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.adjustmentNumber} — Stock Adjustment` : 'Adjustment'}
        sections={
          viewing
            ? [
                {
                  title: 'Variance Details',
                  fields: [
                    { label: 'Adjustment #', value: viewing.adjustmentNumber },
                    { label: 'Warehouse', value: viewing.warehouseName },
                    { label: 'Item', value: `${viewing.itemSku} — ${viewing.itemName}` },
                    { label: 'System Qty', value: viewing.systemQuantity },
                    { label: 'Physical Qty', value: viewing.physicalQuantity },
                    { label: 'Difference', value: viewing.differenceQuantity },
                    { label: 'Reason', value: ADJUSTMENT_REASON_LABELS[viewing.reasonCode] },
                    { label: 'Audit Notes', value: viewing.reasonNotes },
                    { label: 'Status', value: formatStatusLabel(viewing.status) },
                  ],
                },
              ]
            : []
        }
      >
        {viewing && canApprove ? (
          <div className="mt-4 flex gap-2 border-t pt-4">
            {viewing.status === 'pending_approval' && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => decideMutation.mutate({ id: viewing.id, decision: 'reject' })}
                >
                  <XCircle className="mr-1 h-4 w-4" /> Reject
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => decideMutation.mutate({ id: viewing.id, decision: 'approve' })}
                >
                  <CheckCircle2 className="mr-1 h-4 w-4" /> Approve
                </Button>
              </>
            )}
            {viewing.status === 'approved' && (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => decideMutation.mutate({ id: viewing.id, decision: 'reverse' })}
              >
                <RotateCcw className="mr-1 h-4 w-4" /> Reverse Adjustment
              </Button>
            )}
          </div>
        ) : null}
      </RecordDetailDialog>
    </div>
  );
}
