import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  createElevatorSchema,
  ELEVATOR_DRIVE_TYPES,
  ELEVATOR_STATUSES,
  ELEVATOR_TYPES,
  type CreateElevatorInput,
  type CustomerItem,
  type ElevatorItem,
  type SiteItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import {
  DatePickerField,
  SelectField,
  TextareaField,
  TextInputField,
} from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState } from '@/components/shared/useCrudHelpers';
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

const STATUS_BADGE: Record<ElevatorItem['status'], 'success' | 'warning' | 'destructive' | 'secondary' | 'default'> = {
  operational: 'success',
  under_maintenance: 'warning',
  breakdown: 'destructive',
  modernizing: 'default',
  decommissioned: 'secondary',
};

export function ElevatorsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ElevatorItem | null>(null);
  const [viewing, setViewing] = React.useState<ElevatorItem | null>(null);

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'elevatorCode',
    sortOrder: 'desc',
  });
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    customerId: 'all',
    elevatorType: 'all',
    status: 'all',
  });

  const elevatorsQuery = useQuery({
    queryKey: ['customers', 'elevators', queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<ElevatorItem[]>(
        '/customers/elevators',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          customerId:
            typeof filterValues.customerId === 'string' && filterValues.customerId !== 'all'
              ? filterValues.customerId
              : undefined,
          status:
            typeof filterValues.status === 'string' && filterValues.status !== 'all'
              ? filterValues.status
              : undefined,
        },
        { signal },
      ),
  });

  const customersQuery = useQuery({
    queryKey: ['customers', 'lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });

  const sitesQuery = useQuery({
    queryKey: ['customers', 'sites', 'lookup'],
    queryFn: () => apiGet<SiteItem[]>('/customers/sites', { page: 1, pageSize: 100 }),
  });

  const deleteState = useConfirmDeleteState<ElevatorItem>({
    buildUrl: (e) => `/customers/elevators/${e.id}`,
    invalidateKeys: [['customers', 'elevators']],
    successTitle: 'Elevator deleted',
    buildSuccessMessage: (e) => `${e.elevatorName} was removed.`,
  });

  const form = useForm<CreateElevatorInput>({
    resolver: zodResolver(createElevatorSchema) as unknown as Resolver<CreateElevatorInput>,
    defaultValues: {
      siteId: '',
      elevatorName: '',
      serialNumber: '',
      brand: '',
      makeModel: 'Revotek Gearless MRL-1000',
      elevatorType: 'passenger',
      driveType: 'mrl',
      capacityKg: 680,
      stopsCount: 6,
      speedMps: '',
      controllerDetails: '',
      installationDate: '',
      warrantyStartDate: '',
      warrantyExpiryDate: '',
      currentCondition: '',
      existingMaintenanceProvider: '',
      technicalRemarks: '',
      status: 'operational',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateElevatorInput) =>
      editing
        ? apiPatch(`/customers/elevators/${editing.id}`, payload)
        : apiPost('/customers/elevators', payload),
    onSuccess: () => {
      toast.success(editing ? 'Elevator updated' : 'Elevator registered');
      setOpen(false);
      setEditing(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['customers', 'elevators'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const rows = React.useMemo(() => {
    const items = elevatorsQuery.data?.data ?? [];
    if (typeof filterValues.elevatorType === 'string' && filterValues.elevatorType !== 'all') {
      return items.filter((item) => item.elevatorType === filterValues.elevatorType);
    }
    return items;
  }, [elevatorsQuery.data?.data, filterValues.elevatorType]);

  const columns: DataTableColumn<ElevatorItem>[] = [
    { key: 'elevatorCode', header: 'Lift Code', exportValue: (r) => r.elevatorCode, render: (r) => <span className="font-mono text-xs font-semibold">{r.elevatorCode}</span> },
    {
      key: 'elevatorName',
      header: 'Elevator & Site',
      exportValue: (r) => `${r.elevatorName} (${r.siteName})`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.elevatorName}</p>
          <p className="text-xs text-muted-foreground">{r.siteName} • {r.customerName}</p>
        </div>
      ),
    },
    {
      key: 'specs',
      header: 'Specifications',
      exportValue: (r) => `${r.elevatorType} / ${r.driveType} / ${r.capacityKg}kg / ${r.stopsCount} stops`,
      render: (r) => `${r.elevatorType} • ${r.driveType.toUpperCase()} • ${r.capacityKg} kg • ${r.stopsCount} stops`,
    },
    {
      key: 'makeModel',
      header: 'Brand / Model',
      exportValue: (r) => `${r.brand ?? ''} ${r.makeModel}`.trim(),
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.makeModel}</p>
          <p className="text-muted-foreground">{r.brand || r.serialNumber || '—'}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => <Badge variant={STATUS_BADGE[r.status]}>{r.status.replace(/_/g, ' ').toUpperCase()}</Badge>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Elevators Register"
        description="Complete asset register of installed and serviced elevator units linked to sites and AMCs."
        actions={
          hasPermission('elevators.create') ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                form.reset({
                  siteId: '',
                  elevatorName: '',
                  serialNumber: '',
                  brand: '',
                  makeModel: 'Revotek Gearless MRL-1000',
                  elevatorType: 'passenger',
                  driveType: 'mrl',
                  capacityKg: 680,
                  stopsCount: 6,
                  speedMps: '',
                  controllerDetails: '',
                  installationDate: '',
                  warrantyStartDate: '',
                  warrantyExpiryDate: '',
                  currentCondition: '',
                  existingMaintenanceProvider: '',
                  technicalRemarks: '',
                  status: 'operational',
                });
                setOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Register Elevator
            </Button>
          ) : null
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        isLoading={elevatorsQuery.isLoading}
        isFetching={elevatorsQuery.isFetching}
        isError={elevatorsQuery.isError}
        errorMessage={elevatorsQuery.error?.message}
        onRetry={() => void elevatorsQuery.refetch()}
        onRefresh={() => void elevatorsQuery.refetch()}
        searchPlaceholder="Search elevator code, name, brand, model, or site..."
        queryState={queryState}
        onQueryChange={setQueryState}
        totalItems={elevatorsQuery.data?.meta.pagination?.totalItems ?? 0}
        filterConfig={[
          {
            key: 'customerId',
            label: 'Customer',
            type: 'select',
            allLabel: 'All Customers',
            options: (customersQuery.data?.data ?? []).map((c) => ({
              value: c.id,
              label: c.companyName,
            })),
          },
          {
            key: 'elevatorType',
            label: 'Elevator Type',
            type: 'select',
            allLabel: 'All Types',
            options: ELEVATOR_TYPES.map((t) => ({ value: t, label: t })),
          },
          {
            key: 'status',
            label: 'Status',
            type: 'select',
            allLabel: 'All Statuses',
            options: ELEVATOR_STATUSES.map((s) => ({
              value: s,
              label: s.replace(/_/g, ' ').toUpperCase(),
            })),
          },
        ]}
        filterValues={filterValues}
        onFilterValuesChange={(next) => {
          setFilterValues(next);
          setQueryState((p) => ({ ...p, page: 1 }));
        }}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              siteId: r.siteId,
              elevatorName: r.elevatorName,
              serialNumber: r.serialNumber ?? '',
              brand: r.brand ?? '',
              makeModel: r.makeModel,
              elevatorType: r.elevatorType,
              driveType: r.driveType,
              capacityKg: r.capacityKg,
              stopsCount: r.stopsCount,
              speedMps: r.speedMps ?? '',
              controllerDetails: r.controllerDetails ?? '',
              installationDate: r.installationDate ?? '',
              warrantyStartDate: r.warrantyStartDate ?? '',
              warrantyExpiryDate: r.warrantyExpiryDate ?? '',
              currentCondition: r.currentCondition ?? '',
              existingMaintenanceProvider: r.existingMaintenanceProvider ?? '',
              technicalRemarks: r.technicalRemarks ?? '',
              status: r.status,
            });
            setOpen(true);
          },
          canEdit: hasPermission('elevators.update') || hasPermission('elevators.create'),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('elevators.delete') || hasPermission('customers.delete'),
        }}
        exportFilename="revotek-elevators"
        emptyTitle="No elevators registered"
        emptyDescription="Register installed or takeover elevator units to link AMC contracts and tickets."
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
            <DialogTitle>{editing ? `Edit ${editing.elevatorCode}` : 'Register Elevator Unit'}</DialogTitle>
            <DialogDescription>Specify capacity, floors, drive type, controller, and warranty details.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <SelectField
                  control={form.control}
                  name="siteId"
                  label="Installation Site"
                  required
                  options={(sitesQuery.data?.data ?? []).map((s) => ({
                    label: `${s.siteCode} — ${s.siteName} (${s.customerName})`,
                    value: s.id,
                  }))}
                />
              </div>
              <TextInputField control={form.control} name="elevatorName" label="Lift Label (e.g. Tower A Lift 1)" required />
              <TextInputField control={form.control} name="brand" label="Brand / OEM" />
              <TextInputField control={form.control} name="makeModel" label="Make / Model" required />
              <TextInputField control={form.control} name="serialNumber" label="Serial Number" />
              <SelectField
                control={form.control}
                name="elevatorType"
                label="Elevator Type"
                options={ELEVATOR_TYPES.map((t) => ({ label: t.toUpperCase(), value: t }))}
              />
              <SelectField
                control={form.control}
                name="driveType"
                label="Drive Type"
                options={ELEVATOR_DRIVE_TYPES.map((d) => ({ label: d.toUpperCase(), value: d }))}
              />
              <SelectField
                control={form.control}
                name="status"
                label="Operational Status"
                options={ELEVATOR_STATUSES.map((s) => ({ label: s.replace(/_/g, ' ').toUpperCase(), value: s }))}
              />
              <TextInputField control={form.control} name="capacityKg" label="Capacity (kg)" type="number" required />
              <TextInputField control={form.control} name="stopsCount" label="Floors / Stops" type="number" required />
              <TextInputField control={form.control} name="speedMps" label="Speed (m/s)" />
              <TextInputField control={form.control} name="controllerDetails" label="Controller Details" />
              <DatePickerField control={form.control} name="installationDate" label="Installation Date" />
              <DatePickerField control={form.control} name="warrantyStartDate" label="Warranty Start" />
              <DatePickerField control={form.control} name="warrantyExpiryDate" label="Warranty Expiry" />
              <TextInputField control={form.control} name="currentCondition" label="Current Condition" />
              <TextInputField control={form.control} name="existingMaintenanceProvider" label="Existing AMC Provider" />
              <div className="sm:col-span-3">
                <TextareaField control={form.control} name="technicalRemarks" label="Technical Notes" />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Saving...' : 'Save Elevator'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(next) => { if (!next) setViewing(null); }}
        title={viewing?.elevatorName ?? 'Elevator'}
        subtitle={viewing ? `${viewing.elevatorCode} • ${viewing.siteName}` : undefined}
        sections={viewing ? [
          {
            title: 'Elevator Asset Details',
            fields: [
              { label: 'Lift Code', value: viewing.elevatorCode },
              { label: 'Site', value: viewing.siteName },
              { label: 'Customer', value: viewing.customerName },
              { label: 'Brand', value: viewing.brand },
              { label: 'Make / Model', value: viewing.makeModel },
              { label: 'Serial Number', value: viewing.serialNumber },
              { label: 'Type', value: viewing.elevatorType.toUpperCase() },
              { label: 'Drive', value: viewing.driveType.toUpperCase() },
              { label: 'Capacity', value: `${viewing.capacityKg} kg` },
              { label: 'Stops', value: viewing.stopsCount },
              { label: 'Speed', value: viewing.speedMps },
              { label: 'Controller', value: viewing.controllerDetails },
              { label: 'Installation Date', value: viewing.installationDate },
              { label: 'Warranty Start', value: viewing.warrantyStartDate },
              { label: 'Warranty Expiry', value: viewing.warrantyExpiryDate },
              { label: 'Current Condition', value: viewing.currentCondition },
              { label: 'Existing AMC Provider', value: viewing.existingMaintenanceProvider },
              { label: 'Status', value: viewing.status.replace(/_/g, ' ').toUpperCase() },
              { label: 'Technical Notes', value: viewing.technicalRemarks, span: 2 },
            ],
          },
        ] : []}
      />

      <ConfirmDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(next) => { if (!next) deleteState.setTarget(null); }}
        title="Delete elevator unit"
        description={`Remove ${deleteState.target?.elevatorName ?? 'this elevator'}?`}
        confirmLabel="Delete Elevator"
        variant="destructive"
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
