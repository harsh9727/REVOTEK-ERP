import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  upsertSalaryStructureSchema,
  type EmployeeItem,
  type SalaryStructureItem,
  type UpsertSalaryStructureInput,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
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
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function SalaryStructuresPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

  const structuresQuery = useQuery({
    queryKey: ['payroll', 'structures'],
    queryFn: () => apiGet<SalaryStructureItem[]>('/payroll/structures'),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees?pageSize=100'),
  });

  const employees = React.useMemo(() => employeesQuery.data?.data ?? [], [employeesQuery.data]);
  const today = new Date().toISOString().slice(0, 10);

  const form = useForm<UpsertSalaryStructureInput>({
    resolver: zodResolver(upsertSalaryStructureSchema),
    defaultValues: {
      employeeId: '',
      basicPay: 25000,
      hra: 10000,
      allowances: 5000,
      pfDeduction: 1800,
      esiDeduction: 0,
      professionalTax: 200,
      effectiveFrom: today,
      isActive: true,
    },
  });

  const upsertMutation = useMutation({
    mutationFn: (payload: UpsertSalaryStructureInput) => apiPost('/payroll/structures', payload),
    onSuccess: () => {
      toast.success('Salary structure saved');
      setOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['payroll', 'structures'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const columns: DataTableColumn<SalaryStructureItem>[] = [
    { key: 'employeeCode', header: 'Emp Code', exportValue: (r) => r.employeeCode, render: (r) => <span className="font-mono text-xs font-semibold">{r.employeeCode}</span> },
    { key: 'employeeName', header: 'Employee', exportValue: (r) => r.employeeName, render: (r) => <span className="font-medium">{r.employeeName}</span> },
    { key: 'basicPay', header: 'Basic', exportValue: (r) => r.basicPay, render: (r) => <span className="font-mono text-xs">₹{Number(r.basicPay).toLocaleString('en-IN')}</span> },
    { key: 'hra', header: 'HRA', exportValue: (r) => r.hra, render: (r) => <span className="font-mono text-xs">₹{Number(r.hra).toLocaleString('en-IN')}</span> },
    { key: 'allowances', header: 'Allowances', exportValue: (r) => r.allowances, render: (r) => <span className="font-mono text-xs">₹{Number(r.allowances).toLocaleString('en-IN')}</span> },
    { key: 'netMonthlyEstimate', header: 'Net Estimate', exportValue: (r) => r.netMonthlyEstimate, render: (r) => <span className="font-mono text-xs font-semibold">₹{r.netMonthlyEstimate.toLocaleString('en-IN')}</span> },
    { key: 'isActive', header: 'Status', exportValue: (r) => (r.isActive ? 'Active' : 'Inactive'), render: (r) => <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'Active' : 'Inactive'}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Salary Structures"
        description="Configure employee monthly earnings and statutory deductions (PF, ESI, PT)."
        actions={
          hasPermission('payroll.create') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Configure Salary
            </Button>
          ) : null
        }
      />

      <DataTable
        data={structuresQuery.data?.data ?? []}
        columns={columns}
        isLoading={structuresQuery.isLoading}
        isError={structuresQuery.isError}
        errorMessage={structuresQuery.error?.message}
        onRetry={() => void structuresQuery.refetch()}
        onRefresh={() => void structuresQuery.refetch()}
        exportFilename="revotek-salary-structures"
        emptyTitle="No salary structures configured"
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Configure Employee Salary Structure</DialogTitle>
            <DialogDescription>Set monthly earnings and statutory deductions used in payroll runs.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={form.handleSubmit((data) => upsertMutation.mutate(data))}>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="employeeId"
                label="Employee"
                required
                options={employees.map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))}
              />
              <DatePickerField control={form.control} name="effectiveFrom" label="Effective From" required />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="basicPay" label="Basic Pay" type="number" required />
              <TextInputField control={form.control} name="hra" label="HRA" type="number" required />
              <TextInputField control={form.control} name="allowances" label="Allowances" type="number" required />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="pfDeduction" label="PF Deduction" type="number" required />
              <TextInputField control={form.control} name="esiDeduction" label="ESI Deduction" type="number" required />
              <TextInputField control={form.control} name="professionalTax" label="Prof. Tax" type="number" required />
            </div>
            <CheckboxField control={form.control} name="isActive" label="Active Structure" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={upsertMutation.isPending}>Save Structure</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
