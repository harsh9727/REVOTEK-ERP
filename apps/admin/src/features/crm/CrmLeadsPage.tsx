import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  createLeadSchema,
  LEAD_REQUIREMENT_TYPES,
  LEAD_STAGES,
  type CreateLeadInput,
  type EmployeeItem,
  type LeadItem,
  type LeadSourceItem,
  type LeadStage,
} from '@revotek/shared';
import { Plus, Target } from 'lucide-react';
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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

export type CrmLeadsMode = 'leads' | 'pipeline' | 'lost' | 'reports';

const STAGE_BADGE: Record<LeadStage, 'secondary' | 'outline' | 'warning' | 'success' | 'destructive'> = {
  new: 'outline',
  contacted: 'secondary',
  site_visit: 'warning',
  proposal_sent: 'warning',
  negotiation: 'warning',
  won: 'success',
  lost: 'destructive',
};

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function CrmLeadsPage({ mode = 'leads' }: { mode?: CrmLeadsMode }) {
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

  const form = useForm<CreateLeadInput>({
    resolver: zodResolver(createLeadSchema),
    defaultValues: {
      contactName: '',
      companyName: '',
      email: '',
      phone: '',
      city: '',
      buildingName: '',
      requirementType: 'new_installation',
      elevatorCount: 1,
      estimatedValue: 0,
      sourceId: null,
      assignedEmployeeId: null,
      stage: 'new',
      nextFollowUpDate: '',
      notes: '',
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

  const titleMap: Record<CrmLeadsMode, string> = {
    leads: 'Leads & Inquiries',
    pipeline: 'Sales Pipeline',
    lost: 'Lost Leads',
    reports: 'CRM Reports',
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={titleMap[mode]}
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

      {mode === 'pipeline' || mode === 'reports' ? (
        <div className="grid gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {LEAD_STAGES.map((stage) => {
            const count = rows.filter((r) => r.stage === stage).length;
            return (
              <Card key={stage}>
                <CardHeader className="pb-1 pt-3 px-3">
                  <CardTitle className="text-[11px] uppercase text-muted-foreground">
                    {stage.replace(/_/g, ' ')}
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-3 pb-3 text-xl font-bold">{count}</CardContent>
              </Card>
            );
          })}
        </div>
      ) : null}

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
              contactName: r.contactName,
              companyName: r.companyName ?? '',
              email: r.email ?? '',
              phone: r.phone,
              city: r.city ?? '',
              buildingName: r.buildingName ?? '',
              requirementType: r.requirementType,
              elevatorCount: r.elevatorCount,
              estimatedValue: Number(r.estimatedValue),
              sourceId: r.sourceId ?? null,
              assignedEmployeeId: r.assignedEmployeeId ?? null,
              stage: r.stage,
              nextFollowUpDate: r.nextFollowUpDate ?? '',
              notes: '',
            });
            setCreateOpen(true);
          },
          canEdit: hasPermission('leads.update'),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('leads.update'),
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
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.leadNumber}` : 'Capture New Lead'}</DialogTitle>
            <DialogDescription>Duplicate open leads with matching phone &amp; site are blocked.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="contactName" label="Contact Name" required />
              <TextInputField control={form.control} name="phone" label="Phone" required />
              <TextInputField control={form.control} name="companyName" label="Company / Builder" />
              <TextInputField control={form.control} name="buildingName" label="Site / Building Name" />
              <TextInputField control={form.control} name="email" label="Email" type="email" />
              <TextInputField control={form.control} name="city" label="City" />
              <SelectField
                control={form.control}
                name="requirementType"
                label="Requirement Type"
                required
                options={LEAD_REQUIREMENT_TYPES.map((t) => ({ label: t.replace(/_/g, ' '), value: t }))}
              />
              <TextInputField control={form.control} name="elevatorCount" label="No. of Elevators" type="number" required />
              <TextInputField control={form.control} name="estimatedValue" label="Estimated Value (INR)" type="number" required />
              <DatePickerField control={form.control} name="nextFollowUpDate" label="Next Follow-up Date" />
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
              <TextareaField control={form.control} name="notes" label="Notes" />
            </div>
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

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.leadNumber} — ${viewing.contactName}` : 'Lead Profile'}
        subtitle={viewing?.buildingName ?? viewing?.companyName ?? undefined}
        badge={
          viewing ? (
            <Badge variant={STAGE_BADGE[viewing.stage]}>
              {viewing.stage.replace(/_/g, ' ').toUpperCase()}
            </Badge>
          ) : null
        }
        sections={
          viewing
            ? [
                {
                  title: 'Inquiry Information',
                  fields: [
                    { label: 'Phone', value: viewing.phone },
                    { label: 'Email', value: viewing.email },
                    { label: 'Company', value: viewing.companyName },
                    { label: 'Building / Site', value: viewing.buildingName },
                    { label: 'City', value: viewing.city },
                    { label: 'Source', value: viewing.sourceName },
                    { label: 'Requirement', value: viewing.requirementType.replace(/_/g, ' ') },
                    { label: 'Elevators', value: String(viewing.elevatorCount) },
                    { label: 'Estimated Value', value: INR_FORMATTER.format(Number(viewing.estimatedValue)) },
                    { label: 'Assigned To', value: viewing.assignedEmployeeName },
                    { label: 'Next Follow-up', value: viewing.nextFollowUpDate },
                    { label: 'Lost Reason', value: viewing.lostReason },
                  ],
                },
              ]
            : []
        }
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
