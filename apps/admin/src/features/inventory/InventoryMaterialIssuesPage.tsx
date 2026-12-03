import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createMaterialIssueSchema,
  INVENTORY_ISSUE_STATUSES,
  INVENTORY_ISSUE_TYPES,
  type CreateMaterialIssueInput,
  type EmployeeItem,
  type InventoryItemRecord,
  type MaterialIssueRecord,
  type TaskItem,
  type WarehouseItem,
} from '@revotek/shared';

interface CustomerLookup {
  id: string;
  customerCode: string;
  companyName: string;
}

interface AmcLookup {
  id: string;
  contractNumber: string;
  customerName: string;
}
import { Check, CheckCircle2, FileDown, Plus, Send, Trash2, XCircle } from 'lucide-react';
import { type Resolver, useFieldArray, useForm } from 'react-hook-form';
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
import { apiGet, apiGetBlob, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { formatStatusLabel, hasAnyPerm, ISSUE_TYPE_LABELS, statusBadgeVariant } from './inventory-helpers';

export function InventoryMaterialIssuesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [openCreate, setOpenCreate] = React.useState(false);
  const [viewing, setViewing] = React.useState<MaterialIssueRecord | null>(null);
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    status: 'all',
    warehouseId: 'all',
  });

  const issuesQuery = useQuery({
    queryKey: ['inventory', 'material-issues', filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<MaterialIssueRecord[]>(
        '/inventory/material-issues',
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
  const itemsQuery = useQuery({
    queryKey: ['inventory', 'items-lookup'],
    enabled: openCreate,
    queryFn: () => apiGet<InventoryItemRecord[]>('/inventory/items', { pageSize: 200 }),
  });
  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees-lookup'],
    enabled: openCreate,
    queryFn: () => apiGet<EmployeeItem[]>('/employees', { pageSize: 200 }),
  });
  const customersQuery = useQuery({
    queryKey: ['customers', 'lookup'],
    enabled: openCreate,
    queryFn: () => apiGet<CustomerLookup[]>('/customers', { pageSize: 200 }),
  });
  const tasksQuery = useQuery({
    queryKey: ['tasks', 'lookup-issues'],
    enabled: openCreate,
    queryFn: () => apiGet<TaskItem[]>('/tasks', { pageSize: 100 }),
  });
  const amcQuery = useQuery({
    queryKey: ['amc', 'lookup-issues'],
    enabled: openCreate,
    queryFn: () => apiGet<AmcLookup[]>('/amc/contracts', { pageSize: 100 }),
  });

  const warehouses = React.useMemo(
    () => (warehousesQuery.data?.data ?? []).filter((w) => w.isActive),
    [warehousesQuery.data],
  );
  const itemsList = React.useMemo(
    () => (itemsQuery.data?.data ?? []).filter((i) => i.isActive),
    [itemsQuery.data],
  );
  const employees = React.useMemo(() => employeesQuery.data?.data ?? [], [employeesQuery.data]);
  const customers = React.useMemo(() => customersQuery.data?.data ?? [], [customersQuery.data]);
  const tasks = React.useMemo(() => tasksQuery.data?.data ?? [], [tasksQuery.data]);
  const amcs = React.useMemo(() => amcQuery.data?.data ?? [], [amcQuery.data]);

  const form = useForm<CreateMaterialIssueInput>({
    resolver: zodResolver(createMaterialIssueSchema) as unknown as Resolver<CreateMaterialIssueInput>,
    defaultValues: {
      issueType: 'technician',
      issueDate: new Date().toISOString().slice(0, 10),
      warehouseId: '',
      employeeId: null,
      customerId: null,
      taskId: null,
      amcContractId: null,
      purpose: '',
      remarks: '',
      autoIssueNow: false,
      items: [{ itemId: '', requestedQuantity: 1, serialNumber: '', batchNumber: '', remarks: '' }],
    },
  });

  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' });

  const createMutation = useMutation({
    mutationFn: (payload: CreateMaterialIssueInput) =>
      apiPost('/inventory/material-issues', payload),
    onSuccess: () => {
      toast.success('Material issue created');
      setOpenCreate(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Issue creation failed', err.message),
  });

  const decideMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' | 'issue' }) =>
      apiPost(`/inventory/material-issues/${id}/decision`, { decision }),
    onSuccess: (_, vars) => {
      toast.success(`Material issue ${vars.decision === 'issue' ? 'dispatched' : vars.decision}`);
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Action failed', err.message),
  });

  const ackMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/inventory/material-issues/${id}/acknowledge`, {}),
    onSuccess: () => {
      toast.success('Material receipt acknowledged');
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Acknowledgement failed', err.message),
  });

  const downloadSlip = async (r: MaterialIssueRecord) => {
    try {
      const file = await apiGetBlob(`/inventory/material-issues/${r.id}/slip`);
      const url = URL.createObjectURL(file.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.filename || `${r.issueNumber}_Material_Issue_Slip.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error('PDF Download failed', (err as Error).message);
    }
  };

  const columns: DataTableColumn<MaterialIssueRecord>[] = [
    {
      key: 'issueNumber',
      header: 'Issue #',
      exportValue: (r) => r.issueNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.issueNumber}</span>,
    },
    {
      key: 'issueType',
      header: 'Type & Purpose',
      exportValue: (r) => `${ISSUE_TYPE_LABELS[r.issueType]} - ${r.purpose}`,
      render: (r) => (
        <div>
          <p className="font-medium">{ISSUE_TYPE_LABELS[r.issueType]}</p>
          <p className="line-clamp-1 text-xs text-muted-foreground">{r.purpose}</p>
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
      key: 'employeeName',
      header: 'Recipient / Site / Ref',
      exportValue: (r) => r.employeeName || r.customerName || '—',
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.employeeName || 'Store Dispatch'}</p>
          <p className="text-muted-foreground">
            {[r.customerName, r.siteName, r.taskNumber, r.amcContractNumber].filter(Boolean).join(' • ') || 'Internal'}
          </p>
        </div>
      ),
    },
    {
      key: 'issueDate',
      header: 'Date',
      exportValue: (r) => r.issueDate,
      render: (r) => <span className="font-mono text-xs">{r.issueDate}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => formatStatusLabel(r.status),
      render: (r) => <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge>,
    },
  ];

  const canApproveOrDispatch = hasAnyPerm(hasPermission, [
    'inventory.approve',
    'inventory.material.issue',
    'inventory.write',
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Material Issue"
        description="Issue elevator spare parts & consumables to technicians, AMC jobs, installations, and sites with approval & acknowledgement slip."
        actions={
          hasAnyPerm(hasPermission, ['inventory.material.issue', 'inventory.write', 'tasks.materials.request']) ? (
            <Button type="button" onClick={() => setOpenCreate(true)}>
              <Plus className="h-4 w-4" />
              New Material Issue
            </Button>
          ) : null
        }
      />

      <DataTable
        data={issuesQuery.data?.data ?? []}
        columns={columns}
        isLoading={issuesQuery.isLoading}
        isFetching={issuesQuery.isFetching}
        isError={issuesQuery.isError}
        errorMessage={issuesQuery.error?.message}
        onRetry={() => void issuesQuery.refetch()}
        onRefresh={() => void issuesQuery.refetch()}
        searchPlaceholder="Search issue #, employee, site, task..."
        filterConfig={
          [
            {
              key: 'status',
              label: 'Status',
              type: 'select',
              allLabel: 'All Statuses',
              options: INVENTORY_ISSUE_STATUSES.map((s) => ({ value: s, label: formatStatusLabel(s) })),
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
            label: 'View Details',
            onClick: (r) => setViewing(r),
          },
          {
            label: 'Approve',
            onClick: (r) => decideMutation.mutate({ id: r.id, decision: 'approved' }),
            disabled: (r) => !(canApproveOrDispatch && r.status === 'requested'),
          },
          {
            label: 'Dispatch Issue',
            onClick: (r) => decideMutation.mutate({ id: r.id, decision: 'issue' }),
            disabled: (r) => !(canApproveOrDispatch && (r.status === 'requested' || r.status === 'approved')),
          },
          {
            label: 'Reject',
            onClick: (r) => decideMutation.mutate({ id: r.id, decision: 'rejected' }),
            disabled: (r) => !(canApproveOrDispatch && r.status === 'requested'),
          },
          {
            label: 'Acknowledge Receipt',
            onClick: (r) => ackMutation.mutate(r.id),
            disabled: (r) => !(r.status === 'issued' && !r.acknowledgedAt),
          },
          {
            label: 'Download Slip PDF',
            onClick: (r) => void downloadSlip(r),
          },
        ]}
        exportFilename="revotek-material-issues"
        emptyTitle="No material issues yet"
        emptyDescription="Create a Material Issue request or dispatch parts directly to a technician or site."
      />

      <Dialog open={openCreate} onOpenChange={setOpenCreate}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Material Issue</DialogTitle>
            <DialogDescription>
              Assign spare parts from a warehouse to a technician, site, AMC contract, or task.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((data) =>
              createMutation.mutate({
                ...data,
                employeeId: data.employeeId || null,
                customerId: data.customerId || null,
                taskId: data.taskId || null,
                amcContractId: data.amcContractId || null,
              }),
            )}
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <SelectField
                control={form.control}
                name="issueType"
                label="Issue Type"
                required
                options={INVENTORY_ISSUE_TYPES.map((t) => ({ value: t, label: ISSUE_TYPE_LABELS[t] }))}
              />
              <SelectField
                control={form.control}
                name="warehouseId"
                label="Source Warehouse"
                required
                options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
              />
              <TextInputField control={form.control} name="issueDate" label="Issue Date" type="date" required />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="employeeId"
                label="Technician / Employee (Optional)"
                options={employees.map((e) => ({
                  value: e.id,
                  label: `${e.employeeCode} - ${e.fullName}`,
                }))}
              />
              <SelectField
                control={form.control}
                name="customerId"
                label="Customer (Optional)"
                options={customers.map((c) => ({
                  value: c.id,
                  label: `${c.customerCode} - ${c.companyName}`,
                }))}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="taskId"
                label="Linked Task / Breakdown (Optional)"
                options={tasks.map((t) => ({
                  value: t.id,
                  label: `${t.taskNumber} - ${t.title}`,
                }))}
              />
              <SelectField
                control={form.control}
                name="amcContractId"
                label="Linked AMC Contract (Optional)"
                options={amcs.map((a) => ({
                  value: a.id,
                  label: `${a.contractNumber} - ${a.customerName}`,
                }))}
              />
            </div>

            <TextInputField control={form.control} name="purpose" label="Purpose / Work Description" required />

            <div className="space-y-2 rounded-lg border p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Items to Issue</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    append({ itemId: '', requestedQuantity: 1, serialNumber: '', batchNumber: '', remarks: '' })
                  }
                >
                  <Plus className="mr-1 h-3 w-3" /> Add Item
                </Button>
              </div>
              {fields.map((field, idx) => (
                <div key={field.id} className="grid items-end gap-2 sm:grid-cols-6">
                  <div className="sm:col-span-3">
                    <SelectField
                      control={form.control}
                      name={`items.${idx}.itemId`}
                      label="Spare Part / SKU"
                      required
                      options={itemsList.map((i) => ({
                        value: i.id,
                        label: `${i.sku} - ${i.name} (Avail: ${i.totalAvailable ?? i.totalOnHand})`,
                      }))}
                    />
                  </div>
                  <TextInputField
                    control={form.control}
                    name={`items.${idx}.requestedQuantity`}
                    label="Qty"
                    type="number"
                    required
                  />
                  <TextInputField
                    control={form.control}
                    name={`items.${idx}.serialNumber`}
                    label="Serial #"
                  />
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

            {canApproveOrDispatch && (
              <CheckboxField
                control={form.control}
                name="autoIssueNow"
                label="Approve & Dispatch Immediately (Deducts Stock Now)"
              />
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenCreate(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Saving...' : 'Submit Material Issue'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.issueNumber} — Material Issue` : 'Material Issue'}
        sections={
          viewing
            ? [
                {
                  title: 'Dispatch Metadata',
                  fields: [
                    { label: 'Issue #', value: viewing.issueNumber },
                    { label: 'Type', value: ISSUE_TYPE_LABELS[viewing.issueType] },
                    { label: 'Warehouse', value: viewing.warehouseName },
                    { label: 'Recipient', value: viewing.employeeName || '—' },
                    { label: 'Customer / Site', value: [viewing.customerName, viewing.siteName].filter(Boolean).join(' • ') || '—' },
                    { label: 'Task / AMC', value: [viewing.taskNumber, viewing.amcContractNumber].filter(Boolean).join(' • ') || '—' },
                    { label: 'Status', value: formatStatusLabel(viewing.status) },
                    { label: 'Purpose', value: viewing.purpose },
                  ],
                },
                {
                  title: 'Line Items Accounting (Issued vs Used vs Returned vs Damaged)',
                  fields: viewing.items.map((l) => ({
                    label: `${l.itemSku} — ${l.itemName}`,
                    value: `Req ${l.requestedQuantity} | Iss ${l.issuedQuantity} | Used ${l.usedQuantity} | Ret ${l.returnedQuantity} | Dmg ${l.damagedQuantity}`,
                  })),
                },
              ]
            : []
        }
      >
        {viewing ? (
          <div className="mt-4 flex flex-wrap gap-2 border-t pt-4">
            {canApproveOrDispatch && viewing.status === 'requested' && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => decideMutation.mutate({ id: viewing.id, decision: 'approved' })}
                >
                  <Check className="mr-1 h-4 w-4" /> Approve
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => decideMutation.mutate({ id: viewing.id, decision: 'rejected' })}
                >
                  <XCircle className="mr-1 h-4 w-4" /> Reject
                </Button>
              </>
            )}
            {canApproveOrDispatch && (viewing.status === 'requested' || viewing.status === 'approved') && (
              <Button
                type="button"
                size="sm"
                onClick={() => decideMutation.mutate({ id: viewing.id, decision: 'issue' })}
              >
                <Send className="mr-1 h-4 w-4" /> Dispatch Issue
              </Button>
            )}
            {viewing.status === 'issued' && !viewing.acknowledgedAt && (
              <Button type="button" size="sm" onClick={() => ackMutation.mutate(viewing.id)}>
                <CheckCircle2 className="mr-1 h-4 w-4" /> Acknowledge Receipt
              </Button>
            )}
            <Button type="button" size="sm" variant="outline" onClick={() => void downloadSlip(viewing)}>
              <FileDown className="mr-1 h-4 w-4" /> Slip PDF
            </Button>
          </div>
        ) : null}
      </RecordDetailDialog>
    </div>
  );
}
