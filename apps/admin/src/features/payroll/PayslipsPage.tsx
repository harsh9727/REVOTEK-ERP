import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { PayslipItem } from '@revotek/shared';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { clientEnv } from '@/config/env';
import { apiGet } from '@/lib/api/client';

export function PayslipsPage() {
  const [viewing, setViewing] = React.useState<PayslipItem | null>(null);
  const handleRecordDownload = useRecordDownload();

  const payslipsQuery = useQuery({
    queryKey: ['payroll', 'payslips'],
    queryFn: () => apiGet<PayslipItem[]>('/payroll/payslips'),
  });

  const columns: DataTableColumn<PayslipItem>[] = [
    { key: 'payslipNumber', header: 'Payslip #', exportValue: (r) => r.payslipNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.payslipNumber}</span> },
    { key: 'payrollMonth', header: 'Month', exportValue: (r) => r.payrollMonth, render: (r) => <span className="font-mono text-xs">{r.payrollMonth}</span> },
    { key: 'employeeName', header: 'Employee', exportValue: (r) => `${r.employeeCode} ${r.employeeName}`, render: (r) => `${r.employeeCode} — ${r.employeeName}` },
    { key: 'payableDays', header: 'Payable Days', exportValue: (r) => `${r.payableDays}/${r.calendarDays}`, render: (r) => <span className="font-mono text-xs">{r.payableDays} / {r.calendarDays}</span> },
    { key: 'overtimePay', header: 'Overtime', exportValue: (r) => r.overtimePay, render: (r) => <span className="font-mono text-xs text-emerald-600">+₹{Number(r.overtimePay ?? 0).toLocaleString('en-IN')}</span> },
    { key: 'attendanceDeduction', header: 'LOP Ded.', exportValue: (r) => r.attendanceDeduction, render: (r) => <span className="font-mono text-xs text-destructive">-₹{Number(r.attendanceDeduction).toLocaleString('en-IN')}</span> },
    { key: 'grossPay', header: 'Earned Gross', exportValue: (r) => r.grossPay, render: (r) => <span className="font-mono text-xs">₹{Number(r.grossPay).toLocaleString('en-IN')}</span> },
    { key: 'netPay', header: 'Net Pay', exportValue: (r) => r.netPay, render: (r) => <span className="font-mono text-xs font-semibold">₹{Number(r.netPay).toLocaleString('en-IN')}</span> },
    { key: 'runStatus', header: 'Run Status', exportValue: (r) => r.runStatus, render: (r) => <Badge variant={r.runStatus === 'paid' ? 'success' : 'outline'}>{r.runStatus.toUpperCase()}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Payslips"
        description="View monthly earned pay, attendance proration, statutory deductions, and download individual payslips."
      />

      <DataTable
        data={payslipsQuery.data?.data ?? []}
        columns={columns}
        isLoading={payslipsQuery.isLoading}
        isError={payslipsQuery.isError}
        errorMessage={payslipsQuery.error?.message}
        onRetry={() => void payslipsQuery.refetch()}
        onRefresh={() => void payslipsQuery.refetch()}
        exportFilename="revotek-payslips"
        crudActions={{
          onView: (r) => setViewing(r),
          onDownload: (r, format) =>
            handleRecordDownload('payslip', r.id, format, `${r.payslipNumber}_${r.employeeCode}_Payslip`),
          extraActions: [
            {
              label: 'Open Legacy Payslip PDF',
              onClick: (r) => {
                window.open(
                  `${clientEnv.VITE_API_BASE_URL}/payroll/payslips/${r.id}/pdf`,
                  '_blank',
                  'noopener,noreferrer',
                );
              },
            },
          ],
        }}
        emptyTitle="No payslips generated yet"
      />

      <Dialog open={Boolean(viewing)} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{viewing?.payslipNumber}</DialogTitle>
            <DialogDescription>{viewing?.employeeCode} — {viewing?.employeeName} ({viewing?.payrollMonth})</DialogDescription>
          </DialogHeader>
          {viewing ? (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span>Payable Days:</span><strong>{viewing.payableDays} / {viewing.calendarDays}</strong></div>
              <div className="flex justify-between"><span>Structure Gross:</span><span>₹{Number(viewing.baseGrossPay).toLocaleString('en-IN')}</span></div>
              <div className="flex justify-between text-destructive"><span>LOP Attendance Deduction:</span><span>-₹{Number(viewing.attendanceDeduction).toLocaleString('en-IN')}</span></div>
              <div className="flex justify-between text-emerald-600"><span>Overtime ({viewing.overtimeMinutes}m):</span><span>+₹{Number(viewing.overtimePay ?? 0).toLocaleString('en-IN')}</span></div>
              <div className="flex justify-between font-medium"><span>Earned Gross:</span><span>₹{Number(viewing.grossPay).toLocaleString('en-IN')}</span></div>
              <div className="flex justify-between text-muted-foreground"><span>Statutory (PF/ESI/PT):</span><span>-₹{Number(viewing.statutoryDeductions).toLocaleString('en-IN')}</span></div>
              <div className="flex justify-between text-muted-foreground"><span>Advance + Loan EMI:</span><span>-₹{(Number(viewing.advanceDeduction) + Number(viewing.loanEmiDeduction)).toLocaleString('en-IN')}</span></div>
              <div className="flex justify-between border-t border-border pt-2 text-base font-bold text-primary">
                <span>Net Take-Home:</span><span>₹{Number(viewing.netPay).toLocaleString('en-IN')}</span>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
