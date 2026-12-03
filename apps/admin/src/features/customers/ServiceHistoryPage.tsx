import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  createServiceHistorySchema,
  type CreateServiceHistoryInput,
  type ElevatorItem,
  type ElevatorServiceHistoryItem,
  type EmployeeItem,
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
import { DatePickerField, SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState } from '@/components/shared/useCrudHelpers';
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

export function ServiceHistoryPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ElevatorServiceHistoryItem | null>(null);
  const [viewing, setViewing] = React.useState<ElevatorServiceHistoryItem | null>(null);

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'serviceDate',
    sortOrder: 'desc',
  });
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    elevatorId: 'all',
  });

  const historyQuery = useQuery({
    queryKey: ['customers', 'service-history', queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<ElevatorServiceHistoryItem[]>(
        '/customers/service-history',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          elevatorId:
            typeof filterValues.elevatorId === 'string' && filterValues.elevatorId !== 'all'
              ? filterValues.elevatorId
              : undefined,
        },
        { signal },
      ),
  });

  const elevatorsQuery = useQuery({
    queryKey: ['customers', 'elevators', 'lookup'],
    queryFn: () => apiGet<ElevatorItem[]>('/customers/elevators', { page: 1, pageSize: 100 }),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const deleteState = useConfirmDeleteState<ElevatorServiceHistoryItem>({
    buildUrl: (s) => `/customers/service-history/${s.id}`,
    invalidateKeys: [['customers', 'service-history']],
    successTitle: 'Service log deleted',
    buildSuccessMessage: (s) => `${s.serviceType} (${s.serviceDate}) was removed.`,
  });

  const form = useForm<CreateServiceHistoryInput>({
    resolver: zodResolver(createServiceHistorySchema) as unknown as Resolver<CreateServiceHistoryInput>,
    defaultValues: {
      elevatorId: '',
      serviceDate: new Date().toISOString().slice(0, 10),
      serviceType: 'Routine Preventive Maintenance',
      technicianEmployeeId: null,
      summary: '',
      partsReplaced: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateServiceHistoryInput) =>
      editing
        ? apiPatch(`/customers/service-history/${editing.id}`, payload)
        : apiPost('/customers/service-history', payload),
    onSuccess: () => {
      toast.success(editing ? 'Service record updated' : 'Service record logged');
      setOpen(false);
      setEditing(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['customers', 'service-history'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const columns: DataTableColumn<ElevatorServiceHistoryItem>[] = [
    { key: 'serviceDate', header: 'Date', exportValue: (r) => r.serviceDate, render: (r) => <span className="font-mono text-xs">{r.serviceDate}</span> },
    {
      key: 'elevatorCode',
      header: 'Elevator',
      exportValue: (r) => `${r.elevatorCode} - ${r.elevatorName}`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.elevatorCode} — {r.elevatorName}</p>
          <p className="text-xs text-muted-foreground">{r.siteName}{r.customerName ? ` • ${r.customerName}` : ''}</p>
        </div>
      ),
    },
    { key: 'serviceType', header: 'Service Type', exportValue: (r) => r.serviceType, render: (r) => r.serviceType },
    { key: 'technicianName', header: 'Technician', exportValue: (r) => r.technicianName ?? '', render: (r) => r.technicianName || '—' },
    { key: 'summary', header: 'Summary', exportValue: (r) => r.summary, render: (r) => <span className="line-clamp-2 max-w-xs text-xs">{r.summary}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Elevator Service History"
        description="Chronological maintenance, repair, and parts replacement logs per elevator unit."
        actions={
          hasPermission('elevators.create') ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                form.reset({
                  elevatorId: '',
                  serviceDate: new Date().toISOString().slice(0, 10),
                  serviceType: 'Routine Preventive Maintenance',
                  technicianEmployeeId: null,
                  summary: '',
                  partsReplaced: '',
                });
                setOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Log Service Work
            </Button>
          ) : null
        }
      />

      <DataTable
        data={historyQuery.data?.data ?? []}
        columns={columns}
        isLoading={historyQuery.isLoading}
        isFetching={historyQuery.isFetching}
        isError={historyQuery.isError}
        errorMessage={historyQuery.error?.message}
        onRetry={() => void historyQuery.refetch()}
        onRefresh={() => void historyQuery.refetch()}
        searchPlaceholder="Search elevator, site, service type, or summary..."
        queryState={queryState}
        onQueryChange={setQueryState}
        totalItems={historyQuery.data?.meta.pagination?.totalItems ?? 0}
        filterConfig={[
          {
            key: 'elevatorId',
            label: 'Elevator',
            type: 'select',
            allLabel: 'All Elevators',
            options: (elevatorsQuery.data?.data ?? []).map((e) => ({
              value: e.id,
              label: `${e.elevatorCode} — ${e.elevatorName}`,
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
              elevatorId: r.elevatorId,
              serviceDate: r.serviceDate,
              serviceType: r.serviceType,
              technicianEmployeeId: r.technicianEmployeeId ?? null,
              summary: r.summary,
              partsReplaced: r.partsReplaced ?? '',
            });
            setOpen(true);
          },
          canEdit: hasPermission('elevators.update') || hasPermission('elevators.create'),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('elevators.delete') || hasPermission('customers.delete'),
        }}
        exportFilename="revotek-service-history"
        emptyTitle="No service logs"
        emptyDescription="Preventive visits and breakdown repairs appear here."
      />

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setEditing(null);
        }}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Service Log' : 'Record Elevator Service Log'}</DialogTitle>
            <DialogDescription>Document field maintenance, parts replaced, and technician sign-off.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <SelectField
              control={form.control}
              name="elevatorId"
              label="Elevator Unit"
              required
              options={(elevatorsQuery.data?.data ?? []).map((e) => ({
                label: `${e.elevatorCode} — ${e.elevatorName} (${e.siteName})`,
                value: e.id,
              }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <DatePickerField control={form.control} name="serviceDate" label="Service Date" required />
              <TextInputField control={form.control} name="serviceType" label="Service Type" required />
            </div>
            <SelectField
              control={form.control}
              name="technicianEmployeeId"
              label="Technician (Optional)"
              options={(employeesQuery.data?.data ?? []).map((e) => ({
                label: `${e.employeeCode} — ${e.fullName}`,
                value: e.id,
              }))}
            />
            <TextareaField control={form.control} name="summary" label="Work Summary" required />
            <TextareaField control={form.control} name="partsReplaced" label="Parts Replaced" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Saving...' : 'Save Service Log'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(next) => { if (!next) setViewing(null); }}
        title={viewing?.serviceType ?? 'Service Record'}
        subtitle={viewing ? `${viewing.elevatorCode} — ${viewing.elevatorName}` : undefined}
        sections={viewing ? [
          {
            title: 'Service Log Details',
            fields: [
              { label: 'Service Date', value: viewing.serviceDate },
              { label: 'Elevator', value: `${viewing.elevatorCode} — ${viewing.elevatorName}` },
              { label: 'Site', value: viewing.siteName },
              { label: 'Customer', value: viewing.customerName },
              { label: 'Service Type', value: viewing.serviceType },
              { label: 'Technician', value: viewing.technicianName },
              { label: 'Work Summary', value: viewing.summary, span: 2 },
              { label: 'Parts Replaced', value: viewing.partsReplaced, span: 2 },
            ],
          },
        ] : []}
      />

      <ConfirmDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(next) => { if (!next) deleteState.setTarget(null); }}
        title="Delete service log"
        description={`Remove ${deleteState.target?.serviceType ?? 'this service log'} (${deleteState.target?.serviceDate ?? ''})?`}
        confirmLabel="Delete Log"
        variant="destructive"
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
