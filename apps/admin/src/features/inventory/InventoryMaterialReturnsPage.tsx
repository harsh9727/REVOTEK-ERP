import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createMaterialReturnSchema,
  INVENTORY_RETURN_CONDITIONS,
  INVENTORY_RETURN_STATUSES,
  type CreateMaterialReturnInput,
  type MaterialIssueRecord,
  type MaterialReturnRecord,
  type WarehouseItem,
} from '@revotek/shared';
import { CheckCircle2, Plus, XCircle } from 'lucide-react';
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
  formatStatusLabel,
  hasAnyPerm,
  RETURN_CONDITION_LABELS,
  statusBadgeVariant,
} from './inventory-helpers';

export function InventoryMaterialReturnsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [openCreate, setOpenCreate] = React.useState(false);
  const [viewing, setViewing] = React.useState<MaterialReturnRecord | null>(null);
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({ status: 'all' });

  const returnsQuery = useQuery({
    queryKey: ['inventory', 'material-returns', filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<MaterialReturnRecord[]>(
        '/inventory/material-returns',
        {
          status:
            typeof filterValues.status === 'string' && filterValues.status !== 'all'
              ? filterValues.status
              : undefined,
        },
        { signal },
      ),
  });

  const issuesQuery = useQuery({
    queryKey: ['inventory', 'issues-for-return'],
    enabled: openCreate,
    queryFn: () => apiGet<MaterialIssueRecord[]>('/inventory/material-issues', { pageSize: 100 }),
  });

  const warehousesQuery = useQuery({
    queryKey: ['inventory', 'warehouses'],
    queryFn: () => apiGet<WarehouseItem[]>('/inventory/warehouses'),
  });

  const openIssues = React.useMemo(
    () =>
      (issuesQuery.data?.data ?? []).filter(
        (i) => i.status === 'issued' || i.status === 'acknowledged',
      ),
    [issuesQuery.data],
  );
  const warehouses = React.useMemo(
    () => (warehousesQuery.data?.data ?? []).filter((w) => w.isActive),
    [warehousesQuery.data],
  );

  const form = useForm<CreateMaterialReturnInput>({
    resolver: zodResolver(createMaterialReturnSchema) as unknown as Resolver<CreateMaterialReturnInput>,
    defaultValues: {
      materialIssueId: '',
      returnDate: new Date().toISOString().slice(0, 10),
      warehouseId: '',
      reason: '',
      remarks: '',
      verifyImmediately: false,
      items: [],
    },
  });

  const selectedIssueId = form.watch('materialIssueId');
  const lineItems = form.watch('items');
  const selectedIssue = openIssues.find((i) => i.id === selectedIssueId);

  React.useEffect(() => {
    if (!selectedIssue) return;
    form.setValue('warehouseId', selectedIssue.warehouseId);
    const lines = selectedIssue.items
      .map((item) => {
        const issued = Number(item.issuedQuantity);
        const alreadyAccounted =
          Number(item.usedQuantity) + Number(item.returnedQuantity) + Number(item.damagedQuantity);
        const rem = Math.max(0, issued - alreadyAccounted);
        return rem > 0
          ? {
              issueItemId: item.id,
              usedQuantity: 0,
              returnQuantity: rem,
              condition: 'good' as const,
              serialNumber: item.serialNumber ?? '',
              remarks: '',
            }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    form.setValue('items', lines);
  }, [selectedIssue, form]);

  const createMutation = useMutation({
    mutationFn: (payload: CreateMaterialReturnInput) =>
      apiPost('/inventory/material-returns', payload),
    onSuccess: () => {
      toast.success('Material return logged');
      setOpenCreate(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Return submission failed', err.message),
  });

  const verifyMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'verify' | 'reject' }) =>
      apiPost(`/inventory/material-returns/${id}/verify`, { decision }),
    onSuccess: (_, vars) => {
      toast.success(vars.decision === 'verify' ? 'Return verified & restocked' : 'Return rejected');
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Verification failed', err.message),
  });

  const columns: DataTableColumn<MaterialReturnRecord>[] = [
    {
      key: 'returnNumber',
      header: 'Return #',
      exportValue: (r) => r.returnNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.returnNumber}</span>,
    },
    {
      key: 'issueNumber',
      header: 'Against Issue #',
      exportValue: (r) => r.issueNumber,
      render: (r) => <span className="font-mono text-xs">{r.issueNumber}</span>,
    },
    {
      key: 'warehouseName',
      header: 'Return Store',
      exportValue: (r) => r.warehouseName,
      render: (r) => r.warehouseName,
    },
    {
      key: 'employeeName',
      header: 'Returned By',
      exportValue: (r) => r.employeeName || '—',
      render: (r) => r.employeeName || '—',
    },
    {
      key: 'returnDate',
      header: 'Date',
      exportValue: (r) => r.returnDate,
      render: (r) => <span className="font-mono text-xs">{r.returnDate}</span>,
    },
    {
      key: 'status',
      header: 'Verification',
      exportValue: (r) => formatStatusLabel(r.status),
      render: (r) => <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge>,
    },
  ];

  const canVerify = hasAnyPerm(hasPermission, ['inventory.approve', 'inventory.material.return', 'inventory.write']);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Material Return & Inspection"
        description="Account for used, unused good, damaged, or scrap parts returned from field sites against Material Issues."
        actions={
          hasAnyPerm(hasPermission, ['inventory.material.return', 'inventory.write', 'tasks.materials.request']) ? (
            <Button type="button" onClick={() => setOpenCreate(true)}>
              <Plus className="h-4 w-4" />
              Log Material Return
            </Button>
          ) : null
        }
      />

      <DataTable
        data={returnsQuery.data?.data ?? []}
        columns={columns}
        isLoading={returnsQuery.isLoading}
        isFetching={returnsQuery.isFetching}
        isError={returnsQuery.isError}
        errorMessage={returnsQuery.error?.message}
        onRetry={() => void returnsQuery.refetch()}
        onRefresh={() => void returnsQuery.refetch()}
        searchPlaceholder="Search return #, issue #, employee..."
        filterConfig={
          [
            {
              key: 'status',
              label: 'Status',
              type: 'select',
              allLabel: 'All Statuses',
              options: INVENTORY_RETURN_STATUSES.map((s) => ({ value: s, label: formatStatusLabel(s) })),
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        rowActions={[
          { label: 'View Details', onClick: (r) => setViewing(r) },
          {
            label: 'Verify & Restock',
            onClick: (r) => verifyMutation.mutate({ id: r.id, decision: 'verify' }),
            disabled: (r) => !(canVerify && r.status === 'pending_verification'),
          },
          {
            label: 'Reject',
            onClick: (r) => verifyMutation.mutate({ id: r.id, decision: 'reject' }),
            disabled: (r) => !(canVerify && r.status === 'pending_verification'),
          },
        ]}
        exportFilename="revotek-material-returns"
        emptyTitle="No material returns logged"
        emptyDescription="Return unused or faulty parts against any dispatched Material Issue."
      />

      <Dialog open={openCreate} onOpenChange={setOpenCreate}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Record Material Return</DialogTitle>
            <DialogDescription>
              Rule enforced: Used + Returned + Damaged cannot exceed original Issued Quantity.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((data) => createMutation.mutate(data))}
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <SelectField
                control={form.control}
                name="materialIssueId"
                label="Original Material Issue"
                required
                options={openIssues.map((i) => ({
                  value: i.id,
                  label: `${i.issueNumber} (${i.employeeName || i.warehouseName})`,
                }))}
              />
              <SelectField
                control={form.control}
                name="warehouseId"
                label="Return Warehouse"
                required
                options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
              />
              <TextInputField control={form.control} name="returnDate" label="Return Date" type="date" required />
            </div>

            {selectedIssue && lineItems.length > 0 && (
              <div className="space-y-2 rounded-lg border p-3">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Return Line Accounting</p>
                {lineItems.map((line, idx) => {
                  const issueLine = selectedIssue.items.find((l) => l.id === line.issueItemId);
                  return (
                    <div key={line.issueItemId} className="grid items-end gap-2 border-b pb-2 sm:grid-cols-5 last:border-b-0">
                      <div className="sm:col-span-2 text-xs">
                        <p className="font-medium">{issueLine?.itemName}</p>
                        <p className="text-muted-foreground">
                          Issued: {issueLine?.issuedQuantity} | Prior Used: {issueLine?.usedQuantity} | Prior Ret: {issueLine?.returnedQuantity}
                        </p>
                      </div>
                      <TextInputField control={form.control} name={`items.${idx}.usedQuantity`} label="Used Qty" type="number" />
                      <TextInputField control={form.control} name={`items.${idx}.returnQuantity`} label="Return Qty" type="number" />
                      <SelectField
                        control={form.control}
                        name={`items.${idx}.condition`}
                        label="Condition"
                        options={INVENTORY_RETURN_CONDITIONS.map((c) => ({
                          value: c,
                          label: RETURN_CONDITION_LABELS[c],
                        }))}
                      />
                    </div>
                  );
                })}
              </div>
            )}

            <TextInputField control={form.control} name="reason" label="Return Reason" required />
            {canVerify && (
              <CheckboxField
                control={form.control}
                name="verifyImmediately"
                label="Verify & Restock Immediately (Storekeeper)"
              />
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenCreate(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Saving...' : 'Submit Return'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.returnNumber} — Material Return` : 'Material Return'}
        sections={
          viewing
            ? [
                {
                  title: 'Return Summary',
                  fields: [
                    { label: 'Return #', value: viewing.returnNumber },
                    { label: 'Against Issue', value: viewing.issueNumber },
                    { label: 'Warehouse', value: viewing.warehouseName },
                    { label: 'Returned By', value: viewing.employeeName || '—' },
                    { label: 'Date', value: viewing.returnDate },
                    { label: 'Status', value: formatStatusLabel(viewing.status) },
                    { label: 'Reason', value: viewing.reason },
                  ],
                },
                {
                  title: 'Returned Items',
                  fields: viewing.items.map((l) => ({
                    label: `${l.itemSku} — ${l.itemName}`,
                    value: `Used: ${l.usedQuantity} | Returned: ${l.returnQuantity} (${RETURN_CONDITION_LABELS[l.condition]})`,
                  })),
                },
              ]
            : []
        }
      >
        {viewing && canVerify && viewing.status === 'pending_verification' ? (
          <div className="mt-4 flex gap-2 border-t pt-4">
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => verifyMutation.mutate({ id: viewing.id, decision: 'reject' })}
            >
              <XCircle className="mr-1 h-4 w-4" /> Reject
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => verifyMutation.mutate({ id: viewing.id, decision: 'verify' })}
            >
              <CheckCircle2 className="mr-1 h-4 w-4" /> Verify & Restock
            </Button>
          </div>
        ) : null}
      </RecordDetailDialog>
    </div>
  );
}
