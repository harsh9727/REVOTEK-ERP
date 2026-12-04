import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createFinanceBudgetSchema,
  FINANCE_BUDGET_SCOPES,
  type CreateFinanceBudgetInput,
  type DepartmentItem,
  type ExpenseCategoryItem,
  type FinanceBudgetItem,
} from '@revotek/shared';
import { AlertTriangle, Plus } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { SelectField, TextInputField } from '@/components/shared/FormFields';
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

export function FinanceBudgetsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [openCreate, setOpenCreate] = React.useState(false);
  const [revising, setRevising] = React.useState<FinanceBudgetItem | null>(null);
  const [newAmount, setNewAmount] = React.useState('');
  const [revReason, setRevReason] = React.useState('');

  const budgetsQuery = useQuery({
    queryKey: ['finance', 'budgets'],
    queryFn: () => apiGet<FinanceBudgetItem[]>('/finance/budgets'),
  });
  const deptsQuery = useQuery({
    queryKey: ['hr', 'departments', 'fin-budget'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
    enabled: hasPermission('departments.read'),
  });
  const catsQuery = useQuery({
    queryKey: ['finance', 'expense-categories', 'budget-lookup'],
    queryFn: () => apiGet<ExpenseCategoryItem[]>('/finance/expense-categories'),
  });

  const form = useForm<CreateFinanceBudgetInput>({
    resolver: zodResolver(createFinanceBudgetSchema) as unknown as Resolver<CreateFinanceBudgetInput>,
    defaultValues: { financialYear: 'FY2026-27', scopeType: 'department', allocatedAmount: 0 },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateFinanceBudgetInput) => apiPost('/finance/budgets', payload),
    onSuccess: () => {
      toast.success('Finance budget created');
      setOpenCreate(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['finance', 'budgets'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

  const actionMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { action: 'approve' | 'reject' | 'revise'; newAmount?: number; reason?: string; isOverride?: boolean } }) =>
      apiPatch(`/finance/budgets/${id}/action`, payload),
    onSuccess: () => {
      toast.success('Budget updated');
      setRevising(null);
      setRevReason('');
      void queryClient.invalidateQueries({ queryKey: ['finance', 'budgets'] });
    },
    onError: (err) => toast.error('Action failed', err.message),
  });

  const canManage = hasAnyPerm(hasPermission, ['finance.budget.manage', 'expenses.approve']);

  const columns: DataTableColumn<FinanceBudgetItem>[] = [
    { key: 'budgetNumber', header: 'Budget #', exportValue: (r) => r.budgetNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.budgetNumber}</span> },
    { key: 'scopeLabel', header: 'Scope', exportValue: (r) => r.scopeLabel, render: (r) => <div><p className="font-medium">{r.scopeLabel}</p><p className="text-xs text-muted-foreground">{r.financialYear} • {formatStatusLabel(r.scopeType)}</p></div> },
    { key: 'allocatedAmount', header: 'Allocated', exportValue: (r) => r.allocatedAmount, render: (r) => <span className="font-mono font-semibold">{formatInr(r.allocatedAmount)}</span> },
    { key: 'used', header: 'Committed / Actual', exportValue: (r) => `${r.committedAmount}/${r.actualAmount}`, render: (r) => <span className="font-mono text-xs">Pend: {formatInr(r.committedAmount)} | Act: {formatInr(r.actualAmount)}</span> },
    {
      key: 'utilizationPercent',
      header: 'Utilization & Alerts',
      exportValue: (r) => `${r.utilizationPercent}%`,
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-xs font-semibold">{r.utilizationPercent}%</span>
          {r.alertLevel !== 'ok' && (
            <Badge variant={financeStatusBadgeVariant(r.alertLevel)} className="gap-1 text-[10px]">
              <AlertTriangle className="h-3 w-3" />
              {r.alertLevel === 'exceeded_100' ? '100% EXCEEDED' : r.alertLevel === 'critical_90' ? '90% HIGH' : '75% WARN'}
            </Badge>
          )}
        </div>
      ),
    },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={financeStatusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Budget Management"
        description="Company annual, monthly, department, project, AMC, and category budgets with real committed vs actual monitoring, 75%/90%/100% alerts, and audited revisions."
        actions={canManage ? <Button type="button" onClick={() => setOpenCreate(true)}><Plus className="mr-1.5 h-4 w-4" /> Create Budget</Button> : null}
      />

      <DataTable
        data={budgetsQuery.data?.data ?? []}
        columns={columns}
        isLoading={budgetsQuery.isLoading}
        isError={budgetsQuery.isError}
        errorMessage={budgetsQuery.error?.message}
        onRetry={() => void budgetsQuery.refetch()}
        onRefresh={() => void budgetsQuery.refetch()}
        rowActions={[
          { label: 'Approve Budget', disabled: (r) => !canManage || r.status !== 'pending_approval', onClick: (r) => actionMutation.mutate({ id: r.id, payload: { action: 'approve' } }) },
          { label: 'Revise / Override Allocation', disabled: () => !canManage, onClick: (r) => { setRevising(r); setNewAmount(String(r.allocatedAmount)); setRevReason(''); } },
        ]}
        exportFilename="revotek-finance-budgets"
        emptyTitle="No finance budgets configured"
      />

      <Dialog open={openCreate} onOpenChange={setOpenCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Finance Budget</DialogTitle>
            <DialogDescription>Committed pending expenses and approved actuals update utilization live without double-counting.</DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={form.handleSubmit((d) => createMutation.mutate(d))}>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInputField control={form.control} name="financialYear" label="Financial Year" required />
              <SelectField control={form.control} name="scopeType" label="Budget Scope" options={FINANCE_BUDGET_SCOPES.map((s) => ({ value: s, label: formatStatusLabel(s) }))} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField control={form.control} name="departmentId" label="Department (Optional)" options={(deptsQuery.data?.data ?? []).map((d) => ({ value: d.id, label: d.name }))} />
              <SelectField control={form.control} name="expenseCategoryId" label="Expense Category (Optional)" options={(catsQuery.data?.data ?? []).map((c) => ({ value: c.id, label: c.name }))} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInputField control={form.control} name="projectCode" label="Project Code (Optional)" />
              <TextInputField control={form.control} name="allocatedAmount" label="Allocated Amount (INR)" type="number" required />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenCreate(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Save Budget</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(revising)} onOpenChange={(o) => !o && setRevising(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revise / Override {revising?.budgetNumber}</DialogTitle>
            <DialogDescription>Every budget revision & override logs an immutable audit trail.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <input type="number" className="w-full rounded-md border px-3 py-2 text-sm" value={newAmount} onChange={(e) => setNewAmount(e.target.value)} placeholder="New Allocated Amount" />
            <textarea className="w-full rounded-md border bg-background p-2.5 text-sm" rows={3} value={revReason} onChange={(e) => setRevReason(e.target.value)} placeholder="Mandatory revision / override reason..." />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRevising(null)}>Cancel</Button>
            <Button type="button" disabled={revReason.trim().length < 3 || actionMutation.isPending} onClick={() => revising && actionMutation.mutate({ id: revising.id, payload: { action: 'revise', newAmount: Number(newAmount), reason: revReason, isOverride: true } })}>Confirm Revision</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
