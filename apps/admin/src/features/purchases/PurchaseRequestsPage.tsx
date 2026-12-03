import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createPurchaseRequestSchema,
  PR_STATUSES,
  PURCHASE_PRIORITIES,
  PURCHASE_REQUEST_TYPES,
  type CreatePurchaseRequestInput,
  type DepartmentItem,
  type InventoryItemRecord,
  type PurchaseRequestItem,
} from '@revotek/shared';
import { Plus, Trash2 } from 'lucide-react';
import { type Resolver, useFieldArray, useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import {
  DataTable,
  type DataTableColumn,
  type DataTableRowAction,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import {
  CheckboxField,
  DatePickerField,
  SelectField,
  TextInputField,
} from '@/components/shared/FormFields';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState, useRecordDownload } from '@/components/shared/useCrudHelpers';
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
import {
  formatInr,
  formatStatusLabel,
  hasAnyPerm,
  PR_TYPE_LABELS,
  statusBadgeVariant,
} from './purchase-helpers';
import { PurchaseRequestDetailDialog } from './PurchaseRequestDetailDialog';

export function PurchaseRequestsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<PurchaseRequestItem | null>(null);
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const handleRecordDownload = useRecordDownload();
  const deleteState = useConfirmDeleteState<PurchaseRequestItem>({
    buildUrl: (r) => `/purchases/requests/${r.id}`,
    invalidateKeys: [['purchases', 'requests']],
    successTitle: 'Purchase request deleted',
  });

  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    status: 'all',
    requestType: 'all',
  });

  const requestsQuery = useQuery({
    queryKey: ['purchases', 'requests', filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<PurchaseRequestItem[]>(
        '/purchases/requests',
        {
          status:
            typeof filterValues.status === 'string' && filterValues.status !== 'all'
              ? filterValues.status
              : undefined,
          requestType:
            typeof filterValues.requestType === 'string' && filterValues.requestType !== 'all'
              ? filterValues.requestType
              : undefined,
        },
        { signal },
      ),
  });

  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });
  const itemsQuery = useQuery({
    queryKey: ['inventory', 'items-pr'],
    enabled: open,
    queryFn: () => apiGet<InventoryItemRecord[]>('/inventory/items'),
  });

  const departments = React.useMemo(() => departmentsQuery.data?.data ?? [], [departmentsQuery.data]);
  const inventoryItems = React.useMemo(() => itemsQuery.data?.data ?? [], [itemsQuery.data]);

  const today = new Date().toISOString().slice(0, 10);
  const form = useForm<CreatePurchaseRequestInput>({
    resolver: zodResolver(createPurchaseRequestSchema) as unknown as Resolver<CreatePurchaseRequestInput>,
    defaultValues: {
      requestedDate: today,
      requiredByDate: today,
      departmentId: null,
      requestType: 'general_purchase',
      priority: 'medium',
      projectCode: '',
      projectName: '',
      estimatedBudget: 0,
      justification: '',
      notes: '',
      saveAsDraft: false,
      items: [{ itemId: null, itemName: '', requestedQuantity: 1, estimatedUnitCost: 0 }],
    },
  });

  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' });

  const createMutation = useMutation({
    mutationFn: (payload: CreatePurchaseRequestInput) =>
      editing
        ? apiPatch(`/purchases/requests/${editing.id}`, payload)
        : apiPost('/purchases/requests', payload),
    onSuccess: () => {
      toast.success(editing ? 'Purchase request updated' : 'Purchase request saved');
      setOpen(false);
      setEditing(null);
      form.reset({
        requestedDate: today,
        requiredByDate: today,
        departmentId: null,
        requestType: 'general_purchase',
        priority: 'medium',
        notes: '',
        saveAsDraft: false,
        items: [{ itemId: null, itemName: '', requestedQuantity: 1, estimatedUnitCost: 0 }],
      });
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const decisionMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) =>
      apiPatch(`/purchases/requests/${id}/decision`, { status: decision }),
    onSuccess: (_, vars) => {
      toast.success(`Purchase request ${vars.decision}`);
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Action failed', err.message),
  });

  const canCreate = hasAnyPerm(hasPermission, ['purchases.approve', 'purchase.request.create']);
  const canApprove = hasAnyPerm(hasPermission, ['purchases.approve', 'purchase.request.approve']);

  const columns: DataTableColumn<PurchaseRequestItem>[] = [
    {
      key: 'requestNumber',
      header: 'PR #',
      exportValue: (r) => r.requestNumber,
      render: (r) => (
        <button
          type="button"
          className="font-mono text-xs font-semibold text-primary hover:underline"
          onClick={() => setDetailId(r.id)}
        >
          {r.requestNumber}
        </button>
      ),
    },
    {
      key: 'type',
      header: 'Type & Priority',
      exportValue: (r) => r.requestType ?? 'general_purchase',
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{PR_TYPE_LABELS[r.requestType ?? 'general_purchase']}</p>
          <p className="text-muted-foreground">Priority: {(r.priority ?? 'medium').toUpperCase()}</p>
        </div>
      ),
    },
    {
      key: 'departmentName',
      header: 'Department / Project',
      exportValue: (r) => r.departmentName ?? 'General',
      render: (r) => (
        <div>
          <p>{r.departmentName || 'General'}</p>
          {r.projectName && <p className="text-xs text-muted-foreground">{r.projectName}</p>}
        </div>
      ),
    },
    {
      key: 'requiredByDate',
      header: 'Required By',
      exportValue: (r) => r.requiredByDate,
      render: (r) => <span className="font-mono text-xs">{r.requiredByDate}</span>,
    },
    {
      key: 'estimatedBudget',
      header: 'Est. Budget',
      exportValue: (r) => r.estimatedBudget ?? '0',
      render: (r) => <span className="font-mono text-xs">{formatInr(r.estimatedBudget ?? 0)}</span>,
    },
    {
      key: 'notes',
      header: 'Requirement Notes',
      exportValue: (r) => r.notes,
      render: (r) => <span className="line-clamp-2 max-w-xs text-sm">{r.notes}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => formatStatusLabel(r.status),
      render: (r) => <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge>,
    },
  ];

  const rowActions: DataTableRowAction<PurchaseRequestItem>[] = canApprove
    ? [
        {
          label: 'Approve PR',
          onClick: (r) => decisionMutation.mutate({ id: r.id, decision: 'approved' }),
          disabled: (r) => r.status !== 'pending_approval' && r.status !== 'submitted',
        },
        {
          label: 'Reject PR',
          destructive: true,
          onClick: (r) => decisionMutation.mutate({ id: r.id, decision: 'rejected' }),
          disabled: (r) => r.status !== 'pending_approval' && r.status !== 'submitted',
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase Requests"
        description="Raise department, project, AMC, and emergency procurement requisitions with line items and approval tracking."
        actions={
          canCreate ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Purchase Request
            </Button>
          ) : null
        }
      />

      <DataTable
        data={requestsQuery.data?.data ?? []}
        columns={columns}
        isLoading={requestsQuery.isLoading}
        isFetching={requestsQuery.isFetching}
        isError={requestsQuery.isError}
        errorMessage={requestsQuery.error?.message}
        onRetry={() => void requestsQuery.refetch()}
        onRefresh={() => void requestsQuery.refetch()}
        searchPlaceholder="Search PR #, department, notes..."
        filterConfig={
          [
            {
              key: 'status',
              label: 'Status',
              type: 'select',
              allLabel: 'All Statuses',
              options: PR_STATUSES.map((s) => ({ value: s, label: formatStatusLabel(s) })),
            },
            {
              key: 'requestType',
              label: 'PR Type',
              type: 'select',
              allLabel: 'All Types',
              options: PURCHASE_REQUEST_TYPES.map((t) => ({ value: t, label: PR_TYPE_LABELS[t] })),
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        rowActions={rowActions}
        crudActions={{
          onView: (r) => setDetailId(r.id),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              requestedDate: r.requestedDate,
              requiredByDate: r.requiredByDate,
              departmentId: r.departmentId ?? null,
              requestType: r.requestType ?? 'general_purchase',
              priority: r.priority ?? 'medium',
              projectCode: r.projectCode ?? '',
              projectName: r.projectName ?? '',
              estimatedBudget: Number(r.estimatedBudget ?? 0),
              justification: r.justification ?? '',
              notes: r.notes,
              saveAsDraft: false,
              items: [],
            });
            setOpen(true);
          },
          canEdit: (r) => canCreate && (r.status === 'draft' || r.status === 'pending_approval'),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: (r) => canCreate && (r.status === 'draft' || r.status === 'pending_approval'),
          onDownload: (r, format) =>
            handleRecordDownload('purchase_request', r.id, format, `${r.requestNumber}_Purchase_Request`),
          canDownload: hasPermission('purchases.read'),
        }}
        exportFilename="revotek-purchase-requests"
        emptyTitle="No purchase requests yet"
        emptyDescription="Submit a Purchase Request when stock or project items need procurement."
      />

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setEditing(null);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.requestNumber}` : 'New Purchase Request'}</DialogTitle>
            <DialogDescription>Specify requisition items, project/department linkage, and urgency.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((data) =>
              createMutation.mutate({ ...data, departmentId: data.departmentId || null }),
            )}
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <SelectField
                control={form.control}
                name="requestType"
                label="Purchase Type"
                options={PURCHASE_REQUEST_TYPES.map((t) => ({ value: t, label: PR_TYPE_LABELS[t] }))}
              />
              <SelectField
                control={form.control}
                name="priority"
                label="Priority"
                options={PURCHASE_PRIORITIES.map((p) => ({ value: p, label: p.toUpperCase() }))}
              />
              <SelectField
                control={form.control}
                name="departmentId"
                label="Department"
                options={departments.map((d) => ({ value: d.id, label: d.name }))}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              <DatePickerField control={form.control} name="requestedDate" label="Request Date" required />
              <DatePickerField control={form.control} name="requiredByDate" label="Required By Date" required />
              <TextInputField control={form.control} name="projectCode" label="Project Code" />
              <TextInputField control={form.control} name="projectName" label="Project Name" />
            </div>

            {!editing && (
              <div className="space-y-2 rounded-lg border p-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">Requested Items</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => append({ itemId: null, itemName: '', requestedQuantity: 1, estimatedUnitCost: 0 })}
                  >
                    <Plus className="mr-1 h-3 w-3" /> Add Item
                  </Button>
                </div>
                {fields.map((f, idx) => (
                  <div key={f.id} className="grid items-end gap-2 sm:grid-cols-7">
                    <div className="sm:col-span-2">
                      <SelectField
                        control={form.control}
                        name={`items.${idx}.itemId`}
                        label="Catalog SKU"
                        options={inventoryItems.map((i) => ({ value: i.id, label: `${i.sku} - ${i.name}` }))}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <TextInputField control={form.control} name={`items.${idx}.itemName`} label="Item Name" required />
                    </div>
                    <TextInputField control={form.control} name={`items.${idx}.requestedQuantity`} label="Qty" type="number" required />
                    <TextInputField control={form.control} name={`items.${idx}.estimatedUnitCost`} label="Est. Cost" type="number" />
                    <div>
                      <Button type="button" size="icon" variant="ghost" disabled={fields.length <= 1} onClick={() => remove(idx)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <TextInputField control={form.control} name="justification" label="Purchase Justification" />
            <TextInputField control={form.control} name="notes" label="Detailed Notes" required />
            {!editing && <CheckboxField control={form.control} name="saveAsDraft" label="Save as Draft (Do not submit for approval yet)" />}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Save Purchase Request'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <PurchaseRequestDetailDialog
        prId={detailId}
        open={Boolean(detailId)}
        onOpenChange={(o) => !o && setDetailId(null)}
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(o) => !o && deleteState.setTarget(null)}
        entityName="purchase request"
        recordLabel={deleteState.target?.requestNumber}
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
