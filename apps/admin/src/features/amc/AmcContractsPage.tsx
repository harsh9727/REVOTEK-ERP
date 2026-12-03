import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AMC_BILLING_FREQUENCIES,
  AMC_CONTRACT_TYPES,
  AMC_DISCOUNT_TYPES,
  AMC_PLAN_TYPES,
  AMC_STATUSES,
  AMC_VISIT_FREQUENCIES,
  APP_CONSTANTS,
  createAmcContractSchema,
  renewAmcContractSchema,
  type AmcContractDetailItem,
  type AmcContractItem,
  type AmcPackageItem,
  type AmcStatus,
  type CreateAmcContractInput,
  type CustomerItem,
  type ElevatorItem,
  type EmployeeItem,
  type RenewAmcContractInput,
  type SiteItem,
} from '@revotek/shared';
import { Plus, Wrench } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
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
  CheckboxField,
  DatePickerField,
  SelectField,
  TextareaField,
  TextInputField,
} from '@/components/shared/FormFields';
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
import { AmcContractDetailModal } from './AmcContractDetailModal';

export type AmcContractsMode =
  | 'all'
  | 'active'
  | 'expiring'
  | 'expired'
  | 'draft'
  | 'renewed'
  | 'reports';

const MODE_META: Record<
  AmcContractsMode,
  {
    title: string;
    description: string;
    filter: 'all' | 'active' | 'expiring' | 'expired' | 'draft' | 'renewed';
  }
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
  draft: {
    title: 'Draft & Pending Approval AMCs',
    description: 'Draft and discount-escalated contracts awaiting review and activation.',
    filter: 'draft',
  },
  renewed: {
    title: 'Renewed Contracts Archive',
    description: 'Historical contracts succeeded by linked renewal agreements.',
    filter: 'renewed',
  },
  reports: {
    title: 'AMC Reports',
    description: 'AMC coverage, contract values, and exportable renewal status.',
    filter: 'all',
  },
};

const STATUS_BADGE: Record<
  AmcStatus,
  'secondary' | 'success' | 'destructive' | 'outline' | 'warning'
> = {
  draft: 'secondary',
  pending_approval: 'warning',
  active: 'success',
  on_hold: 'warning',
  expired: 'destructive',
  renewed: 'outline',
  terminated: 'destructive',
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
    sortOrder: 'asc',
  });
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    planType: 'all',
    billingFrequency: 'all',
    status: 'all',
  });
  const [createOpen, setCreateOpen] = React.useState(false);
  const [renewTarget, setRenewTarget] = React.useState<AmcContractItem | null>(null);
  const [detailContractId, setDetailContractId] = React.useState<string | null>(null);

  const handleRecordDownload = useRecordDownload();
  const deleteState = useConfirmDeleteState<AmcContractItem>({
    buildUrl: (r) => `/amc/contracts/${r.id}`,
    invalidateKeys: [['amc']],
    successTitle: 'Draft AMC contract archived',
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
          status:
            typeof filterValues.status === 'string' && filterValues.status !== 'all'
              ? filterValues.status
              : undefined,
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
    enabled: createOpen,
  });
  const sitesQuery = useQuery({
    queryKey: ['customers', 'sites'],
    queryFn: () => apiGet<SiteItem[]>('/customers/sites'),
    enabled: createOpen,
  });
  const elevatorsQuery = useQuery({
    queryKey: ['customers', 'elevators'],
    queryFn: () => apiGet<ElevatorItem[]>('/customers/elevators'),
    enabled: createOpen,
  });
  const packagesQuery = useQuery({
    queryKey: ['amc', 'packages', 'active'],
    queryFn: () => apiGet<AmcPackageItem[]>('/amc/packages', { activeOnly: 'true' }),
    enabled: createOpen,
  });
  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
    enabled: createOpen,
  });

  const createForm = useForm<CreateAmcContractInput>({
    resolver: zodResolver(createAmcContractSchema) as unknown as Resolver<CreateAmcContractInput>,
    defaultValues: {
      customerId: '',
      siteId: '',
      packageId: '',
      contractType: 'new',
      planType: 'comprehensive',
      billingFrequency: 'quarterly',
      visitFrequency: 'monthly',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10),
      status: 'active',
      baseAmount: 0,
      discountType: 'none',
      discountValue: 0,
      taxRatePercent: 18,
      isInterstateGst: false,
      contractValue: 0,
      elevatorIds: [],
      technicianEmployeeId: '',
      backupTechnicianEmployeeId: '',
      salesOwnerId: '',
      sparePartsIncluded: true,
      emergencyCalloutIncluded: true,
      includedCalloutsCount: 0,
      responseSlaHours: 4,
      resolutionSlaHours: 24,
      scheduleMode: 'per_elevator',
      autoRenewal: false,
      autoGenerateVisits: true,
      autoGenerateBilling: true,
      coverageScope: '',
      exclusions: '',
      notes: '',
    },
  });

  const renewForm = useForm<RenewAmcContractInput>({
    resolver: zodResolver(renewAmcContractSchema) as unknown as Resolver<RenewAmcContractInput>,
    defaultValues: {
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10),
      contractValue: 0,
      escalationPercent: 0,
      autoGenerateVisits: true,
      autoGenerateBilling: true,
      notes: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateAmcContractInput) =>
      apiPost('/amc/contracts', {
        ...payload,
        packageId: payload.packageId || null,
        technicianEmployeeId: payload.technicianEmployeeId || null,
        backupTechnicianEmployeeId: payload.backupTechnicianEmployeeId || null,
        salesOwnerId: payload.salesOwnerId || null,
      }),
    onSuccess: () => {
      toast.success(
        'AMC contract created',
        'Multi-elevator PM visits & billing milestones generated automatically.',
      );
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

  const selectedCustomerId = createForm.watch('customerId');
  const selectedSiteId = createForm.watch('siteId');
  const selectedPackageId = createForm.watch('packageId');
  const watchedElevators = createForm.watch('elevatorIds');

  const customerSites = React.useMemo(
    () =>
      (sitesQuery.data?.data ?? []).filter(
        (s) => !selectedCustomerId || s.customerId === selectedCustomerId,
      ),
    [sitesQuery.data, selectedCustomerId],
  );

  const siteElevators = React.useMemo(
    () =>
      (elevatorsQuery.data?.data ?? []).filter(
        (e) => !selectedSiteId || e.siteId === selectedSiteId,
      ),
    [elevatorsQuery.data, selectedSiteId],
  );

  // Auto-apply selected package defaults
  React.useEffect(() => {
    if (!selectedPackageId) return;
    const pkg = (packagesQuery.data?.data ?? []).find((p) => p.id === selectedPackageId);
    if (!pkg) return;
    createForm.setValue('planType', pkg.planType);
    createForm.setValue('billingFrequency', pkg.defaultBillingFrequency);
    createForm.setValue('visitFrequency', pkg.defaultVisitFrequency);
    createForm.setValue('taxRatePercent', Number(pkg.defaultTaxRatePercent));
    createForm.setValue('sparePartsIncluded', pkg.sparePartsIncluded);
    createForm.setValue('emergencyCalloutIncluded', pkg.emergencyCalloutIncluded);
    createForm.setValue('includedCalloutsCount', pkg.includedCalloutsCount);
    createForm.setValue('responseSlaHours', pkg.responseSlaHours);
    createForm.setValue('resolutionSlaHours', pkg.resolutionSlaHours);
    if (pkg.scopeSummary) createForm.setValue('coverageScope', pkg.scopeSummary);
    if (pkg.exclusionsSummary) createForm.setValue('exclusions', pkg.exclusionsSummary);
    const liftCount = Math.max(1, watchedElevators.length);
    const base = Number(pkg.defaultPricePerElevator) * liftCount;
    if (base > 0) createForm.setValue('baseAmount', base);
  }, [selectedPackageId, packagesQuery.data, watchedElevators.length, createForm]);

  const baseAmt = Number(createForm.watch('baseAmount') || 0);
  const discType = createForm.watch('discountType');
  const discVal = Number(createForm.watch('discountValue') || 0);
  const taxRate = Number(createForm.watch('taxRatePercent') || 0);
  const previewDiscount =
    discType === 'percent'
      ? (baseAmt * Math.min(100, discVal)) / 100
      : discType === 'fixed'
        ? Math.min(baseAmt, discVal)
        : 0;
  const previewNet = Math.max(0, baseAmt - previewDiscount);
  const previewTotal =
    baseAmt > 0 ? Math.round((previewNet * (1 + taxRate / 100)) * 100) / 100 : Number(createForm.watch('contractValue') || 0);

  const openRenewFromDetail = (detail: AmcContractDetailItem) => {
    setDetailContractId(null);
    renewForm.reset({
      startDate: detail.endDate,
      endDate: new Date(Date.parse(detail.endDate) + 365 * 86_400_000).toISOString().slice(0, 10),
      contractValue: Number(detail.contractValue),
      autoGenerateVisits: true,
      autoGenerateBilling: true,
      notes: '',
    });
    setRenewTarget(detail);
  };

  const columns: DataTableColumn<AmcContractItem>[] = [
    {
      key: 'contractNumber',
      header: 'AMC #',
      exportValue: (r) => r.contractNumber,
      render: (r) => (
        <button
          type="button"
          className="font-mono text-xs font-semibold text-primary hover:underline"
          onClick={() => setDetailContractId(r.id)}
        >
          {r.contractNumber}
        </button>
      ),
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
      header: 'Plan & Elevators',
      exportValue: (r) => `${r.planType} / ${r.visitFrequency} (${r.elevatorCount} lifts)`,
      render: (r) => (
        <div>
          <p className="text-sm">
            {r.planType.replace(/_/g, ' ')} • {r.visitFrequency.replace(/_/g, ' ')}
          </p>
          <p className="text-xs text-muted-foreground">
            {r.elevatorCount} lift{r.elevatorCount === 1 ? '' : 's'}
            {r.technicianName ? ` • ${r.technicianName}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'period',
      header: 'Period',
      exportValue: (r) => `${r.startDate} to ${r.endDate}`,
      render: (r) => (
        <div>
          <p>
            {r.startDate} &rarr; {r.endDate}
          </p>
          <p className="text-xs text-muted-foreground">
            {r.daysRemaining >= 0
              ? `${r.daysRemaining}d remaining`
              : `${Math.abs(r.daysRemaining)}d overdue`}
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
      render: (r) => (
        <Badge variant={STATUS_BADGE[r.status]}>
          {r.status.replace(/_/g, ' ').toUpperCase()}
        </Badge>
      ),
    },
  ];

  const rowActions: DataTableRowAction<AmcContractItem>[] = [
    {
      label: 'Open 360° Detail',
      onClick: (r) => setDetailContractId(r.id),
    },
    ...(hasPermission('amc.update')
      ? [
          {
            label: 'Renew Contract',
            disabled: (r: AmcContractItem) =>
              r.status === 'renewed' || r.status === 'cancelled' || r.status === 'terminated',
            onClick: (r: AmcContractItem) => {
              renewForm.reset({
                startDate: r.endDate,
                endDate: new Date(Date.parse(r.endDate) + 365 * 86_400_000)
                  .toISOString()
                  .slice(0, 10),
                contractValue: Number(r.contractValue),
                autoGenerateVisits: true,
                autoGenerateBilling: true,
                notes: '',
              });
              setRenewTarget(r);
            },
          },
        ]
      : []),
  ];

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
              key: 'status',
              label: 'Status',
              type: 'select',
              allLabel: 'All Statuses',
              options: AMC_STATUSES.map((s) => ({
                value: s,
                label: s.replace(/_/g, ' ').toUpperCase(),
              })),
            },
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
          onView: (r) => setDetailContractId(r.id),
          onEdit: (r) => {
            renewForm.reset({
              startDate: r.endDate,
              endDate: new Date(Date.parse(r.endDate) + 365 * 86_400_000).toISOString().slice(0, 10),
              contractValue: Number(r.contractValue),
              autoGenerateVisits: true,
              autoGenerateBilling: true,
              notes: '',
            });
            setRenewTarget(r);
          },
          canEdit: hasPermission('amc.update'),
          editDisabled: (r) =>
            r.status === 'renewed' || r.status === 'cancelled' || r.status === 'terminated',
          editTooltip: 'Renew Contract',
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('amc.delete'),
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
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Enterprise AMC Contract</DialogTitle>
            <DialogDescription>
              Validates Customer &rarr; Site &rarr; Elevators ownership, computes GST pricing, and generates per-elevator PM &amp; billing schedules.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={createForm.handleSubmit((vals) => createMutation.mutate(vals))}
            className="space-y-4"
          >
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
                options={customerSites.map((s) => ({
                  label: `${s.siteCode} — ${s.siteName}`,
                  value: s.id,
                }))}
              />
              <SelectField
                control={createForm.control}
                name="packageId"
                label="AMC Package Template (Optional)"
                options={(packagesQuery.data?.data ?? []).map((p) => ({
                  label: `${p.code} — ${p.name}`,
                  value: p.id,
                }))}
              />
              <SelectField
                control={createForm.control}
                name="contractType"
                label="Contract Type"
                options={AMC_CONTRACT_TYPES.map((t) => ({
                  label: t.replace(/_/g, ' ').toUpperCase(),
                  value: t,
                }))}
              />
              <SelectField
                control={createForm.control}
                name="planType"
                label="Plan Type"
                required
                options={AMC_PLAN_TYPES.map((p) => ({
                  label: p.replace(/_/g, ' '),
                  value: p,
                }))}
              />
              <SelectField
                control={createForm.control}
                name="visitFrequency"
                label="PM Visit Frequency"
                required
                options={AMC_VISIT_FREQUENCIES.map((v) => ({
                  label: v.replace(/_/g, ' '),
                  value: v,
                }))}
              />
              <SelectField
                control={createForm.control}
                name="billingFrequency"
                label="Billing Cycle"
                required
                options={AMC_BILLING_FREQUENCIES.map((b) => ({
                  label: b.replace(/_/g, ' '),
                  value: b,
                }))}
              />
              <SelectField
                control={createForm.control}
                name="status"
                label="Initial Status"
                options={[
                  { label: 'Active (Auto-Schedule)', value: 'active' },
                  { label: 'Draft', value: 'draft' },
                  { label: 'Pending Approval', value: 'pending_approval' },
                ]}
              />
              <DatePickerField control={createForm.control} name="startDate" label="Start Date" required />
              <DatePickerField control={createForm.control} name="endDate" label="End Date" required />
            </div>

            <div className="space-y-2 rounded-lg border border-border p-3">
              <div className="flex items-center justify-between">
                <Label>
                  Covered Elevators <span className="text-destructive">*</span>
                </Label>
                {siteElevators.length > 0 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      createForm.setValue(
                        'elevatorIds',
                        siteElevators.map((e) => e.id),
                        { shouldValidate: true },
                      )
                    }
                  >
                    Select All ({siteElevators.length})
                  </Button>
                ) : null}
              </div>
              <div className="grid max-h-36 gap-2 overflow-y-auto sm:grid-cols-2">
                {siteElevators.map((elv) => {
                  const selected = watchedElevators.includes(elv.id);
                  return (
                    <label key={elv.id} className="flex cursor-pointer items-center gap-2 text-sm">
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
                      <span>
                        {elv.elevatorCode} — {elv.elevatorName}
                      </span>
                    </label>
                  );
                })}
              </div>
              {createForm.formState.errors.elevatorIds ? (
                <p className="text-xs text-destructive">
                  {createForm.formState.errors.elevatorIds.message}
                </p>
              ) : null}
            </div>

            <div className="grid gap-4 rounded-lg border border-border bg-muted/20 p-3 sm:grid-cols-4">
              <TextInputField control={createForm.control} name="baseAmount" label="Base Amount (Excl. Tax)" type="number" />
              <SelectField
                control={createForm.control}
                name="discountType"
                label="Discount Type"
                options={AMC_DISCOUNT_TYPES.map((d) => ({ label: d.toUpperCase(), value: d }))}
              />
              <TextInputField control={createForm.control} name="discountValue" label="Discount Value" type="number" />
              <TextInputField control={createForm.control} name="taxRatePercent" label="GST %" type="number" />
              <TextInputField control={createForm.control} name="contractValue" label="Or Direct Total (INR)" type="number" />
              <div className="flex flex-col justify-center sm:col-span-3">
                <p className="text-xs text-muted-foreground">Calculated Contract Total (incl. GST)</p>
                <p className="text-base font-bold text-primary">{INR_FORMATTER.format(previewTotal)}</p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <SelectField
                control={createForm.control}
                name="technicianEmployeeId"
                label="Primary Technician"
                options={(employeesQuery.data?.data ?? []).map((e) => ({
                  label: `${e.employeeCode} — ${e.fullName}`,
                  value: e.id,
                }))}
              />
              <SelectField
                control={createForm.control}
                name="backupTechnicianEmployeeId"
                label="Backup Technician"
                options={(employeesQuery.data?.data ?? []).map((e) => ({
                  label: `${e.employeeCode} — ${e.fullName}`,
                  value: e.id,
                }))}
              />
              <SelectField
                control={createForm.control}
                name="salesOwnerId"
                label="Sales / Account Owner"
                options={(employeesQuery.data?.data ?? []).map((e) => ({
                  label: `${e.employeeCode} — ${e.fullName}`,
                  value: e.id,
                }))}
              />
              <TextInputField control={createForm.control} name="responseSlaHours" label="Response SLA (Hours)" type="number" />
              <TextInputField control={createForm.control} name="resolutionSlaHours" label="Resolution SLA (Hours)" type="number" />
              <TextInputField control={createForm.control} name="includedCalloutsCount" label="Included Callouts (0=Unlimited)" type="number" />
            </div>

            <div className="flex flex-wrap gap-5">
              <CheckboxField control={createForm.control} name="sparePartsIncluded" label="Spare Parts Included" />
              <CheckboxField control={createForm.control} name="emergencyCalloutIncluded" label="Emergency Callouts Covered" />
              <CheckboxField control={createForm.control} name="autoRenewal" label="Auto-Renewal Eligible" />
              <CheckboxField control={createForm.control} name="autoGenerateVisits" label="Generate PM Visit Schedule" />
              <CheckboxField control={createForm.control} name="autoGenerateBilling" label="Generate Billing Milestones" />
            </div>

            <TextareaField control={createForm.control} name="notes" label="Contract Notes" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                Create AMC
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(renewTarget)} onOpenChange={(open) => !open && setRenewTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Renew AMC: {renewTarget?.contractNumber}</DialogTitle>
            <DialogDescription>
              Creates a linked renewal contract, preserves historical records, and syncs CRM renewal opportunities.
            </DialogDescription>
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
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={renewForm.control} name="contractValue" label="Renewal Value (INR)" type="number" required />
              <TextInputField control={renewForm.control} name="escalationPercent" label="Or Escalation (%)" type="number" />
            </div>
            <TextareaField control={renewForm.control} name="notes" label="Renewal Notes" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenewTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={renewMutation.isPending}>
                Confirm Renewal
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AmcContractDetailModal
        contractId={detailContractId}
        onClose={() => setDetailContractId(null)}
        onOpenRenew={openRenewFromDetail}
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
