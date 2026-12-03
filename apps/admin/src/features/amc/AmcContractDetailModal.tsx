import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ALLOWED_AMC_STATUS_TRANSITIONS,
  type AmcContractDetailItem,
  type AmcStatus,
  type ElevatorItem,
} from '@revotek/shared';
import {
  CalendarPlus,
  Download,
  FilePlus2,
  ReceiptIndianRupee,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
import { useToast } from '@/components/shared/ToastProvider';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const INR = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

const STATUS_BADGE: Record<AmcStatus, 'secondary' | 'success' | 'destructive' | 'outline' | 'warning'> = {
  draft: 'secondary',
  pending_approval: 'warning',
  active: 'success',
  on_hold: 'warning',
  expired: 'destructive',
  renewed: 'outline',
  terminated: 'destructive',
  cancelled: 'secondary',
};

export function AmcContractDetailModal({
  contractId,
  onClose,
  onOpenRenew,
}: {
  contractId: string | null;
  onClose: () => void;
  onOpenRenew?: (detail: AmcContractDetailItem) => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const handleRecordDownload = useRecordDownload();

  const [statusReason, setStatusReason] = React.useState('');
  const [targetStatus, setTargetStatus] = React.useState<AmcStatus | null>(null);
  const [amendOpen, setAmendOpen] = React.useState(false);
  const [amendSummary, setAmendSummary] = React.useState('');
  const [amendEndDate, setAmendEndDate] = React.useState('');
  const [addElevIds, setAddElevIds] = React.useState<string[]>([]);
  const [removeElevIds, setRemoveElevIds] = React.useState<string[]>([]);

  const detailQuery = useQuery({
    queryKey: ['amc', 'contract', contractId],
    queryFn: ({ signal }) =>
      apiGet<AmcContractDetailItem>(`/amc/contracts/${contractId}`, undefined, { signal }),
    enabled: Boolean(contractId),
  });

  const siteElevatorsQuery = useQuery({
    queryKey: ['customers', 'elevators'],
    queryFn: () => apiGet<ElevatorItem[]>('/customers/elevators'),
    enabled: amendOpen,
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['amc'] });
  };

  const transitionMutation = useMutation({
    mutationFn: ({ toStatus, reason }: { toStatus: AmcStatus; reason: string }) =>
      apiPost(`/amc/contracts/${contractId}/status`, { toStatus, reason }),
    onSuccess: () => {
      toast.success('Contract status updated');
      setTargetStatus(null);
      setStatusReason('');
      invalidateAll();
    },
    onError: (err) => toast.error('Status change failed', err.message),
  });

  const amendMutation = useMutation({
    mutationFn: () =>
      apiPost(`/amc/contracts/${contractId}/amend`, {
        amendmentType: addElevIds.length > 0 ? 'add_elevator' : amendEndDate ? 'extend_term' : 'scope_update',
        summary: amendSummary,
        addElevatorIds: addElevIds,
        removeElevatorIds: removeElevIds,
        newEndDate: amendEndDate || undefined,
        reconcileFutureVisits: true,
      }),
    onSuccess: () => {
      toast.success('Contract amended', 'Future PM visits reconciled cleanly.');
      setAmendOpen(false);
      setAmendSummary('');
      setAddElevIds([]);
      setRemoveElevIds([]);
      invalidateAll();
    },
    onError: (err) => toast.error('Amendment failed', err.message),
  });

  const generateVisitsMutation = useMutation({
    mutationFn: () => apiPost(`/amc/contracts/${contractId}/visits/generate`, { shiftHolidays: true }),
    onSuccess: (res) => {
      const payload = res.data as { createdCount?: number } | undefined;
      toast.success('PM Visit schedule generated', `${payload?.createdCount ?? 0} visit(s) created.`);
      invalidateAll();
    },
    onError: (err) => toast.error('Generation failed', err.message),
  });

  const generateInvoiceMutation = useMutation({
    mutationFn: (milestoneId: string) =>
      apiPost(`/amc/billing/milestones/${milestoneId}/generate-invoice`, { issueImmediately: true }),
    onSuccess: () => {
      toast.success('GST Commercial Invoice created');
      invalidateAll();
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => toast.error('Invoice generation failed', err.message),
  });

  const detail = detailQuery.data?.data;

  const siteAvailableElevators = React.useMemo(() => {
    if (!detail) return [];
    const covered = new Set(detail.elevators.map((e) => e.elevatorId));
    return (siteElevatorsQuery.data?.data ?? []).filter(
      (e) => e.siteId === detail.siteId && !covered.has(e.id),
    );
  }, [detail, siteElevatorsQuery.data]);

  return (
    <Dialog open={Boolean(contractId)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-5xl overflow-y-auto">
        {detailQuery.isLoading || !detail ? (
          <div className="space-y-4 py-4">
            <Skeleton className="h-8 w-64" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : (
          <>
            <DialogHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <DialogTitle className="flex items-center gap-2 text-lg">
                    <span className="font-mono">{detail.contractNumber}</span>
                    <Badge variant={STATUS_BADGE[detail.status]}>
                      {detail.status.replace(/_/g, ' ').toUpperCase()}
                    </Badge>
                    <Badge variant="outline">{detail.planType.replace(/_/g, ' ').toUpperCase()}</Badge>
                  </DialogTitle>
                  <DialogDescription>
                    {detail.customerName} • {detail.siteName} ({detail.startDate} to {detail.endDate})
                  </DialogDescription>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      handleRecordDownload(
                        'amc_contract',
                        detail.id,
                        'pdf',
                        `${detail.contractNumber}_AMC`,
                      )
                    }
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    PDF
                  </Button>
                  {hasPermission('amc.visits.assign') ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={generateVisitsMutation.isPending}
                      onClick={() => generateVisitsMutation.mutate()}
                    >
                      <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                      Sync PM Visits
                    </Button>
                  ) : null}
                  {hasPermission('amc.update') && !['cancelled', 'terminated', 'renewed'].includes(detail.status) ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setAmendEndDate(detail.endDate);
                        setAmendOpen(true);
                      }}
                    >
                      <Wrench className="h-4 w-4" aria-hidden="true" />
                      Amend
                    </Button>
                  ) : null}
                  {hasPermission('amc.update') &&
                  onOpenRenew &&
                  !['renewed', 'cancelled', 'terminated'].includes(detail.status) ? (
                    <Button type="button" size="sm" onClick={() => onOpenRenew(detail)}>
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      Renew
                    </Button>
                  ) : null}
                </div>
              </div>
            </DialogHeader>

            {/* Lifecycle Transition Toolbar */}
            {hasPermission('amc.approve') &&
            (ALLOWED_AMC_STATUS_TRANSITIONS[detail.status]?.length ?? 0) > 0 ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 p-3">
                <span className="text-xs font-semibold text-muted-foreground">
                  Lifecycle Transitions:
                </span>
                {ALLOWED_AMC_STATUS_TRANSITIONS[detail.status]
                  .filter((s) => s !== 'renewed')
                  .map((nextStatus) => (
                    <Button
                      key={nextStatus}
                      type="button"
                      size="sm"
                      variant={
                        nextStatus === 'active'
                          ? 'default'
                          : nextStatus === 'terminated' || nextStatus === 'cancelled'
                            ? 'destructive'
                            : 'outline'
                      }
                      onClick={() => setTargetStatus(nextStatus)}
                    >
                      Mark {nextStatus.replace(/_/g, ' ')}
                    </Button>
                  ))}
              </div>
            ) : null}

            {targetStatus ? (
              <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50/60 p-3">
                <Label className="text-xs font-semibold">
                  Reason for transitioning to '{targetStatus.replace(/_/g, ' ')}' *
                </Label>
                <div className="flex gap-2">
                  <Input
                    value={statusReason}
                    onChange={(e) => setStatusReason(e.target.value)}
                    placeholder="Enter mandatory approval / suspension / termination reason..."
                  />
                  <Button
                    type="button"
                    disabled={statusReason.trim().length < 3 || transitionMutation.isPending}
                    onClick={() =>
                      transitionMutation.mutate({ toStatus: targetStatus, reason: statusReason })
                    }
                  >
                    Confirm
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setTargetStatus(null);
                      setStatusReason('');
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : null}

            {amendOpen ? (
              <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-4">
                <h4 className="flex items-center gap-2 text-sm font-semibold">
                  <ShieldAlert className="h-4 w-4 text-primary" aria-hidden="true" />
                  Contract Amendment (Completed Visits Always Preserved)
                </h4>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs">Amendment Summary *</Label>
                    <Textarea
                      value={amendSummary}
                      onChange={(e) => setAmendSummary(e.target.value)}
                      placeholder="e.g. Added Tower-B Lift 3 & extended term by 3 months"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Updated End Date</Label>
                    <Input
                      type="date"
                      value={amendEndDate}
                      onChange={(e) => setAmendEndDate(e.target.value)}
                    />
                  </div>
                </div>
                {siteAvailableElevators.length > 0 ? (
                  <div>
                    <Label className="text-xs">Add Site Elevators to Contract</Label>
                    <div className="mt-1 grid gap-2 sm:grid-cols-3">
                      {siteAvailableElevators.map((e) => (
                        <label key={e.id} className="flex items-center gap-2 text-xs">
                          <Checkbox
                            checked={addElevIds.includes(e.id)}
                            onCheckedChange={(chk) =>
                              setAddElevIds((prev) =>
                                chk ? [...prev, e.id] : prev.filter((x) => x !== e.id),
                              )
                            }
                          />
                          {e.elevatorCode} — {e.elevatorName}
                        </label>
                      ))}
                    </div>
                  </div>
                ) : null}
                {detail.elevators.length > 1 ? (
                  <div>
                    <Label className="text-xs">Remove Covered Elevators (Cancels Future Unstarted Visits)</Label>
                    <div className="mt-1 grid gap-2 sm:grid-cols-3">
                      {detail.elevators.map((e) => (
                        <label key={e.elevatorId} className="flex items-center gap-2 text-xs">
                          <Checkbox
                            checked={removeElevIds.includes(e.elevatorId)}
                            onCheckedChange={(chk) =>
                              setRemoveElevIds((prev) =>
                                chk ? [...prev, e.elevatorId] : prev.filter((x) => x !== e.elevatorId),
                              )
                            }
                          />
                          {e.elevatorCode} — {e.elevatorName}
                        </label>
                      ))}
                    </div>
                  </div>
                ) : null}
                <DialogFooter>
                  <Button type="button" variant="outline" size="sm" onClick={() => setAmendOpen(false)}>
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={amendSummary.trim().length < 3 || amendMutation.isPending}
                    onClick={() => amendMutation.mutate()}
                  >
                    Save Amendment & Reconcile Visits
                  </Button>
                </DialogFooter>
              </div>
            ) : null}

            <Tabs defaultValue="overview" className="w-full">
              <TabsList className="flex h-auto flex-wrap justify-start gap-1">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="elevators">Elevators ({detail.elevators.length})</TabsTrigger>
                <TabsTrigger value="visits">PM Visits ({detail.visits.length})</TabsTrigger>
                <TabsTrigger value="billing">Billing ({detail.billingMilestones.length})</TabsTrigger>
                <TabsTrigger value="profitability">Profitability</TabsTrigger>
                <TabsTrigger value="complaints">Breakdowns ({detail.complaints.length})</TabsTrigger>
                <TabsTrigger value="history">Audit & Amendments</TabsTrigger>
                <TabsTrigger value="documents">DMS Docs ({detail.documents.length})</TabsTrigger>
              </TabsList>

              <TabsContent value="overview" className="mt-4 space-y-4">
                <div className="grid gap-4 rounded-lg border border-border p-4 sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-muted-foreground">Package / Type</p>
                    <p className="font-medium">{detail.packageName ?? detail.planType.replace(/_/g, ' ')}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Billing / Visit Cadence</p>
                    <p className="font-medium">
                      {detail.billingFrequency.replace(/_/g, ' ')} / {detail.visitFrequency.replace(/_/g, ' ')}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Total Contract Value (incl. Tax)</p>
                    <p className="font-semibold">{INR.format(Number(detail.contractValue))}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Primary / Backup Technician</p>
                    <p className="font-medium">
                      {detail.technicianName ?? 'Unassigned'} / {detail.backupTechnicianName ?? 'None'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Sales Owner</p>
                    <p className="font-medium">{detail.salesOwnerName ?? 'Unassigned'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">SLA Response / Resolution</p>
                    <p className="font-medium">
                      {detail.responseSlaHours}h / {detail.resolutionSlaHours}h
                    </p>
                  </div>
                </div>
                {detail.renewalChain.length > 1 ? (
                  <div className="rounded-lg border border-border p-3">
                    <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">
                      Renewal Lineage
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {detail.renewalChain.map((rc) => (
                        <Badge
                          key={rc.id}
                          variant={rc.id === detail.id ? 'default' : 'outline'}
                          className="font-mono text-xs"
                        >
                          {rc.contractNumber} ({rc.startDate}..{rc.endDate}) [{rc.status}]
                        </Badge>
                      ))}
                    </div>
                  </div>
                ) : null}
                {detail.coverageScope || detail.exclusions || detail.notes ? (
                  <div className="grid gap-3 rounded-lg border border-border p-3 text-sm sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground">Coverage Scope</p>
                      <p className="whitespace-pre-wrap">{detail.coverageScope || 'Standard AMC scope'}</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground">Exclusions</p>
                      <p className="whitespace-pre-wrap">{detail.exclusions || 'Standard exclusions apply'}</p>
                    </div>
                  </div>
                ) : null}
              </TabsContent>

              <TabsContent value="elevators" className="mt-4">
                <div className="divide-y divide-border rounded-lg border border-border">
                  {detail.elevators.map((elv) => (
                    <div key={elv.elevatorId} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                      <div>
                        <p className="font-mono text-xs font-semibold">
                          {elv.elevatorCode} — {elv.elevatorName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {elv.buildingName ?? detail.siteName} • {elv.floorRange} • SN: {elv.serialNumber ?? 'N/A'}
                        </p>
                      </div>
                      <div className="text-right text-xs">
                        <p className="font-medium">
                          {elv.completedVisitsCount}/{elv.scheduledVisitsCount} PM Visits Completed
                        </p>
                        <p className="text-muted-foreground">
                          Last Serviced: {elv.lastServicedDate ?? 'Not yet'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </TabsContent>

              <TabsContent value="visits" className="mt-4 max-h-80 overflow-y-auto">
                <div className="divide-y divide-border rounded-lg border border-border">
                  {detail.visits.map((v) => (
                    <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 text-sm">
                      <div>
                        <p className="font-mono text-xs font-semibold">
                          {v.visitNumber ?? v.id.slice(0, 8)} • {v.elevatorCode ?? 'Lift'} ({v.visitType.replace(/_/g, ' ')})
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Scheduled: {v.scheduledDate} • Technician: {v.technicianName ?? 'Unassigned'}
                        </p>
                      </div>
                      <Badge variant={v.status === 'verified' || v.status === 'completed' ? 'success' : v.isOverdue ? 'destructive' : 'outline'}>
                        {v.isOverdue && !['completed', 'verified', 'cancelled'].includes(v.status)
                          ? 'OVERDUE'
                          : v.status.replace(/_/g, ' ').toUpperCase()}
                      </Badge>
                    </div>
                  ))}
                </div>
              </TabsContent>

              <TabsContent value="billing" className="mt-4">
                <div className="divide-y divide-border rounded-lg border border-border">
                  {detail.billingMilestones.map((m) => (
                    <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                      <div>
                        <p className="font-medium">
                          #{m.milestoneNumber} — {m.milestoneLabel}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Due: {m.dueDate} • Base: {INR.format(Number(m.amountBeforeTax))} + Tax ({m.taxRatePercent}%): {INR.format(Number(m.taxAmount))}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <p className="font-semibold">{INR.format(Number(m.totalAmount))}</p>
                          <p className="text-xs text-muted-foreground">
                            {m.invoiceNumber ? `Inv ${m.invoiceNumber} • Paid ${INR.format(Number(m.paidAmount))}` : 'Unbilled'}
                          </p>
                        </div>
                        {m.status === 'pending' && hasPermission('amc.billing.manage') ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={generateInvoiceMutation.isPending}
                            onClick={() => generateInvoiceMutation.mutate(m.id)}
                          >
                            <ReceiptIndianRupee className="h-4 w-4" aria-hidden="true" />
                            Generate Invoice
                          </Button>
                        ) : (
                          <Badge variant={m.status === 'paid' ? 'success' : 'outline'}>
                            {m.status.replace(/_/g, ' ').toUpperCase()}
                          </Badge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </TabsContent>

              <TabsContent value="profitability" className="mt-4">
                <div className="grid gap-4 rounded-lg border border-border p-4 sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-muted-foreground">Contract Revenue</p>
                    <p className="text-lg font-bold">{INR.format(detail.profitability.contractValue)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Invoiced / Collected</p>
                    <p className="text-lg font-bold">
                      {INR.format(detail.profitability.invoicedTotal)} /{' '}
                      <span className="text-emerald-700">{INR.format(detail.profitability.collectedTotal)}</span>
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Direct Expenses + Spare Cost</p>
                    <p className="text-lg font-bold text-amber-700">
                      {INR.format(detail.profitability.directExpensesTotal)} +{' '}
                      {INR.format(detail.profitability.sparePartsCostTotal)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Net Margin</p>
                    <p className="text-xl font-bold text-emerald-700">
                      {INR.format(detail.profitability.netMargin)} ({detail.profitability.marginPercent}%)
                    </p>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="complaints" className="mt-4">
                {detail.complaints.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No breakdown complaints logged for this contract.</p>
                ) : (
                  <div className="divide-y divide-border rounded-lg border border-border">
                    {detail.complaints.map((comp) => (
                      <div key={comp.id} className="flex items-center justify-between p-3 text-sm">
                        <div>
                          <p className="font-mono text-xs font-semibold">
                            {comp.complaintNumber} • {comp.elevatorName ?? 'Site'}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Coverage: {comp.coverageOutcome?.replace(/_/g, ' ') ?? 'Checked'}
                          </p>
                        </div>
                        <Badge variant="outline">{comp.status.toUpperCase()}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="history" className="mt-4 space-y-4">
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Status History</h4>
                  <div className="divide-y divide-border rounded-lg border border-border">
                    {detail.statusHistory.map((h) => (
                      <div key={h.id} className="p-2.5 text-xs">
                        <span className="font-semibold">
                          {h.fromStatus ?? 'initial'} &rarr; {h.toStatus}
                        </span>{' '}
                        — {h.reason} ({h.changedByName ?? 'System'}, {h.createdAt.slice(0, 10)})
                      </div>
                    ))}
                  </div>
                </div>
                {detail.amendments.length > 0 ? (
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Amendments</h4>
                    <div className="divide-y divide-border rounded-lg border border-border">
                      {detail.amendments.map((a) => (
                        <div key={a.id} className="p-2.5 text-xs">
                          <span className="font-mono font-semibold">{a.amendmentNumber}</span>: {a.summary} (
                          {a.changedByName ?? 'User'}, {a.createdAt.slice(0, 10)})
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </TabsContent>

              <TabsContent value="documents" className="mt-4">
                {detail.documents.length === 0 ? (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                    No DMS documents linked to {detail.contractNumber} yet. Upload via Documents Library using AMC Contract link.
                  </p>
                ) : (
                  <div className="divide-y divide-border rounded-lg border border-border">
                    {detail.documents.map((doc) => (
                      <div key={doc.id} className="flex items-center justify-between p-2.5 text-sm">
                        <div>
                          <p className="font-mono text-xs font-semibold">{doc.documentNumber}</p>
                          <p>{doc.title}</p>
                        </div>
                        <span className="text-xs text-muted-foreground">{doc.createdAt.slice(0, 10)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
