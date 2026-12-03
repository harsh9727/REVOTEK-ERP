import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createGrnDraftOrPostSchema,
  INVENTORY_GRN_STATUSES,
  type CreateGrnDraftOrPostInput,
  type GrnDetailRecord,
  type WarehouseItem,
} from '@revotek/shared';
import { CheckCircle2, ClipboardCheck, Plus, XCircle } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import {
  DataTable,
  type DataTableColumn,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { CheckboxField, SelectField, TextInputField } from '@/components/shared/FormFields';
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

interface PoSummary {
  id: string;
  poNumber: string;
  supplierName?: string;
  status: string;
  items: Array<{
    id: string;
    itemId: string;
    itemSku?: string;
    itemName?: string;
    orderedQuantity: string;
    receivedQuantity: string;
  }>;
}

export function InventoryGrnPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [openCreate, setOpenCreate] = React.useState(false);
  const [inspecting, setInspecting] = React.useState<GrnDetailRecord | null>(null);
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    status: 'all',
    warehouseId: 'all',
  });

  const [verifyLines, setVerifyLines] = React.useState<
    Array<{
      grnItemId: string;
      itemSku: string;
      itemName: string;
      receivedQuantity: number;
      acceptedQuantity: number;
      rejectedQuantity: number;
      damagedQuantity: number;
    }>
  >([]);
  const [verifyRemarks, setVerifyRemarks] = React.useState('');

  const grnQuery = useQuery({
    queryKey: ['inventory', 'grn', filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<GrnDetailRecord[]>(
        '/inventory/grn',
        {
          status:
            typeof filterValues.status === 'string' && filterValues.status !== 'all'
              ? filterValues.status
              : undefined,
          warehouseId:
            typeof filterValues.warehouseId === 'string' && filterValues.warehouseId !== 'all'
              ? filterValues.warehouseId
              : undefined,
        },
        { signal },
      ),
  });

  const warehousesQuery = useQuery({
    queryKey: ['inventory', 'warehouses'],
    queryFn: () => apiGet<WarehouseItem[]>('/inventory/warehouses'),
  });

  const poQuery = useQuery({
    queryKey: ['purchases', 'orders-for-grn'],
    enabled: openCreate,
    queryFn: () => apiGet<PoSummary[]>('/purchases/orders'),
  });

  const warehouses = React.useMemo(
    () => (warehousesQuery.data?.data ?? []).filter((w) => w.isActive),
    [warehousesQuery.data],
  );

  const openPos = React.useMemo(
    () =>
      (poQuery.data?.data ?? []).filter(
        (p) => p.status === 'approved' || p.status === 'partially_received',
      ),
    [poQuery.data],
  );

  const form = useForm<CreateGrnDraftOrPostInput>({
    resolver: zodResolver(createGrnDraftOrPostSchema) as unknown as Resolver<CreateGrnDraftOrPostInput>,
    defaultValues: {
      purchaseOrderId: '',
      warehouseId: '',
      receivedDate: new Date().toISOString().slice(0, 10),
      challanNumber: '',
      invoiceReference: '',
      warrantySummary: '',
      notes: '',
      verifyImmediately: false,
      allowOverReceiptException: false,
      items: [],
    },
  });

  const selectedPoId = form.watch('purchaseOrderId');
  const poLineValues = form.watch('items');

  React.useEffect(() => {
    const po = openPos.find((p) => p.id === selectedPoId);
    if (!po) return;
    const remainingLines = po.items
      .map((line) => {
        const rem = Math.max(0, Number(line.orderedQuantity) - Number(line.receivedQuantity));
        return rem > 0
          ? {
              purchaseOrderItemId: line.id,
              receivedQuantity: rem,
              acceptedQuantity: rem,
              rejectedQuantity: 0,
              damagedQuantity: 0,
              batchNumber: '',
              serialNumbers: [],
              remarks: '',
            }
          : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    form.setValue('items', remainingLines);
  }, [selectedPoId, openPos, form]);

  const createGrnMutation = useMutation({
    mutationFn: (payload: CreateGrnDraftOrPostInput) => apiPost('/inventory/grn', payload),
    onSuccess: () => {
      toast.success('GRN recorded successfully');
      setOpenCreate(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('GRN creation failed', err.message),
  });

  const verifyMutation = useMutation({
    mutationFn: ({
      grnId,
      decision,
    }: {
      grnId: string;
      decision: 'verify_and_post' | 'reject';
    }) =>
      apiPost(`/inventory/grn/${grnId}/verify`, {
        decision,
        remarks: verifyRemarks || undefined,
        items:
          decision === 'verify_and_post'
            ? verifyLines.map((l) => ({
                grnItemId: l.grnItemId,
                acceptedQuantity: l.acceptedQuantity,
                rejectedQuantity: l.rejectedQuantity,
                damagedQuantity: l.damagedQuantity,
              }))
            : undefined,
      }),
    onSuccess: (_, vars) => {
      toast.success(
        vars.decision === 'verify_and_post'
          ? 'GRN verified and posted to warehouse ledger'
          : 'GRN rejected',
      );
      setInspecting(null);
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Verification failed', err.message),
  });

  const openVerificationModal = (grn: GrnDetailRecord) => {
    setInspecting(grn);
    setVerifyRemarks('');
    setVerifyLines(
      grn.items.map((item) => ({
        grnItemId: item.id,
        itemSku: item.itemSku,
        itemName: item.itemName,
        receivedQuantity: Number(item.receivedQuantity),
        acceptedQuantity: Number(item.acceptedQuantity || item.receivedQuantity),
        rejectedQuantity: Number(item.rejectedQuantity || 0),
        damagedQuantity: Number(item.damagedQuantity || 0),
      })),
    );
  };

  const columns: DataTableColumn<GrnDetailRecord>[] = [
    {
      key: 'grnNumber',
      header: 'GRN #',
      exportValue: (r) => r.grnNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.grnNumber}</span>,
    },
    {
      key: 'poNumber',
      header: 'PO # & Supplier',
      exportValue: (r) => `${r.poNumber} - ${r.supplierName}`,
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold">{r.poNumber}</p>
          <p className="text-xs text-muted-foreground">{r.supplierName}</p>
        </div>
      ),
    },
    {
      key: 'warehouseName',
      header: 'Warehouse',
      exportValue: (r) => r.warehouseName,
      render: (r) => r.warehouseName,
    },
    {
      key: 'receivedDate',
      header: 'Received Date',
      exportValue: (r) => r.receivedDate,
      render: (r) => <span className="font-mono text-xs">{r.receivedDate}</span>,
    },
    {
      key: 'itemsCount',
      header: 'Lines',
      exportValue: (r) => r.items.length,
      render: (r) => <Badge variant="outline">{r.items.length} item(s)</Badge>,
    },
    {
      key: 'status',
      header: 'Verification Status',
      exportValue: (r) => formatStatusLabel(r.status),
      render: (r) => <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge>,
    },
  ];

  const selectedPo = openPos.find((p) => p.id === selectedPoId);
  const canVerify = hasAnyPerm(hasPermission, ['inventory.grn.manage', 'inventory.approve', 'inventory.write']);

  return (
    <div className="space-y-6">
      <PageHeader
        title="GRN & Store Receipt"
        description="Receive goods against approved Purchase Orders, record QA acceptance vs damaged/rejected counts, and verify into store stock."
        actions={
          hasAnyPerm(hasPermission, ['inventory.grn.manage', 'inventory.write', 'purchases.approve']) ? (
            <Button type="button" onClick={() => setOpenCreate(true)}>
              <Plus className="h-4 w-4" />
              Create GRN
            </Button>
          ) : null
        }
      />

      <DataTable
        data={grnQuery.data?.data ?? []}
        columns={columns}
        isLoading={grnQuery.isLoading}
        isFetching={grnQuery.isFetching}
        isError={grnQuery.isError}
        errorMessage={grnQuery.error?.message}
        onRetry={() => void grnQuery.refetch()}
        onRefresh={() => void grnQuery.refetch()}
        searchPlaceholder="Search GRN #, PO #, supplier, challan..."
        filterConfig={
          [
            {
              key: 'status',
              label: 'Status',
              type: 'select',
              allLabel: 'All Statuses',
              options: INVENTORY_GRN_STATUSES.map((s) => ({ value: s, label: formatStatusLabel(s) })),
            },
            {
              key: 'warehouseId',
              label: 'Warehouse',
              type: 'select',
              allLabel: 'All Warehouses',
              options: warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` })),
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        rowActions={[
          {
            label: 'Inspect / Verify',
            onClick: (r) => openVerificationModal(r),
            disabled: (r) =>
              !(canVerify && (r.status === 'pending_verification' || r.status === 'draft')),
          },
          {
            label: 'View Details',
            onClick: (r) => openVerificationModal(r),
          },
        ]}
        exportFilename="revotek-inventory-grns"
        emptyTitle="No GRN entries yet"
        emptyDescription="Create a Goods Receipt Note against an approved Purchase Order."
      />

      <Dialog open={openCreate} onOpenChange={setOpenCreate}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Goods Receipt Note (GRN)</DialogTitle>
            <DialogDescription>
              Link an approved PO, enter challan/invoice details, and post as pending QA or verified immediately.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((data) => createGrnMutation.mutate(data))}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="purchaseOrderId"
                label="Approved Purchase Order"
                required
                options={openPos.map((p) => ({
                  value: p.id,
                  label: `${p.poNumber} (${p.supplierName ?? 'Supplier'})`,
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
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="receivedDate" label="Received Date" type="date" required />
              <TextInputField control={form.control} name="challanNumber" label="Delivery Challan #" />
              <TextInputField control={form.control} name="invoiceReference" label="Supplier Invoice Ref" />
            </div>

            {selectedPo && poLineValues.length > 0 && (
              <div className="space-y-2 rounded-lg border p-3">
                <p className="text-xs font-semibold uppercase text-muted-foreground">PO Line Quantities</p>
                {poLineValues.map((line, idx) => {
                  const poLine = selectedPo.items.find((i) => i.id === line.purchaseOrderItemId);
                  return (
                    <div key={line.purchaseOrderItemId} className="grid items-center gap-2 border-b pb-2 sm:grid-cols-4 last:border-b-0">
                      <div className="sm:col-span-2 text-xs">
                        <p className="font-medium">{poLine?.itemName ?? 'PO Item'}</p>
                        <p className="text-muted-foreground">
                          Ordered: {poLine?.orderedQuantity} | Previously Received: {poLine?.receivedQuantity}
                        </p>
                      </div>
                      <TextInputField
                        control={form.control}
                        name={`items.${idx}.receivedQuantity`}
                        label="Receive Qty"
                        type="number"
                        required
                      />
                      <TextInputField
                        control={form.control}
                        name={`items.${idx}.batchNumber`}
                        label="Batch #"
                      />
                    </div>
                  );
                })}
              </div>
            )}

            <TextInputField control={form.control} name="notes" label="Inspection / Transport Notes" />
            <div className="flex flex-wrap gap-6">
              <CheckboxField
                control={form.control}
                name="verifyImmediately"
                label="Verify QA & Post Accepted Stock Immediately"
              />
              <CheckboxField
                control={form.control}
                name="allowOverReceiptException"
                label="Allow Over-Receipt Exception (Manager)"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenCreate(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createGrnMutation.isPending}>
                {createGrnMutation.isPending ? 'Submitting...' : 'Submit GRN'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(inspecting)} onOpenChange={(o) => !o && setInspecting(null)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5" />
              {inspecting ? `${inspecting.grnNumber} — QA Verification` : 'GRN Details'}
            </DialogTitle>
            <DialogDescription>
              {inspecting
                ? `PO ${inspecting.poNumber} | Warehouse: ${inspecting.warehouseName} | Accepted Qty adds to sellable stock; Damaged Qty goes to quarantine.`
                : ''}
            </DialogDescription>
          </DialogHeader>

          {inspecting && (
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-900 text-left text-xs uppercase text-white">
                      <th className="px-3 py-2">Item</th>
                      <th className="px-3 py-2 text-right">Received</th>
                      <th className="px-3 py-2 text-right">Accepted</th>
                      <th className="px-3 py-2 text-right">Damaged</th>
                      <th className="px-3 py-2 text-right">Rejected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {verifyLines.map((line, i) => (
                      <tr key={line.grnItemId} className="border-b last:border-b-0">
                        <td className="px-3 py-2">
                          <span className="font-mono text-xs">{line.itemSku}</span> — {line.itemName}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">{line.receivedQuantity}</td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            className="w-20 rounded border px-2 py-1 text-right font-mono text-xs"
                            value={line.acceptedQuantity}
                            disabled={inspecting.status !== 'pending_verification' && inspecting.status !== 'draft'}
                            onChange={(e) => {
                              const next = [...verifyLines];
                              next[i] = { ...line, acceptedQuantity: Number(e.target.value) };
                              setVerifyLines(next);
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
                            disabled={inspecting.status !== 'pending_verification' && inspecting.status !== 'draft'}
                            onChange={(e) => {
                              const next = [...verifyLines];
                              next[i] = { ...line, damagedQuantity: Number(e.target.value) };
                              setVerifyLines(next);
                            }}
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            className="w-20 rounded border px-2 py-1 text-right font-mono text-xs"
                            value={line.rejectedQuantity}
                            disabled={inspecting.status !== 'pending_verification' && inspecting.status !== 'draft'}
                            onChange={(e) => {
                              const next = [...verifyLines];
                              next[i] = { ...line, rejectedQuantity: Number(e.target.value) };
                              setVerifyLines(next);
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {(inspecting.status === 'pending_verification' || inspecting.status === 'draft') && canVerify && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium">QA Remarks</label>
                    <input
                      type="text"
                      className="w-full rounded-md border px-3 py-2 text-sm"
                      placeholder="Inspection notes, supplier discrepancy remarks..."
                      value={verifyRemarks}
                      onChange={(e) => setVerifyRemarks(e.target.value)}
                    />
                  </div>
                  <DialogFooter className="gap-2">
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={verifyMutation.isPending}
                      onClick={() =>
                        verifyMutation.mutate({ grnId: inspecting.id, decision: 'reject' })
                      }
                    >
                      <XCircle className="mr-1.5 h-4 w-4" />
                      Reject Challan
                    </Button>
                    <Button
                      type="button"
                      disabled={verifyMutation.isPending}
                      onClick={() =>
                        verifyMutation.mutate({ grnId: inspecting.id, decision: 'verify_and_post' })
                      }
                    >
                      <CheckCircle2 className="mr-1.5 h-4 w-4" />
                      Verify & Post to Stock
                    </Button>
                  </DialogFooter>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
