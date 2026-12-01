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
import { useForm, type Resolver } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, DatePickerField, SelectField, TextInputField } from '@/components/shared/FormFields';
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

export function SalaryStructuresPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<SalaryStructureItem | null>(null);
  const [viewing, setViewing] = React.useState<SalaryStructureItem | null>(null);
  const handleRecordDownload = useRecordDownload();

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
    resolver: zodResolver(upsertSalaryStructureSchema) as Resolver<UpsertSalaryStructureInput>,
    defaultValues: {
      employeeId: '',
      basicPay: 25000,
      hra: 10000,
      allowances: 5000,
      pfDeduction: 1800,
      esiDeduction: 0,
      professionalTax: 200,
      bankName: '',
      bankAccountNumber: '',
      ifscCode: '',
      uanNumber: '',
      esicNumber: '',
      pfApplicable: true,
      esiApplicable: false,
      ptApplicable: true,
      effectiveFrom: today,
      isActive: true,
    },
  });

  React.useEffect(() => {
    if (!open) return;
    if (editing) {
      form.reset({
        employeeId: editing.employeeId,
        basicPay: Number(editing.basicPay),
        hra: Number(editing.hra),
        allowances: Number(editing.allowances),
        pfDeduction: Number(editing.pfDeduction),
        esiDeduction: Number(editing.esiDeduction),
        professionalTax: Number(editing.professionalTax),
        bankName: editing.bankName ?? '',
        bankAccountNumber: editing.bankAccountNumber ?? '',
        ifscCode: editing.ifscCode ?? '',
        uanNumber: editing.uanNumber ?? '',
        esicNumber: editing.esicNumber ?? '',
        pfApplicable: editing.pfApplicable,
        esiApplicable: editing.esiApplicable,
        ptApplicable: editing.ptApplicable,
        effectiveFrom: editing.effectiveFrom,
        isActive: editing.isActive,
      });
    } else {
      form.reset({
        employeeId: '',
        basicPay: 25000,
        hra: 10000,
        allowances: 5000,
        pfDeduction: 1800,
        esiDeduction: 0,
        professionalTax: 200,
        bankName: '',
        bankAccountNumber: '',
        ifscCode: '',
        uanNumber: '',
        esicNumber: '',
        pfApplicable: true,
        esiApplicable: false,
        ptApplicable: true,
        effectiveFrom: today,
        isActive: true,
      });
    }
  }, [open, editing, form, today]);

  const upsertMutation = useMutation({
    mutationFn: (payload: UpsertSalaryStructureInput) => apiPost('/payroll/structures', payload),
    onSuccess: () => {
      toast.success('Salary structure saved');
      setOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['payroll', 'structures'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const columns: DataTableColumn<SalaryStructureItem>[] = [
    { key: 'employeeCode', header: 'Emp Code', exportValue: (r) => r.employeeCode, render: (r) => <span className="font-mono text-xs font-semibold">{r.employeeCode}</span> },
    { key: 'employeeName', header: 'Employee', exportValue: (r) => r.employeeName, render: (r) => <span className="font-medium">{r.employeeName}</span> },
    { key: 'basicPay', header: 'Basic / HRA', exportValue: (r) => `${r.basicPay} + ${r.hra}`, render: (r) => <span className="font-mono text-xs">₹{Number(r.basicPay).toLocaleString('en-IN')} / ₹{Number(r.hra).toLocaleString('en-IN')}</span> },
    { key: 'bankAccountNumber', header: 'Bank (Masked)', exportValue: (r) => r.bankAccountNumber ?? '', render: (r) => <span className="font-mono text-xs">{r.bankName ? `${r.bankName} ` : ''}{r.bankAccountNumber || '—'}</span> },
    { key: 'netMonthlyEstimate', header: 'Net Estimate', exportValue: (r) => r.netMonthlyEstimate, render: (r) => <span className="font-mono text-xs font-semibold">₹{r.netMonthlyEstimate.toLocaleString('en-IN')}</span> },
    { key: 'isActive', header: 'Status', exportValue: (r) => (r.isActive ? 'Active' : 'Inactive'), render: (r) => <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'Active' : 'Inactive'}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Salary Structures & Statutory Mapping"
        description="Configure monthly earnings, PF/ESI/PT eligibility, and masked employee bank disbursement details."
        actions={
          hasPermission('payroll.create') ? (
            <Button type="button" onClick={() => { setEditing(null); setOpen(true); }}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Configure Salary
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
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            setOpen(true);
          },
          canEdit: hasPermission('payroll.create'),
          onDownload: (r, format) =>
            handleRecordDownload('salary_structure', r.id, format, `${r.employeeCode}_Salary_Structure`),
          canDownload: hasPermission('payroll.read') || hasPermission('payroll.create'),
        }}
        exportFilename="revotek-salary-structures"
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? `Update Salary — ${editing.employeeName}` : 'Configure Employee Salary'}</DialogTitle>
            <DialogDescription>Leave masked bank/UAN fields unchanged unless updating them.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => upsertMutation.mutate(v))} className="space-y-4">
            <SelectField
              control={form.control}
              name="employeeId"
              label="Employee"
              required
              disabled={Boolean(editing)}
              options={employees.map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))}
            />
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="basicPay" label="Basic Pay" type="number" required />
              <TextInputField control={form.control} name="hra" label="HRA" type="number" required />
              <TextInputField control={form.control} name="allowances" label="Allowances" type="number" required />
              <TextInputField control={form.control} name="pfDeduction" label="PF Deduction" type="number" required />
              <TextInputField control={form.control} name="esiDeduction" label="ESI Deduction" type="number" required />
              <TextInputField control={form.control} name="professionalTax" label="Prof. Tax" type="number" required />
            </div>
            <div className="flex flex-wrap gap-4 rounded-md border border-border p-3">
              <CheckboxField control={form.control} name="pfApplicable" label="PF Applicable" />
              <CheckboxField control={form.control} name="esiApplicable" label="ESI Applicable" />
              <CheckboxField control={form.control} name="ptApplicable" label="PT Applicable" />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="bankName" label="Bank Name" />
              <TextInputField control={form.control} name="bankAccountNumber" label="Account #" />
              <TextInputField control={form.control} name="ifscCode" label="IFSC Code" />
              <TextInputField control={form.control} name="uanNumber" label="PF UAN #" />
              <TextInputField control={form.control} name="esicNumber" label="ESIC #" />
              <DatePickerField control={form.control} name="effectiveFrom" label="Effective From" required />
            </div>
            <CheckboxField control={form.control} name="isActive" label="Salary structure active" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={upsertMutation.isPending}>Save Structure</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.employeeCode} — ${viewing.employeeName}` : 'Salary Structure'}
        subtitle={viewing ? `Effective from ${viewing.effectiveFrom}` : undefined}
        badge={
          viewing ? (
            <Badge variant={viewing.isActive ? 'success' : 'secondary'}>
              {viewing.isActive ? 'Active' : 'Inactive'}
            </Badge>
          ) : null
        }
        sections={
          viewing
            ? [
                {
                  title: 'Monthly Earnings & Deductions',
                  fields: [
                    { label: 'Basic Pay', value: `₹${Number(viewing.basicPay).toLocaleString('en-IN')}` },
                    { label: 'HRA', value: `₹${Number(viewing.hra).toLocaleString('en-IN')}` },
                    { label: 'Allowances', value: `₹${Number(viewing.allowances).toLocaleString('en-IN')}` },
                    { label: 'PF Deduction', value: `₹${Number(viewing.pfDeduction).toLocaleString('en-IN')}` },
                    { label: 'ESI Deduction', value: `₹${Number(viewing.esiDeduction).toLocaleString('en-IN')}` },
                    { label: 'Professional Tax', value: `₹${Number(viewing.professionalTax).toLocaleString('en-IN')}` },
                    { label: 'Net Monthly Estimate', value: `₹${viewing.netMonthlyEstimate.toLocaleString('en-IN')}` },
                  ],
                },
                {
                  title: 'Bank & Statutory (Masked)',
                  fields: [
                    { label: 'Bank Name', value: viewing.bankName },
                    { label: 'Account Number', value: viewing.bankAccountNumber },
                    { label: 'IFSC Code', value: viewing.ifscCode },
                    { label: 'UAN Number', value: viewing.uanNumber },
                    { label: 'ESIC Number', value: viewing.esicNumber },
                    {
                      label: 'Applicability',
                      value: [
                        viewing.pfApplicable ? 'PF' : null,
                        viewing.esiApplicable ? 'ESI' : null,
                        viewing.ptApplicable ? 'PT' : null,
                      ]
                        .filter(Boolean)
                        .join(', ') || 'None',
                    },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
