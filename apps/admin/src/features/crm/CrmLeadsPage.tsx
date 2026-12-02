import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  createLeadSchema,
  CRM_CUSTOMER_TYPES,
  CRM_PRIORITIES,
  LEAD_REQUIREMENT_TYPES,
  LEAD_STAGES,
  type CreateLeadInput,
  type DepartmentItem,
  type EmployeeItem,
  type LeadItem,
  type LeadSourceItem,
  type LeadStage,
} from '@revotek/shared';
import { Plus, Target } from 'lucide-react';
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { CrmAmcRenewalsPage } from './CrmAmcRenewalsPage';
import { formatLabel, INR_FORMATTER, STAGE_BADGE } from './CrmBadges';
import { CrmCommunicationsPage } from './CrmCommunicationsPage';
import { CrmDashboardView } from './CrmDashboardView';
import { CrmEnquiriesPage } from './CrmEnquiriesPage';
import { CrmPipelineBoard } from './CrmPipelineBoard';
import { CrmReportsPage } from './CrmReportsPage';
import { CrmSettingsPage } from './CrmSettingsPage';
import { CrmSiteVisitsPage } from './CrmSiteVisitsPage';
import { LeadDetailModal } from './LeadDetailModal';

export type CrmLeadsMode =
  | 'dashboard'
  | 'leads'
  | 'enquiries'
  | 'pipeline'
  | 'opportunities'
  | 'site-visits'
  | 'amc-renewals'
  | 'communications'
  | 'lost'
  | 'reports'
  | 'settings';

export function CrmLeadsPage({ mode = 'leads' }: { mode?: CrmLeadsMode }) {
  if (mode === 'dashboard') return <CrmDashboardView />;
  if (mode === 'enquiries') return <CrmEnquiriesPage />;
  if (mode === 'pipeline') return <CrmPipelineBoard defaultView="board" />;
  if (mode === 'opportunities') return <CrmPipelineBoard defaultView="list" />;
  if (mode === 'site-visits') return <CrmSiteVisitsPage />;
  if (mode === 'amc-renewals') return <CrmAmcRenewalsPage />;
  if (mode === 'communications') return <CrmCommunicationsPage />;
  if (mode === 'reports') return <CrmReportsPage />;
  if (mode === 'settings') return <CrmSettingsPage />;

  return <CrmLeadsTableView mode={mode === 'lost' ? 'lost' : 'leads'} />;
}

function CrmLeadsTableView({ mode }: { mode: 'leads' | 'lost' }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: mode === 'lost' ? 'lost' : 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });

  React.useEffect(() => {
    setQueryState((prev) => ({
      ...prev,
      page: 1,
      status: mode === 'lost' ? 'lost' : 'all',
    }));
  }, [mode]);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<LeadItem | null>(null);
  const [viewing, setViewing] = React.useState<LeadItem | null>(null);
  const [lostTarget, setLostTarget] = React.useState<LeadItem | null>(null);
  const [lostReason, setLostReason] = React.useState('');
  const handleRecordDownload = useRecordDownload();
  const deleteState = useConfirmDeleteState<LeadItem>({
    buildUrl: (r) => `/crm/leads/${r.id}`,
    invalidateKeys: [['crm', 'leads']],
    successTitle: 'Lead deleted',
  });

  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    requirementType: 'all',
    customerType: 'all',
    priority: 'all',
    sourceId: 'all',
    assignedEmployeeId: 'all',
  });

  const leadsQuery = useQuery({
    queryKey: ['crm', 'leads', mode, queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<LeadItem[]>(
        '/crm/leads',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          stage: queryState.status,
          requirementType:
            typeof filterValues.requirementType === 'string' && filterValues.requirementType !== 'all'
              ? filterValues.requirementType
              : undefined,
          customerType:
            typeof filterValues.customerType === 'string' && filterValues.customerType !== 'all'
              ? filterValues.customerType
              : undefined,
          priority:
            typeof filterValues.priority === 'string' && filterValues.priority !== 'all'
              ? filterValues.priority
              : undefined,
          sourceId:
            typeof filterValues.sourceId === 'string' && filterValues.sourceId !== 'all'
              ? filterValues.sourceId
              : undefined,
          assignedEmployeeId:
            typeof filterValues.assignedEmployeeId === 'string' &&
            filterValues.assignedEmployeeId !== 'all'
              ? filterValues.assignedEmployeeId
              : undefined,
        },
        { signal },
      ),
  });

  const sourcesQuery = useQuery({
    queryKey: ['crm', 'sources'],
    queryFn: () => apiGet<LeadSourceItem[]>('/crm/sources'),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments', 'lead-lookup'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });

  const form = useForm<CreateLeadInput>({
    resolver: zodResolver(createLeadSchema) as unknown as Resolver<CreateLeadInput>,
    defaultValues: {
      leadDate: new Date().toISOString().slice(0, 10),
      leadName: '',
      contactName: '',
      companyName: '',
      email: '',
      phone: '',
      alternatePhone: '',
      whatsappNumber: '',
      customerType: 'commercial_building',
      address: '',
      area: '',
      city: '',
      state: '',
      postalCode: '',
      buildingName: '',
      requirementType: 'new_installation',
      elevatorCount: 1,
      estimatedValue: 0,
      expectedClosingDate: '',
      sourceId: null,
      assignedEmployeeId: null,
      departmentId: null,
      priority: 'normal',
      stage: 'new',
      nextFollowUpDate: '',
      notes: '',
      internalRemarks: '',
      ignoreDuplicateWarning: false,
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateLeadInput) =>
      editing ? apiPatch(`/crm/leads/${editing.id}`, payload) : apiPost('/crm/leads', payload),
    onSuccess: () => {
      toast.success(editing ? 'Lead updated' : 'Lead created');
      setCreateOpen(false);
      setEditing(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['crm', 'leads'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const stageMutation = useMutation({
    mutationFn: ({ id, stage, reason }: { id: string; stage: LeadStage; reason?: string }) =>
      apiPost(`/crm/leads/${id}/stage`, { stage, lostReason: reason }),
    onSuccess: () => {
      toast.success('Lead stage updated');
      setLostTarget(null);
      setLostReason('');
      void queryClient.invalidateQueries({ queryKey: ['crm', 'leads'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const convertMutation = useMutation({
    mutationFn: (leadId: string) => apiPost(`/customers/convert-lead/${leadId}`),
    onSuccess: () => {
      toast.success('Lead converted', 'Customer, primary contact, and site created.');
      void queryClient.invalidateQueries({ queryKey: ['crm', 'leads'] });
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err) => toast.error('Conversion failed', err.message),
  });

  const rows = leadsQuery.data?.data ?? [];

  const columns: DataTableColumn<LeadItem>[] = [
    {
      key: 'leadNumber',
      header: 'Lead #',
      exportValue: (r) => r.leadNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.leadNumber}</span>,
    },
    {
      key: 'contactName',
      header: 'Contact & Site',
      exportValue: (r) => `${r.contactName} (${r.buildingName ?? ''})`,
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.contactName}</p>
          <p className="text-xs text-muted-foreground">
            {r.buildingName || r.companyName || r.phone}
          </p>
        </div>
      ),
    },
    {
      key: 'requirementType',
      header: 'Requirement',
      exportValue: (r) => `${r.requirementType} (${r.elevatorCount} lifts)`,
      render: (r) => (
        <span>
          {r.requirementType.replace(/_/g, ' ')} ({r.elevatorCount})
        </span>
      ),
    },
    {
      key: 'estimatedValue',
      header: 'Est. Value',
      exportValue: (r) => r.estimatedValue,
      render: (r) => INR_FORMATTER.format(Number(r.estimatedValue || 0)),
    },
    {
      key: 'stage',
      header: 'Stage',
      exportValue: (r) => r.stage,
      render: (r) => (
        <Badge variant={STAGE_BADGE[r.stage]}>{r.stage.replace(/_/g, ' ').toUpperCase()}</Badge>
      ),
    },
    {
      key: 'nextFollowUpDate',
      header: 'Next Follow-up',
      exportValue: (r) => r.nextFollowUpDate ?? '',
      render: (r) => r.nextFollowUpDate || '—',
    },
  ];

  const rowActions: DataTableRowAction<LeadItem>[] = hasPermission('leads.update')
    ? [
        {
          label: 'Open Workspace (11 Tabs)',
          onClick: (r) => setViewing(r),
        },
        {
          label: 'Move to Proposal Sent',
          disabled: (r) => r.stage === 'won' || r.stage === 'lost',
          onClick: (r) => stageMutation.mutate({ id: r.id, stage: 'proposal_sent' }),
        },
        {
          label: 'Mark Won',
          disabled: (r) => r.stage === 'won' || r.stage === 'lost',
          onClick: (r) => stageMutation.mutate({ id: r.id, stage: 'won' }),
        },
        ...(hasPermission('customers.create')
          ? [
              {
                label: 'Convert to Customer',
                disabled: (r: LeadItem) => Boolean(r.convertedCustomerId) || r.stage === 'lost',
                onClick: (r: LeadItem) => convertMutation.mutate(r.id),
              },
            ]
          : []),
        {
          label: 'Mark Lost',
          destructive: true,
          disabled: (r) => r.stage === 'lost' || Boolean(r.convertedCustomerId),
          onClick: (r) => setLostTarget(r),
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'lost' ? 'Lost Leads Archive' : 'Leads & Inquiries'}
        description="Track elevator sales inquiries, site visits, proposals, and conversion stages."
        actions={
          hasPermission('leads.create') ? (
            <Button type="button" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Lead
            </Button>
          ) : null
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        isLoading={leadsQuery.isLoading}
        isFetching={leadsQuery.isFetching}
        isError={leadsQuery.isError}
        errorMessage={leadsQuery.error?.message}
        onRetry={() => void leadsQuery.refetch()}
        onRefresh={() => void leadsQuery.refetch()}
        searchPlaceholder="Search lead #, contact, company, phone, or city..."
        statusOptions={LEAD_STAGES.map((s) => ({
          label: s.replace(/_/g, ' ').toUpperCase(),
          value: s,
        }))}
        filterConfig={
          [
            {
              key: 'requirementType',
              label: 'Requirement Type',
              type: 'select',
              allLabel: 'All Requirements',
              options: LEAD_REQUIREMENT_TYPES.map((t) => ({
                label: t.replace(/_/g, ' ').toUpperCase(),
                value: t,
              })),
            },
            {
              key: 'customerType',
              label: 'Customer Type',
              type: 'select',
              allLabel: 'All Customer Types',
              options: CRM_CUSTOMER_TYPES.map((ct) => ({
                label: formatLabel(ct),
                value: ct,
              })),
            },
            {
              key: 'priority',
              label: 'Priority',
              type: 'select',
              allLabel: 'All Priorities',
              options: CRM_PRIORITIES.map((pr) => ({
                label: pr.toUpperCase(),
                value: pr,
              })),
            },
            {
              key: 'sourceId',
              label: 'Lead Source',
              type: 'select',
              allLabel: 'All Sources',
              options: (sourcesQuery.data?.data ?? []).map((s) => ({
                label: s.name,
                value: s.id,
              })),
            },
            {
              key: 'assignedEmployeeId',
              label: 'Assigned To',
              type: 'select',
              allLabel: 'All Owners',
              options: (employeesQuery.data?.data ?? []).map((e) => ({
                label: `${e.employeeCode} — ${e.fullName}`,
                value: e.id,
              })),
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        exportFilename={`revotek-crm-${mode}`}
        canExport={hasPermission('crm.export') || hasPermission('leads.read')}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              leadDate: r.leadDate ?? new Date().toISOString().slice(0, 10),
              leadName: r.leadName ?? '',
              contactName: r.contactName,
              companyName: r.companyName ?? '',
              email: r.email ?? '',
              phone: r.phone,
              alternatePhone: r.alternatePhone ?? '',
              whatsappNumber: r.whatsappNumber ?? '',
              customerType: r.customerType ?? 'commercial_building',
              address: r.address ?? '',
              area: r.area ?? '',
              city: r.city ?? '',
              state: r.state ?? '',
              postalCode: r.postalCode ?? '',
              buildingName: r.buildingName ?? '',
              requirementType: r.requirementType,
              elevatorCount: r.elevatorCount,
              estimatedValue: Number(r.estimatedValue),
              expectedClosingDate: r.expectedClosingDate ?? '',
              sourceId: r.sourceId ?? null,
              assignedEmployeeId: r.assignedEmployeeId ?? null,
              departmentId: r.departmentId ?? null,
              priority: r.priority ?? 'normal',
              stage: r.stage,
              nextFollowUpDate: r.nextFollowUpDate ?? '',
              notes: r.notes ?? '',
              internalRemarks: r.internalRemarks ?? '',
              ignoreDuplicateWarning: false,
            });
            setCreateOpen(true);
          },
          canEdit: hasPermission('leads.update'),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('leads.delete') || hasPermission('leads.update'),
          deleteDisabled: (r) => Boolean(r.convertedCustomerId),
          deleteTooltip: (r) =>
            r.convertedCustomerId ? 'Converted leads cannot be deleted' : 'Delete',
          onDownload: (r, format) =>
            handleRecordDownload('lead', r.id, format, `${r.leadNumber}_Lead_Profile`),
          canDownload: hasPermission('leads.read'),
          extraActions: rowActions,
        }}
        totalItems={leadsQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        emptyTitle="No leads recorded"
        emptyDescription="Capture elevator inquiries and track follow-ups through proposal and win stages."
        emptyAction={
          hasPermission('leads.create') ? (
            <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
              <Target className="h-4 w-4" aria-hidden="true" />
              Add Lead
            </Button>
          ) : null
        }
      />

      <Dialog
        open={createOpen}
        onOpenChange={(next) => {
          setCreateOpen(next);
          if (!next) setEditing(null);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.leadNumber}` : 'Capture New Lead'}</DialogTitle>
            <DialogDescription>Duplicate open leads with matching phone &amp; site are guarded automatically.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <DatePickerField control={form.control} name="leadDate" label="Lead Date" />
              <TextInputField control={form.control} name="leadName" label="Lead Title / Project" />
              <TextInputField control={form.control} name="contactName" label="Contact Person" required />
              <TextInputField control={form.control} name="companyName" label="Company / Builder" />
              <TextInputField control={form.control} name="phone" label="Mobile Number" required />
              <TextInputField control={form.control} name="alternatePhone" label="Alternate Mobile" />
              <TextInputField control={form.control} name="whatsappNumber" label="WhatsApp Number" />
              <TextInputField control={form.control} name="email" label="Email" type="email" />
              <SelectField
                control={form.control}
                name="customerType"
                label="Customer Segment"
                options={CRM_CUSTOMER_TYPES.map((ct) => ({ label: formatLabel(ct), value: ct }))}
              />
              <TextInputField control={form.control} name="buildingName" label="Site / Building Name" />
              <TextInputField control={form.control} name="area" label="Area / Locality" />
              <TextInputField control={form.control} name="city" label="City" />
              <TextInputField control={form.control} name="state" label="State" />
              <TextInputField control={form.control} name="postalCode" label="PIN Code" />
              <SelectField
                control={form.control}
                name="requirementType"
                label="Requirement Type"
                required
                options={LEAD_REQUIREMENT_TYPES.map((t) => ({ label: formatLabel(t), value: t }))}
              />
              <TextInputField control={form.control} name="elevatorCount" label="No. of Elevators" type="number" required />
              <TextInputField control={form.control} name="estimatedValue" label="Estimated Budget (INR)" type="number" required />
              <DatePickerField control={form.control} name="expectedClosingDate" label="Expected Closing Date" />
              <DatePickerField control={form.control} name="nextFollowUpDate" label="Next Follow-up Date" />
              <SelectField
                control={form.control}
                name="priority"
                label="Priority"
                options={CRM_PRIORITIES.map((p) => ({ label: p.toUpperCase(), value: p }))}
              />
              <SelectField
                control={form.control}
                name="sourceId"
                label="Lead Source"
                options={(sourcesQuery.data?.data ?? []).map((s) => ({ label: s.name, value: s.id }))}
              />
              <SelectField
                control={form.control}
                name="assignedEmployeeId"
                label="Sales Owner"
                options={(employeesQuery.data?.data ?? []).map((e) => ({
                  label: `${e.employeeCode} — ${e.fullName}`,
                  value: e.id,
                }))}
              />
              <SelectField
                control={form.control}
                name="departmentId"
                label="Department"
                options={(departmentsQuery.data?.data ?? []).map((dep) => ({
                  label: dep.name,
                  value: dep.id,
                }))}
              />
              <div className="sm:col-span-3">
                <TextInputField control={form.control} name="address" label="Full Site Address" />
              </div>
              <div className="sm:col-span-3 grid gap-4 sm:grid-cols-2">
                <TextareaField control={form.control} name="notes" label="Requirement Description" />
                <TextareaField control={form.control} name="internalRemarks" label="Internal Remarks" />
              </div>
            </div>
            {!editing ? (
              <CheckboxField
                control={form.control}
                name="ignoreDuplicateWarning"
                label="Proceed even if another open lead uses a similar phone or site"
              />
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Saving...' : 'Save Lead'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(lostTarget)} onOpenChange={(open) => !open && setLostTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark Lead as Lost: {lostTarget?.leadNumber}</DialogTitle>
            <DialogDescription>Provide the reason why this opportunity was lost.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="lost-reason">
              Lost Reason <span className="text-destructive">*</span>
            </Label>
            <Input
              id="lost-reason"
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value)}
              placeholder="e.g. Budget mismatch, competitor selected, project postponed"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setLostTarget(null)}>Cancel</Button>
            <Button
              type="button"
              variant="destructive"
              disabled={lostReason.trim().length < 3 || stageMutation.isPending}
              onClick={() => {
                if (lostTarget) {
                  stageMutation.mutate({ id: lostTarget.id, stage: 'lost', reason: lostReason.trim() });
                }
              }}
            >
              Confirm Lost
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <LeadDetailModal
        leadId={viewing?.id ?? null}
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(o) => !o && deleteState.setTarget(null)}
        entityName="lead"
        recordLabel={deleteState.target?.leadNumber}
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
