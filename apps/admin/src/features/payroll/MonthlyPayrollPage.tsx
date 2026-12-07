import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PAYROLL_PRORATION_BASIS,
  payrollPolicySchema,
  recalculatePayrollRunSchema,
  runMonthlyPayrollSchema,
  upsertAttendanceReviewSchema,
  type AttendancePayrollPreviewItem,
  type PayrollAttendancePreviewResponse,
  type PayrollPolicy,
  type PayrollRunItem,
  type PayrollRunStatus,
  type PayslipItem,
  type RecalculatePayrollRunInput,
  type RunMonthlyPayrollInput,
  type UpsertAttendanceReviewInput,
} from '@revotek/shared';
import { CheckCircle2, Play, Settings2 } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import {
  DataTable,
  type DataTableColumn,
  type DataTableRowAction,
} from '@/components/shared/DataTable';
import { CheckboxField, SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
import { PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState, useRecordDownload } from '@/components/shared/useCrudHelpers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiGet, apiPatch, apiPost, apiPut } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const RUN_BADGE: Record<PayrollRunStatus, 'outline' | 'warning' | 'success'> = {
  draft: 'warning',
  approved: 'outline',
  paid: 'success',
};

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

type PreviewRow = AttendancePayrollPreviewItem & { id: string };

interface StatutoryReportRow {
  payrollMonth: string;
  employees: number;
  totalGross: number;
  totalOvertimePay: number;
  totalPf: number;
  totalEsi: number;
  totalPt: number;
  totalTds: number;
  totalAdvanceRecovery: number;
  totalLoanRecovery: number;
  totalNetPay: number;
}

export function MonthlyPayrollPage({ mode }: { mode: 'monthly' | 'reports' }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const currentMonth = new Date().toISOString().slice(0, 7);

  const [selectedMonth, setSelectedMonth] = React.useState(currentMonth);
  const [processOpen, setProcessOpen] = React.useState(false);
  const [policyOpen, setPolicyOpen] = React.useState(false);
  const [editingPreview, setEditingPreview] = React.useState<AttendancePayrollPreviewItem | null>(
    null,
  );
  const [confirmStatus, setConfirmStatus] = React.useState<{
    run: PayrollRunItem;
    nextStatus: 'approved' | 'paid';
  } | null>(null);
  const [recalcRun, setRecalcRun] = React.useState<PayrollRunItem | null>(null);
  const [inspectRunId, setInspectRunId] = React.useState<string | null>(null);
  const handleRecordDownload = useRecordDownload();
  const deleteRunState = useConfirmDeleteState<PayrollRunItem>({
    buildUrl: (r) => `/payroll/runs/${r.id}`,
    invalidateKeys: [['payroll']],
    successTitle: 'Payroll run removed',
  });

  const canReviewAttendance =
    hasPermission('payroll.approve') || hasPermission('attendance.update');

  const runsQuery = useQuery({
    queryKey: ['payroll', 'runs'],
    queryFn: () => apiGet<PayrollRunItem[]>('/payroll/runs'),
  });

  const runDetailQuery = useQuery({
    queryKey: ['payroll', 'run-detail', inspectRunId],
    enabled: Boolean(inspectRunId),
    queryFn: () =>
      apiGet<{ run: PayrollRunItem; items: PayslipItem[] }>(`/payroll/runs/${inspectRunId}`),
  });

  const statutoryQuery = useQuery({
    queryKey: ['payroll', 'statutory-summary'],
    enabled: mode === 'reports',
    queryFn: () =>
      apiGet<{ runsCount: number; months: StatutoryReportRow[] }>('/payroll/reports/statutory'),
  });

  const previewQuery = useQuery({
    queryKey: ['payroll', 'attendance-preview', selectedMonth],
    queryFn: () =>
      apiGet<PayrollAttendancePreviewResponse>(
        `/payroll/attendance-preview?payrollMonth=${encodeURIComponent(selectedMonth)}`,
      ),
    enabled: mode === 'monthly',
  });

  const policyQuery = useQuery({
    queryKey: ['payroll', 'policy'],
    queryFn: () => apiGet<PayrollPolicy>('/payroll/policy'),
    enabled: mode === 'monthly',
  });

  const previewData = previewQuery.data?.data;
  const previewRows: PreviewRow[] = React.useMemo(
    () => (previewData?.items ?? []).map((item) => ({ ...item, id: item.employeeId })),
    [previewData],
  );

  const runForm = useForm<RunMonthlyPayrollInput>({
    resolver: zodResolver(runMonthlyPayrollSchema),
    defaultValues: { payrollMonth: selectedMonth },
  });

  React.useEffect(() => {
    runForm.setValue('payrollMonth', selectedMonth);
  }, [selectedMonth, processOpen, runForm]);

  const recalcForm = useForm<RecalculatePayrollRunInput>({
    resolver: zodResolver(recalculatePayrollRunSchema),
    defaultValues: { reason: '' },
  });

  const adjustForm = useForm<UpsertAttendanceReviewInput>({
    resolver: zodResolver(upsertAttendanceReviewSchema),
    defaultValues: {
      payrollMonth: selectedMonth,
      employeeId: '',
      presentDays: 0,
      absentDays: 0,
      halfDays: 0,
      paidLeaves: 0,
      unpaidLeaves: 0,
      weeklyOffs: 0,
      publicHolidays: 0,
      adjustmentReason: '',
    },
  });

  React.useEffect(() => {
    if (!editingPreview) return;
    adjustForm.reset({
      payrollMonth: editingPreview.payrollMonth,
      employeeId: editingPreview.employeeId,
      presentDays: editingPreview.presentDays,
      absentDays: editingPreview.absentDays,
      halfDays: editingPreview.halfDays,
      paidLeaves: editingPreview.paidLeaves,
      unpaidLeaves: editingPreview.unpaidLeaves,
      weeklyOffs: editingPreview.weeklyOffs,
      publicHolidays: editingPreview.publicHolidays,
      adjustmentReason: editingPreview.adjustmentReason ?? 'Reviewed attendance adjustments',
    });
  }, [editingPreview, adjustForm]);

  const policyForm = useForm<PayrollPolicy>({
    resolver: zodResolver(payrollPolicySchema) as Resolver<PayrollPolicy>,
    defaultValues: {
      weeklyOffDays: [0],
      halfDayWeight: 0.5,
      absentDeductionFactor: 1,
      lateGraceCountForHalfDay: 3,
      treatMissingDaysAsAbsent: false,
      prorationBasis: 'calendar_days',
      requireApprovedAttendance: true,
      enableAutoStatutoryCalculation: false,
      pfEmployeeRatePercent: 12,
      pfBasicWageCap: 15000,
      esiEmployeeRatePercent: 0.75,
      esiGrossWageCeiling: 21000,
      defaultProfessionalTax: 200,
      overtimeRequiresApproval: true,
      defaultOvertimeRateMultiplier: 1.5,
      allowInstallmentAdvanceRecovery: true,
    },
  });

  const loadedPolicy = policyQuery.data?.data;
  React.useEffect(() => {
    if (loadedPolicy && Array.isArray(loadedPolicy.weeklyOffDays)) {
      policyForm.reset(loadedPolicy);
    }
  }, [loadedPolicy, policyForm]);

  const runMutation = useMutation({
    mutationFn: (payload: RunMonthlyPayrollInput) => apiPost('/payroll/runs', payload),
    onSuccess: () => {
      toast.success('Monthly payroll computed from attendance & policy');
      setProcessOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['payroll'] });
    },
    onError: (err) => toast.error('Payroll computation failed', err.message),
  });

  const recalcMutation = useMutation({
    mutationFn: (payload: RecalculatePayrollRunInput) =>
      apiPost(`/payroll/runs/${recalcRun!.id}/recalculate`, payload),
    onSuccess: () => {
      toast.success('Draft payroll run recalculated');
      setRecalcRun(null);
      recalcForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['payroll'] });
    },
    onError: (err) => toast.error('Recalculation failed', err.message),
  });

  const approveAllMutation = useMutation({
    mutationFn: (payrollMonth: string) =>
      apiPost<{ approvedCount: number }>('/payroll/attendance-approve-all', { payrollMonth }),
    onSuccess: (res) => {
      toast.success(
        'Attendance approved',
        `Approved ${res.data?.approvedCount ?? 0} employee attendance record(s) for ${selectedMonth}.`,
      );
      void queryClient.invalidateQueries({ queryKey: ['payroll', 'attendance-preview'] });
    },
    onError: (err) => toast.error('Approval failed', err.message),
  });

  const adjustMutation = useMutation({
    mutationFn: (payload: UpsertAttendanceReviewInput) =>
      apiPost('/payroll/attendance-review', payload),
    onSuccess: () => {
      toast.success('Attendance adjustment saved and approved');
      setEditingPreview(null);
      void queryClient.invalidateQueries({ queryKey: ['payroll', 'attendance-preview'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const policyMutation = useMutation({
    mutationFn: (payload: PayrollPolicy) => apiPut('/payroll/policy', payload),
    onSuccess: () => {
      toast.success('Payroll deduction policy updated');
      setPolicyOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['payroll'] });
    },
    onError: (err) => toast.error('Policy update failed', err.message),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'approved' | 'paid' }) =>
      apiPatch(`/payroll/runs/${id}/status`, { status }),
    onSuccess: () => {
      toast.success('Payroll run status updated');
      setConfirmStatus(null);
      void queryClient.invalidateQueries({ queryKey: ['payroll'] });
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Status change failed', err.message),
  });

  const weeklyOffDays = policyForm.watch('weeklyOffDays') ?? [0];

  const previewColumns: DataTableColumn<PreviewRow>[] = [
    { key: 'employeeCode', header: 'Emp #', exportValue: (r) => r.employeeCode, render: (r) => <span className="font-mono text-xs font-semibold">{r.employeeCode}</span> },
    { key: 'employeeName', header: 'Employee', exportValue: (r) => r.employeeName, render: (r) => <span className="font-medium">{r.employeeName}</span> },
    { key: 'presentDays', header: 'Present', exportValue: (r) => r.presentDays, render: (r) => <span className="font-mono text-xs">{r.presentDays}d</span> },
    { key: 'absentDays', header: 'Absent', exportValue: (r) => r.absentDays, render: (r) => <span className="font-mono text-xs text-destructive">{r.absentDays}d</span> },
    { key: 'payableDays', header: 'Payable Days', exportValue: (r) => `${r.payableDays}/${r.calendarDays}`, render: (r) => <span className="font-mono text-xs font-semibold">{r.payableDays} / {r.calendarDays}</span> },
    { key: 'attendanceDeduction', header: 'LOP Ded.', exportValue: (r) => r.attendanceDeduction, render: (r) => <span className="font-mono text-xs text-destructive">-₹{r.attendanceDeduction.toLocaleString('en-IN')}</span> },
    { key: 'estimatedNetPay', header: 'Est. Net Pay', exportValue: (r) => r.estimatedNetPay, render: (r) => <span className="font-mono text-xs font-semibold">₹{r.estimatedNetPay.toLocaleString('en-IN')}</span> },
    { key: 'approvalStatus', header: 'Attendance Approval', exportValue: (r) => r.approvalStatus, render: (r) => <Badge variant={r.approvalStatus === 'approved' ? 'success' : 'warning'}>{r.approvalStatus.toUpperCase()}</Badge> },
  ];

  const runColumns: DataTableColumn<PayrollRunItem>[] = [
    {
      key: 'runNumber',
      header: 'Run #',
      exportValue: (r) => r.runNumber,
      render: (r) => (
        <button
          type="button"
          className="font-mono text-xs font-semibold text-primary hover:underline"
          onClick={() => setInspectRunId(r.id)}
        >
          {r.runNumber}
        </button>
      ),
    },
    { key: 'payrollMonth', header: 'Month', exportValue: (r) => r.payrollMonth, render: (r) => <span className="font-mono text-xs">{r.payrollMonth}</span> },
    { key: 'totalEmployees', header: 'Employees', exportValue: (r) => r.totalEmployees, render: (r) => r.totalEmployees },
    { key: 'totalGross', header: 'Total Gross', exportValue: (r) => r.totalGross, render: (r) => <span className="font-mono text-xs">₹{Number(r.totalGross).toLocaleString('en-IN')}</span> },
    { key: 'totalDeductions', header: 'Deductions', exportValue: (r) => r.totalDeductions, render: (r) => <span className="font-mono text-xs text-destructive">₹{Number(r.totalDeductions).toLocaleString('en-IN')}</span> },
    { key: 'totalNetPay', header: 'Net Payable', exportValue: (r) => r.totalNetPay, render: (r) => <span className="font-mono text-xs font-semibold">₹{Number(r.totalNetPay).toLocaleString('en-IN')}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={RUN_BADGE[r.status]}>{r.status.toUpperCase()}</Badge> },
  ];

  const runActions: DataTableRowAction<PayrollRunItem>[] = [
    {
      label: 'Inspect Line Items',
      onClick: (r) => setInspectRunId(r.id),
    },
    {
      label: 'Recalculate Draft',
      disabled: (r) => r.status !== 'draft' || !hasPermission('payroll.create'),
      onClick: (r) => {
        recalcForm.reset({ reason: '' });
        setRecalcRun(r);
      },
    },
    {
      label: 'Approve Payroll Run',
      disabled: (r) => r.status !== 'draft' || !hasPermission('payroll.approve'),
      onClick: (r) => setConfirmStatus({ run: r, nextStatus: 'approved' }),
    },
    {
      label: 'Mark Payroll Paid (Post Expense)',
      disabled: (r) => r.status !== 'approved' || !hasPermission('payroll.approve'),
      onClick: (r) => setConfirmStatus({ run: r, nextStatus: 'paid' }),
    },
  ];

  const pendingApprovals = previewRows.filter((r) => r.approvalStatus !== 'approved').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'reports' ? 'Statutory & Payroll Reports' : 'Monthly Payroll'}
        description={
          mode === 'reports'
            ? 'Monthly PF, ESI, PT, overtime, advance/loan recovery, and net payroll summaries.'
            : 'Review attendance proration, configure statutory policies, process payroll, and post approved disbursements to Finance.'
        }
        actions={
          mode === 'monthly' ? (
            <div className="flex flex-wrap items-center gap-2 md:flex-nowrap">
              <Input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="w-40 shrink-0"
                aria-label="Select payroll month"
              />
              {hasPermission('payroll.approve') || hasPermission('settings.update') ? (
                <Button
                  type="button"
                  variant="outline"
                  className="whitespace-nowrap"
                  onClick={() => setPolicyOpen(true)}
                >
                  <Settings2 className="h-4 w-4" aria-hidden="true" /> Deduction & Statutory Policy
                </Button>
              ) : null}
              {canReviewAttendance && pendingApprovals > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  className="whitespace-nowrap"
                  onClick={() => approveAllMutation.mutate(selectedMonth)}
                  disabled={approveAllMutation.isPending}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Approve Attendance ({pendingApprovals})
                </Button>
              ) : null}
              {hasPermission('payroll.create') ? (
                <Button
                  type="button"
                  className="whitespace-nowrap"
                  onClick={() => setProcessOpen(true)}
                >
                  <Play className="h-4 w-4" aria-hidden="true" /> Process Monthly Payroll
                </Button>
              ) : null}
            </div>
          ) : null
        }
      />

      {mode === 'reports' ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Statutory Deductions & Cost Register</CardTitle>
            <CardDescription>Aggregated PF, ESI, Professional Tax, Overtime, and Recovery figures per payroll cycle.</CardDescription>
          </CardHeader>
          <CardContent>
            {statutoryQuery.isLoading ? (
              <PageLoadingState rows={4} />
            ) : (
              <DataTable
                data={(statutoryQuery.data?.data?.months ?? []).map((m) => ({ ...m, id: m.payrollMonth }))}
                columns={[
                  { key: 'payrollMonth', header: 'Month', exportValue: (r) => r.payrollMonth, render: (r) => <span className="font-mono text-xs font-semibold">{r.payrollMonth}</span> },
                  { key: 'employees', header: 'Staff', exportValue: (r) => r.employees, render: (r) => r.employees },
                  { key: 'totalGross', header: 'Earned Gross', exportValue: (r) => r.totalGross, render: (r) => `₹${r.totalGross.toLocaleString('en-IN')}` },
                  { key: 'totalOvertimePay', header: 'Overtime Pay', exportValue: (r) => r.totalOvertimePay, render: (r) => `₹${r.totalOvertimePay.toLocaleString('en-IN')}` },
                  { key: 'totalPf', header: 'PF', exportValue: (r) => r.totalPf, render: (r) => `₹${r.totalPf.toLocaleString('en-IN')}` },
                  { key: 'totalEsi', header: 'ESI', exportValue: (r) => r.totalEsi, render: (r) => `₹${r.totalEsi.toLocaleString('en-IN')}` },
                  { key: 'totalPt', header: 'Prof. Tax', exportValue: (r) => r.totalPt, render: (r) => `₹${r.totalPt.toLocaleString('en-IN')}` },
                  { key: 'totalNetPay', header: 'Net Disbursement', exportValue: (r) => r.totalNetPay, render: (r) => <span className="font-mono text-xs font-bold">₹{r.totalNetPay.toLocaleString('en-IN')}</span> },
                ]}
                exportFilename="revotek-statutory-payroll"
              />
            )}
          </CardContent>
        </Card>
      ) : null}

      {mode === 'monthly' ? (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Attendance & Overtime Register ({selectedMonth})</CardTitle>
                <CardDescription>
                  Proration basis: <strong>{previewData?.policy.prorationBasis ?? 'calendar_days'}</strong> • Auto-statutory:{' '}
                  <strong>{previewData?.policy.enableAutoStatutoryCalculation ? 'Enabled' : 'Structure Fixed'}</strong>
                </CardDescription>
              </div>
              <Badge variant={previewData?.alreadyProcessed ? 'success' : pendingApprovals === 0 ? 'outline' : 'warning'}>
                {previewData?.alreadyProcessed ? 'Month Processed' : pendingApprovals === 0 ? 'Ready for Payroll' : `${pendingApprovals} Pending Approval`}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <DataTable
              data={previewRows}
              columns={previewColumns}
              isLoading={previewQuery.isLoading}
              isError={previewQuery.isError}
              errorMessage={previewQuery.error?.message}
              crudActions={{
                onEdit: (r) => setEditingPreview(r),
                editDisabled: (r) => r.alreadyProcessed || !canReviewAttendance,
                editTooltip: 'Adjust & Approve Attendance',
              }}
              exportFilename={`revotek-attendance-preview-${selectedMonth}`}
            />
          </CardContent>
        </Card>
      ) : null}

      <DataTable
        data={runsQuery.data?.data ?? []}
        columns={runColumns}
        isLoading={runsQuery.isLoading}
        isError={runsQuery.isError}
        errorMessage={runsQuery.error?.message}
        onRetry={() => void runsQuery.refetch()}
        onRefresh={() => void runsQuery.refetch()}
        searchPlaceholder="Search run # or month..."
        filterConfig={[
          {
            key: 'status',
            label: 'Run Status',
            type: 'select',
            allLabel: 'All Statuses',
            options: [
              { value: 'draft', label: 'Draft' },
              { value: 'approved', label: 'Approved' },
              { value: 'paid', label: 'Paid' },
            ],
          },
          {
            key: 'payrollMonth',
            label: 'Payroll Month (YYYY-MM)',
            type: 'text',
            placeholder: 'e.g. 2026-11',
          },
        ]}
        crudActions={{
          onView: (r) => setInspectRunId(r.id),
          onEdit: (r) => {
            recalcForm.reset({ reason: '' });
            setRecalcRun(r);
          },
          editDisabled: (r) => r.status !== 'draft' || !hasPermission('payroll.create'),
          editTooltip: (r) =>
            r.status === 'draft' ? 'Recalculate Draft' : 'Approved or paid payroll runs cannot be modified',
          onDelete: (r) => deleteRunState.setTarget(r),
          canDelete: hasPermission('payroll.approve') || hasPermission('payroll.create'),
          deleteDisabled: (r) => r.status !== 'draft',
          deleteTooltip: (r) =>
            r.status === 'draft'
              ? 'Delete Payroll Run'
              : 'Approved or paid payroll runs cannot be permanently deleted',
          onDownload: (r, format) =>
            handleRecordDownload('payroll_run', r.id, format, `${r.runNumber}_${r.payrollMonth}_Payroll`),
          extraActions: runActions.filter(
            (a) => a.label !== 'Inspect Line Items' && a.label !== 'Recalculate Draft',
          ),
        }}
        exportFilename="revotek-payroll-runs"
      />

      {/* Process Payroll Modal */}
      <Dialog open={processOpen} onOpenChange={setProcessOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Process Monthly Payroll</DialogTitle>
            <DialogDescription>Computes attendance proration, overtime, statutory deductions, and advances/EMIs.</DialogDescription>
          </DialogHeader>
          <form onSubmit={runForm.handleSubmit((v) => runMutation.mutate(v))} className="space-y-4">
            <TextInputField control={runForm.control} name="payrollMonth" label="Payroll Month (YYYY-MM)" required />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setProcessOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={runMutation.isPending}>Compute Run</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Attendance Review Modal */}
      <Dialog open={Boolean(editingPreview)} onOpenChange={(o) => !o && setEditingPreview(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Adjust Attendance — {editingPreview?.employeeName}</DialogTitle>
            <DialogDescription>Month: {editingPreview?.payrollMonth}</DialogDescription>
          </DialogHeader>
          <form onSubmit={adjustForm.handleSubmit((v) => adjustMutation.mutate(v))} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <TextInputField control={adjustForm.control} name="presentDays" label="Present" type="number" required />
              <TextInputField control={adjustForm.control} name="absentDays" label="Absent" type="number" required />
              <TextInputField control={adjustForm.control} name="halfDays" label="Half Days" type="number" required />
              <TextInputField control={adjustForm.control} name="paidLeaves" label="Paid Leaves" type="number" required />
              <TextInputField control={adjustForm.control} name="unpaidLeaves" label="Unpaid Leaves" type="number" required />
              <TextInputField control={adjustForm.control} name="weeklyOffs" label="Weekly Offs" type="number" required />
            </div>
            <TextInputField control={adjustForm.control} name="publicHolidays" label="Public Holidays" type="number" required />
            <TextInputField control={adjustForm.control} name="adjustmentReason" label="Approval Reason" required />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingPreview(null)}>Cancel</Button>
              <Button type="submit" disabled={adjustMutation.isPending}>Approve</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Policy Modal */}
      <Dialog open={policyOpen} onOpenChange={setPolicyOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Payroll Deduction & Statutory Policy</DialogTitle>
            <DialogDescription>Controls attendance proration, statutory formulas, overtime, and installment recovery.</DialogDescription>
          </DialogHeader>
          <form onSubmit={policyForm.handleSubmit((v) => policyMutation.mutate(v))} className="space-y-4">
            <div>
              <Label className="mb-2 block text-xs font-medium">Weekly Off Days</Label>
              <div className="flex flex-wrap gap-3">
                {WEEKDAY_LABELS.map((label, dayIdx) => (
                  <label key={label} className="flex items-center gap-1.5 text-xs">
                    <Checkbox
                      checked={weeklyOffDays.includes(dayIdx)}
                      onCheckedChange={(checked) => {
                        const next = checked
                          ? [...weeklyOffDays, dayIdx]
                          : weeklyOffDays.filter((d) => d !== dayIdx);
                        policyForm.setValue('weeklyOffDays', next);
                      }}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <SelectField
                control={policyForm.control}
                name="prorationBasis"
                label="Proration Basis"
                options={PAYROLL_PRORATION_BASIS.map((b) => ({ value: b, label: b === 'fixed_30' ? 'Fixed 30 Days' : 'Calendar Days' }))}
              />
              <TextInputField control={policyForm.control} name="halfDayWeight" label="Half-Day LOP Weight" type="number" />
              <TextInputField control={policyForm.control} name="absentDeductionFactor" label="Absent Factor" type="number" />
              <TextInputField control={policyForm.control} name="lateGraceCountForHalfDay" label="Late Count = 1 Half-Day" type="number" />
              <TextInputField control={policyForm.control} name="pfEmployeeRatePercent" label="PF Rate (%)" type="number" />
              <TextInputField control={policyForm.control} name="pfBasicWageCap" label="PF Wage Cap (INR)" type="number" />
              <TextInputField control={policyForm.control} name="esiEmployeeRatePercent" label="ESI Rate (%)" type="number" />
              <TextInputField control={policyForm.control} name="esiGrossWageCeiling" label="ESI Gross Ceiling" type="number" />
              <TextInputField control={policyForm.control} name="defaultProfessionalTax" label="Default PT (INR)" type="number" />
              <TextInputField control={policyForm.control} name="defaultOvertimeRateMultiplier" label="OT Multiplier" type="number" />
            </div>
            <div className="space-y-2 rounded border border-border p-3">
              <CheckboxField control={policyForm.control} name="treatMissingDaysAsAbsent" label="Treat unmarked working days as Absent" />
              <CheckboxField control={policyForm.control} name="requireApprovedAttendance" label="Require approved attendance before processing" />
              <CheckboxField control={policyForm.control} name="enableAutoStatutoryCalculation" label="Auto-compute PF/ESI/PT from rates instead of fixed structure" />
              <CheckboxField control={policyForm.control} name="overtimeRequiresApproval" label="Only pay overtime approved by HR/Manager" />
              <CheckboxField control={policyForm.control} name="allowInstallmentAdvanceRecovery" label="Recover advances in monthly installments when set" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPolicyOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={policyMutation.isPending}>Save Policy</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Recalculate Draft Modal */}
      <Dialog open={Boolean(recalcRun)} onOpenChange={(o) => !o && setRecalcRun(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Recalculate Draft {recalcRun?.runNumber}</DialogTitle>
            <DialogDescription>Recomputes all employee lines using current approved attendance & salary structures.</DialogDescription>
          </DialogHeader>
          <form onSubmit={recalcForm.handleSubmit((v) => recalcMutation.mutate(v))} className="space-y-4">
            <TextareaField control={recalcForm.control} name="reason" label="Audit Reason" required placeholder="Updated attendance correction or salary revision" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRecalcRun(null)}>Cancel</Button>
              <Button type="submit" disabled={recalcMutation.isPending}>Recalculate</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Inspect Run Line Items */}
      <Dialog open={Boolean(inspectRunId)} onOpenChange={(o) => !o && setInspectRunId(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>{runDetailQuery.data?.data?.run.runNumber ?? 'Payroll Breakdown'}</DialogTitle>
            <DialogDescription>
              {runDetailQuery.data?.data?.run.payrollMonth} • {runDetailQuery.data?.data?.run.status.toUpperCase()}
            </DialogDescription>
          </DialogHeader>
          {runDetailQuery.isLoading ? (
            <PageLoadingState rows={4} />
          ) : (
            <div className="space-y-2 text-xs">
              {(runDetailQuery.data?.data?.items ?? []).map((item) => (
                <div key={item.id} className="grid grid-cols-6 items-center gap-2 rounded border border-border px-3 py-2">
                  <div className="col-span-2 font-medium">{item.employeeCode} — {item.employeeName}</div>
                  <div>Payable: <strong>{item.payableDays}/{item.calendarDays}</strong></div>
                  <div>OT: <span className="text-emerald-600">+₹{Number(item.overtimePay).toLocaleString('en-IN')}</span></div>
                  <div>Ded: <span className="text-destructive">-₹{(Number(item.statutoryDeductions) + Number(item.advanceDeduction) + Number(item.loanEmiDeduction)).toLocaleString('en-IN')}</span></div>
                  <div className="text-right font-mono font-bold">Net ₹{Number(item.netPay).toLocaleString('en-IN')}</div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmStatus)}
        onOpenChange={(o) => !o && setConfirmStatus(null)}
        title={confirmStatus?.nextStatus === 'approved' ? 'Approve Payroll Run?' : 'Mark Payroll Run as Paid?'}
        description={
          confirmStatus?.nextStatus === 'approved'
            ? `Approving ${confirmStatus.run.runNumber} permanently settles linked salary advances and loan EMIs.`
            : `Marking ${confirmStatus?.run.runNumber} PAID locks the run immutably and posts ₹${Number(confirmStatus?.run.totalNetPay ?? 0).toLocaleString('en-IN')} to Finance Expenses.`
        }
        confirmLabel={confirmStatus?.nextStatus === 'approved' ? 'Confirm Approval' : 'Confirm Payment'}
        isLoading={statusMutation.isPending}
        onConfirm={() => {
          if (confirmStatus) {
            statusMutation.mutate({ id: confirmStatus.run.id, status: confirmStatus.nextStatus });
          }
        }}
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteRunState.target)}
        onOpenChange={(o) => !o && deleteRunState.setTarget(null)}
        entityName="payroll run"
        recordLabel={deleteRunState.target?.runNumber}
        isLoading={deleteRunState.isDeleting}
        onConfirm={deleteRunState.confirm}
      />
    </div>
  );
}
