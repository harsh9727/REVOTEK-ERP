import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AMC_BILLING_FREQUENCIES,
  AMC_PLAN_TYPES,
  AMC_VISIT_FREQUENCIES,
  APP_CONSTANTS,
  createAmcContractSchema,
  renewAmcContractSchema,
  type AmcContractItem,
  type AmcStatus,
  type CreateAmcContractInput,
  type CustomerItem,
  type ElevatorItem,
  type RenewAmcContractInput,
  type SiteItem,
} from '@revotek/shared';
import { Plus, Wrench } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type DataTableRowAction,
  type FilterFieldConfig,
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
import { useConfirmDeleteState, useRecordDownload } from '@/components/shared/useCrudHelpers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export type AmcContractsMode = 'all' | 'active' | 'expiring' | 'expired' | 'reports';

const MODE_META: Record<
  AmcContractsMode,
  { title: string; description: string; filter: 'all' | 'active' | 'expiring' | 'expired' }
> = {
  all: {
    title: 'AMC Contracts',
    description: 'Annual Maintenance Contracts covering elevator sites and preventive schedules.',
    filter: 'all',
  },
  active: {
    title: 'Active AMC Contracts',
    description: 'Currently active elevator maintenance agreements.',
    filter: 'active',
  },
  expiring: {
    title: 'Expiring AMC (Next 30 Days)',
    description: 'Active contracts approaching renewal date requiring customer outreach.',
    filter: 'expiring',
  },
  expired: {
    title: 'Expired AMC Contracts',
    description: 'Contracts past end date pending renewal.',
    filter: 'expired',
  },
  reports: {
    title: 'AMC Reports',
    description: 'AMC coverage, contract values, and exportable renewal status.',
    filter: 'all',
  },
};

const STATUS_BADGE: Record<AmcStatus, 'secondary' | 'success' | 'destructive' | 'outline'> = {
  draft: 'secondary',
  active: 'success',
  expired: 'destructive',
  renewed: 'outline',
  cancelled: 'secondary',
};

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function AmcContractsPage({ mode = 'all' }: { mode?: AmcContractsMode }) {
  const meta = MODE_META[mode];
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'endDate',
    sortOrder: 'asc',
  });

  const [createOpen, setCreateOpen] = React.useState(false);
  const [renewTarget, setRenewTarget] = React.useState<AmcContractItem | null>(null);
  const [viewing, setViewing] = React.useState<AmcContractItem | null>(null);
  const handleRecordDownload = useRecordDownload();
  const deleteState = useConfirmDeleteState<AmcContractItem>({
    buildUrl: (r) => `/amc/contracts/${r.id}`,
    invalidateKeys: [['amc', 'contracts']],
    successTitle: 'Draft AMC contract deleted',
  });

  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    planType: 'all',
    billingFrequency: 'all',
  });

  const contractsQuery = useQuery({
    queryKey: ['amc', 'contracts', mode, queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<AmcContractItem[]>(
        '/amc/contracts',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          filter: meta.filter,
          planType:
            typeof filterValues.planType === 'string' && filterValues.planType !== 'all'
              ? filterValues.planType
              : undefined,
          billingFrequency:
            typeof filterValues.billingFrequency === 'string' &&
            filterValues.billingFrequency !== 'all'
              ? filterValues.billingFrequency
              : undefined,
          search: queryState.search || undefined,
        },
        { signal },
      ),
  });

  const customersQuery = useQuery({
    queryKey: ['customers', 'lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });
  const sitesQuery = useQuery({
    queryKey: ['customers', 'sites'],
    queryFn: () => apiGet<SiteItem[]>('/customers/sites'),
  });
  const elevatorsQuery = useQuery({
    queryKey: ['customers', 'elevators'],
    queryFn: () => apiGet<ElevatorItem[]>('/customers/elevators'),
  });

  const createForm = useForm<CreateAmcContractInput>({
    resolver: zodResolver(createAmcContractSchema),
    defaultValues: {
      customerId: '',
      siteId: '',
      planType: 'comprehensive',
      billingFrequency: 'quarterly',
      visitFrequency: 'monthly',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10),
      contractValue: 0,
      elevatorIds: [],
      notes: '',
    },
  });

  const renewForm = useForm<RenewAmcContractInput>({
    resolver: zodResolver(renewAmcContractSchema),
    defaultValues: {
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10),
      contractValue: 0,
      notes: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateAmcContractInput) => apiPost('/amc/contracts', payload),
    onSuccess: () => {
      toast.success('AMC contract created', 'Preventive maintenance visits scheduled automatically.');
      setCreateOpen(false);
      createForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['amc'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

  const renewMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: RenewAmcContractInput }) =>
      apiPost(`/amc/contracts/${id}/renew`, payload),
    onSuccess: () => {
      toast.success('AMC contract renewed');
      setRenewTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['amc'] });
    },
    onError: (err) => toast.error('Renewal failed', err.message),
  });

  const selectedSiteId = createForm.watch('siteId');
  const siteElevators = React.useMemo(
    () => (elevatorsQuery.data?.data ?? []).filter((e) => !selectedSiteId || e.siteId === selectedSiteId),
    [elevatorsQuery.data, selectedSiteId],
  );

  const columns: DataTableColumn<AmcContractItem>[] = [
    {
      key: 'contractNumber',
      header: 'AMC #',
      exportValue: (r) => r.contractNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.contractNumber}</span>,
    },
    {
      key: 'customerName',
      header: 'Customer & Site',
      exportValue: (r) => `${r.customerName} — ${r.siteName}`,
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.siteName}</p>
          <p className="text-xs text-muted-foreground">{r.customerName}</p>
        </div>
      ),
    },
    {
      key: 'planType',
      header: 'Plan & Visits',
      exportValue: (r) => `${r.planType} / ${r.visitFrequency}`,
      render: (r) => `${r.planType.replace(/_/g, ' ')} • ${r.visitFrequency.replace(/_/g, ' ')}`,
    },
    {
      key: 'period',
      header: 'Period',
      exportValue: (r) => `${r.startDate} to ${r.endDate}`,
      render: (r) => (
        <div>
          <p>{r.startDate} &rarr; {r.endDate}</p>
          <p className="text-xs text-muted-foreground">
            {r.daysRemaining >= 0 ? `${r.daysRemaining}d remaining` : `${Math.abs(r.daysRemaining)}d overdue`}
          </p>
        </div>
      ),
    },
    {
      key: 'contractValue',
      header: 'Value',
      exportValue: (r) => r.contractValue,
      render: (r) => INR_FORMATTER.format(Number(r.contractValue)),
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => <Badge variant={STATUS_BADGE[r.status]}>{r.status.toUpperCase()}</Badge>,
    },
  ];

  const rowActions: DataTableRowAction<AmcContractItem>[] = hasPermission('amc.update')
    ? [
        {
          label: 'Renew Contract',
          disabled: (r) => r.status === 'renewed' || r.status === 'cancelled',
          onClick: (r) => {
            renewForm.reset({
              startDate: r.endDate,
              endDate: new Date(Date.parse(r.endDate) + 365 * 86_400_000).toISOString().slice(0, 10),
              contractValue: Number(r.contractValue),
              notes: '',
            });
            setRenewTarget(r);
          },
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={meta.title}
        description={meta.description}
        actions={
          hasPermission('amc.create') ? (
            <Button type="button" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New AMC Contract
            </Button>
          ) : null
        }
      />

      <DataTable
        data={contractsQuery.data?.data ?? []}
        columns={columns}
        isLoading={contractsQuery.isLoading}
        isFetching={contractsQuery.isFetching}
        isError={contractsQuery.isError}
        errorMessage={contractsQuery.error?.message}
        onRetry={() => void contractsQuery.refetch()}
        onRefresh={() => void contractsQuery.refetch()}
        searchPlaceholder="Search AMC #, customer, or site..."
        filterConfig={
          [
            {
              key: 'planType',
              label: 'Plan Type',
              type: 'select',
              allLabel: 'All Plans',
              options: AMC_PLAN_TYPES.map((p) => ({
                value: p,
                label: p.replace(/_/g, ' ').toUpperCase(),
              })),
            },
            {
              key: 'billingFrequency',
              label: 'Billing Frequency',
              type: 'select',
              allLabel: 'All Billing Cycles',
              options: AMC_BILLING_FREQUENCIES.map((b) => ({
                value: b,
                label: b.replace(/_/g, ' ').toUpperCase(),
              })),
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        totalItems={contractsQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        exportFilename={`revotek-amc-${mode}`}
        canExport={hasPermission('amc.export') || hasPermission('amc.read')}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            renewForm.reset({
              startDate: r.endDate,
              endDate: new Date(Date.parse(r.endDate) + 365 * 86_400_000).toISOString().slice(0, 10),
              contractValue: Number(r.contractValue),
              notes: '',
            });
            setRenewTarget(r);
          },
          canEdit: hasPermission('amc.update'),
          editDisabled: (r) => r.status === 'renewed' || r.status === 'cancelled',
          editTooltip: 'Renew Contract',
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('amc.update'),
          deleteDisabled: (r) => r.status !== 'draft',
          deleteTooltip: (r) =>
            r.status === 'draft'
              ? 'Delete Draft Contract'
              : 'Active/historical AMC contracts cannot be deleted',
          onDownload: (r, format) =>
            handleRecordDownload('amc_contract', r.id, format, `${r.contractNumber}_AMC_Contract`),
          canDownload: hasPermission('amc.read'),
          extraActions: rowActions,
        }}
        emptyTitle="No AMC contracts found"
        emptyDescription="Create an AMC contract to automatically schedule preventive elevator maintenance visits."
        emptyAction={
          hasPermission('amc.create') ? (
            <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
              <Wrench className="h-4 w-4" aria-hidden="true" />
              Create AMC Contract
            </Button>
          ) : null
        }
      />

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create AMC Contract</DialogTitle>
            <DialogDescription>Visits are automatically generated for the contract duration.</DialogDescription>
          </DialogHeader>
          <form onSubmit={createForm.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={createForm.control}
                name="customerId"
                label="Customer"
                required
                options={(customersQuery.data?.data ?? []).map((c) => ({
                  label: `${c.customerCode} — ${c.companyName}`,
                  value: c.id,
                }))}
              />
              <SelectField
                control={createForm.control}
                name="siteId"
                label="Site / Building"
                required
                options={(sitesQuery.data?.data ?? []).map((s) => ({
                  label: `${s.siteCode} — ${s.siteName}`,
                  value: s.id,
                }))}
              />
              <SelectField
                control={createForm.control}
                name="planType"
                label="Plan Type"
                required
                options={AMC_PLAN_TYPES.map((p) => ({ label: p.replace(/_/g, ' '), value: p }))}
              />
              <SelectField
                control={createForm.control}
                name="visitFrequency"
                label="Visit Frequency"
                required
                options={AMC_VISIT_FREQUENCIES.map((v) => ({ label: v.replace(/_/g, ' '), value: v }))}
              />
              <SelectField
                control={createForm.control}
                name="billingFrequency"
                label="Billing Frequency"
                required
                options={AMC_BILLING_FREQUENCIES.map((b) => ({ label: b.replace(/_/g, ' '), value: b }))}
              />
              <TextInputField control={createForm.control} name="contractValue" label="Contract Value (INR)" type="number" required />
              <DatePickerField control={createForm.control} name="startDate" label="Start Date" required />
              <DatePickerField control={createForm.control} name="endDate" label="End Date" required />
            </div>

            <div className="space-y-2">
              <Label>Covered Elevators <span className="text-destructive">*</span></Label>
              <div className="grid max-h-36 gap-2 overflow-y-auto rounded-md border border-border p-3 sm:grid-cols-2">
                {siteElevators.map((elv) => {
                  const selected = createForm.watch('elevatorIds').includes(elv.id);
                  return (
                    <label key={elv.id} className="flex items-center gap-2 text-sm cursor-pointer">
                      <Checkbox
                        checked={selected}
                        onCheckedChange={() => {
                          const curr = createForm.getValues('elevatorIds');
                          const next = curr.includes(elv.id)
                            ? curr.filter((id) => id !== elv.id)
                            : [...curr, elv.id];
                          createForm.setValue('elevatorIds', next, { shouldValidate: true });
                        }}
                      />
                      <span>{elv.elevatorCode} — {elv.elevatorName}</span>
                    </label>
                  );
                })}
              </div>
              {createForm.formState.errors.elevatorIds ? (
                <p className="text-xs text-destructive">{createForm.formState.errors.elevatorIds.message}</p>
              ) : null}
            </div>

            <TextareaField control={createForm.control} name="notes" label="Notes" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Create AMC</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(renewTarget)} onOpenChange={(open) => !open && setRenewTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Renew AMC: {renewTarget?.contractNumber}</DialogTitle>
            <DialogDescription>Creates a linked renewal contract and schedules new visits.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={renewForm.handleSubmit((vals) => {
              if (renewTarget) renewMutation.mutate({ id: renewTarget.id, payload: vals });
            })}
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <DatePickerField control={renewForm.control} name="startDate" label="New Start Date" required />
              <DatePickerField control={renewForm.control} name="endDate" label="New End Date" required />
            </div>
            <TextInputField control={renewForm.control} name="contractValue" label="Renewal Value (INR)" type="number" required />
            <TextareaField control={renewForm.control} name="notes" label="Renewal Notes" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenewTarget(null)}>Cancel</Button>
              <Button type="submit" disabled={renewMutation.isPending}>Confirm Renewal</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `AMC ${viewing.contractNumber}` : 'AMC Contract Details'}
        subtitle={viewing ? `${viewing.customerName} • ${viewing.siteName}` : undefined}
        badge={
          viewing ? (
            <Badge variant={STATUS_BADGE[viewing.status]}>{viewing.status.toUpperCase()}</Badge>
          ) : null
        }
        sections={
          viewing
            ? [
                {
                  title: 'Contract Coverage & Terms',
                  fields: [
                    { label: 'Plan Type', value: viewing.planType.replace(/_/g, ' ') },
                    { label: 'Billing Frequency', value: viewing.billingFrequency.replace(/_/g, ' ') },
                    { label: 'Visit Frequency', value: viewing.visitFrequency.replace(/_/g, ' ') },
                    { label: 'Contract Value', value: INR_FORMATTER.format(Number(viewing.contractValue)) },
                    { label: 'Period', value: `${viewing.startDate} to ${viewing.endDate}` },
                    { label: 'Covered Elevators', value: String(viewing.elevatorCount) },
                  ],
                },
              ]
            : []
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(o) => !o && deleteState.setTarget(null)}
        entityName="AMC contract"
        recordLabel={deleteState.target?.contractNumber}
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
