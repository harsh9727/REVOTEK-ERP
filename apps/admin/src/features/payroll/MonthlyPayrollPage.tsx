import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PAYROLL_PRORATION_BASIS,
  payrollPolicySchema,
  runMonthlyPayrollSchema,
  upsertAttendanceReviewSchema,
  type AttendancePayrollPreviewItem,
  type PayrollAttendancePreviewResponse,
  type PayrollPolicy,
  type PayrollRunItem,
  type PayrollRunStatus,
  type RunMonthlyPayrollInput,
  type UpsertAttendanceReviewInput,
} from '@revotek/shared';
import { CheckCircle2, Play, Settings2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import {
  DataTable,
  type DataTableColumn,
  type DataTableRowAction,
} from '@/components/shared/DataTable';
import { CheckboxField, SelectField, TextInputField } from '@/components/shared/FormFields';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const RUN_BADGE: Record<PayrollRunStatus, 'outline' | 'warning' | 'success'> = {
  draft: 'warning',
  approved: 'outline',
  paid: 'success',
};

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

type PreviewRow = AttendancePayrollPreviewItem & { id: string };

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

  const canReviewAttendance =
    hasPermission('payroll.approve') || hasPermission('attendance.update');

  const runsQuery = useQuery({
    queryKey: ['payroll', 'runs'],
    queryFn: () => apiGet<PayrollRunItem[]>('/payroll/runs'),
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
  }, [selectedMonth, runForm]);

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
    resolver: zodResolver(payrollPolicySchema),
    defaultValues: {
      weeklyOffDays: [0],
      halfDayWeight: 0.5,
      absentDeductionFactor: 1,
      lateGraceCountForHalfDay: 3,
      treatMissingDaysAsAbsent: true,
      prorationBasis: 'calendar_days',
      requireApprovedAttendance: true,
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

  const approveAllMutation = useMutation({
    mutationFn: (payrollMonth: string) =>
      apiPost<{ approvedCount: number }>('/payroll/attendance-approve', { payrollMonth }),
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
    mutationFn: (payload: PayrollPolicy) => apiPatch('/payroll/policy', payload),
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
      toast.success('Payroll run updated');
      void queryClient.invalidateQueries({ queryKey: ['payroll'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const approvedCount = previewRows.filter((r) => r.approvalStatus === 'approved').length;
  const requiresApprovalBlock =
    Boolean(previewData?.policy.requireApprovedAttendance) &&
    previewRows.some((r) => r.approvalStatus !== 'approved');

  const previewColumns: DataTableColumn<PreviewRow>[] = [
    {
      key: 'employeeCode',
      header: 'Emp Code',
      exportValue: (r) => r.employeeCode,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.employeeCode}</span>,
    },
    {
      key: 'employeeName',
      header: 'Employee',
      exportValue: (r) => r.employeeName,
      render: (r) => <span className="font-medium">{r.employeeName}</span>,
    },
    {
      key: 'presentDays',
      header: 'Present',
      exportValue: (r) => r.presentDays,
      render: (r) => <span className="font-mono text-xs">{r.presentDays}</span>,
    },
    {
      key: 'absentDays',
      header: 'Absent',
      exportValue: (r) => r.absentDays,
      render: (r) => <span className="font-mono text-xs">{r.absentDays}</span>,
    },
    {
      key: 'halfDays',
      header: 'Half',
      exportValue: (r) => r.halfDays,
      render: (r) => <span className="font-mono text-xs">{r.halfDays}</span>,
    },
    {
      key: 'paidLeaves',
      header: 'Paid Lv',
      exportValue: (r) => r.paidLeaves,
      render: (r) => <span className="font-mono text-xs">{r.paidLeaves}</span>,
    },
    {
      key: 'unpaidLeaves',
      header: 'Unpaid Lv',
      exportValue: (r) => r.unpaidLeaves,
      render: (r) => <span className="font-mono text-xs">{r.unpaidLeaves}</span>,
    },
    {
      key: 'weeklyOffs',
      header: 'Offs / Hol',
      exportValue: (r) => `${r.weeklyOffs}/${r.publicHolidays}`,
      render: (r) => (
        <span className="font-mono text-xs">
          {r.weeklyOffs} / {r.publicHolidays}
        </span>
      ),
    },
    {
      key: 'payableDays',
      header: 'Payable',
      exportValue: (r) => `${r.payableDays}/${r.calendarDays}`,
      render: (r) => (
        <span className="font-mono text-xs font-semibold">
          {r.payableDays} / {r.calendarDays}
        </span>
      ),
    },
    {
      key: 'attendanceDeduction',
      header: 'LOP Ded.',
      exportValue: (r) => r.attendanceDeduction,
      render: (r) => (
        <span className="font-mono text-xs text-destructive">
          -₹{r.attendanceDeduction.toLocaleString('en-IN')}
        </span>
      ),
    },
    {
      key: 'estimatedNetPay',
      header: 'Est. Net Pay',
      exportValue: (r) => r.estimatedNetPay,
      render: (r) => (
        <span className="font-mono text-xs font-semibold">
          ₹{r.estimatedNetPay.toLocaleString('en-IN')}
        </span>
      ),
    },
    {
      key: 'approvalStatus',
      header: 'Review',
      exportValue: (r) => r.approvalStatus,
      render: (r) => (
        <Badge variant={r.approvalStatus === 'approved' ? 'success' : 'warning'}>
          {r.approvalStatus.toUpperCase()}
        </Badge>
      ),
    },
  ];

  const previewActions: DataTableRowAction<PreviewRow>[] = canReviewAttendance
    ? [
        {
          label: 'Adjust / Approve Attendance',
          disabled: (r) => r.alreadyProcessed,
          onClick: (r) => setEditingPreview(r),
        },
      ]
    : [];

  const columns: DataTableColumn<PayrollRunItem>[] = [
    { key: 'runNumber', header: 'Run #', exportValue: (r) => r.runNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.runNumber}</span> },
    { key: 'payrollMonth', header: 'Month', exportValue: (r) => r.payrollMonth, render: (r) => <span className="font-mono text-xs">{r.payrollMonth}</span> },
    { key: 'totalEmployees', header: 'Employees', exportValue: (r) => r.totalEmployees, render: (r) => r.totalEmployees },
    { key: 'totalGross', header: 'Earned Gross', exportValue: (r) => r.totalGross, render: (r) => <span className="font-mono text-xs">₹{Number(r.totalGross).toLocaleString('en-IN')}</span> },
    { key: 'totalDeductions', header: 'Other Deductions', exportValue: (r) => r.totalDeductions, render: (r) => <span className="font-mono text-xs">₹{Number(r.totalDeductions).toLocaleString('en-IN')}</span> },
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

  const weeklyOffDays = policyForm.watch('weeklyOffDays') ?? [];

  const toggleWeekday = (dayIndex: number) => {
    const next = weeklyOffDays.includes(dayIndex)
      ? weeklyOffDays.filter((d) => d !== dayIndex)
      : [...weeklyOffDays, dayIndex].sort((a, b) => a - b);
    policyForm.setValue('weeklyOffDays', next);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'reports' ? 'Payroll Reports' : 'Monthly Payroll'}
        description={
          mode === 'reports'
            ? 'Export monthly salary registers, statutory deduction totals, and disbursal summaries.'
            : 'Review attendance records, approve adjustments per payroll policy, and process monthly payroll.'
        }
        actions={
          mode === 'monthly' ? (
            <div className="flex flex-wrap gap-2">
              {hasPermission('payroll.approve') ? (
                <Button type="button" variant="outline" onClick={() => setPolicyOpen(true)}>
                  <Settings2 className="h-4 w-4" aria-hidden="true" />
                  Payroll Policy
                </Button>
              ) : null}
              {hasPermission('payroll.create') ? (
                <Button
                  type="button"
                  onClick={() => setProcessOpen(true)}
                  disabled={Boolean(previewData?.alreadyProcessed)}
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  Run Monthly Payroll
                </Button>
              ) : null}
            </div>
          ) : null
        }
      />

      {mode === 'monthly' ? (
        <Card>
          <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">
                Attendance Summary & Pre-Payroll Review ({selectedMonth})
              </CardTitle>
              <CardDescription>
                Aggregated from daily check-ins, approved leaves, holidays, and weekly offs.{' '}
                {previewRows.length > 0 ? (
                  <span className="font-medium text-foreground">
                    Approved: {approvedCount} / {previewRows.length}
                  </span>
                ) : null}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2">
                <Label htmlFor="preview-month" className="text-xs">
                  Month
                </Label>
                <Input
                  id="preview-month"
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="h-9 w-40"
                />
              </div>
              {canReviewAttendance && previewRows.length > 0 && !previewData?.alreadyProcessed ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={
                    approveAllMutation.isPending || approvedCount === previewRows.length
                  }
                  onClick={() => approveAllMutation.mutate(selectedMonth)}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {approveAllMutation.isPending ? 'Approving...' : 'Approve All Attendance'}
                </Button>
              ) : null}
            </div>
          </CardHeader>
          <CardContent>
            <DataTable
              data={previewRows}
              columns={previewColumns}
              isLoading={previewQuery.isLoading}
              isError={previewQuery.isError}
              errorMessage={previewQuery.error?.message}
              onRetry={() => void previewQuery.refetch()}
              onRefresh={() => void previewQuery.refetch()}
              exportFilename={`revotek-attendance-payroll-${selectedMonth}`}
              rowActions={previewActions}
              emptyTitle="No active salary structures"
              emptyDescription="Configure active salary structures for employees to preview monthly attendance deductions."
            />
          </CardContent>
        </Card>
      ) : null}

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

      <Dialog open={processOpen} onOpenChange={setProcessOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Run Monthly Payroll</DialogTitle>
            <DialogDescription>
              Computes attendance-prorated salaries using approved attendance adjustments, payroll
              policy, advances, and loan EMIs.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={runForm.handleSubmit((data) => runMutation.mutate(data))}
          >
            <TextInputField
              control={runForm.control}
              name="payrollMonth"
              label="Payroll Month (YYYY-MM)"
              required
              placeholder="2026-11"
            />
            {requiresApprovalBlock ? (
              <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                Payroll policy requires all employee attendance summaries to be approved before
                running payroll ({approvedCount} / {previewRows.length} approved).
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setProcessOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  runMutation.isPending ||
                  requiresApprovalBlock ||
                  Boolean(previewData?.alreadyProcessed)
                }
              >
                {runMutation.isPending ? 'Computing...' : 'Compute Payroll'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editingPreview)} onOpenChange={(v) => (!v ? setEditingPreview(null) : null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Adjust & Approve Attendance — {editingPreview?.employeeCode}
            </DialogTitle>
            <DialogDescription>
              {editingPreview?.employeeName} ({editingPreview?.payrollMonth}). All changes are
              logged in the Audit Trail.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={adjustForm.handleSubmit((data) => adjustMutation.mutate(data))}
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <TextInputField control={adjustForm.control} name="presentDays" label="Present Days" type="number" required />
              <TextInputField control={adjustForm.control} name="absentDays" label="Absent Days" type="number" required />
              <TextInputField control={adjustForm.control} name="halfDays" label="Half-days" type="number" required />
              <TextInputField control={adjustForm.control} name="paidLeaves" label="Paid Leaves" type="number" required />
              <TextInputField control={adjustForm.control} name="unpaidLeaves" label="Unpaid Leaves" type="number" required />
              <TextInputField control={adjustForm.control} name="weeklyOffs" label="Weekly Offs" type="number" required />
            </div>
            <TextInputField control={adjustForm.control} name="publicHolidays" label="Public Holidays" type="number" required />
            <TextInputField control={adjustForm.control} name="adjustmentReason" label="Adjustment / Approval Reason" required />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingPreview(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={adjustMutation.isPending}>
                {adjustMutation.isPending ? 'Saving...' : 'Save & Approve'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={policyOpen} onOpenChange={setPolicyOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Payroll Attendance Deduction Policy</DialogTitle>
            <DialogDescription>
              Configure proration basis, weekly offs, half-day weight, and attendance approval rules.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={policyForm.handleSubmit((data) => policyMutation.mutate(data))}
          >
            <div className="space-y-2">
              <Label>Weekly Off Days</Label>
              <div className="flex flex-wrap gap-2">
                {WEEKDAY_LABELS.map((label, idx) => {
                  const selected = weeklyOffDays.includes(idx);
                  return (
                    <Button
                      key={label}
                      type="button"
                      size="sm"
                      variant={selected ? 'default' : 'outline'}
                      onClick={() => toggleWeekday(idx)}
                    >
                      {label}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField
                control={policyForm.control}
                name="prorationBasis"
                label="Proration Basis"
                required
                options={PAYROLL_PRORATION_BASIS.map((b) => ({
                  value: b,
                  label: b === 'calendar_days' ? 'Actual Calendar Days' : 'Fixed 30-Day Divisor',
                }))}
              />
              <TextInputField
                control={policyForm.control}
                name="halfDayWeight"
                label="Half-day Credit (0–1)"
                type="number"
                required
              />
              <TextInputField
                control={policyForm.control}
                name="absentDeductionFactor"
                label="Absent Multiplier (1 = 1x)"
                type="number"
                required
              />
              <TextInputField
                control={policyForm.control}
                name="lateGraceCountForHalfDay"
                label="Lates Per Half-day (0=Off)"
                type="number"
                required
              />
            </div>
            <CheckboxField
              control={policyForm.control}
              name="treatMissingDaysAsAbsent"
              label="Treat unmarked working days as Absent (LOP)"
            />
            <CheckboxField
              control={policyForm.control}
              name="requireApprovedAttendance"
              label="Require HR/Admin attendance approval before running payroll"
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPolicyOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={policyMutation.isPending}>
                {policyMutation.isPending ? 'Saving...' : 'Save Policy'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
