import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createEmployeeLoanSchema,
  createSalaryAdvanceSchema,
  type CreateEmployeeLoanInput,
  type CreateSalaryAdvanceInput,
  type EmployeeItem,
  type EmployeeLoanItem,
  type SalaryAdvanceItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { DatePickerField, SelectField, TextInputField } from '@/components/shared/FormFields';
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
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function AdvancesLoansPage({ mode }: { mode: 'advances' | 'loans' }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

  const advancesQuery = useQuery({
    queryKey: ['payroll', 'advances'],
    queryFn: () => apiGet<SalaryAdvanceItem[]>('/payroll/advances'),
    enabled: mode === 'advances',
  });

  const loansQuery = useQuery({
    queryKey: ['payroll', 'loans'],
    queryFn: () => apiGet<EmployeeLoanItem[]>('/payroll/loans'),
    enabled: mode === 'loans',
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees?pageSize=100'),
  });

  const employees = React.useMemo(() => employeesQuery.data?.data ?? [], [employeesQuery.data]);
  const today = new Date().toISOString().slice(0, 10);

  const advForm = useForm<CreateSalaryAdvanceInput>({
    resolver: zodResolver(createSalaryAdvanceSchema),
    defaultValues: { employeeId: '', advanceDate: today, amount: 5000, reason: '' },
  });

  const loanForm = useForm<CreateEmployeeLoanInput>({
    resolver: zodResolver(createEmployeeLoanSchema),
    defaultValues: { employeeId: '', disbursedDate: today, principalAmount: 50000, monthlyEmi: 5000, reason: '' },
  });

  const createAdv = useMutation({
    mutationFn: (payload: CreateSalaryAdvanceInput) => apiPost('/payroll/advances', payload),
    onSuccess: () => {
      toast.success('Salary advance recorded');
      setOpen(false);
      advForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['payroll', 'advances'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const createLoan = useMutation({
    mutationFn: (payload: CreateEmployeeLoanInput) => apiPost('/payroll/loans', payload),
    onSuccess: () => {
      toast.success('Employee loan recorded');
      setOpen(false);
      loanForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['payroll', 'loans'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const advColumns: DataTableColumn<SalaryAdvanceItem>[] = [
    { key: 'advanceNumber', header: 'Advance #', exportValue: (r) => r.advanceNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.advanceNumber}</span> },
    { key: 'employeeName', header: 'Employee', exportValue: (r) => `${r.employeeCode} ${r.employeeName}`, render: (r) => `${r.employeeCode} — ${r.employeeName}` },
    { key: 'advanceDate', header: 'Date', exportValue: (r) => r.advanceDate, render: (r) => <span className="font-mono text-xs">{r.advanceDate}</span> },
    { key: 'amount', header: 'Amount', exportValue: (r) => r.amount, render: (r) => <span className="font-mono text-xs">₹{Number(r.amount).toLocaleString('en-IN')}</span> },
    { key: 'recoveredAmount', header: 'Recovered', exportValue: (r) => r.recoveredAmount, render: (r) => <span className="font-mono text-xs">₹{Number(r.recoveredAmount).toLocaleString('en-IN')}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={r.status === 'recovered' ? 'success' : 'warning'}>{r.status.toUpperCase()}</Badge> },
  ];

  const loanColumns: DataTableColumn<EmployeeLoanItem>[] = [
    { key: 'loanNumber', header: 'Loan #', exportValue: (r) => r.loanNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.loanNumber}</span> },
    { key: 'employeeName', header: 'Employee', exportValue: (r) => `${r.employeeCode} ${r.employeeName}`, render: (r) => `${r.employeeCode} — ${r.employeeName}` },
    { key: 'principalAmount', header: 'Principal', exportValue: (r) => r.principalAmount, render: (r) => <span className="font-mono text-xs">₹{Number(r.principalAmount).toLocaleString('en-IN')}</span> },
    { key: 'monthlyEmi', header: 'Monthly EMI', exportValue: (r) => r.monthlyEmi, render: (r) => <span className="font-mono text-xs">₹{Number(r.monthlyEmi).toLocaleString('en-IN')}</span> },
    { key: 'remainingBalance', header: 'Remaining', exportValue: (r) => r.remainingBalance, render: (r) => <span className="font-mono text-xs font-semibold">₹{Number(r.remainingBalance).toLocaleString('en-IN')}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={r.status === 'closed' ? 'success' : 'outline'}>{r.status.toUpperCase()}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'advances' ? 'Salary Advances' : 'Employee Loans'}
        description={
          mode === 'advances'
            ? 'Track short-term employee salary advances automatically recovered on payroll approval.'
            : 'Manage employee loans and monthly EMI deductions.'
        }
        actions={
          hasPermission('payroll.create') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {mode === 'advances' ? 'Issue Advance' : 'Issue Loan'}
            </Button>
          ) : null
        }
      />

      {mode === 'advances' ? (
        <DataTable
          data={advancesQuery.data?.data ?? []}
          columns={advColumns}
          isLoading={advancesQuery.isLoading}
          isError={advancesQuery.isError}
          errorMessage={advancesQuery.error?.message}
          onRetry={() => void advancesQuery.refetch()}
          onRefresh={() => void advancesQuery.refetch()}
          exportFilename="revotek-salary-advances"
          emptyTitle="No salary advances"
        />
      ) : (
        <DataTable
          data={loansQuery.data?.data ?? []}
          columns={loanColumns}
          isLoading={loansQuery.isLoading}
          isError={loansQuery.isError}
          errorMessage={loansQuery.error?.message}
          onRetry={() => void loansQuery.refetch()}
          onRefresh={() => void loansQuery.refetch()}
          exportFilename="revotek-employee-loans"
          emptyTitle="No employee loans"
        />
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{mode === 'advances' ? 'Issue Salary Advance' : 'Issue Employee Loan'}</DialogTitle>
            <DialogDescription>Automatically deducted in upcoming payroll runs.</DialogDescription>
          </DialogHeader>
          {mode === 'advances' ? (
            <form className="space-y-4" onSubmit={advForm.handleSubmit((data) => createAdv.mutate(data))}>
              <SelectField
                control={advForm.control}
                name="employeeId"
                label="Employee"
                required
                options={employees.map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <DatePickerField control={advForm.control} name="advanceDate" label="Date" required />
                <TextInputField control={advForm.control} name="amount" label="Advance Amount" type="number" required />
              </div>
              <TextInputField control={advForm.control} name="reason" label="Reason" required />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createAdv.isPending}>Save Advance</Button>
              </DialogFooter>
            </form>
          ) : (
            <form className="space-y-4" onSubmit={loanForm.handleSubmit((data) => createLoan.mutate(data))}>
              <SelectField
                control={loanForm.control}
                name="employeeId"
                label="Employee"
                required
                options={employees.map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))}
              />
              <div className="grid gap-4 sm:grid-cols-3">
                <DatePickerField control={loanForm.control} name="disbursedDate" label="Date" required />
                <TextInputField control={loanForm.control} name="principalAmount" label="Principal" type="number" required />
                <TextInputField control={loanForm.control} name="monthlyEmi" label="Monthly EMI" type="number" required />
              </div>
              <TextInputField control={loanForm.control} name="reason" label="Loan Purpose" required />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createLoan.isPending}>Issue Loan</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
