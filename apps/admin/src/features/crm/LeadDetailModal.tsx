import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  COMMUNICATION_TYPES,
  FOLLOW_UP_TYPES,
  LEAD_STAGES,
  type CommunicationType,
  type CustomerItem,
  type EmployeeItem,
  type FollowUpType,
  type LeadDetailItem,
  type LeadStage,
} from '@revotek/shared';
import {
  Building2,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileText,
  History,
  MessageSquarePlus,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { formatLabel, INR_FORMATTER, PRIORITY_BADGE, STAGE_BADGE } from './CrmBadges';

const LEAD_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'contact', label: 'Contact Details' },
  { id: 'enquiries', label: 'Enquiries' },
  { id: 'opportunities', label: 'Opportunities' },
  { id: 'followups', label: 'Follow-ups' },
  { id: 'site_visits', label: 'Site Visits' },
  { id: 'quotations', label: 'Quotations' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'communications', label: 'Communication' },
  { id: 'documents', label: 'Documents' },
  { id: 'activity', label: 'Activity History' },
] as const;

type LeadTabId = (typeof LEAD_TABS)[number]['id'];

export function LeadDetailModal({
  leadId,
  open,
  onOpenChange,
}: {
  leadId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const handleRecordDownload = useRecordDownload();

  const [tab, setTab] = React.useState<LeadTabId>('overview');
  const [assignEmpId, setAssignEmpId] = React.useState('');
  const [assignOpen, setAssignOpen] = React.useState(false);
  const [convertOpen, setConvertOpen] = React.useState(false);
  const [existingCustomerId, setExistingCustomerId] = React.useState('');
  const [createOpportunityOnConvert, setCreateOpportunityOnConvert] = React.useState(true);

  const [commType, setCommType] = React.useState<CommunicationType>('phone_call');
  const [commSummary, setCommSummary] = React.useState('');
  const [commOutcome, setCommOutcome] = React.useState('');

  const [fuType, setFuType] = React.useState<FollowUpType>('call');
  const [fuScheduledAt, setFuScheduledAt] = React.useState(
    new Date(Date.now() + 86_400_000).toISOString().slice(0, 16),
  );
  const [fuRemarks, setFuRemarks] = React.useState('');

  const [taskTitle, setTaskTitle] = React.useState('');
  const [taskDueDate, setTaskDueDate] = React.useState(
    new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10),
  );

  React.useEffect(() => {
    if (open) setTab('overview');
  }, [open, leadId]);

  const detailQuery = useQuery({
    queryKey: ['crm', 'leads', 'detail', leadId],
    enabled: Boolean(open && leadId),
    queryFn: ({ signal }) => apiGet<LeadDetailItem>(`/crm/leads/${leadId}/detail`, undefined, { signal }),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lead-modal'],
    enabled: open,
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const customersQuery = useQuery({
    queryKey: ['customers', 'convert-modal'],
    enabled: convertOpen,
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });

  const invalidateLead = () => {
    void queryClient.invalidateQueries({ queryKey: ['crm', 'leads'] });
    void queryClient.invalidateQueries({ queryKey: ['crm', 'leads', 'detail', leadId] });
  };

  const assignMutation = useMutation({
    mutationFn: () =>
      apiPost(`/crm/leads/${leadId}/assign`, { assignedEmployeeId: assignEmpId }),
    onSuccess: () => {
      toast.success('Lead assigned');
      setAssignOpen(false);
      invalidateLead();
    },
    onError: (err) => toast.error('Assign failed', err.message),
  });

  const stageMutation = useMutation({
    mutationFn: (stage: LeadStage) => apiPost(`/crm/leads/${leadId}/stage`, { stage }),
    onSuccess: () => {
      toast.success('Lead stage updated');
      invalidateLead();
    },
    onError: (err) => toast.error('Stage update failed', err.message),
  });

  const convertMutation = useMutation({
    mutationFn: () =>
      apiPost(`/customers/convert-lead/${leadId}`, {
        existingCustomerId: existingCustomerId || undefined,
        createSite: true,
        createOpportunity: createOpportunityOnConvert,
      }),
    onSuccess: () => {
      toast.success('Lead converted to customer');
      setConvertOpen(false);
      invalidateLead();
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err) => toast.error('Conversion failed', err.message),
  });

  const addCommMutation = useMutation({
    mutationFn: () =>
      apiPost('/crm/communications', {
        leadId,
        communicationType: commType,
        summary: commSummary,
        outcome: commOutcome || undefined,
      }),
    onSuccess: () => {
      toast.success('Communication logged');
      setCommSummary('');
      setCommOutcome('');
      invalidateLead();
    },
    onError: (err) => toast.error('Failed to log communication', err.message),
  });

  const addFollowUpMutation = useMutation({
    mutationFn: () =>
      apiPost('/crm/follow-ups', {
        leadId,
        followUpType: fuType,
        scheduledAt: fuScheduledAt,
        remarks: fuRemarks || undefined,
        status: 'scheduled',
      }),
    onSuccess: () => {
      toast.success('Follow-up scheduled');
      setFuRemarks('');
      invalidateLead();
    },
    onError: (err) => toast.error('Schedule failed', err.message),
  });

  const completeFollowUpMutation = useMutation({
    mutationFn: (followUpId: string) =>
      apiPatch(`/crm/follow-ups/${followUpId}/complete`, {
        status: 'completed',
        outcome: 'Completed from Lead Workspace',
      }),
    onSuccess: () => {
      toast.success('Follow-up completed');
      invalidateLead();
    },
    onError: (err) => toast.error('Complete failed', err.message),
  });

  const createTaskMutation = useMutation({
    mutationFn: () =>
      apiPost('/crm/tasks', {
        title: taskTitle,
        dueDate: taskDueDate,
        leadId,
        priority: lead?.priority ?? 'normal',
        taskType: 'sales_followup',
      }),
    onSuccess: () => {
      toast.success('Task created & linked');
      setTaskTitle('');
      invalidateLead();
    },
    onError: (err) => toast.error('Task creation failed', err.message),
  });

  const lead = detailQuery.data?.data;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] max-w-5xl flex-col overflow-hidden">
        <DialogHeader className="border-b pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <DialogTitle className="flex flex-wrap items-center gap-2 text-lg">
                <span>{lead ? `${lead.leadNumber} — ${lead.contactName}` : 'Lead Workspace'}</span>
                {lead ? (
                  <Badge variant={STAGE_BADGE[lead.stage]}>{formatLabel(lead.stage)}</Badge>
                ) : null}
                {lead?.priority ? (
                  <Badge variant={PRIORITY_BADGE[lead.priority]}>
                    {lead.priority.toUpperCase()}
                  </Badge>
                ) : null}
              </DialogTitle>
              <DialogDescription>
                {lead?.companyName || lead?.buildingName || 'Full Lead Lifecycle Workspace'} • Est. Value:{' '}
                {lead ? INR_FORMATTER.format(Number(lead.estimatedValue || 0)) : '—'}
              </DialogDescription>
            </div>
            {lead ? (
              <div className="flex flex-wrap items-center gap-2">
                {hasPermission('leads.assign') ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAssignEmpId(lead.assignedEmployeeId ?? '');
                      setAssignOpen(true);
                    }}
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    Assign
                  </Button>
                ) : null}
                {hasPermission('customers.create') && !lead.convertedCustomerId ? (
                  <Button type="button" size="sm" onClick={() => setConvertOpen(true)}>
                    <Building2 className="h-3.5 w-3.5" />
                    Convert to Customer
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void handleRecordDownload('lead', lead.id, 'pdf', `${lead.leadNumber}_Lead_Profile`)
                  }
                >
                  <Download className="h-3.5 w-3.5" />
                  PDF
                </Button>
              </div>
            ) : null}
          </div>

          {/* Horizontal Scrollable 11 Tabs */}
          <div className="mt-3 flex gap-1 overflow-x-auto pb-1">
            {LEAD_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                  tab === t.id
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto py-3 text-sm">
          {detailQuery.isLoading || !lead ? (
            <p className="py-10 text-center text-muted-foreground">Loading lead details...</p>
          ) : (
            <>
              {tab === 'overview' ? (
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2 rounded-lg border p-4">
                    <h4 className="font-semibold">Requirement Summary</h4>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <span className="text-muted-foreground">Requirement Type</span>
                      <span className="font-medium">{formatLabel(lead.requirementType)}</span>
                      <span className="text-muted-foreground">Customer Segment</span>
                      <span>{lead.customerType ? formatLabel(lead.customerType) : '—'}</span>
                      <span className="text-muted-foreground">Elevators Count</span>
                      <span>{lead.elevatorCount}</span>
                      <span className="text-muted-foreground">Estimated Value</span>
                      <span className="font-semibold">
                        {INR_FORMATTER.format(Number(lead.estimatedValue || 0))}
                      </span>
                      <span className="text-muted-foreground">Expected Closing</span>
                      <span>{lead.expectedClosingDate ?? '—'}</span>
                      <span className="text-muted-foreground">Lead Source</span>
                      <span>{lead.sourceName ?? 'Direct'}</span>
                      <span className="text-muted-foreground">Assigned Owner</span>
                      <span>{lead.assignedEmployeeName ?? 'Unassigned'}</span>
                      <span className="text-muted-foreground">Next Follow-up</span>
                      <span>{lead.nextFollowUpDate ?? '—'}</span>
                    </div>
                  </div>
                  <div className="space-y-3 rounded-lg border p-4">
                    <h4 className="font-semibold">Quick Stage Update</h4>
                    {hasPermission('leads.update') ? (
                      <select
                        className="h-9 w-full rounded-md border px-2 text-sm"
                        value={lead.stage}
                        onChange={(e) => {
                          const next = e.target.value as LeadStage;
                          if (next !== 'lost' && next !== 'not_interested') {
                            stageMutation.mutate(next);
                          }
                        }}
                      >
                        {LEAD_STAGES.filter((s) => s !== 'lost' && s !== 'not_interested').map((st) => (
                          <option key={st} value={st}>
                            {formatLabel(st)}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    <div className="text-xs">
                      <p className="font-medium text-muted-foreground">Description / Notes</p>
                      <p className="mt-1 whitespace-pre-wrap">{lead.notes || 'No notes recorded.'}</p>
                    </div>
                    {lead.internalRemarks ? (
                      <div className="text-xs">
                        <p className="font-medium text-muted-foreground">Internal Remarks</p>
                        <p className="mt-1 whitespace-pre-wrap">{lead.internalRemarks}</p>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {tab === 'contact' ? (
                <div className="grid grid-cols-2 gap-3 rounded-lg border p-4 text-xs sm:grid-cols-3">
                  <div>
                    <p className="text-muted-foreground">Contact Person</p>
                    <p className="font-medium">{lead.contactName}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Company</p>
                    <p className="font-medium">{lead.companyName || '—'}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Mobile</p>
                    <p className="font-medium">{lead.phone}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Alternate Mobile</p>
                    <p>{lead.alternatePhone || '—'}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">WhatsApp</p>
                    <p>{lead.whatsappNumber || '—'}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Email</p>
                    <p>{lead.email || '—'}</p>
                  </div>
                  <div className="col-span-2 sm:col-span-3">
                    <p className="text-muted-foreground">Site / Building &amp; Address</p>
                    <p className="font-medium">
                      {[lead.buildingName, lead.address, lead.area, lead.city, lead.state, lead.postalCode]
                        .filter(Boolean)
                        .join(', ') || '—'}
                    </p>
                  </div>
                </div>
              ) : null}

              {tab === 'enquiries' ? (
                <div className="space-y-2">
                  {lead.enquiries.length === 0 ? (
                    <p className="text-muted-foreground">No enquiries linked yet.</p>
                  ) : (
                    lead.enquiries.map((e) => (
                      <div key={e.id} className="flex items-center justify-between rounded border p-3 text-xs">
                        <div>
                          <p className="font-semibold">
                            {e.enquiryNumber} — {formatLabel(e.enquiryType)}
                          </p>
                          <p className="text-muted-foreground">
                            {e.floorsCount} floors • {e.elevatorsCount} lifts • {e.siteLocation || '—'}
                          </p>
                        </div>
                        <Badge variant="outline">{formatLabel(e.stage)}</Badge>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'opportunities' ? (
                <div className="space-y-2">
                  {lead.opportunities.length === 0 ? (
                    <p className="text-muted-foreground">No opportunities created yet.</p>
                  ) : (
                    lead.opportunities.map((o) => (
                      <div key={o.id} className="flex items-center justify-between rounded border p-3 text-xs">
                        <div>
                          <p className="font-semibold">
                            {o.opportunityNumber} — {o.opportunityName}
                          </p>
                          <p className="text-muted-foreground">
                            Value: {INR_FORMATTER.format(Number(o.estimatedValue || 0))} • Prob:{' '}
                            {o.probabilityPercent}%
                          </p>
                        </div>
                        <Badge variant="outline">{formatLabel(o.stage)}</Badge>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'followups' ? (
                <div className="space-y-4">
                  <div className="grid gap-2 rounded-lg border bg-muted/20 p-3 sm:grid-cols-4">
                    <select
                      className="h-9 rounded-md border bg-background px-2 text-xs"
                      value={fuType}
                      onChange={(e) => setFuType(e.target.value as FollowUpType)}
                    >
                      {FOLLOW_UP_TYPES.map((ft) => (
                        <option key={ft} value={ft}>
                          {formatLabel(ft)}
                        </option>
                      ))}
                    </select>
                    <Input
                      type="datetime-local"
                      className="h-9 text-xs"
                      value={fuScheduledAt}
                      onChange={(e) => setFuScheduledAt(e.target.value)}
                    />
                    <Input
                      className="h-9 text-xs"
                      placeholder="Follow-up purpose / notes..."
                      value={fuRemarks}
                      onChange={(e) => setFuRemarks(e.target.value)}
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={addFollowUpMutation.isPending}
                      onClick={() => addFollowUpMutation.mutate()}
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      Schedule Follow-up
                    </Button>
                  </div>
                  {lead.followUps.map((f) => (
                    <div key={f.id} className="flex items-center justify-between rounded border p-3 text-xs">
                      <div>
                        <p className="font-semibold">
                          {formatLabel(f.followUpType)} • {f.scheduledAt.slice(0, 16).replace('T', ' ')}
                        </p>
                        <p className="text-muted-foreground">{f.outcome || f.remarks || 'Scheduled'}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={f.isOverdue ? 'destructive' : 'outline'}>
                          {f.isOverdue ? 'OVERDUE' : formatLabel(f.status)}
                        </Badge>
                        {f.status !== 'completed' ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => completeFollowUpMutation.mutate(f.id)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Done
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              {tab === 'site_visits' ? (
                <div className="space-y-2">
                  {lead.siteVisits.length === 0 ? (
                    <p className="text-muted-foreground">No technical site visits logged for this lead.</p>
                  ) : (
                    lead.siteVisits.map((v) => (
                      <div key={v.id} className="rounded border p-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">
                            {v.visitNumber} • {v.visitDate} {v.visitTime ?? ''}
                          </span>
                          <Badge variant="outline">{formatLabel(v.status)}</Badge>
                        </div>
                        <p className="mt-1 text-muted-foreground">
                          Purpose: {formatLabel(v.purpose)} • Engineer: {v.assignedEmployeeName ?? 'TBD'}
                        </p>
                        {v.technicalObservations ? (
                          <p className="mt-1">Observations: {v.technicalObservations}</p>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'quotations' ? (
                <div className="space-y-2">
                  {lead.quotations.length === 0 ? (
                    <p className="text-muted-foreground">
                      No quotations linked yet. Create an Estimate in Document Management and link it to this lead.
                    </p>
                  ) : (
                    lead.quotations.map((q) => (
                      <div key={q.id} className="flex items-center justify-between rounded border p-3 text-xs">
                        <div>
                          <p className="font-mono font-semibold">{q.documentNumber}</p>
                          <p className="text-muted-foreground">
                            Issued: {q.issueDate} • Valid Until: {q.validUntil ?? '—'}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold">{INR_FORMATTER.format(Number(q.totalAmount))}</p>
                          <Badge variant="outline">{formatLabel(q.status)}</Badge>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'tasks' ? (
                <div className="space-y-4">
                  <div className="grid gap-2 rounded-lg border bg-muted/20 p-3 sm:grid-cols-4">
                    <Input
                      className="h-9 text-xs sm:col-span-2"
                      placeholder="New task title (e.g. Prepare Shaft Drawing)..."
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                    />
                    <Input
                      type="date"
                      className="h-9 text-xs"
                      value={taskDueDate}
                      onChange={(e) => setTaskDueDate(e.target.value)}
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={taskTitle.trim().length < 3 || createTaskMutation.isPending}
                      onClick={() => createTaskMutation.mutate()}
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" />
                      Create Task
                    </Button>
                  </div>
                  {lead.tasks.map((t) => (
                    <div key={t.id} className="flex items-center justify-between rounded border p-3 text-xs">
                      <div>
                        <p className="font-semibold">
                          {t.taskNumber} — {t.title}
                        </p>
                        <p className="text-muted-foreground">Due: {t.dueDate}</p>
                      </div>
                      <Badge variant="outline">{formatLabel(t.status)}</Badge>
                    </div>
                  ))}
                </div>
              ) : null}

              {tab === 'communications' ? (
                <div className="space-y-4">
                  <div className="grid gap-2 rounded-lg border bg-muted/20 p-3 sm:grid-cols-4">
                    <select
                      className="h-9 rounded-md border bg-background px-2 text-xs"
                      value={commType}
                      onChange={(e) => setCommType(e.target.value as CommunicationType)}
                    >
                      {COMMUNICATION_TYPES.map((ct) => (
                        <option key={ct} value={ct}>
                          {formatLabel(ct)}
                        </option>
                      ))}
                    </select>
                    <Input
                      className="h-9 text-xs sm:col-span-2"
                      placeholder="Call/WhatsApp/Meeting summary..."
                      value={commSummary}
                      onChange={(e) => setCommSummary(e.target.value)}
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={commSummary.trim().length < 2 || addCommMutation.isPending}
                      onClick={() => addCommMutation.mutate()}
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      Log Entry
                    </Button>
                  </div>
                  {lead.communications.map((c) => (
                    <div key={c.id} className="rounded border p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <Badge variant="outline">{formatLabel(c.communicationType)}</Badge>
                        <span className="text-muted-foreground">
                          {c.authorName ?? 'Staff'} • {c.communicationAt.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                      <p className="mt-1.5 font-medium">{c.summary}</p>
                      {c.outcome ? <p className="mt-0.5 text-muted-foreground">Outcome: {c.outcome}</p> : null}
                    </div>
                  ))}
                </div>
              ) : null}

              {tab === 'documents' ? (
                <div className="space-y-3 text-xs">
                  <div className="flex items-center gap-2 rounded border p-3">
                    <FileText className="h-4 w-4 text-primary" />
                    <div className="flex-1">
                      <p className="font-semibold">CRM Lead Summary Profile</p>
                      <p className="text-muted-foreground">
                        Export full lead dossier, enquiries, follow-ups &amp; quotes as PDF or Excel.
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void handleRecordDownload(
                          'lead',
                          lead.id,
                          'xlsx',
                          `${lead.leadNumber}_Lead_Profile`,
                        )
                      }
                    >
                      Excel
                    </Button>
                  </div>
                  <div className="flex items-center gap-2 rounded border p-3">
                    <Wrench className="h-4 w-4 text-primary" />
                    <div>
                      <p className="font-semibold">
                        Quotations Attached: {lead.quotations.length} • Site Visits: {lead.siteVisits.length}
                      </p>
                      <p className="text-muted-foreground">
                        Converted Customer ID: {lead.convertedCustomerId ?? 'Not converted yet'}
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}

              {tab === 'activity' ? (
                <div className="space-y-2">
                  {lead.activityHistory.length === 0 ? (
                    <p className="text-muted-foreground">No audit timeline entries yet.</p>
                  ) : (
                    lead.activityHistory.map((h) => (
                      <div key={h.id} className="flex items-start gap-2 rounded border p-2.5 text-xs">
                        <History className="mt-0.5 h-3.5 w-3.5 text-muted-foreground" />
                        <div className="flex-1">
                          <p className="font-semibold">{h.action}</p>
                          <p className="text-muted-foreground">{h.remarks ?? '—'}</p>
                        </div>
                        <span className="text-[11px] text-muted-foreground">
                          {h.actorName ?? 'System'} • {h.createdAt.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              ) : null}
            </>
          )}
        </div>

        {/* Assign Employee Subdialog */}
        <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Assign / Reassign Lead</DialogTitle>
              <DialogDescription>Select a sales executive to own follow-ups and quotes.</DialogDescription>
            </DialogHeader>
            <select
              className="h-9 w-full rounded-md border px-2 text-sm"
              value={assignEmpId}
              onChange={(e) => setAssignEmpId(e.target.value)}
            >
              <option value="">Select sales employee...</option>
              {(employeesQuery.data?.data ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employeeCode} — {e.fullName}
                </option>
              ))}
            </select>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAssignOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={!assignEmpId || assignMutation.isPending}
                onClick={() => assignMutation.mutate()}
              >
                Assign Lead
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Convert Lead Modal */}
        <Dialog open={convertOpen} onOpenChange={setConvertOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Convert Lead to Customer</DialogTitle>
              <DialogDescription>
                Create a new Customer + Primary Contact + Site, or link to an existing customer account.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              <div>
                <Label>Link to Existing Customer (Leave blank to create new)</Label>
                <select
                  className="mt-1 h-9 w-full rounded-md border px-2 text-sm"
                  value={existingCustomerId}
                  onChange={(e) => setExistingCustomerId(e.target.value)}
                >
                  <option value="">Create New Customer Record</option>
                  {(customersQuery.data?.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.customerCode} — {c.companyName} ({c.primaryPhone})
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={createOpportunityOnConvert}
                  onChange={(e) => setCreateOpportunityOnConvert(e.target.checked)}
                />
                Also record Won Pipeline Opportunity during conversion
              </label>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setConvertOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={convertMutation.isPending}
                onClick={() => convertMutation.mutate()}
              >
                {convertMutation.isPending ? 'Converting...' : 'Confirm Conversion'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}
