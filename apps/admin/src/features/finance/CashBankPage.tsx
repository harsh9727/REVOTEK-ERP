import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ACCOUNT_GROUPS,
  ACCOUNT_NATURES,
  createAccountTransferSchema,
  createFinanceAccountSchema,
  type CreateAccountTransferInput,
  type CreateFinanceAccountInput,
  type FinanceAccountItem,
  type JournalEntryItem,
} from '@revotek/shared';
import { ArrowLeftRight, Building2, FileSpreadsheet, Plus, Wallet } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { DatePickerField, SelectField, TextInputField } from '@/components/shared/FormFields';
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
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import {
  financeStatusBadgeVariant,
  formatInr,
  formatStatusLabel,
  hasAnyPerm,
} from './finance-helpers';

interface ReconciliationRow {
  id: string;
  reconciliationNumber: string;
  accountId: string;
  accountName: string;
  statementFromDate: string;
  statementToDate: string;
  statementClosingBalance: string;
  status: string;
}

interface ReconLineRow {
  id: string;
  txnDate: string;
  referenceNo: string | null;
  description: string;
  debitAmount: string;
  creditAmount: string;
  isMatched: boolean;
  matchedJournalEntryId: string | null;
}

export function CashBankPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [tab, setTab] = React.useState<'accounts' | 'reconciliation'>('accounts');
  const [openAcc, setOpenAcc] = React.useState(false);
  const [openTransfer, setOpenTransfer] = React.useState(false);
  const [openRecon, setOpenRecon] = React.useState(false);
  const [ledgerAccountId, setLedgerAccountId] = React.useState<string | null>(null);
  const [activeReconId, setActiveReconId] = React.useState<string | null>(null);
  const [reconCsvText, setReconCsvText] = React.useState('');
  const [reconAccountId, setReconAccountId] = React.useState('');
  const [reconFrom, setReconFrom] = React.useState(new Date().toISOString().slice(0, 8) + '01');
  const [reconTo, setReconTo] = React.useState(new Date().toISOString().slice(0, 10));
  const [reconClosing, setReconClosing] = React.useState('0');

  const accountsQuery = useQuery({
    queryKey: ['finance', 'accounts'],
    queryFn: () => apiGet<FinanceAccountItem[]>('/finance/accounts'),
  });
  const reconQuery = useQuery({
    queryKey: ['finance', 'reconciliations'],
    queryFn: () => apiGet<ReconciliationRow[]>('/finance/reconciliations'),
  });
  const reconLinesQuery = useQuery({
    queryKey: ['finance', 'reconciliation-lines', activeReconId],
    queryFn: () => apiGet<ReconLineRow[]>(`/finance/reconciliations/${activeReconId}/lines`),
    enabled: Boolean(activeReconId),
  });
  const journalsQuery = useQuery({
    queryKey: ['finance', 'journals', 'recon-lookup'],
    queryFn: () => apiGet<JournalEntryItem[]>('/finance/journals', { status: 'posted' }),
    enabled: Boolean(activeReconId),
  });
  const ledgerQuery = useQuery({
    queryKey: ['finance', 'account-ledger', ledgerAccountId],
    queryFn: () =>
      apiGet<{
        accountName: string;
        accountCode: string;
        openingBalance: number;
        entries: Array<{ entryDate: string; voucherNumber: string; narration: string; debitAmount: string; creditAmount: string; runningBalance: number }>;
        closingBalance: number;
      }>(`/finance/accounts/${ledgerAccountId}/ledger`),
    enabled: Boolean(ledgerAccountId),
  });

  const accForm = useForm<CreateFinanceAccountInput>({
    resolver: zodResolver(createFinanceAccountSchema) as unknown as Resolver<CreateFinanceAccountInput>,
    defaultValues: {
      code: '',
      name: '',
      groupType: 'assets',
      accountNature: 'bank',
      openingBalance: 0,
      openingBalanceType: 'debit',
      isActive: true,
    },
  });

  const today = new Date().toISOString().slice(0, 10);
  const transferForm = useForm<CreateAccountTransferInput>({
    resolver: zodResolver(createAccountTransferSchema) as unknown as Resolver<CreateAccountTransferInput>,
    defaultValues: { fromAccountId: '', toAccountId: '', transferDate: today, amount: 0, bankCharges: 0 },
  });

  const createAccMutation = useMutation({
    mutationFn: (payload: CreateFinanceAccountInput) => apiPost('/finance/accounts', payload),
    onSuccess: () => {
      toast.success('Cash / Bank account created');
      setOpenAcc(false);
      accForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Account creation failed', err.message),
  });

  const transferMutation = useMutation({
    mutationFn: (payload: CreateAccountTransferInput) => apiPost('/finance/transfers', payload),
    onSuccess: () => {
      toast.success('Internal contra transfer posted');
      setOpenTransfer(false);
      transferForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Transfer failed', err.message),
  });

  const createReconMutation = useMutation({
    mutationFn: () => {
      const parsedLines = reconCsvText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((line) => {
          const [txnDate = reconTo, description = 'Bank entry', debit = '0', credit = '0', referenceNo = ''] =
            line.split(',').map((s) => s.trim());
          return {
            txnDate,
            description,
            debitAmount: Math.max(0, Number(debit) || 0),
            creditAmount: Math.max(0, Number(credit) || 0),
            referenceNo,
          };
        });
      return apiPost('/finance/reconciliations', {
        accountId: reconAccountId,
        statementFromDate: reconFrom,
        statementToDate: reconTo,
        statementClosingBalance: Number(reconClosing) || 0,
        lines: parsedLines,
      });
    },
    onSuccess: () => {
      toast.success('Bank statement imported for reconciliation');
      setOpenRecon(false);
      setReconCsvText('');
      void queryClient.invalidateQueries({ queryKey: ['finance', 'reconciliations'] });
    },
    onError: (err) => toast.error('Import failed', err.message),
  });

  const matchLineMutation = useMutation({
    mutationFn: ({ lineId, journalId }: { lineId: string; journalId: string | null }) =>
      apiPatch(`/finance/reconciliations/lines/${lineId}/match`, { matchedJournalEntryId: journalId }),
    onSuccess: () => {
      toast.success('Statement line matching updated');
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Matching failed', err.message),
  });

  const canManage = hasAnyPerm(hasPermission, ['finance.account.manage', 'expenses.approve']);
  const allAccounts = accountsQuery.data?.data ?? [];
  const cashBankAccounts = allAccounts.filter((a) => a.accountNature === 'cash' || a.accountNature === 'bank');
  const cashTotal = cashBankAccounts.filter((a) => a.accountNature === 'cash').reduce((s, a) => s + a.currentBalance, 0);
  const bankTotal = cashBankAccounts.filter((a) => a.accountNature === 'bank').reduce((s, a) => s + a.currentBalance, 0);

  const accColumns: DataTableColumn<FinanceAccountItem>[] = [
    { key: 'code', header: 'Code', exportValue: (r) => r.code, render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span> },
    { key: 'name', header: 'Account Name', exportValue: (r) => r.name, render: (r) => r.name },
    { key: 'accountNature', header: 'Type', exportValue: (r) => r.accountNature, render: (r) => <Badge variant="outline">{formatStatusLabel(r.accountNature)}</Badge> },
    { key: 'bankName', header: 'Bank / Account #', exportValue: (r) => r.maskedAccountNumber ?? '—', render: (r) => <span className="font-mono text-xs">{r.bankName ? `${r.bankName} • ${r.maskedAccountNumber || '—'}` : 'Office Cash'}</span> },
    { key: 'currentBalance', header: 'Live Balance', exportValue: (r) => r.currentBalance, render: (r) => <span className="font-mono font-semibold">{formatInr(r.currentBalance)}</span> },
  ];

  const reconColumns: DataTableColumn<ReconciliationRow>[] = [
    { key: 'reconciliationNumber', header: 'Recon #', exportValue: (r) => r.reconciliationNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.reconciliationNumber}</span> },
    { key: 'accountName', header: 'Bank Account', exportValue: (r) => r.accountName, render: (r) => r.accountName },
    { key: 'statementFromDate', header: 'Period', exportValue: (r) => `${r.statementFromDate} to ${r.statementToDate}`, render: (r) => <span className="font-mono text-xs">{r.statementFromDate} → {r.statementToDate}</span> },
    { key: 'statementClosingBalance', header: 'Statement Balance', exportValue: (r) => r.statementClosingBalance, render: (r) => <span className="font-mono font-semibold">{formatInr(r.statementClosingBalance)}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={financeStatusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cash & Bank Management"
        description="Manage Cash-in-Hand and Company Bank Accounts (masked display for unauthorized users), post internal contra transfers without P&L distortion, and reconcile bank statements."
        actions={
          canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setOpenTransfer(true)}>
                <ArrowLeftRight className="mr-1.5 h-4 w-4" /> Contra Transfer
              </Button>
              <Button type="button" variant="outline" onClick={() => setOpenRecon(true)}>
                <FileSpreadsheet className="mr-1.5 h-4 w-4" /> Import Statement
              </Button>
              <Button type="button" onClick={() => setOpenAcc(true)}>
                <Plus className="mr-1.5 h-4 w-4" /> Add Cash/Bank Account
              </Button>
            </div>
          ) : null
        }
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-muted-foreground">Total Cash in Hand</p>
              <p className="font-mono text-xl font-bold">{formatInr(cashTotal)}</p>
            </div>
            <Wallet className="h-6 w-6 text-primary" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs text-muted-foreground">Total Bank Balance</p>
              <p className="font-mono text-xl font-bold">{formatInr(bankTotal)}</p>
            </div>
            <Building2 className="h-6 w-6 text-primary" />
          </CardContent>
        </Card>
      </div>

      <div className="flex gap-2">
        <Button type="button" variant={tab === 'accounts' ? 'default' : 'outline'} onClick={() => setTab('accounts')}>
          Cash & Bank Accounts
        </Button>
        <Button type="button" variant={tab === 'reconciliation' ? 'default' : 'outline'} onClick={() => setTab('reconciliation')}>
          Bank Reconciliation
        </Button>
      </div>

      {tab === 'accounts' ? (
        <DataTable
          data={cashBankAccounts}
          columns={accColumns}
          isLoading={accountsQuery.isLoading}
          isError={accountsQuery.isError}
          errorMessage={accountsQuery.error?.message}
          onRetry={() => void accountsQuery.refetch()}
          onRefresh={() => void accountsQuery.refetch()}
          rowActions={[{ label: 'Cash / Bank Book Ledger', onClick: (r) => setLedgerAccountId(r.id) }]}
          exportFilename="revotek-cash-bank-accounts"
          emptyTitle="No cash or bank accounts configured"
        />
      ) : (
        <DataTable
          data={reconQuery.data?.data ?? []}
          columns={reconColumns}
          isLoading={reconQuery.isLoading}
          isError={reconQuery.isError}
          errorMessage={reconQuery.error?.message}
          onRetry={() => void reconQuery.refetch()}
          onRefresh={() => void reconQuery.refetch()}
          rowActions={[{ label: 'Match Transactions', onClick: (r) => setActiveReconId(r.id) }]}
          exportFilename="revotek-bank-reconciliations"
          emptyTitle="No bank statement reconciliations yet"
        />
      )}

      {/* Add Account Dialog */}
      <Dialog open={openAcc} onOpenChange={setOpenAcc}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Cash / Bank Account</DialogTitle>
            <DialogDescription>Added directly into the Chart of Accounts under Assets.</DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={accForm.handleSubmit((d) => createAccMutation.mutate(d))}>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInputField control={accForm.control} name="code" label="Account Code" required placeholder="1020" />
              <TextInputField control={accForm.control} name="name" label="Account Name" required placeholder="HDFC Current A/c" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField control={accForm.control} name="accountNature" label="Nature" options={ACCOUNT_NATURES.filter((n) => n === 'cash' || n === 'bank').map((n) => ({ value: n, label: formatStatusLabel(n) }))} />
              <SelectField control={accForm.control} name="groupType" label="Group" options={ACCOUNT_GROUPS.map((g) => ({ value: g, label: formatStatusLabel(g) }))} />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <TextInputField control={accForm.control} name="bankName" label="Bank Name" />
              <TextInputField control={accForm.control} name="accountNumber" label="Account Number" />
              <TextInputField control={accForm.control} name="ifscCode" label="IFSC Code" />
            </div>
            <TextInputField control={accForm.control} name="openingBalance" label="Opening Balance (INR)" type="number" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenAcc(false)}>Cancel</Button>
              <Button type="submit" disabled={createAccMutation.isPending}>Create Account</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Internal Contra Transfer Dialog */}
      <Dialog open={openTransfer} onOpenChange={setOpenTransfer}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Internal Contra Transfer</DialogTitle>
            <DialogDescription>Moves funds between Cash & Bank accounts without impacting Income or Expense.</DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={transferForm.handleSubmit((d) => transferMutation.mutate(d))}>
            <SelectField control={transferForm.control} name="fromAccountId" label="From Account" required options={cashBankAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))} />
            <SelectField control={transferForm.control} name="toAccountId" label="To Account" required options={cashBankAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))} />
            <div className="grid gap-3 sm:grid-cols-3">
              <DatePickerField control={transferForm.control} name="transferDate" label="Date" required />
              <TextInputField control={transferForm.control} name="amount" label="Amount (INR)" type="number" required />
              <TextInputField control={transferForm.control} name="bankCharges" label="Charges (INR)" type="number" />
            </div>
            <TextInputField control={transferForm.control} name="referenceNo" label="Reference / UTR" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenTransfer(false)}>Cancel</Button>
              <Button type="submit" disabled={transferMutation.isPending}>Post Contra Voucher</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Import Bank Statement Dialog */}
      <Dialog open={openRecon} onOpenChange={setOpenRecon}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Import Bank Statement CSV Lines</DialogTitle>
            <DialogDescription>Format per line: YYYY-MM-DD, Description, Debit, Credit, Reference</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <select className="w-full rounded-md border bg-background px-3 py-2 text-sm" value={reconAccountId} onChange={(e) => setReconAccountId(e.target.value)}>
              <option value="">Select Bank Account...</option>
              {cashBankAccounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
            </select>
            <div className="grid gap-2 sm:grid-cols-3">
              <input type="date" className="rounded-md border px-2 py-1.5 text-sm" value={reconFrom} onChange={(e) => setReconFrom(e.target.value)} />
              <input type="date" className="rounded-md border px-2 py-1.5 text-sm" value={reconTo} onChange={(e) => setReconTo(e.target.value)} />
              <input type="number" className="rounded-md border px-2 py-1.5 text-sm" placeholder="Closing Bal" value={reconClosing} onChange={(e) => setReconClosing(e.target.value)} />
            </div>
            <textarea className="w-full rounded-md border bg-background p-2.5 font-mono text-xs" rows={5} placeholder="2026-12-01, NEFT Customer Receipt, 0, 50000, UTR8821" value={reconCsvText} onChange={(e) => setReconCsvText(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpenRecon(false)}>Cancel</Button>
            <Button type="button" disabled={!reconAccountId || !reconCsvText.trim() || createReconMutation.isPending} onClick={() => createReconMutation.mutate()}>Import Lines</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Match Recon Lines Dialog */}
      <Dialog open={Boolean(activeReconId)} onOpenChange={(o) => !o && setActiveReconId(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Manual Statement Matching</DialogTitle>
            <DialogDescription>Link bank statement rows to posted ledger vouchers without modifying posted entries.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {(reconLinesQuery.data?.data ?? []).map((line) => (
              <div key={line.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2.5 text-xs">
                <div>
                  <p className="font-semibold">{line.txnDate} • {line.description}</p>
                  <p className="font-mono text-muted-foreground">Dr: {formatInr(line.debitAmount)} | Cr: {formatInr(line.creditAmount)} {line.referenceNo ? `• ${line.referenceNo}` : ''}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={line.isMatched ? 'success' : 'warning'}>{line.isMatched ? 'Matched' : 'Unmatched'}</Badge>
                  <select
                    className="rounded-md border bg-background px-2 py-1 text-xs"
                    value={line.matchedJournalEntryId ?? ''}
                    onChange={(e) => matchLineMutation.mutate({ lineId: line.id, journalId: e.target.value || null })}
                  >
                    <option value="">Unmatched</option>
                    {(journalsQuery.data?.data ?? []).map((j) => (
                      <option key={j.id} value={j.id}>{j.voucherNumber} — {formatInr(j.totalDebit)}</option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(ledgerAccountId)}
        onOpenChange={(o) => !o && setLedgerAccountId(null)}
        title={`Account Book — ${ledgerQuery.data?.data?.accountName || 'Loading...'}`}
        subtitle={`Closing Balance: ${formatInr(ledgerQuery.data?.data?.closingBalance ?? 0)}`}
        sections={[
          {
            title: 'Posted Cash / Bank Entries',
            fields: (ledgerQuery.data?.data?.entries ?? []).map((e) => ({
              label: `${e.entryDate} • ${e.voucherNumber}`,
              value: `${e.narration} | Dr ${formatInr(e.debitAmount)} / Cr ${formatInr(e.creditAmount)} | Bal ${formatInr(e.runningBalance)}`,
              span: 2 as const,
            })),
          },
        ]}
      />
    </div>
  );
}
