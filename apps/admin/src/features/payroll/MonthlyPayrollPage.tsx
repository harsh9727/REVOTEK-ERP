import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  runMonthlyPayrollSchema,
  type PayrollRunItem,
  type PayrollRunStatus,
  type RunMonthlyPayrollInput,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import { TextInputField } from '@/components/shared/FormFields';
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

const RUN_BADGE: Record<PayrollRunStatus, 'outline' | 'warning' | 'success'> = {
  draft: 'warning',
  approved: 'outline',
  paid: 'success',
};

export function MonthlyPayrollPage({ mode }: { mode: 'monthly' | 'reports' }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

  const runsQuery = useQuery({
    queryKey: ['payroll', 'runs'],
    queryFn: () => apiGet<PayrollRunItem[]>('/payroll/runs'),
  });

  const currentMonth = new Date().toISOString().slice(0, 7);
  const form = useForm<RunMonthlyPayrollInput>({
    resolver: zodResolver(runMonthlyPayrollSchema),
    defaultValues: { payrollMonth: currentMonth },
  });

  const runMutation = useMutation({
    mutationFn: (payload: RunMonthlyPayrollInput) => apiPost('/payroll/runs', payload),
    onSuccess: () => {
      toast.success('Monthly payroll computed');
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['payroll'] });
    },
    onError: (err) => toast.error('Payroll computation failed', err.message),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'approved' | 'paid' }) =>
      apiPatch(`/payroll/runs/${id}/status`, { status }),
    onSuccess: () => {
      toast.success('Payroll run updated');
      void queryClient.invalidateQueries({ queryKey: ['payroll'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const columns: DataTableColumn<PayrollRunItem>[] = [
    { key: 'runNumber', header: 'Run #', exportValue: (r) => r.runNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.runNumber}</span> },
    { key: 'payrollMonth', header: 'Month', exportValue: (r) => r.payrollMonth, render: (r) => <span className="font-mono text-xs">{r.payrollMonth}</span> },
    { key: 'totalEmployees', header: 'Employees', exportValue: (r) => r.totalEmployees, render: (r) => r.totalEmployees },
    { key: 'totalGross', header: 'Gross Total', exportValue: (r) => r.totalGross, render: (r) => <span className="font-mono text-xs">₹{Number(r.totalGross).toLocaleString('en-IN')}</span> },
    { key: 'totalDeductions', header: 'Deductions', exportValue: (r) => r.totalDeductions, render: (r) => <span className="font-mono text-xs">₹{Number(r.totalDeductions).toLocaleString('en-IN')}</span> },
    { key: 'totalNetPay', header: 'Net Disbursal', exportValue: (r) => r.totalNetPay, render: (r) => <span className="font-mono text-xs font-semibold">₹{Number(r.totalNetPay).toLocaleString('en-IN')}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={RUN_BADGE[r.status]}>{r.status.toUpperCase()}</Badge> },
  ];

  const rowActions: DataTableRowAction<PayrollRunItem>[] =
    mode === 'monthly' && hasPermission('payroll.approve')
      ? [
          {
            label: 'Approve & Apply Recoveries',
            disabled: (r) => r.status !== 'draft',
            onClick: (r) => statusMutation.mutate({ id: r.id, status: 'approved' }),
          },
          {
            label: 'Mark Paid (Lock Run)',
            disabled: (r) => r.status !== 'approved',
            onClick: (r) => statusMutation.mutate({ id: r.id, status: 'paid' }),
          },
        ]
      : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'reports' ? 'Payroll Reports' : 'Monthly Payroll'}
        description={
          mode === 'reports'
            ? 'Export monthly salary registers, statutory deduction totals, and disbursal summaries.'
            : 'Process monthly payroll runs with automated advance and employee loan EMI deductions.'
        }
        actions={
          mode === 'monthly' && hasPermission('payroll.create') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Run Monthly Payroll
            </Button>
          ) : null
        }
      />

      <DataTable
        data={runsQuery.data?.data ?? []}
        columns={columns}
        isLoading={runsQuery.isLoading}
        isError={runsQuery.isError}
        errorMessage={runsQuery.error?.message}
        onRetry={() => void runsQuery.refetch()}
        onRefresh={() => void runsQuery.refetch()}
        exportFilename={mode === 'reports' ? 'revotek-payroll-report' : 'revotek-monthly-payroll'}
        rowActions={rowActions}
        emptyTitle="No payroll runs processed yet"
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Run Monthly Payroll</DialogTitle>
            <DialogDescription>Computes salaries server-side from active salary structures, advances, and active loan EMIs.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={form.handleSubmit((data) => runMutation.mutate(data))}>
            <TextInputField control={form.control} name="payrollMonth" label="Payroll Month (YYYY-MM)" required placeholder="2026-11" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={runMutation.isPending}>Compute Payroll</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
