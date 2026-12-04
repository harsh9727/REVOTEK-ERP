import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createRecurringTemplateSchema,
  INCOME_CATEGORIES,
  RECURRING_DIRECTIONS,
  RECURRING_FREQUENCIES,
  type CreateRecurringTemplateInput,
  type CustomerItem,
  type ExpenseCategoryItem,
  type RecurringTemplateItem,
} from '@revotek/shared';
import { Play, Plus } from 'lucide-react';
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
import { formatInr, formatStatusLabel, hasAnyPerm } from './finance-helpers';

export function RecurringTransactionsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

  const recurringQuery = useQuery({
    queryKey: ['finance', 'recurring'],
    queryFn: () => apiGet<RecurringTemplateItem[]>('/finance/recurring'),
  });
  const catsQuery = useQuery({
    queryKey: ['finance', 'expense-categories', 'rec-lookup'],
    queryFn: () => apiGet<ExpenseCategoryItem[]>('/finance/expense-categories'),
  });
  const custQuery = useQuery({
    queryKey: ['customers', 'rec-lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
    enabled: hasPermission('customers.read'),
  });

  const today = new Date().toISOString().slice(0, 10);
  const form = useForm<CreateRecurringTemplateInput>({
    resolver: zodResolver(createRecurringTemplateSchema) as unknown as Resolver<CreateRecurringTemplateInput>,
    defaultValues: {
      title: '',
      direction: 'expense',
      frequency: 'monthly',
      startDate: today,
      nextExecutionDate: today,
      amount: 0,
      gstRatePercent: 0,
      autoApprove: false,
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateRecurringTemplateInput) => apiPost('/finance/recurring', payload),
    onSuccess: () => {
      toast.success('Recurring schedule saved');
      setOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['finance', 'recurring'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

  const pauseMutation = useMutation({
    mutationFn: ({ id, isPaused }: { id: string; isPaused: boolean }) =>
      apiPatch(`/finance/recurring/${id}/pause`, { isPaused }),
    onSuccess: () => {
      toast.success('Schedule state updated');
      void queryClient.invalidateQueries({ queryKey: ['finance', 'recurring'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const runDueMutation = useMutation({
    mutationFn: () =>
      apiPost<{ processed: number; generatedCount: number }, Record<string, never>>('/finance/recurring/run-due', {}),
    onSuccess: (res) => {
      toast.success(`Executed recurring schedules: ${res.data.generatedCount} generated`);
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Execution failed', err.message),
  });

  const canManage = hasAnyPerm(hasPermission, ['finance.recurring.manage', 'expenses.approve']);
  const direction = form.watch('direction');

  const columns: DataTableColumn<RecurringTemplateItem>[] = [
    { key: 'templateCode', header: 'Code', exportValue: (r) => r.templateCode, render: (r) => <span className="font-mono text-xs font-semibold">{r.templateCode}</span> },
    { key: 'title', header: 'Schedule Title', exportValue: (r) => r.title, render: (r) => r.title },
    { key: 'direction', header: 'Type', exportValue: (r) => r.direction, render: (r) => <Badge variant="outline">{formatStatusLabel(r.direction)}</Badge> },
    { key: 'frequency', header: 'Frequency', exportValue: (r) => r.frequency, render: (r) => formatStatusLabel(r.frequency) },
    { key: 'nextExecutionDate', header: 'Next Run', exportValue: (r) => r.nextExecutionDate, render: (r) => <span className="font-mono text-xs">{r.nextExecutionDate}</span> },
    { key: 'amount', header: 'Amount', exportValue: (r) => r.amount, render: (r) => <span className="font-mono font-semibold">{formatInr(r.amount)}</span> },
    { key: 'isPaused', header: 'State', exportValue: (r) => (r.isPaused ? 'Paused' : 'Active'), render: (r) => <Badge variant={r.isPaused ? 'outline' : 'success'}>{r.isPaused ? 'Paused' : 'Active'}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Recurring Transactions"
        description="Automated recurring rent, electricity, internet, recurring income, and AMC invoice drafts with duplicate-safe execution logs and pause/resume control."
        actions={
          canManage ? (
            <div className="flex gap-2">
              <Button type="button" variant="outline" disabled={runDueMutation.isPending} onClick={() => runDueMutation.mutate()}>
                <Play className="mr-1.5 h-4 w-4" /> Run Due Schedules
              </Button>
              <Button type="button" onClick={() => setOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" /> New Schedule
              </Button>
            </div>
          ) : null
        }
      />

      <DataTable
        data={recurringQuery.data?.data ?? []}
        columns={columns}
        isLoading={recurringQuery.isLoading}
        isError={recurringQuery.isError}
        errorMessage={recurringQuery.error?.message}
        onRetry={() => void recurringQuery.refetch()}
        onRefresh={() => void recurringQuery.refetch()}
        rowActions={[
          {
            label: 'Pause / Resume',
            disabled: () => !canManage,
            onClick: (r) => pauseMutation.mutate({ id: r.id, isPaused: !r.isPaused }),
          },
        ]}
        exportFilename="revotek-recurring-schedules"
        emptyTitle="No recurring finance schedules yet"
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Recurring Schedule</DialogTitle>
            <DialogDescription>Generates drafts by default unless auto-approve is enabled; prevents duplicate generation per date.</DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={form.handleSubmit((d) => createMutation.mutate(d))}>
            <TextInputField control={form.control} name="title" label="Schedule Title (e.g. Office Rent)" required />
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField control={form.control} name="direction" label="Direction" options={RECURRING_DIRECTIONS.map((d) => ({ value: d, label: formatStatusLabel(d) }))} />
              <SelectField control={form.control} name="frequency" label="Frequency" options={RECURRING_FREQUENCIES.map((f) => ({ value: f, label: formatStatusLabel(f) }))} />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <DatePickerField control={form.control} name="startDate" label="Start Date" required />
              <DatePickerField control={form.control} name="nextExecutionDate" label="Next Run Date" required />
              <TextInputField control={form.control} name="amount" label="Amount (INR)" type="number" required />
            </div>
            {direction === 'expense' ? (
              <SelectField control={form.control} name="expenseCategoryId" label="Expense Category" options={(catsQuery.data?.data ?? []).map((c) => ({ value: c.id, label: c.name }))} />
            ) : direction === 'income' ? (
              <SelectField control={form.control} name="incomeCategory" label="Income Category" options={INCOME_CATEGORIES.map((c) => ({ value: c, label: formatStatusLabel(c) }))} />
            ) : (
              <SelectField control={form.control} name="customerId" label="Customer" options={(custQuery.data?.data ?? []).map((c) => ({ value: c.id, label: c.companyName }))} />
            )}
            <CheckboxField control={form.control} name="autoApprove" label="Auto-approve generated draft entries" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Save Schedule</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
