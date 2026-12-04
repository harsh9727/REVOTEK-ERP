import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createJournalEntrySchema,
  type CreateJournalEntryInput,
  type FinanceAccountItem,
  type JournalEntryItem,
  VOUCHER_TYPES,
} from '@revotek/shared';
import { Plus, Trash2 } from 'lucide-react';
import { type Resolver, useFieldArray, useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, DatePickerField, SelectField, TextInputField } from '@/components/shared/FormFields';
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
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import {
  financeStatusBadgeVariant,
  formatInr,
  formatStatusLabel,
  hasAnyPerm,
} from './finance-helpers';

interface TrialBalanceResp {
  rows: Array<{ accountId: string; code: string; name: string; groupType: string; debitBalance: number; creditBalance: number }>;
  totalDebit: number;
  totalCredit: number;
}

export function AccountingLedgersPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [tab, setTab] = React.useState<'journals' | 'coa' | 'trial_balance'>('journals');
  const [openJournal, setOpenJournal] = React.useState(false);
  const [reversing, setReversing] = React.useState<JournalEntryItem | null>(null);
  const [reverseReason, setReverseReason] = React.useState('');

  const journalsQuery = useQuery({
    queryKey: ['finance', 'journals'],
    queryFn: () => apiGet<JournalEntryItem[]>('/finance/journals'),
  });
  const accountsQuery = useQuery({
    queryKey: ['finance', 'accounts'],
    queryFn: () => apiGet<FinanceAccountItem[]>('/finance/accounts'),
  });
  const tbQuery = useQuery({
    queryKey: ['finance', 'trial-balance'],
    queryFn: () => apiGet<TrialBalanceResp>('/finance/trial-balance'),
  });

  const today = new Date().toISOString().slice(0, 10);
  const form = useForm<CreateJournalEntryInput>({
    resolver: zodResolver(createJournalEntrySchema) as unknown as Resolver<CreateJournalEntryInput>,
    defaultValues: {
      voucherType: 'journal',
      entryDate: today,
      narration: '',
      postImmediately: false,
      lines: [
        { accountId: '', debitAmount: 0, creditAmount: 0, description: '' },
        { accountId: '', debitAmount: 0, creditAmount: 0, description: '' },
      ],
    },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'lines' });

  const createJournalMutation = useMutation({
    mutationFn: (payload: CreateJournalEntryInput) => apiPost('/finance/journals', payload),
    onSuccess: () => {
      toast.success('Journal voucher saved');
      setOpenJournal(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Journal failed', err.message),
  });

  const postMutation = useMutation({
    mutationFn: (id: string) => apiPatch(`/finance/journals/${id}/post`, {}),
    onSuccess: () => {
      toast.success('Journal posted to General Ledger');
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Posting failed', err.message),
  });

  const reverseMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiPatch(`/finance/journals/${id}/reverse`, { reason }),
    onSuccess: () => {
      toast.success('Immutable reversal voucher created');
      setReversing(null);
      setReverseReason('');
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Reversal failed', err.message),
  });

  const canManage = hasAnyPerm(hasPermission, ['finance.journal.manage', 'expenses.approve']);
  const accounts = accountsQuery.data?.data ?? [];

  const journalCols: DataTableColumn<JournalEntryItem>[] = [
    { key: 'voucherNumber', header: 'Voucher #', exportValue: (r) => r.voucherNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.voucherNumber}</span> },
    { key: 'voucherType', header: 'Type', exportValue: (r) => r.voucherType, render: (r) => <Badge variant="outline">{formatStatusLabel(r.voucherType)}</Badge> },
    { key: 'entryDate', header: 'Date', exportValue: (r) => r.entryDate, render: (r) => <span className="font-mono text-xs">{r.entryDate}</span> },
    { key: 'narration', header: 'Narration', exportValue: (r) => r.narration, render: (r) => r.narration },
    { key: 'totalDebit', header: 'Debit / Credit', exportValue: (r) => r.totalDebit, render: (r) => <span className="font-mono text-xs font-semibold">{formatInr(r.totalDebit)}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={financeStatusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge> },
  ];

  const coaCols: DataTableColumn<FinanceAccountItem>[] = [
    { key: 'code', header: 'Code', exportValue: (r) => r.code, render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span> },
    { key: 'name', header: 'Ledger Account', exportValue: (r) => r.name, render: (r) => r.name },
    { key: 'groupType', header: 'Account Group', exportValue: (r) => r.groupType, render: (r) => <Badge variant="outline">{formatStatusLabel(r.groupType)}</Badge> },
    { key: 'currentBalance', header: 'Balance', exportValue: (r) => r.currentBalance, render: (r) => <span className="font-mono font-semibold">{formatInr(r.currentBalance)}</span> },
  ];

  const tb = tbQuery.data?.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounting & Ledgers"
        description="Double-entry General Ledger, Chart of Accounts, balanced Journal Vouchers (Debit == Credit), immutable reversals, and Trial Balance."
        actions={
          canManage ? (
            <Button type="button" onClick={() => setOpenJournal(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> New Journal Voucher
            </Button>
          ) : null
        }
      />

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant={tab === 'journals' ? 'default' : 'outline'} onClick={() => setTab('journals')}>Journal Entries</Button>
        <Button type="button" variant={tab === 'coa' ? 'default' : 'outline'} onClick={() => setTab('coa')}>Chart of Accounts</Button>
        <Button type="button" variant={tab === 'trial_balance' ? 'default' : 'outline'} onClick={() => setTab('trial_balance')}>Trial Balance</Button>
      </div>

      {tab === 'journals' && (
        <DataTable
          data={journalsQuery.data?.data ?? []}
          columns={journalCols}
          isLoading={journalsQuery.isLoading}
          isError={journalsQuery.isError}
          errorMessage={journalsQuery.error?.message}
          onRetry={() => void journalsQuery.refetch()}
          onRefresh={() => void journalsQuery.refetch()}
          rowActions={[
            { label: 'Post Journal', disabled: (r) => !canManage || r.status !== 'draft', onClick: (r) => postMutation.mutate(r.id) },
            { label: 'Reverse Posted Entry', destructive: true, disabled: (r) => !canManage || r.status !== 'posted', onClick: (r) => { setReversing(r); setReverseReason(''); } },
          ]}
          exportFilename="revotek-journal-vouchers"
          emptyTitle="No journal entries yet"
        />
      )}

      {tab === 'coa' && (
        <DataTable
          data={accounts}
          columns={coaCols}
          isLoading={accountsQuery.isLoading}
          isError={accountsQuery.isError}
          errorMessage={accountsQuery.error?.message}
          onRetry={() => void accountsQuery.refetch()}
          onRefresh={() => void accountsQuery.refetch()}
          exportFilename="revotek-chart-of-accounts"
          emptyTitle="No ledger accounts"
        />
      )}

      {tab === 'trial_balance' && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Trial Balance Total Debit</p><p className="font-mono text-lg font-bold">{formatInr(tb?.totalDebit ?? 0)}</p></CardContent></Card>
            <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Trial Balance Total Credit</p><p className="font-mono text-lg font-bold">{formatInr(tb?.totalCredit ?? 0)}</p></CardContent></Card>
          </div>
          <DataTable
            data={(tb?.rows ?? []).map((r) => ({ ...r, id: r.accountId }))}
            columns={[
              { key: 'code', header: 'Code', exportValue: (r) => r.code, render: (r) => <span className="font-mono text-xs">{r.code}</span> },
              { key: 'name', header: 'Account', exportValue: (r) => r.name, render: (r) => r.name },
              { key: 'groupType', header: 'Group', exportValue: (r) => formatStatusLabel(r.groupType), render: (r) => formatStatusLabel(r.groupType) },
              { key: 'debitBalance', header: 'Debit', exportValue: (r) => r.debitBalance, render: (r) => <span className="font-mono text-xs">{r.debitBalance > 0 ? formatInr(r.debitBalance) : '—'}</span> },
              { key: 'creditBalance', header: 'Credit', exportValue: (r) => r.creditBalance, render: (r) => <span className="font-mono text-xs">{r.creditBalance > 0 ? formatInr(r.creditBalance) : '—'}</span> },
            ]}
            isLoading={tbQuery.isLoading}
            isError={tbQuery.isError}
            onRetry={() => void tbQuery.refetch()}
            exportFilename="revotek-trial-balance"
            emptyTitle="No trial balance rows"
          />
        </div>
      )}

      <Dialog open={openJournal} onOpenChange={setOpenJournal}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Balanced Journal Entry</DialogTitle>
            <DialogDescription>Every entry enforces Debit == Credit on backend; draft journals do not affect posted balances.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={form.handleSubmit((d) => createJournalMutation.mutate(d))}>
            <div className="grid gap-3 sm:grid-cols-3">
              <SelectField control={form.control} name="voucherType" label="Voucher Type" options={VOUCHER_TYPES.map((v) => ({ value: v, label: formatStatusLabel(v) }))} />
              <DatePickerField control={form.control} name="entryDate" label="Entry Date" required />
              <TextInputField control={form.control} name="narration" label="Narration" required />
            </div>
            <div className="space-y-2 rounded-md border p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Journal Lines</p>
                <Button type="button" size="sm" variant="outline" onClick={() => append({ accountId: '', debitAmount: 0, creditAmount: 0, description: '' })}>
                  <Plus className="mr-1 h-3.5 w-3.5" /> Add Line
                </Button>
              </div>
              {fields.map((f, idx) => (
                <div key={f.id} className="grid gap-2 border-b pb-2 sm:grid-cols-12 last:border-b-0">
                  <div className="sm:col-span-5">
                    <SelectField control={form.control} name={`lines.${idx}.accountId`} label="Account" required options={accounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))} />
                  </div>
                  <div className="sm:col-span-2">
                    <TextInputField control={form.control} name={`lines.${idx}.debitAmount`} label="Debit" type="number" />
                  </div>
                  <div className="sm:col-span-2">
                    <TextInputField control={form.control} name={`lines.${idx}.creditAmount`} label="Credit" type="number" />
                  </div>
                  <div className="sm:col-span-2">
                    <TextInputField control={form.control} name={`lines.${idx}.description`} label="Memo" />
                  </div>
                  <div className="flex items-end pb-1 sm:col-span-1">
                    {fields.length > 2 && (
                      <Button type="button" size="icon" variant="ghost" onClick={() => remove(idx)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <CheckboxField control={form.control} name="postImmediately" label="Post immediately to General Ledger" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenJournal(false)}>Cancel</Button>
              <Button type="submit" disabled={createJournalMutation.isPending}>Save Voucher</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(reversing)} onOpenChange={(o) => !o && setReversing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reverse Posted Voucher {reversing?.voucherNumber}</DialogTitle>
            <DialogDescription>Posted journals cannot be deleted. Reversal creates an equal offsetting journal entry.</DialogDescription>
          </DialogHeader>
          <textarea className="w-full rounded-md border bg-background p-2.5 text-sm" rows={3} placeholder="Mandatory reversal reason..." value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setReversing(null)}>Cancel</Button>
            <Button type="button" variant="destructive" disabled={reverseReason.trim().length < 3 || reverseMutation.isPending} onClick={() => reversing && reverseMutation.mutate({ id: reversing.id, reason: reverseReason })}>Confirm Reversal</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
