import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createCreditDebitNoteSchema,
  type CreateCreditDebitNoteInput,
  type CreditDebitNoteItem,
  type CustomerItem,
  type SupplierItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, DatePickerField, SelectField, TextInputField } from '@/components/shared/FormFields';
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
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { financeStatusBadgeVariant, formatInr, formatStatusLabel, hasAnyPerm } from './finance-helpers';

export function CreditDebitNotesPage({ mode }: { mode: 'credit' | 'debit' }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

  const notesQuery = useQuery({
    queryKey: ['finance', 'credit-debit-notes', mode],
    queryFn: () => apiGet<CreditDebitNoteItem[]>('/finance/credit-debit-notes'),
  });
  const customersQuery = useQuery({
    queryKey: ['customers', 'cdn-lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
    enabled: hasPermission('customers.read'),
  });
  const suppliersQuery = useQuery({
    queryKey: ['purchases', 'suppliers', 'cdn-lookup'],
    queryFn: () => apiGet<SupplierItem[]>('/purchases/suppliers'),
    enabled: hasPermission('suppliers.read'),
  });

  const today = new Date().toISOString().slice(0, 10);
  const defaultType = mode === 'credit' ? 'customer_credit_note' : 'supplier_debit_note';
  const form = useForm<CreateCreditDebitNoteInput>({
    resolver: zodResolver(createCreditDebitNoteSchema) as unknown as Resolver<CreateCreditDebitNoteInput>,
    defaultValues: {
      noteType: defaultType,
      noteDate: today,
      taxableAmount: 0,
      gstRatePercent: 18,
      isInterstate: false,
      reason: '',
    },
  });

  React.useEffect(() => {
    form.setValue('noteType', mode === 'credit' ? 'customer_credit_note' : 'supplier_debit_note');
  }, [mode, form]);

  const createMutation = useMutation({
    mutationFn: (payload: CreateCreditDebitNoteInput) => apiPost('/finance/credit-debit-notes', payload),
    onSuccess: () => {
      toast.success(`${mode === 'credit' ? 'Credit' : 'Debit'} note created`);
      setOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

  const decideMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'approved' | 'applied' | 'cancelled' }) =>
      apiPatch(`/finance/credit-debit-notes/${id}/decision`, { action }),
    onSuccess: () => {
      toast.success('Note status updated');
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Action failed', err.message),
  });

  const canManage = hasAnyPerm(hasPermission, ['finance.notes.manage', 'expenses.approve']);
  const filteredRows = (notesQuery.data?.data ?? []).filter((n) =>
    mode === 'credit' ? n.noteType.includes('credit') : n.noteType.includes('debit'),
  );

  const columns: DataTableColumn<CreditDebitNoteItem>[] = [
    { key: 'noteNumber', header: 'Note #', exportValue: (r) => r.noteNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.noteNumber}</span> },
    { key: 'noteType', header: 'Type', exportValue: (r) => formatStatusLabel(r.noteType), render: (r) => <Badge variant="outline">{formatStatusLabel(r.noteType)}</Badge> },
    { key: 'partyName', header: 'Customer / Supplier', exportValue: (r) => r.partyName, render: (r) => r.partyName },
    { key: 'noteDate', header: 'Date', exportValue: (r) => r.noteDate, render: (r) => <span className="font-mono text-xs">{r.noteDate}</span> },
    { key: 'totalAmount', header: 'Total (Incl. GST)', exportValue: (r) => r.totalAmount, render: (r) => <span className="font-mono font-semibold">{formatInr(r.totalAmount)}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={financeStatusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge> },
  ];

  const noteTypeVal = form.watch('noteType');

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'credit' ? 'Credit Notes' : 'Debit Notes'}
        description={
          mode === 'credit'
            ? 'Issue customer & supplier credit notes with GST split and adjust against open invoice balances.'
            : 'Issue supplier & customer debit notes with GST adjustment and outstanding ledger offset.'
        }
        actions={
          canManage ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> New {mode === 'credit' ? 'Credit' : 'Debit'} Note
            </Button>
          ) : null
        }
      />

      <DataTable
        data={filteredRows}
        columns={columns}
        isLoading={notesQuery.isLoading}
        isError={notesQuery.isError}
        errorMessage={notesQuery.error?.message}
        onRetry={() => void notesQuery.refetch()}
        onRefresh={() => void notesQuery.refetch()}
        rowActions={[
          { label: 'Approve', disabled: (r) => !canManage || r.status !== 'pending_approval', onClick: (r) => decideMutation.mutate({ id: r.id, action: 'approved' }) },
          { label: 'Apply to Invoice Balance', disabled: (r) => !canManage || !['pending_approval', 'approved'].includes(r.status), onClick: (r) => decideMutation.mutate({ id: r.id, action: 'applied' }) },
          { label: 'Cancel Note', destructive: true, disabled: (r) => !canManage || ['applied', 'cancelled'].includes(r.status), onClick: (r) => decideMutation.mutate({ id: r.id, action: 'cancelled' }) },
        ]}
        exportFilename={mode === 'credit' ? 'revotek-credit-notes' : 'revotek-debit-notes'}
        emptyTitle={`No ${mode} notes yet`}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New {mode === 'credit' ? 'Credit' : 'Debit'} Note</DialogTitle>
            <DialogDescription>Calculates CGST/SGST or IGST and creates an approval workflow entry.</DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={form.handleSubmit((d) => createMutation.mutate(d))}>
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="noteType"
                label="Note Type"
                options={
                  mode === 'credit'
                    ? [
                        { value: 'customer_credit_note', label: 'Customer Credit Note' },
                        { value: 'supplier_credit_note', label: 'Supplier Credit Note' },
                      ]
                    : [
                        { value: 'supplier_debit_note', label: 'Supplier Debit Note' },
                        { value: 'customer_debit_note', label: 'Customer Debit Note' },
                      ]
                }
              />
              <DatePickerField control={form.control} name="noteDate" label="Note Date" required />
            </div>
            {noteTypeVal?.startsWith('customer') ? (
              <SelectField
                control={form.control}
                name="customerId"
                label="Customer"
                options={(customersQuery.data?.data ?? []).map((c) => ({ value: c.id, label: c.companyName }))}
              />
            ) : (
              <SelectField
                control={form.control}
                name="supplierId"
                label="Supplier"
                options={(suppliersQuery.data?.data ?? []).map((s) => ({ value: s.id, label: s.name }))}
              />
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInputField control={form.control} name="taxableAmount" label="Taxable Amount (INR)" type="number" required />
              <TextInputField control={form.control} name="gstRatePercent" label="GST %" type="number" />
            </div>
            <TextInputField control={form.control} name="reason" label="Adjustment Reason" required />
            <CheckboxField control={form.control} name="isInterstate" label="Inter-state GST (IGST)" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Create Note</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
