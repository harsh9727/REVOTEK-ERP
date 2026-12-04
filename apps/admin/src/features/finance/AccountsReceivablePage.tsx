import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquarePlus } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { apiGet, apiPost } from '@/lib/api/client';
import { financeStatusBadgeVariant, formatInr, formatStatusLabel } from './finance-helpers';

interface ArAgeingRow {
  id: string;
  documentNumber: string;
  customerId: string;
  partyName: string;
  issueDate: string;
  dueDate: string;
  totalAmount: string;
  paidAmount: string;
  balanceDue: number;
  daysOverdue: number;
  ageingBucket: 'current' | 'days_1_30' | 'days_31_60' | 'days_61_90' | 'days_90_plus';
  status: string;
}

export function AccountsReceivablePage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [followTarget, setFollowTarget] = React.useState<ArAgeingRow | null>(null);
  const [remarks, setRemarks] = React.useState('');
  const [nextDate, setNextDate] = React.useState('');
  const [statementCustomerId, setStatementCustomerId] = React.useState<string | null>(null);

  const arQuery = useQuery({
    queryKey: ['finance', 'receivables'],
    queryFn: () => apiGet<ArAgeingRow[]>('/finance/receivables'),
  });

  const statementQuery = useQuery({
    queryKey: ['finance', 'party-statement', 'customer', statementCustomerId],
    queryFn: () =>
      apiGet<{ partyName: string; partyGstin: string | null; entries: Array<{ date: string; ref: string; type: string; debit: number; credit: number; balance: number }>; closingBalance: number }>(
        `/finance/party-statement/customer/${statementCustomerId}`,
      ),
    enabled: Boolean(statementCustomerId),
  });

  const followMutation = useMutation({
    mutationFn: () =>
      apiPost('/finance/follow-ups', {
        partyType: 'customer',
        customerId: followTarget?.customerId,
        invoiceDocumentId: followTarget?.id,
        followUpDate: new Date().toISOString().slice(0, 10),
        nextFollowUpDate: nextDate || null,
        priority: (followTarget?.daysOverdue ?? 0) > 30 ? 'high' : 'normal',
        remarks,
      }),
    onSuccess: () => {
      toast.success('Collection follow-up logged');
      setFollowTarget(null);
      setRemarks('');
      setNextDate('');
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Follow-up failed', err.message),
  });

  const rows = arQuery.data?.data ?? [];
  const buckets = React.useMemo(() => {
    const sums = { current: 0, days_1_30: 0, days_31_60: 0, days_61_90: 0, days_90_plus: 0 };
    for (const r of rows) sums[r.ageingBucket] += r.balanceDue;
    return sums;
  }, [rows]);

  const columns: DataTableColumn<ArAgeingRow>[] = [
    { key: 'documentNumber', header: 'Invoice #', exportValue: (r) => r.documentNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.documentNumber}</span> },
    { key: 'partyName', header: 'Customer', exportValue: (r) => r.partyName, render: (r) => r.partyName },
    { key: 'dueDate', header: 'Due Date', exportValue: (r) => r.dueDate, render: (r) => <span className="font-mono text-xs">{r.dueDate}</span> },
    {
      key: 'ageingBucket',
      header: 'Ageing Bucket',
      exportValue: (r) => `${r.ageingBucket} (${r.daysOverdue}d)`,
      render: (r) => (
        <Badge variant={r.daysOverdue > 0 ? 'destructive' : 'outline'}>
          {formatStatusLabel(r.ageingBucket)} ({r.daysOverdue}d)
        </Badge>
      ),
    },
    { key: 'balanceDue', header: 'Balance Due', exportValue: (r) => r.balanceDue, render: (r) => <span className="font-mono font-semibold">{formatInr(r.balanceDue)}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={financeStatusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounts Receivable"
        description="Customer-wise & invoice-wise open receivables with due-date ageing analysis (Current, 1-30, 31-60, 61-90, 90+ days), collection follow-ups, and ledger statements."
      />

      <div className="grid gap-3 sm:grid-cols-5">
        {[
          { label: 'Current', val: buckets.current },
          { label: '1 - 30 Days', val: buckets.days_1_30 },
          { label: '31 - 60 Days', val: buckets.days_31_60 },
          { label: '61 - 90 Days', val: buckets.days_61_90 },
          { label: '90+ Days Overdue', val: buckets.days_90_plus },
        ].map((b) => (
          <Card key={b.label}>
            <CardContent className="p-3.5">
              <p className="text-xs text-muted-foreground">{b.label}</p>
              <p className="font-mono text-base font-bold">{formatInr(b.val)}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <DataTable
        data={rows}
        columns={columns}
        isLoading={arQuery.isLoading}
        isError={arQuery.isError}
        errorMessage={arQuery.error?.message}
        onRetry={() => void arQuery.refetch()}
        onRefresh={() => void arQuery.refetch()}
        rowActions={[
          { label: 'Log Follow-up', onClick: (r) => setFollowTarget(r) },
          { label: 'Customer Statement', onClick: (r) => setStatementCustomerId(r.customerId) },
        ]}
        exportFilename="revotek-accounts-receivable-ageing"
        emptyTitle="No open customer receivables"
      />

      <Dialog open={Boolean(followTarget)} onOpenChange={(o) => !o && setFollowTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageSquarePlus className="h-4 w-4 text-primary" /> Collection Follow-up — {followTarget?.documentNumber}
            </DialogTitle>
            <DialogDescription>
              Customer: {followTarget?.partyName} • Due: {formatInr(followTarget?.balanceDue ?? 0)}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Next Follow-Up Date</label>
              <input type="date" className="w-full rounded-md border bg-background px-3 py-1.5 text-sm" value={nextDate} onChange={(e) => setNextDate(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Collection Remarks</label>
              <textarea className="w-full rounded-md border bg-background p-2.5 text-sm" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Customer commitment or follow-up notes..." />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFollowTarget(null)}>Cancel</Button>
            <Button type="button" disabled={remarks.trim().length < 2 || followMutation.isPending} onClick={() => followMutation.mutate()}>Save Follow-up</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(statementCustomerId)}
        onOpenChange={(o) => !o && setStatementCustomerId(null)}
        title={`Customer Statement — ${statementQuery.data?.data?.partyName || 'Loading...'}`}
        subtitle={`Closing Balance: ${formatInr(statementQuery.data?.data?.closingBalance ?? 0)}`}
        sections={[
          {
            title: 'Chronological Ledger Statement',
            fields: (statementQuery.data?.data?.entries ?? []).map((e) => ({
              label: `${e.date} • ${e.ref}`,
              value: `${e.type} | Dr ${formatInr(e.debit)} / Cr ${formatInr(e.credit)} | Bal: ${formatInr(e.balance)}`,
              span: 2 as const,
            })),
          },
        ]}
      />
    </div>
  );
}
