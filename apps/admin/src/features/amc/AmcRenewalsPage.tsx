import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AMC_RENEWAL_FOLLOWUP_STATUSES,
  type AmcRenewalFollowupStatus,
  type AmcRenewalQueueItem,
} from '@revotek/shared';
import { CalendarClock, CheckCircle2, RefreshCw } from 'lucide-react';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { apiGet, apiPost, apiPut } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const INR = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function AmcRenewalsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [daysWindow, setDaysWindow] = React.useState<'30' | '60' | '90' | '180'>('90');
  const [followupTarget, setFollowupTarget] = React.useState<AmcRenewalQueueItem | null>(null);
  const [followupStatus, setFollowupStatus] = React.useState<AmcRenewalFollowupStatus>('open');
  const [followupDate, setFollowupDate] = React.useState('');
  const [proposedValue, setProposedValue] = React.useState('');
  const [lostReason, setLostReason] = React.useState('');
  const [notes, setNotes] = React.useState('');

  const [renewTarget, setRenewTarget] = React.useState<AmcRenewalQueueItem | null>(null);
  const [renewStart, setRenewStart] = React.useState('');
  const [renewEnd, setRenewEnd] = React.useState('');
  const [escalationPercent, setEscalationPercent] = React.useState('10');

  const queueQuery = useQuery({
    queryKey: ['amc', 'renewals', daysWindow],
    queryFn: ({ signal }) =>
      apiGet<AmcRenewalQueueItem[]>('/amc/renewals/queue', { daysWindow }, { signal }),
  });

  const followupMutation = useMutation({
    mutationFn: (contractId: string) =>
      apiPut(`/amc/contracts/${contractId}/renewal-followup`, {
        status: followupStatus,
        followupDate: followupDate || undefined,
        proposedValue: proposedValue ? Number(proposedValue) : null,
        lostReason: lostReason || undefined,
        notes: notes || undefined,
      }),
    onSuccess: () => {
      toast.success('Renewal follow-up updated');
      setFollowupTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['amc'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const convertRenewalMutation = useMutation({
    mutationFn: (contractId: string) =>
      apiPost(`/amc/contracts/${contractId}/renew`, {
        startDate: renewStart,
        endDate: renewEnd,
        escalationPercent: Number(escalationPercent || 0),
        autoGenerateVisits: true,
        autoGenerateBilling: true,
      }),
    onSuccess: () => {
      toast.success('Renewal Contract Created', 'Old contract marked renewed and CRM synced.');
      setRenewTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['amc'] });
    },
    onError: (err) => toast.error('Renewal failed', err.message),
  });

  type AmcRenewalQueueRow = AmcRenewalQueueItem & { id: string };
  const columns: DataTableColumn<AmcRenewalQueueRow>[] = [
    { key: 'contractNumber', header: 'Contract #', render: (r) => <span className="font-mono text-xs font-semibold">{r.contractNumber}</span> },
    {
      key: 'customerName',
      header: 'Customer & Site',
      render: (r) => (
        <div>
          <p className="font-medium">{r.customerName}</p>
          <p className="text-xs text-muted-foreground">{r.siteName} • {r.elevatorCount} lifts</p>
        </div>
      ),
    },
    {
      key: 'endDate',
      header: 'Expiry',
      render: (r) => (
        <div>
          <p className="font-mono text-xs">{r.endDate}</p>
          <Badge variant={r.daysRemaining < 0 ? 'destructive' : r.daysRemaining <= 30 ? 'warning' : 'outline'}>
            {r.daysRemaining < 0 ? `${Math.abs(r.daysRemaining)}d expired` : `${r.daysRemaining}d left`}
          </Badge>
        </div>
      ),
    },
    { key: 'currentValue', header: 'Current Value', render: (r) => INR.format(Number(r.currentValue)) },
    {
      key: 'followupStatus',
      header: 'Pipeline Stage',
      render: (r) => (
        <div>
          <Badge variant={r.followupStatus === 'won' ? 'success' : r.followupStatus === 'lost' ? 'destructive' : 'secondary'}>
            {r.followupStatus.replace(/_/g, ' ').toUpperCase()}
          </Badge>
          {r.followupDate ? <p className="mt-1 text-xs text-muted-foreground">Next: {r.followupDate}</p> : null}
        </div>
      ),
    },
  ];

  const rowActions: DataTableRowAction<AmcRenewalQueueRow>[] = hasPermission('amc.update')
    ? [
        {
          label: 'Update Follow-up',
          onClick: (r) => {
            setFollowupTarget(r);
            setFollowupStatus(r.followupStatus);
            setFollowupDate(r.followupDate ?? '');
            setProposedValue(r.proposedValue ?? r.currentValue);
            setLostReason(r.lostReason ?? '');
            setNotes(r.notes ?? '');
          },
        },
        {
          label: 'Convert to Renewal',
          onClick: (r) => {
            const nextStart = new Date(Date.parse(r.endDate) + 86_400_000).toISOString().slice(0, 10);
            const nextEnd = new Date(Date.parse(r.endDate) + 365 * 86_400_000).toISOString().slice(0, 10);
            setRenewTarget(r);
            setRenewStart(nextStart);
            setRenewEnd(nextEnd);
          },
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="AMC Renewals Pipeline"
        description="Track expiring and expired contracts across 30/60/90+ day windows, log customer negotiations, and convert renewals."
        actions={
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <Select value={daysWindow} onValueChange={(v) => setDaysWindow(v as typeof daysWindow)}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="30">Next 30 Days</SelectItem>
                <SelectItem value="60">Next 60 Days</SelectItem>
                <SelectItem value="90">Next 90 Days</SelectItem>
                <SelectItem value="180">Next 180 Days</SelectItem>
              </SelectContent>
            </Select>
          </div>
        }
      />

      <DataTable
        data={(queueQuery.data?.data ?? []).map((r) => ({ ...r, id: r.contractId }))}
        columns={columns}
        isLoading={queueQuery.isLoading}
        isError={queueQuery.isError}
        errorMessage={queueQuery.error?.message}
        onRetry={() => void queueQuery.refetch()}
        onRefresh={() => void queueQuery.refetch()}
        searchPlaceholder="Search contract #, customer, site..."
        crudActions={{
          extraActions: rowActions,
        }}
        emptyTitle="No renewals in this window"
        emptyDescription="Expand the expiry horizon above to see contracts expiring later."
      />

      <Dialog open={Boolean(followupTarget)} onOpenChange={(o) => !o && setFollowupTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Renewal Follow-up — {followupTarget?.contractNumber}</DialogTitle>
            <DialogDescription>{followupTarget?.customerName} • {followupTarget?.siteName}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label className="text-xs">Pipeline Stage</Label>
                <Select value={followupStatus} onValueChange={(v) => setFollowupStatus(v as AmcRenewalFollowupStatus)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {AMC_RENEWAL_FOLLOWUP_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>{s.replace(/_/g, ' ').toUpperCase()}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Next Follow-up Date</Label>
                <Input type="date" value={followupDate} onChange={(e) => setFollowupDate(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Proposed Renewal Value (INR)</Label>
                <Input type="number" value={proposedValue} onChange={(e) => setProposedValue(e.target.value)} />
              </div>
              {followupStatus === 'lost' ? (
                <div>
                  <Label className="text-xs">Lost Reason</Label>
                  <Input value={lostReason} onChange={(e) => setLostReason(e.target.value)} placeholder="Competitor / price / building sold" />
                </div>
              ) : null}
            </div>
            <div>
              <Label className="text-xs">Customer Discussion Notes</Label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFollowupTarget(null)}>Cancel</Button>
            <Button
              type="button"
              disabled={followupMutation.isPending}
              onClick={() => followupTarget && followupMutation.mutate(followupTarget.contractId)}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Save Follow-up
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(renewTarget)} onOpenChange={(o) => !o && setRenewTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Convert to Renewal — {renewTarget?.contractNumber}</DialogTitle>
            <DialogDescription>Creates a linked successor contract, preserves full history, and generates PM & billing schedules.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label className="text-xs">New Start Date</Label>
              <Input type="date" value={renewStart} onChange={(e) => setRenewStart(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">New End Date</Label>
              <Input type="date" value={renewEnd} onChange={(e) => setRenewEnd(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Price Escalation (%)</Label>
              <Input type="number" value={escalationPercent} onChange={(e) => setEscalationPercent(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRenewTarget(null)}>Cancel</Button>
            <Button
              type="button"
              disabled={convertRenewalMutation.isPending}
              onClick={() => renewTarget && convertRenewalMutation.mutate(renewTarget.contractId)}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Create Renewal Contract
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
