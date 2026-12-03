import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  assignToolSchema,
  createInventoryToolSchema,
  INVENTORY_TOOL_STATUSES,
  returnToolSchema,
  type AssignToolInput,
  type CreateInventoryToolInput,
  type EmployeeItem,
  type InventoryToolRecord,
  type ReturnToolInput,
  type WarehouseItem,
} from '@revotek/shared';
import { Plus, RotateCcw, UserCheck, Wrench } from 'lucide-react';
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
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { formatStatusLabel, hasAnyPerm, statusBadgeVariant } from './inventory-helpers';

export function InventoryToolsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [openCreate, setOpenCreate] = React.useState(false);
  const [assigning, setAssigning] = React.useState<InventoryToolRecord | null>(null);
  const [returning, setReturning] = React.useState<InventoryToolRecord | null>(null);
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({ status: 'all' });

  const toolsQuery = useQuery({
    queryKey: ['inventory', 'tools', filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<InventoryToolRecord[]>(
        '/inventory/tools',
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
  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees-tools'],
    enabled: Boolean(assigning),
    queryFn: () => apiGet<EmployeeItem[]>('/employees', { pageSize: 200 }),
  });

  const warehouses = React.useMemo(
    () => (warehousesQuery.data?.data ?? []).filter((w) => w.isActive),
    [warehousesQuery.data],
  );
  const employees = React.useMemo(() => employeesQuery.data?.data ?? [], [employeesQuery.data]);

  const createForm = useForm<CreateInventoryToolInput>({
    resolver: zodResolver(createInventoryToolSchema) as unknown as Resolver<CreateInventoryToolInput>,
    defaultValues: {
      toolCode: '',
      toolName: '',
      categoryName: 'Testing & Calibration',
      serialNumber: '',
      purchaseDate: new Date().toISOString().slice(0, 10),
      purchaseCost: 0,
      warehouseId: '',
      condition: 'Good',
      nextMaintenanceDate: '',
      notes: '',
    },
  });

  const assignForm = useForm<AssignToolInput>({
    resolver: zodResolver(assignToolSchema) as unknown as Resolver<AssignToolInput>,
    defaultValues: {
      employeeId: '',
      expectedReturnDate: '',
      conditionOnIssue: 'Good',
      notes: '',
    },
  });

  const returnForm = useForm<ReturnToolInput>({
    resolver: zodResolver(returnToolSchema) as unknown as Resolver<ReturnToolInput>,
    defaultValues: {
      warehouseId: '',
      conditionOnReturn: 'Good',
      status: 'available',
      notes: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateInventoryToolInput) => apiPost('/inventory/tools', payload),
    onSuccess: () => {
      toast.success('Tool registered');
      setOpenCreate(false);
      createForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory', 'tools'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

  const assignMutation = useMutation({
    mutationFn: (payload: AssignToolInput) =>
      apiPost(`/inventory/tools/${assigning!.id}/assign`, payload),
    onSuccess: () => {
      toast.success('Tool assigned to technician');
      setAssigning(null);
      assignForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory', 'tools'] });
    },
    onError: (err) => toast.error('Assignment failed', err.message),
  });

  const returnMutation = useMutation({
    mutationFn: (payload: ReturnToolInput) =>
      apiPost(`/inventory/tools/${returning!.id}/return`, payload),
    onSuccess: () => {
      toast.success('Tool returned to warehouse');
      setReturning(null);
      returnForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory', 'tools'] });
    },
    onError: (err) => toast.error('Return failed', err.message),
  });

  const columns: DataTableColumn<InventoryToolRecord>[] = [
    {
      key: 'toolCode',
      header: 'Tool Code',
      exportValue: (r) => r.toolCode,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.toolCode}</span>,
    },
    {
      key: 'toolName',
      header: 'Tool / Equipment',
      exportValue: (r) => r.toolName,
      render: (r) => (
        <div>
          <p className="font-medium">{r.toolName}</p>
          <p className="text-xs text-muted-foreground">{r.categoryName || 'General Tool'} • S/N: {r.serialNumber || '—'}</p>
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
      key: 'assignedEmployeeName',
      header: 'Custodian / Due Back',
      exportValue: (r) => r.assignedEmployeeName || 'In Store',
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.assignedEmployeeName || 'In Store'}</p>
          {r.expectedReturnDate && <p className="font-mono text-muted-foreground">Due: {r.expectedReturnDate}</p>}
        </div>
      ),
    },
    {
      key: 'condition',
      header: 'Condition / Maint.',
      exportValue: (r) => r.condition,
      render: (r) => (
        <div className="text-xs">
          <p>{r.condition}</p>
          {r.nextMaintenanceDate && <p className="text-muted-foreground">Next Cal: {r.nextMaintenanceDate}</p>}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => formatStatusLabel(r.status),
      render: (r) => <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge>,
    },
  ];

  const canManage = hasAnyPerm(hasPermission, ['inventory.tools.manage', 'inventory.write']);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tools & Equipment Tracking"
        description="Track reusable elevator installation/service tools (drills, multimeters, chain hoists, harnesses) across technician assignments without consuming warehouse consumables."
        actions={
          canManage ? (
            <Button type="button" onClick={() => setOpenCreate(true)}>
              <Plus className="h-4 w-4" />
              Register Tool
            </Button>
          ) : null
        }
      />

      <DataTable
        data={toolsQuery.data?.data ?? []}
        columns={columns}
        isLoading={toolsQuery.isLoading}
        isFetching={toolsQuery.isFetching}
        isError={toolsQuery.isError}
        errorMessage={toolsQuery.error?.message}
        onRetry={() => void toolsQuery.refetch()}
        onRefresh={() => void toolsQuery.refetch()}
        searchPlaceholder="Search tool code, name, employee..."
        filterConfig={
          [
            {
              key: 'status',
              label: 'Status',
              type: 'select',
              allLabel: 'All Statuses',
              options: INVENTORY_TOOL_STATUSES.map((s) => ({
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
            label: 'Assign to Technician',
            onClick: (r) => {
              setAssigning(r);
              assignForm.reset({ employeeId: '', expectedReturnDate: '', conditionOnIssue: r.condition, notes: '' });
            },
            disabled: (r) => !(canManage && r.status === 'available'),
          },
          {
            label: 'Return Tool',
            onClick: (r) => {
              setReturning(r);
              returnForm.reset({
                warehouseId: r.warehouseId,
                conditionOnReturn: 'Good',
                status: 'available',
                notes: '',
              });
            },
            disabled: (r) => !(canManage && r.status === 'assigned'),
          },
        ]}
        exportFilename="revotek-inventory-tools"
        emptyTitle="No reusable tools registered"
        emptyDescription="Register torque wrenches, harnesses, chain hoists, and meters to track custody."
      />

      <Dialog open={openCreate} onOpenChange={setOpenCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wrench className="h-4 w-4" /> Register Reusable Tool
            </DialogTitle>
            <DialogDescription>Reusable tools are tracked individually with issue/return history.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={createForm.handleSubmit((d) => createMutation.mutate(d))}>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={createForm.control} name="toolCode" label="Tool Code" placeholder="TOOL-001" required />
              <TextInputField control={createForm.control} name="toolName" label="Tool Name" required />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={createForm.control}
                name="warehouseId"
                label="Home Warehouse"
                required
                options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
              />
              <TextInputField control={createForm.control} name="categoryName" label="Tool Category" />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={createForm.control} name="serialNumber" label="Serial #" />
              <TextInputField control={createForm.control} name="purchaseCost" label="Cost (INR)" type="number" />
              <TextInputField control={createForm.control} name="nextMaintenanceDate" label="Calibration Due" type="date" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenCreate(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Register Tool</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(assigning)} onOpenChange={(o) => !o && setAssigning(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCheck className="h-4 w-4" /> Assign {assigning?.toolCode}
            </DialogTitle>
            <DialogDescription>{assigning?.toolName}</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={assignForm.handleSubmit((d) => assignMutation.mutate(d))}>
            <SelectField
              control={assignForm.control}
              name="employeeId"
              label="Technician / Employee"
              required
              options={employees.map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={assignForm.control} name="expectedReturnDate" label="Expected Return Date" type="date" />
              <TextInputField control={assignForm.control} name="conditionOnIssue" label="Condition on Issue" required />
            </div>
            <TextInputField control={assignForm.control} name="notes" label="Assignment Notes" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAssigning(null)}>Cancel</Button>
              <Button type="submit" disabled={assignMutation.isPending}>Assign Tool</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(returning)} onOpenChange={(o) => !o && setReturning(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <RotateCcw className="h-4 w-4" /> Return {returning?.toolCode}
            </DialogTitle>
            <DialogDescription>Record tool inspection condition and return store.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={returnForm.handleSubmit((d) => returnMutation.mutate(d))}>
            <SelectField
              control={returnForm.control}
              name="warehouseId"
              label="Return Warehouse"
              required
              options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={returnForm.control} name="conditionOnReturn" label="Condition on Return" required />
              <SelectField
                control={returnForm.control}
                name="status"
                label="Post-Return Status"
                required
                options={[
                  { value: 'available', label: 'Available (Good)' },
                  { value: 'under_maintenance', label: 'Needs Calibration / Repair' },
                  { value: 'damaged', label: 'Damaged' },
                  { value: 'lost', label: 'Lost / Missing' },
                ]}
              />
            </div>
            <TextInputField control={returnForm.control} name="notes" label="Inspection Notes" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setReturning(null)}>Cancel</Button>
              <Button type="submit" disabled={returnMutation.isPending}>Confirm Return</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
