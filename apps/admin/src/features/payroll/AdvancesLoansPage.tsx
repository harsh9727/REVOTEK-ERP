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
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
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
  const [viewingAdvance, setViewingAdvance] = React.useState<SalaryAdvanceItem | null>(null);
  const [viewingLoan, setViewingLoan] = React.useState<EmployeeLoanItem | null>(null);
  const handleRecordDownload = useRecordDownload();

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
    defaultValues: {
      employeeId: '',
      advanceDate: today,
      amount: 5000,
      recoveryInstallmentAmount: 2500,
      reason: '',
    },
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
    { key: 'advanceDate', header: 'Date', exportValue: (r) => r.advanceDate, render: (r) => r.advanceDate },
    { key: 'amount', header: 'Amount', exportValue: (r) => r.amount, render: (r) => <span className="font-mono text-xs">₹{Number(r.amount).toLocaleString('en-IN')}</span> },
    { key: 'recoveryInstallmentAmount', header: 'Monthly Installment', exportValue: (r) => r.recoveryInstallmentAmount ?? 'Full', render: (r) => <span className="font-mono text-xs">{r.recoveryInstallmentAmount ? `₹${Number(r.recoveryInstallmentAmount).toLocaleString('en-IN')}` : 'Full Balance'}</span> },
    { key: 'recoveredAmount', header: 'Recovered', exportValue: (r) => r.recoveredAmount, render: (r) => <span className="font-mono text-xs">₹{Number(r.recoveredAmount).toLocaleString('en-IN')}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={r.status === 'recovered' ? 'success' : 'warning'}>{r.status.toUpperCase()}</Badge> },
  ];

  const loanColumns: DataTableColumn<EmployeeLoanItem>[] = [
    { key: 'loanNumber', header: 'Loan #', exportValue: (r) => r.loanNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.loanNumber}</span> },
    { key: 'employeeName', header: 'Employee', exportValue: (r) => `${r.employeeCode} ${r.employeeName}`, render: (r) => `${r.employeeCode} — ${r.employeeName}` },
    { key: 'principalAmount', header: 'Principal', exportValue: (r) => r.principalAmount, render: (r) => <span className="font-mono text-xs">₹{Number(r.principalAmount).toLocaleString('en-IN')}</span> },
    { key: 'monthlyEmi', header: 'Monthly EMI', exportValue: (r) => r.monthlyEmi, render: (r) => <span className="font-mono text-xs">₹{Number(r.monthlyEmi).toLocaleString('en-IN')}</span> },
    { key: 'remainingBalance', header: 'Balance', exportValue: (r) => r.remainingBalance, render: (r) => <span className="font-mono text-xs font-semibold">₹{Number(r.remainingBalance).toLocaleString('en-IN')}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={r.status === 'closed' ? 'success' : 'outline'}>{r.status.toUpperCase()}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'advances' ? 'Salary Advances' : 'Employee Loans'}
        description={
          mode === 'advances'
            ? 'Track salary advances with optional monthly installment caps during payroll.'
            : 'Track disbursed employee loans and automatic monthly EMI deductions.'
        }
        actions={
          hasPermission('payroll.create') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {mode === 'advances' ? 'Issue Salary Advance' : 'Issue Employee Loan'}
            </Button>
          ) : null
        }
      />

      {mode === 'advances' ? (
        <DataTable
          data={advancesQuery.data?.data ?? []}
          columns={advColumns}
          isLoading={advancesQuery.isLoading}
          crudActions={{
            onView: (r) => setViewingAdvance(r),
            onDownload: (r, format) =>
              handleRecordDownload('advance_loan', r.id, format, `${r.advanceNumber}_${r.employeeCode}_Advance`),
          }}
          exportFilename="revotek-salary-advances"
        />
      ) : (
        <DataTable
          data={loansQuery.data?.data ?? []}
          columns={loanColumns}
          isLoading={loansQuery.isLoading}
          crudActions={{
            onView: (r) => setViewingLoan(r),
            onDownload: (r, format) =>
              handleRecordDownload('advance_loan', r.id, format, `${r.loanNumber}_${r.employeeCode}_Loan`),
          }}
          exportFilename="revotek-employee-loans"
        />
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{mode === 'advances' ? 'Issue Salary Advance' : 'Issue Employee Loan'}</DialogTitle>
            <DialogDescription>Automatically recovered during approved monthly payroll runs.</DialogDescription>
          </DialogHeader>

          {mode === 'advances' ? (
            <form onSubmit={advForm.handleSubmit((v) => createAdv.mutate(v))} className="space-y-4">
              <SelectField control={advForm.control} name="employeeId" label="Employee" required options={employees.map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))} />
              <div className="grid gap-4 sm:grid-cols-2">
                <DatePickerField control={advForm.control} name="advanceDate" label="Date" required />
                <TextInputField control={advForm.control} name="amount" label="Total Advance (INR)" type="number" required />
              </div>
              <TextInputField control={advForm.control} name="recoveryInstallmentAmount" label="Monthly Installment Cap (INR, Optional)" type="number" />
              <TextInputField control={advForm.control} name="reason" label="Reason" required />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createAdv.isPending}>Save Advance</Button>
              </DialogFooter>
            </form>
          ) : (
            <form onSubmit={loanForm.handleSubmit((v) => createLoan.mutate(v))} className="space-y-4">
              <SelectField control={loanForm.control} name="employeeId" label="Employee" required options={employees.map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))} />
              <DatePickerField control={loanForm.control} name="disbursedDate" label="Disbursement Date" required />
              <div className="grid gap-4 sm:grid-cols-2">
                <TextInputField control={loanForm.control} name="principalAmount" label="Principal (INR)" type="number" required />
                <TextInputField control={loanForm.control} name="monthlyEmi" label="Monthly EMI (INR)" type="number" required />
              </div>
              <TextInputField control={loanForm.control} name="reason" label="Reason" required />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createLoan.isPending}>Save Loan</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewingAdvance)}
        onOpenChange={(o) => !o && setViewingAdvance(null)}
        title={viewingAdvance?.advanceNumber ?? 'Salary Advance'}
        subtitle={
          viewingAdvance ? `${viewingAdvance.employeeCode} — ${viewingAdvance.employeeName}` : undefined
        }
        badge={
          viewingAdvance ? (
            <Badge variant={viewingAdvance.status === 'recovered' ? 'success' : 'warning'}>
              {viewingAdvance.status.toUpperCase()}
            </Badge>
          ) : null
        }
        sections={
          viewingAdvance
            ? [
                {
                  title: 'Advance Summary',
                  fields: [
                    { label: 'Advance Number', value: viewingAdvance.advanceNumber },
                    { label: 'Advance Date', value: viewingAdvance.advanceDate },
                    { label: 'Amount', value: `₹${Number(viewingAdvance.amount).toLocaleString('en-IN')}` },
                    {
                      label: 'Monthly Installment',
                      value: viewingAdvance.recoveryInstallmentAmount
                        ? `₹${Number(viewingAdvance.recoveryInstallmentAmount).toLocaleString('en-IN')}`
                        : 'Full Balance',
                    },
                    {
                      label: 'Recovered Amount',
                      value: `₹${Number(viewingAdvance.recoveredAmount).toLocaleString('en-IN')}`,
                    },
                    { label: 'Reason', value: viewingAdvance.reason, span: 2 },
                  ],
                },
              ]
            : []
        }
      />

      <RecordDetailDialog
        open={Boolean(viewingLoan)}
        onOpenChange={(o) => !o && setViewingLoan(null)}
        title={viewingLoan?.loanNumber ?? 'Employee Loan'}
        subtitle={viewingLoan ? `${viewingLoan.employeeCode} — ${viewingLoan.employeeName}` : undefined}
        badge={
          viewingLoan ? (
            <Badge variant={viewingLoan.status === 'closed' ? 'success' : 'outline'}>
              {viewingLoan.status.toUpperCase()}
            </Badge>
          ) : null
        }
        sections={
          viewingLoan
            ? [
                {
                  title: 'Loan & Repayment Schedule',
                  fields: [
                    { label: 'Loan Number', value: viewingLoan.loanNumber },
                    { label: 'Disbursed Date', value: viewingLoan.disbursedDate },
                    { label: 'Principal Amount', value: `₹${Number(viewingLoan.principalAmount).toLocaleString('en-IN')}` },
                    { label: 'Monthly EMI', value: `₹${Number(viewingLoan.monthlyEmi).toLocaleString('en-IN')}` },
                    { label: 'Remaining Balance', value: `₹${Number(viewingLoan.remainingBalance).toLocaleString('en-IN')}` },
                    { label: 'Purpose / Reason', value: viewingLoan.reason, span: 2 },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
