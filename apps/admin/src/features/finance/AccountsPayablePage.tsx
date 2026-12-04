import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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

interface ApAgeingRow {
  id: string;
  documentNumber: string;
  supplierId: string;
  partyName: string;
  supplierBillNo: string;
  dueDate: string;
  totalAmount: string;
  paidAmount: string;
  balanceDue: number;
  daysOverdue: number;
  ageingBucket: 'current' | 'days_1_30' | 'days_31_60' | 'days_61_90' | 'days_90_plus';
  status: string;
  verificationStatus: string;
}

export function AccountsPayablePage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [followTarget, setFollowTarget] = React.useState<ApAgeingRow | null>(null);
  const [remarks, setRemarks] = React.useState('');
  const [statementSupplierId, setStatementSupplierId] = React.useState<string | null>(null);

  const apQuery = useQuery({
    queryKey: ['finance', 'payables'],
    queryFn: () => apiGet<ApAgeingRow[]>('/finance/payables'),
  });

  const statementQuery = useQuery({
    queryKey: ['finance', 'party-statement', 'supplier', statementSupplierId],
    queryFn: () =>
      apiGet<{ partyName: string; partyGstin: string | null; entries: Array<{ date: string; ref: string; type: string; debit: number; credit: number; balance: number }>; closingBalance: number }>(
        `/finance/party-statement/supplier/${statementSupplierId}`,
      ),
    enabled: Boolean(statementSupplierId),
  });

  const followMutation = useMutation({
    mutationFn: () =>
      apiPost('/finance/follow-ups', {
        partyType: 'supplier',
        supplierId: followTarget?.supplierId,
        supplierInvoiceId: followTarget?.id,
        followUpDate: new Date().toISOString().slice(0, 10),
        priority: (followTarget?.daysOverdue ?? 0) > 0 ? 'high' : 'normal',
        remarks,
      }),
    onSuccess: () => {
      toast.success('Payable schedule note logged');
      setFollowTarget(null);
      setRemarks('');
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Note failed', err.message),
  });

  const rows = apQuery.data?.data ?? [];
  const buckets = React.useMemo(() => {
    const sums = { current: 0, days_1_30: 0, days_31_60: 0, days_61_90: 0, days_90_plus: 0 };
    for (const r of rows) sums[r.ageingBucket] += r.balanceDue;
    return sums;
  }, [rows]);

  const columns: DataTableColumn<ApAgeingRow>[] = [
    { key: 'documentNumber', header: 'Voucher / Bill #', exportValue: (r) => r.documentNumber, render: (r) => <div><span className="font-mono text-xs font-semibold">{r.documentNumber}</span><p className="text-[11px] text-muted-foreground">{r.supplierBillNo}</p></div> },
    { key: 'partyName', header: 'Supplier', exportValue: (r) => r.partyName, render: (r) => r.partyName },
    { key: 'dueDate', header: 'Due Date', exportValue: (r) => r.dueDate, render: (r) => <span className="font-mono text-xs">{r.dueDate}</span> },
    {
      key: 'ageingBucket',
      header: 'Payable Ageing',
      exportValue: (r) => `${r.ageingBucket} (${r.daysOverdue}d)`,
      render: (r) => (
        <Badge variant={r.daysOverdue > 0 ? 'destructive' : 'outline'}>
          {formatStatusLabel(r.ageingBucket)} ({r.daysOverdue}d)
        </Badge>
      ),
    },
    { key: 'balanceDue', header: 'Balance Due', exportValue: (r) => r.balanceDue, render: (r) => <span className="font-mono font-semibold">{formatInr(r.balanceDue)}</span> },
    { key: 'verificationStatus', header: '3-Way QA', exportValue: (r) => r.verificationStatus, render: (r) => <Badge variant={financeStatusBadgeVariant(r.verificationStatus)}>{formatStatusLabel(r.verificationStatus)}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounts Payable"
        description="Supplier bill liabilities integrated with Purchase & Inventory GRN QA — due calendar, ageing buckets, payment priorities, and supplier ledger statements."
      />

      <div className="grid gap-3 sm:grid-cols-5">
        {[
          { label: 'Not Yet Due', val: buckets.current },
          { label: '1 - 30 Days Overdue', val: buckets.days_1_30 },
          { label: '31 - 60 Days Overdue', val: buckets.days_31_60 },
          { label: '61 - 90 Days Overdue', val: buckets.days_61_90 },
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
        isLoading={apQuery.isLoading}
        isError={apQuery.isError}
        errorMessage={apQuery.error?.message}
        onRetry={() => void apQuery.refetch()}
        onRefresh={() => void apQuery.refetch()}
        rowActions={[
          { label: 'Payment Priority Note', onClick: (r) => setFollowTarget(r) },
          { label: 'Supplier Statement', onClick: (r) => setStatementSupplierId(r.supplierId) },
        ]}
        exportFilename="revotek-accounts-payable-ageing"
        emptyTitle="No open supplier payables"
      />

      <Dialog open={Boolean(followTarget)} onOpenChange={(o) => !o && setFollowTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Payment Follow-up — {followTarget?.documentNumber}</DialogTitle>
            <DialogDescription>Supplier: {followTarget?.partyName}</DialogDescription>
          </DialogHeader>
          <textarea className="w-full rounded-md border bg-background p-2.5 text-sm" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Payment batch priority or hold remarks..." />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setFollowTarget(null)}>Cancel</Button>
            <Button type="button" disabled={remarks.trim().length < 2 || followMutation.isPending} onClick={() => followMutation.mutate()}>Save Note</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(statementSupplierId)}
        onOpenChange={(o) => !o && setStatementSupplierId(null)}
        title={`Supplier Statement — ${statementQuery.data?.data?.partyName || 'Loading...'}`}
        subtitle={`Net Payable: ${formatInr(statementQuery.data?.data?.closingBalance ?? 0)}`}
        sections={[
          {
            title: 'Chronological Supplier Ledger',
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
