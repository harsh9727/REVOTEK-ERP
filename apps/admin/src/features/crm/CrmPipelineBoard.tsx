import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createOpportunitySchema,
  ENQUIRY_CATEGORIES,
  LOST_REASON_CATEGORIES,
  PIPELINE_STAGES,
  type CreateOpportunityInput,
  type CrmOpportunityItem,
  type CustomerItem,
  type EmployeeItem,
  type LeadItem,
  type PipelineStage,
} from '@revotek/shared';
import { Kanban, List, Plus, TrendingUp } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { DataTable, type DataTableColumn, type FilterFieldConfig, type FilterValuesMap } from '@/components/shared/DataTable';
import {
  DatePickerField,
  SelectField,
  TextareaField,
  TextInputField,
} from '@/components/shared/FormFields';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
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
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { formatLabel, INR_FORMATTER, PIPELINE_STAGE_BADGE } from './CrmBadges';

export function CrmPipelineBoard({ defaultView = 'board' }: { defaultView?: 'board' | 'list' }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [viewMode, setViewMode] = React.useState<'board' | 'list'>(defaultView);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    stage: 'all',
    assignedEmployeeId: 'all',
  });
  const [draggedId, setDraggedId] = React.useState<string | null>(null);
  const [lostModalOpp, setLostModalOpp] = React.useState<CrmOpportunityItem | null>(null);
  const [lostCategory, setLostCategory] = React.useState('price_too_high');
  const [lostReason, setLostReason] = React.useState('');
  const [competitorInfo, setCompetitorInfo] = React.useState('');
  const [wonModalOpp, setWonModalOpp] = React.useState<CrmOpportunityItem | null>(null);
  const [orderRef, setOrderRef] = React.useState('');

  React.useEffect(() => {
    setViewMode(defaultView);
  }, [defaultView]);

  const oppsQuery = useQuery({
    queryKey: ['crm', 'opportunities', filterValues],
    queryFn: ({ signal }) =>
      apiGet<CrmOpportunityItem[]>(
        '/crm/opportunities',
        {
          stage:
            typeof filterValues.stage === 'string' && filterValues.stage !== 'all'
              ? filterValues.stage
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

  const leadsQuery = useQuery({
    queryKey: ['crm', 'leads', 'opp-lookup'],
    queryFn: () => apiGet<LeadItem[]>('/crm/leads', { page: 1, pageSize: 100 }),
  });

  const customersQuery = useQuery({
    queryKey: ['customers', 'opp-lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'opp-lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const form = useForm<CreateOpportunityInput>({
    resolver: zodResolver(createOpportunitySchema) as unknown as Resolver<CreateOpportunityInput>,
    defaultValues: {
      opportunityName: '',
      leadId: '',
      customerId: '',
      serviceCategory: 'new_installation',
      estimatedValue: 500000,
      expectedClosingDate: '',
      assignedEmployeeId: '',
      stage: 'new_lead',
      remarks: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateOpportunityInput) => apiPost('/crm/opportunities', payload),
    onSuccess: () => {
      toast.success('Opportunity created');
      setCreateOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['crm', 'opportunities'] });
    },
    onError: (err) => toast.error('Create failed', err.message),
  });

  const stageMutation = useMutation({
    mutationFn: (payload: {
      id: string;
      stage: PipelineStage;
      lostReasonCategory?: string;
      lostReason?: string;
      competitorInfo?: string;
      orderConfirmationRef?: string;
    }) =>
      apiPost(`/crm/opportunities/${payload.id}/stage`, {
        stage: payload.stage,
        lostReasonCategory: payload.lostReasonCategory,
        lostReason: payload.lostReason,
        competitorInfo: payload.competitorInfo,
        orderConfirmationRef: payload.orderConfirmationRef,
      }),
    onSuccess: () => {
      toast.success('Pipeline stage updated');
      setLostModalOpp(null);
      setLostReason('');
      setWonModalOpp(null);
      setOrderRef('');
      void queryClient.invalidateQueries({ queryKey: ['crm', 'opportunities'] });
      void queryClient.invalidateQueries({ queryKey: ['crm', 'dashboard'] });
    },
    onError: (err) => toast.error('Stage update failed', err.message),
  });

  const triggerStageChange = (opp: CrmOpportunityItem, nextStage: PipelineStage) => {
    if (opp.stage === nextStage) return;
    if (nextStage === 'lost') {
      setLostModalOpp(opp);
      return;
    }
    if (nextStage === 'won') {
      setOrderRef(opp.orderConfirmationRef ?? '');
      setWonModalOpp(opp);
      return;
    }
    stageMutation.mutate({ id: opp.id, stage: nextStage });
  };

  const rows = oppsQuery.data?.data ?? [];
  const totalPipelineValue = rows
    .filter((r) => r.stage !== 'lost')
    .reduce((acc, r) => acc + Number(r.estimatedValue || 0), 0);
  const weightedForecast = rows
    .filter((r) => r.stage !== 'lost')
    .reduce((acc, r) => acc + Number(r.weightedValue || 0), 0);

  const columns: DataTableColumn<CrmOpportunityItem>[] = [
    {
      key: 'opportunityNumber',
      header: 'Opp #',
      exportValue: (r) => r.opportunityNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.opportunityNumber}</span>,
    },
    {
      key: 'opportunityName',
      header: 'Opportunity',
      exportValue: (r) => r.opportunityName,
      render: (r) => (
        <div>
          <p className="font-medium">{r.opportunityName}</p>
          <p className="text-xs text-muted-foreground">
            {r.customerName || r.leadNumber || 'Prospect'} • {formatLabel(r.serviceCategory)}
          </p>
        </div>
      ),
    },
    {
      key: 'estimatedValue',
      header: 'Deal Value',
      exportValue: (r) => r.estimatedValue,
      render: (r) => (
        <div>
          <p className="font-semibold">{INR_FORMATTER.format(Number(r.estimatedValue || 0))}</p>
          <p className="text-xs text-muted-foreground">
            Weighted: {INR_FORMATTER.format(Number(r.weightedValue || 0))} ({r.probabilityPercent}%)
          </p>
        </div>
      ),
    },
    {
      key: 'stage',
      header: 'Stage',
      exportValue: (r) => r.stage,
      render: (r) => (
        <Badge variant={PIPELINE_STAGE_BADGE[r.stage]}>{formatLabel(r.stage)}</Badge>
      ),
    },
    {
      key: 'assignedEmployeeName',
      header: 'Owner & Closing',
      exportValue: (r) => r.assignedEmployeeName ?? 'Unassigned',
      render: (r) => (
        <div className="text-xs">
          <p>{r.assignedEmployeeName ?? 'Unassigned'}</p>
          <p className="text-muted-foreground">
            Close: {r.expectedClosingDate ?? 'TBD'} ({r.ageDays}d)
          </p>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sales Pipeline & Opportunities"
        description={`Open pipeline ${INR_FORMATTER.format(totalPipelineValue)} • Weighted forecast ${INR_FORMATTER.format(weightedForecast)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border bg-muted p-0.5">
              <Button
                type="button"
                size="sm"
                variant={viewMode === 'board' ? 'default' : 'ghost'}
                onClick={() => setViewMode('board')}
              >
                <Kanban className="h-4 w-4" />
                Kanban
              </Button>
              <Button
                type="button"
                size="sm"
                variant={viewMode === 'list' ? 'default' : 'ghost'}
                onClick={() => setViewMode('list')}
              >
                <List className="h-4 w-4" />
                List
              </Button>
            </div>
            {hasPermission('leads.create') ? (
              <Button type="button" onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                New Opportunity
              </Button>
            ) : null}
          </div>
        }
      />

      {viewMode === 'board' ? (
        <div className="overflow-x-auto pb-4">
          <div className="flex min-w-max gap-3">
            {PIPELINE_STAGES.map((stageKey) => {
              const stageItems = rows.filter((r) => r.stage === stageKey);
              const stageSum = stageItems.reduce((s, r) => s + Number(r.estimatedValue || 0), 0);
              return (
                <div
                  key={stageKey}
                  className="w-72 shrink-0 rounded-lg border bg-muted/30 p-2.5"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (!draggedId) return;
                    const found = rows.find((x) => x.id === draggedId);
                    setDraggedId(null);
                    if (found) triggerStageChange(found, stageKey);
                  }}
                >
                  <div className="mb-2 flex items-center justify-between border-b pb-2">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide">
                        {formatLabel(stageKey)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {INR_FORMATTER.format(stageSum)}
                      </p>
                    </div>
                    <Badge variant="outline">{stageItems.length}</Badge>
                  </div>
                  <div className="space-y-2">
                    {stageItems.length === 0 ? (
                      <p className="py-6 text-center text-xs text-muted-foreground">Drop deal here</p>
                    ) : (
                      stageItems.map((opp) => (
                        <Card
                          key={opp.id}
                          draggable={hasPermission('leads.update')}
                          onDragStart={() => setDraggedId(opp.id)}
                          className="cursor-grab bg-background shadow-sm transition hover:border-primary/50"
                        >
                          <CardHeader className="p-3 pb-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[11px] text-muted-foreground">
                                {opp.opportunityNumber}
                              </span>
                              <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-emerald-700">
                                <TrendingUp className="h-3 w-3" />
                                {opp.probabilityPercent}%
                              </span>
                            </div>
                            <CardTitle className="text-sm leading-tight">
                              {opp.opportunityName}
                            </CardTitle>
                          </CardHeader>
                          <CardContent className="space-y-2 p-3 pt-1 text-xs">
                            <p className="font-semibold text-foreground">
                              {INR_FORMATTER.format(Number(opp.estimatedValue || 0))}
                            </p>
                            <p className="text-muted-foreground">
                              {opp.customerName || opp.leadNumber || 'Prospect'} •{' '}
                              {opp.assignedEmployeeName ?? 'Unassigned'}
                            </p>
                            {hasPermission('leads.update') ? (
                              <select
                                aria-label={`Move ${opp.opportunityNumber} stage`}
                                className="h-7 w-full rounded border bg-background px-1.5 text-[11px]"
                                value={opp.stage}
                                onChange={(e) =>
                                  triggerStageChange(opp, e.target.value as PipelineStage)
                                }
                              >
                                {PIPELINE_STAGES.map((st) => (
                                  <option key={st} value={st}>
                                    {formatLabel(st)}
                                  </option>
                                ))}
                              </select>
                            ) : null}
                          </CardContent>
                        </Card>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          isLoading={oppsQuery.isLoading}
          isFetching={oppsQuery.isFetching}
          onRefresh={() => void oppsQuery.refetch()}
          searchPlaceholder="Search opportunity # or title..."
          filterConfig={
            [
              {
                key: 'stage',
                label: 'Pipeline Stage',
                type: 'select',
                allLabel: 'All Stages',
                options: PIPELINE_STAGES.map((s) => ({ label: formatLabel(s), value: s })),
              },
              {
                key: 'assignedEmployeeId',
                label: 'Sales Owner',
                type: 'select',
                allLabel: 'All Owners',
                options: (employeesQuery.data?.data ?? []).map((e) => ({
                  label: e.fullName,
                  value: e.id,
                })),
              },
            ] satisfies FilterFieldConfig[]
          }
          filterValues={filterValues}
          onFilterValuesChange={setFilterValues}
          exportFilename="revotek-crm-pipeline"
          crudActions={{
            extraActions: hasPermission('leads.update')
              ? [
                  {
                    label: 'Mark Won',
                    onClick: (r) => triggerStageChange(r, 'won'),
                    disabled: (r) => r.stage === 'won',
                  },
                  {
                    label: 'Mark Lost',
                    onClick: (r) => triggerStageChange(r, 'lost'),
                    disabled: (r) => r.stage === 'lost',
                  },
                ]
              : [],
          }}
        />
      )}

      {/* Create Opportunity Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New Sales Opportunity</DialogTitle>
            <DialogDescription>
              Create a qualified deal in the pipeline linked to a lead or customer.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => createMutation.mutate(v))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField
                control={form.control}
                name="opportunityName"
                label="Opportunity Title"
                required
              />
              <SelectField
                control={form.control}
                name="serviceCategory"
                label="Service Category"
                required
                options={ENQUIRY_CATEGORIES.map((c) => ({ label: formatLabel(c), value: c }))}
              />
              <TextInputField
                control={form.control}
                name="estimatedValue"
                label="Estimated Deal Value (INR)"
                type="number"
                required
              />
              <DatePickerField
                control={form.control}
                name="expectedClosingDate"
                label="Expected Closing Date"
              />
              <SelectField
                control={form.control}
                name="leadId"
                label="Linked Lead (Optional)"
                options={(leadsQuery.data?.data ?? []).map((l) => ({
                  label: `${l.leadNumber} — ${l.contactName}`,
                  value: l.id,
                }))}
              />
              <SelectField
                control={form.control}
                name="customerId"
                label="Linked Customer (Optional)"
                options={(customersQuery.data?.data ?? []).map((c) => ({
                  label: `${c.customerCode} — ${c.companyName}`,
                  value: c.id,
                }))}
              />
              <SelectField
                control={form.control}
                name="assignedEmployeeId"
                label="Assigned Sales Owner"
                options={(employeesQuery.data?.data ?? []).map((e) => ({
                  label: `${e.employeeCode} — ${e.fullName}`,
                  value: e.id,
                }))}
              />
              <SelectField
                control={form.control}
                name="stage"
                label="Initial Stage"
                options={PIPELINE_STAGES.filter((s) => s !== 'won' && s !== 'lost').map((s) => ({
                  label: formatLabel(s),
                  value: s,
                }))}
              />
              <div className="sm:col-span-2">
                <TextareaField control={form.control} name="remarks" label="Remarks" />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Creating...' : 'Create Opportunity'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Lost Reason Modal */}
      <Dialog open={Boolean(lostModalOpp)} onOpenChange={(o) => !o && setLostModalOpp(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark Opportunity Lost: {lostModalOpp?.opportunityNumber}</DialogTitle>
            <DialogDescription>
              Capture why the deal was lost so management can analyze win/loss trends.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Lost Category</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border px-2 text-sm"
                value={lostCategory}
                onChange={(e) => setLostCategory(e.target.value)}
              >
                {LOST_REASON_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {formatLabel(c)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>
                Lost Reason <span className="text-destructive">*</span>
              </Label>
              <Input
                className="mt-1"
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
                placeholder="Explain price gap, competitor offer, or client decision..."
              />
            </div>
            <div>
              <Label>Competitor Selected (Optional)</Label>
              <Input
                className="mt-1"
                value={competitorInfo}
                onChange={(e) => setCompetitorInfo(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setLostModalOpp(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={lostReason.trim().length < 3 || stageMutation.isPending}
              onClick={() => {
                if (!lostModalOpp) return;
                stageMutation.mutate({
                  id: lostModalOpp.id,
                  stage: 'lost',
                  lostReasonCategory: lostCategory,
                  lostReason: lostReason.trim(),
                  competitorInfo: competitorInfo.trim() || undefined,
                });
              }}
            >
              Confirm Lost
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Won Order Confirmation Guard Modal */}
      <Dialog open={Boolean(wonModalOpp)} onOpenChange={(o) => !o && setWonModalOpp(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Order Won: {wonModalOpp?.opportunityNumber}</DialogTitle>
            <DialogDescription>
              Provide an order confirmation reference (PO / Contract #) or ensure an approved quotation exists.
            </DialogDescription>
          </DialogHeader>
          <div>
            <Label>Order Confirmation Reference</Label>
            <Input
              className="mt-1"
              value={orderRef}
              onChange={(e) => setOrderRef(e.target.value)}
              placeholder="e.g. PO-2026-109 or CNT-0014"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setWonModalOpp(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={stageMutation.isPending}
              onClick={() => {
                if (!wonModalOpp) return;
                stageMutation.mutate({
                  id: wonModalOpp.id,
                  stage: 'won',
                  orderConfirmationRef: orderRef.trim() || undefined,
                });
              }}
            >
              Confirm Deal Won
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
