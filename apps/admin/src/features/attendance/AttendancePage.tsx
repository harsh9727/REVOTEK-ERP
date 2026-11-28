import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  ATTENDANCE_STATUSES,
  attendanceCheckInSchema,
  attendanceCorrectionSchema,
  type AttendanceCheckInInput,
  type AttendanceCorrectionInput,
  type AttendanceRecordItem,
  type AttendanceStatus,
  type EmployeeItem,
  type ShiftItem,
} from '@revotek/shared';
import { LogIn } from 'lucide-react';
import { useForm } from 'react-hook-form';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type DataTableRowAction,
} from '@/components/shared/DataTable';
import {
  DatePickerField,
  SelectField,
  TextareaField,
} from '@/components/shared/FormFields';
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

const STATUS_BADGE: Record<AttendanceStatus, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  present: 'success',
  late: 'warning',
  half_day: 'warning',
  absent: 'destructive',
  on_leave: 'secondary',
  holiday: 'secondary',
  weekend: 'secondary',
};

export function AttendancePage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'attendanceDate',
    sortOrder: 'desc',
  });

  const [checkInOpen, setCheckInOpen] = React.useState(false);
  const [correcting, setCorrecting] = React.useState<AttendanceRecordItem | null>(null);

  const recordsQuery = useQuery({
    queryKey: ['attendance', 'records', queryState],
    queryFn: () =>
      apiGet<AttendanceRecordItem[]>('/attendance/records', {
        page: queryState.page,
        pageSize: queryState.pageSize,
        status: queryState.status,
      }),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const shiftsQuery = useQuery({
    queryKey: ['attendance', 'shifts'],
    queryFn: () => apiGet<ShiftItem[]>('/attendance/shifts'),
  });

  const checkInForm = useForm<AttendanceCheckInInput>({
    resolver: zodResolver(attendanceCheckInSchema),
    defaultValues: {
      employeeId: '',
      attendanceDate: new Date().toISOString().slice(0, 10),
      shiftId: null,
      notes: '',
    },
  });

  const correctionForm = useForm<AttendanceCorrectionInput>({
    resolver: zodResolver(attendanceCorrectionSchema),
    defaultValues: {
      status: 'present',
      correctionReason: '',
    },
  });

  React.useEffect(() => {
    if (correcting) {
      correctionForm.reset({
        status: correcting.status,
        correctionReason: correcting.correctionReason ?? '',
      });
    }
  }, [correcting, correctionForm]);

  const checkInMutation = useMutation({
    mutationFn: (payload: AttendanceCheckInInput) =>
      apiPost('/attendance/records/check-in', payload),
    onSuccess: () => {
      toast.success('Check-in recorded');
      setCheckInOpen(false);
      checkInForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['attendance', 'records'] });
    },
    onError: (err) => toast.error('Check-in failed', err.message),
  });

  const checkOutMutation = useMutation({
    mutationFn: (recordId: string) => apiPost(`/attendance/records/${recordId}/check-out`, {}),
    onSuccess: () => {
      toast.success('Check-out recorded');
      void queryClient.invalidateQueries({ queryKey: ['attendance', 'records'] });
    },
    onError: (err) => toast.error('Check-out failed', err.message),
  });

  const correctMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: AttendanceCorrectionInput }) =>
      apiPost(`/attendance/records/${id}/correct`, payload),
    onSuccess: () => {
      toast.success('Attendance corrected', 'Audit log entry recorded.');
      setCorrecting(null);
      void queryClient.invalidateQueries({ queryKey: ['attendance', 'records'] });
    },
    onError: (err) => toast.error('Correction failed', err.message),
  });

  const columns: DataTableColumn<AttendanceRecordItem>[] = [
    {
      key: 'attendanceDate',
      header: 'Date',
      exportValue: (r) => r.attendanceDate,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.attendanceDate}</span>,
    },
    {
      key: 'employeeName',
      header: 'Employee',
      exportValue: (r) => `${r.employeeCode} - ${r.employeeName}`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.employeeName}</p>
          <p className="text-xs text-muted-foreground">{r.employeeCode}</p>
        </div>
      ),
    },
    {
      key: 'checkInAt',
      header: 'Check In',
      exportValue: (r) => (r.checkInAt ? new Date(r.checkInAt).toLocaleTimeString() : ''),
      render: (r) => (r.checkInAt ? new Date(r.checkInAt).toLocaleTimeString() : '—'),
    },
    {
      key: 'checkOutAt',
      header: 'Check Out',
      exportValue: (r) => (r.checkOutAt ? new Date(r.checkOutAt).toLocaleTimeString() : ''),
      render: (r) => (r.checkOutAt ? new Date(r.checkOutAt).toLocaleTimeString() : '—'),
    },
    {
      key: 'workMinutes',
      header: 'Hours',
      exportValue: (r) => (r.workMinutes ? (r.workMinutes / 60).toFixed(1) : ''),
      render: (r) => (r.workMinutes !== null ? `${(r.workMinutes / 60).toFixed(1)} hrs` : '—'),
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => (
        <Badge variant={STATUS_BADGE[r.status]}>{r.status.replace(/_/g, ' ').toUpperCase()}</Badge>
      ),
    },
  ];

  const rowActions: DataTableRowAction<AttendanceRecordItem>[] = [
    ...(hasPermission('attendance.create')
      ? [
          {
            label: 'Record Check-Out',
            disabled: (row: AttendanceRecordItem) => Boolean(row.checkOutAt) || !row.checkInAt,
            onClick: (row: AttendanceRecordItem) => checkOutMutation.mutate(row.id),
          },
        ]
      : []),
    ...(hasPermission('attendance.update')
      ? [
          {
            label: 'Manager Correction',
            onClick: (row: AttendanceRecordItem) => setCorrecting(row),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Attendance"
        description="Track employee check-ins, check-outs, work hours, and audited attendance corrections."
        actions={
          hasPermission('attendance.create') ? (
            <Button type="button" onClick={() => setCheckInOpen(true)}>
              <LogIn className="h-4 w-4" aria-hidden="true" />
              Record Check-In
            </Button>
          ) : null
        }
      />

      <DataTable
        data={recordsQuery.data?.data ?? []}
        columns={columns}
        isLoading={recordsQuery.isLoading}
        isError={recordsQuery.isError}
        errorMessage={recordsQuery.error?.message}
        onRetry={() => void recordsQuery.refetch()}
        onRefresh={() => void recordsQuery.refetch()}
        statusOptions={ATTENDANCE_STATUSES.map((s) => ({
          label: s.replace(/_/g, ' ').toUpperCase(),
          value: s,
        }))}
        exportFilename="revotek-attendance"
        rowActions={rowActions}
        totalItems={recordsQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        emptyTitle="No attendance records"
        emptyDescription="Record employee check-in to begin tracking daily attendance."
      />

      <Dialog open={checkInOpen} onOpenChange={setCheckInOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Attendance Check-In</DialogTitle>
            <DialogDescription>Duplicate check-in on the same date is prevented.</DialogDescription>
          </DialogHeader>
          <form onSubmit={checkInForm.handleSubmit((vals) => checkInMutation.mutate(vals))} className="space-y-4">
            <SelectField
              control={checkInForm.control}
              name="employeeId"
              label="Employee"
              required
              options={(employeesQuery.data?.data ?? []).map((e) => ({
                label: `${e.employeeCode} — ${e.fullName}`,
                value: e.id,
              }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <DatePickerField control={checkInForm.control} name="attendanceDate" label="Date" required />
              <SelectField
                control={checkInForm.control}
                name="shiftId"
                label="Shift (Optional)"
                options={(shiftsQuery.data?.data ?? []).map((s) => ({
                  label: `${s.name} (${s.startTime}–${s.endTime})`,
                  value: s.id,
                }))}
              />
            </div>
            <TextareaField control={checkInForm.control} name="notes" label="Notes" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCheckInOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={checkInMutation.isPending}>
                {checkInMutation.isPending ? 'Saving...' : 'Check In'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(correcting)} onOpenChange={(open) => !open && setCorrecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Attendance Correction: {correcting?.employeeName}</DialogTitle>
            <DialogDescription>
              Date: {correcting?.attendanceDate}. All corrections are recorded in the audit log.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={correctionForm.handleSubmit((vals) => {
              if (correcting) {
                correctMutation.mutate({ id: correcting.id, payload: vals });
              }
            })}
            className="space-y-4"
          >
            <SelectField
              control={correctionForm.control}
              name="status"
              label="Corrected Status"
              required
              options={ATTENDANCE_STATUSES.map((s) => ({ label: s.replace(/_/g, ' '), value: s }))}
            />
            <TextareaField
              control={correctionForm.control}
              name="correctionReason"
              label="Correction Reason"
              required
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCorrecting(null)}>Cancel</Button>
              <Button type="submit" disabled={correctMutation.isPending}>
                {correctMutation.isPending ? 'Saving...' : 'Apply Correction'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
