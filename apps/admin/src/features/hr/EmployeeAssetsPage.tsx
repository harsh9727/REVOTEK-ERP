import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  allocateEmployeeAssetSchema,
  ASSET_ALLOCATION_STATUSES,
  returnEmployeeAssetSchema,
  type AllocateEmployeeAssetInput,
  type AssetAllocationStatus,
  type EmployeeAssetAllocationItem,
  type EmployeeItem,
  type InventoryItemRecord,
  type ReturnEmployeeAssetInput,
  type WarehouseItem,
} from '@revotek/shared';
import { Plus, Wrench } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { DatePickerField, SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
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

const STATUS_BADGE: Record<AssetAllocationStatus, 'warning' | 'success' | 'destructive' | 'secondary'> = {
  allocated: 'warning',
  returned: 'success',
  damaged: 'destructive',
  lost: 'destructive',
};

export function EmployeeAssetsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const today = new Date().toISOString().slice(0, 10);

  const [allocOpen, setAllocOpen] = React.useState(false);
  const [returning, setReturning] = React.useState<EmployeeAssetAllocationItem | null>(null);
  const [viewing, setViewing] = React.useState<EmployeeAssetAllocationItem | null>(null);
  const handleRecordDownload = useRecordDownload();

  const assetsQuery = useQuery({
    queryKey: ['hr', 'assets'],
    queryFn: () => apiGet<EmployeeAssetAllocationItem[]>('/hr/assets'),
  });
  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees?pageSize=100'),
  });
  const itemsQuery = useQuery({
    queryKey: ['inventory', 'items'],
    queryFn: () => apiGet<InventoryItemRecord[]>('/inventory/items?pageSize=100'),
  });
  const warehousesQuery = useQuery({
    queryKey: ['inventory', 'warehouses'],
    queryFn: () => apiGet<WarehouseItem[]>('/inventory/warehouses'),
  });

  const allocForm = useForm<AllocateEmployeeAssetInput>({
    resolver: zodResolver(allocateEmployeeAssetSchema) as Resolver<AllocateEmployeeAssetInput>,
    defaultValues: {
      employeeId: '',
      itemId: '',
      warehouseId: '',
      category: 'tool',
      serialNumber: '',
      quantity: 1,
      allocatedDate: today,
      expectedReturnDate: '',
      conditionOnIssue: 'good',
      notes: '',
    },
  });

  const returnForm = useForm<ReturnEmployeeAssetInput>({
    resolver: zodResolver(returnEmployeeAssetSchema) as Resolver<ReturnEmployeeAssetInput>,
    defaultValues: {
      returnedDate: today,
      status: 'returned',
      conditionOnReturn: 'good',
      notes: '',
    },
  });

  const allocMutation = useMutation({
    mutationFn: (payload: AllocateEmployeeAssetInput) => apiPost('/hr/assets', payload),
    onSuccess: () => {
      toast.success('Asset issued from inventory', 'Warehouse stock balance updated.');
      setAllocOpen(false);
      allocForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['hr', 'assets'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Allocation failed', err.message),
  });

  const returnMutation = useMutation({
    mutationFn: (payload: ReturnEmployeeAssetInput) =>
      apiPost(`/hr/assets/${returning!.id}/return`, payload),
    onSuccess: () => {
      toast.success('Asset return recorded');
      setReturning(null);
      void queryClient.invalidateQueries({ queryKey: ['hr', 'assets'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Return failed', err.message),
  });

  const ackMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/hr/assets/${id}/acknowledge`, {}),
    onSuccess: () => {
      toast.success('Asset receipt acknowledged');
      void queryClient.invalidateQueries({ queryKey: ['hr', 'assets'] });
    },
    onError: (err) => toast.error('Failed', err.message),
  });

  const columns: DataTableColumn<EmployeeAssetAllocationItem>[] = [
    { key: 'allocationNumber', header: 'Alloc #', exportValue: (r) => r.allocationNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.allocationNumber}</span> },
    { key: 'employeeName', header: 'Employee', exportValue: (r) => `${r.employeeCode} ${r.employeeName}`, render: (r) => `${r.employeeCode} — ${r.employeeName}` },
    { key: 'itemName', header: 'Item / Tool', exportValue: (r) => `${r.itemSku} ${r.itemName}`, render: (r) => <span>{r.itemName} <span className="text-xs text-muted-foreground">({r.itemSku})</span></span> },
    { key: 'category', header: 'Category', exportValue: (r) => r.category, render: (r) => <Badge variant="outline">{r.category.replace(/_/g, ' ').toUpperCase()}</Badge> },
    { key: 'serialNumber', header: 'Serial / Qty', exportValue: (r) => r.serialNumber ?? r.quantity, render: (r) => <span className="font-mono text-xs">{r.serialNumber || `Qty ${r.quantity}`}</span> },
    { key: 'allocatedDate', header: 'Issued', exportValue: (r) => r.allocatedDate, render: (r) => <span className="font-mono text-xs">{r.allocatedDate}</span> },
    { key: 'acknowledgedByEmployee', header: 'Ack.', exportValue: (r) => (r.acknowledgedByEmployee ? 'Yes' : 'Pending'), render: (r) => <Badge variant={r.acknowledgedByEmployee ? 'success' : 'secondary'}>{r.acknowledgedByEmployee ? 'Acknowledged' : 'Pending'}</Badge> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={STATUS_BADGE[r.status]}>{r.status.toUpperCase()}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Asset & Tool Allocation"
        description="Issue elevator installation toolkits, PPE, uniforms, and devices directly from ERP warehouse inventory."
        actions={
          hasPermission('hr_assets.allocate') ? (
            <Button type="button" onClick={() => setAllocOpen(true)}>
              <Plus className="h-4 w-4" /> Issue Asset / Tool
            </Button>
          ) : null
        }
      />

      <DataTable
        data={assetsQuery.data?.data ?? []}
        columns={columns}
        isLoading={assetsQuery.isLoading}
        isError={assetsQuery.isError}
        errorMessage={assetsQuery.error?.message}
        onRetry={() => void assetsQuery.refetch()}
        onRefresh={() => void assetsQuery.refetch()}
        statusOptions={ASSET_ALLOCATION_STATUSES.map((s) => ({ value: s, label: s.toUpperCase() }))}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            returnForm.reset({ returnedDate: today, status: 'returned', conditionOnReturn: 'good', notes: '' });
            setReturning(r);
          },
          canEdit: hasPermission('hr_assets.allocate'),
          editDisabled: (r) => r.status !== 'allocated',
          editTooltip: (r) => (r.status === 'allocated' ? 'Record Return / Update' : 'Already closed'),
          onDownload: (r, format) =>
            handleRecordDownload('asset_allocation', r.id, format, `${r.allocationNumber}_Asset_Allocation`),
          canDownload: hasPermission('hr_assets.read'),
          extraActions: [
            {
              label: 'Acknowledge Receipt',
              disabled: (r) => r.acknowledgedByEmployee,
              onClick: (r) => ackMutation.mutate(r.id),
            },
          ],
        }}
        exportFilename="revotek-employee-assets"
        emptyTitle="No assets allocated yet"
      />

      <Dialog open={allocOpen} onOpenChange={setAllocOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-primary" /> Issue Asset from Inventory
            </DialogTitle>
            <DialogDescription>Deducts stock from warehouse balance and logs an inventory ledger entry.</DialogDescription>
          </DialogHeader>
          <form onSubmit={allocForm.handleSubmit((v) => allocMutation.mutate(v))} className="space-y-4">
            <SelectField
              control={allocForm.control}
              name="employeeId"
              label="Employee"
              required
              options={(employeesQuery.data?.data ?? []).map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={allocForm.control}
                name="itemId"
                label="Inventory Item"
                required
                options={(itemsQuery.data?.data ?? []).map((i) => ({ value: i.id, label: `${i.sku} - ${i.name}` }))}
              />
              <SelectField
                control={allocForm.control}
                name="warehouseId"
                label="Source Warehouse"
                required
                options={(warehousesQuery.data?.data ?? []).map((w) => ({ value: w.id, label: w.name }))}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <SelectField
                control={allocForm.control}
                name="category"
                label="Asset Category"
                options={[
                  { value: 'tool', label: 'Tool Kit' },
                  { value: 'safety_equipment', label: 'Safety / PPE' },
                  { value: 'uniform', label: 'Uniform' },
                  { value: 'company_device', label: 'Company Device' },
                  { value: 'other', label: 'Other' },
                ]}
              />
              <TextInputField control={allocForm.control} name="quantity" label="Quantity" type="number" required />
              <TextInputField control={allocForm.control} name="serialNumber" label="Serial / Tag #" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <DatePickerField control={allocForm.control} name="allocatedDate" label="Issue Date" required />
              <DatePickerField control={allocForm.control} name="expectedReturnDate" label="Expected Return" />
            </div>
            <TextInputField control={allocForm.control} name="conditionOnIssue" label="Condition on Issue" required />
            <TextareaField control={allocForm.control} name="notes" label="Notes" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAllocOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={allocMutation.isPending}>Allocate Asset</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(returning)} onOpenChange={(o) => !o && setReturning(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Return / Close Asset Allocation</DialogTitle>
            <DialogDescription>
              {returning?.allocationNumber} — {returning?.itemName} ({returning?.employeeName})
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={returnForm.handleSubmit((v) => returnMutation.mutate(v))} className="space-y-4">
            <DatePickerField control={returnForm.control} name="returnedDate" label="Return Date" required />
            <SelectField
              control={returnForm.control}
              name="status"
              label="Outcome"
              options={[
                { value: 'returned', label: 'Returned to Warehouse Stock' },
                { value: 'damaged', label: 'Damaged' },
                { value: 'lost', label: 'Lost / Unrecovered' },
              ]}
            />
            <TextInputField control={returnForm.control} name="conditionOnReturn" label="Condition Remarks" required />
            <TextareaField control={returnForm.control} name="notes" label="Notes" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setReturning(null)}>Cancel</Button>
              <Button type="submit" disabled={returnMutation.isPending}>Confirm</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `Asset ${viewing.allocationNumber}` : 'Asset Allocation'}
        subtitle={viewing ? `${viewing.employeeCode} — ${viewing.employeeName}` : undefined}
        badge={
          viewing ? (
            <Badge variant={STATUS_BADGE[viewing.status]}>{viewing.status.toUpperCase()}</Badge>
          ) : null
        }
        sections={
          viewing
            ? [
                {
                  title: 'Allocation Information',
                  fields: [
                    { label: 'Allocation #', value: viewing.allocationNumber },
                    { label: 'Item', value: `${viewing.itemName} (${viewing.itemSku})` },
                    { label: 'Category', value: viewing.category.replace(/_/g, ' ') },
                    { label: 'Serial / Qty', value: viewing.serialNumber || String(viewing.quantity) },
                    { label: 'Issued Date', value: viewing.allocatedDate },
                    { label: 'Returned Date', value: viewing.returnedDate },
                    { label: 'Issue Condition', value: viewing.conditionOnIssue },
                    { label: 'Return Condition', value: viewing.conditionOnReturn },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
