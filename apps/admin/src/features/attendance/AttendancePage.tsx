import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  ATTENDANCE_STATUSES,
  attendanceCheckInSchema,
  attendanceCorrectionSchema,
  createAttendanceCorrectionRequestSchema,
  type AttendanceCheckInInput,
  type AttendanceCorrectionInput,
  type AttendanceCorrectionRequestItem,
  type AttendanceRecordItem,
  type AttendanceStatus,
  type CreateAttendanceCorrectionRequestInput,
  type DepartmentItem,
  type EmployeeItem,
  type ShiftItem,
} from '@revotek/shared';
import { ClockAlert, LogIn } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import {
  CheckboxField,
  DatePickerField,
  SelectField,
  TextareaField,
  TextInputField,
} from '@/components/shared/FormFields';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const STATUS_BADGE: Record<AttendanceStatus, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  present: 'success',
  wfh: 'success',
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
  // The office calendar date; the UTC date is still yesterday until 05:30.
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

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
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    departmentId: 'all',
    shiftId: 'all',
    isFieldVisit: 'all',
  });

  const [checkInOpen, setCheckInOpen] = React.useState(false);
  const [corrReqOpen, setCorrReqOpen] = React.useState(false);
  const [correcting, setCorrecting] = React.useState<AttendanceRecordItem | null>(null);
  const [viewing, setViewing] = React.useState<AttendanceRecordItem | null>(null);
  const handleRecordDownload = useRecordDownload();

  const recordsQuery = useQuery({
    queryKey: ['attendance', 'records', queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<AttendanceRecordItem[]>(
        '/attendance/records',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          status: queryState.status,
          fromDate: queryState.fromDate || undefined,
          toDate: queryState.toDate || undefined,
          departmentId:
            typeof filterValues.departmentId === 'string' && filterValues.departmentId !== 'all'
              ? filterValues.departmentId
              : undefined,
          shiftId:
            typeof filterValues.shiftId === 'string' && filterValues.shiftId !== 'all'
              ? filterValues.shiftId
              : undefined,
          isFieldVisit:
            typeof filterValues.isFieldVisit === 'string' && filterValues.isFieldVisit !== 'all'
              ? filterValues.isFieldVisit
              : undefined,
        },
        { signal },
      ),
  });

  const correctionReqsQuery = useQuery({
    queryKey: ['attendance', 'correction-requests'],
    queryFn: () => apiGet<AttendanceCorrectionRequestItem[]>('/attendance/correction-requests'),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees?pageSize=100'),
  });
  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });
  const shiftsQuery = useQuery({
    queryKey: ['attendance', 'shifts'],
    queryFn: () => apiGet<ShiftItem[]>('/attendance/shifts'),
  });

  const checkInForm = useForm<AttendanceCheckInInput>({
    resolver: zodResolver(attendanceCheckInSchema) as Resolver<AttendanceCheckInInput>,
    defaultValues: {
      employeeId: '',
      attendanceDate: today,
      shiftId: null,
      status: 'present',
      isFieldVisit: false,
      latitude: null,
      longitude: null,
      notes: '',
    },
  });

  const corrReqForm = useForm<CreateAttendanceCorrectionRequestInput>({
    resolver: zodResolver(createAttendanceCorrectionRequestSchema),
    defaultValues: {
      employeeId: '',
      attendanceDate: today,
      requestedStatus: 'present',
      requestedCheckInAt: '',
      requestedCheckOutAt: '',
      reason: '',
    },
  });

  const correctForm = useForm<AttendanceCorrectionInput>({
    resolver: zodResolver(attendanceCorrectionSchema),
    defaultValues: { status: 'present', overtimeApproved: false, correctionReason: '' },
  });

  const checkInMutation = useMutation({
    mutationFn: (payload: AttendanceCheckInInput) => apiPost('/attendance/records/check-in', payload),
    onSuccess: () => {
      toast.success('Attendance check-in recorded');
      setCheckInOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: (err) => toast.error('Check-in failed', err.message),
  });

  const checkOutMutation = useMutation({
    mutationFn: (recordId: string) => apiPost(`/attendance/records/${recordId}/check-out`, {}),
    onSuccess: () => {
      toast.success('Check-out recorded & work hours computed');
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: (err) => toast.error('Check-out failed', err.message),
  });

  const correctMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: AttendanceCorrectionInput }) =>
      apiPatch(`/attendance/records/${id}/correct`, payload),
    onSuccess: () => {
      toast.success('Attendance corrected');
      setCorrecting(null);
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: (err) => toast.error('Correction failed', err.message),
  });

  const createCorrReqMutation = useMutation({
    mutationFn: (payload: CreateAttendanceCorrectionRequestInput) =>
      apiPost('/attendance/correction-requests', {
        ...payload,
        requestedCheckInAt: payload.requestedCheckInAt
          ? new Date(payload.requestedCheckInAt).toISOString()
          : null,
        requestedCheckOutAt: payload.requestedCheckOutAt
          ? new Date(payload.requestedCheckOutAt).toISOString()
          : null,
      }),
    onSuccess: () => {
      toast.success('Correction request submitted');
      setCorrReqOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['attendance', 'correction-requests'] });
    },
    onError: (err) => toast.error('Request failed', err.message),
  });

  const reviewCorrReqMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) =>
      apiPost(`/attendance/correction-requests/${id}/review`, { decision }),
    onSuccess: () => {
      toast.success('Correction request processed');
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: (err) => toast.error('Review failed', err.message),
  });

  const columns: DataTableColumn<AttendanceRecordItem>[] = [
    { key: 'attendanceDate', header: 'Date', exportValue: (r) => r.attendanceDate, render: (r) => <span className="font-mono text-xs font-semibold">{r.attendanceDate}</span> },
    {
      key: 'employeeName',
      header: 'Employee',
      exportValue: (r) => `${r.employeeCode} ${r.employeeName}`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.employeeName}</p>
          <p className="text-xs text-muted-foreground">
            <span className="font-mono">{r.employeeCode}</span>
            {r.shiftName ? ` • ${r.shiftName}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'checkInAt',
      header: 'In / Out',
      exportValue: (r) => `${r.checkInAt ?? ''} - ${r.checkOutAt ?? ''}`,
      render: (r) => (
        <div className="font-mono text-xs">
          <span>{r.checkInAt ? r.checkInAt.slice(11, 16) : '--:--'}</span>
          {' → '}
          <span>{r.checkOutAt ? r.checkOutAt.slice(11, 16) : r.isMissingPunch ? 'Missing' : '--:--'}</span>
        </div>
      ),
    },
    {
      key: 'workMinutes',
      header: 'Hours / OT',
      exportValue: (r) => `${r.workMinutes ?? 0}m / OT ${r.overtimeMinutes}m`,
      render: (r) => (
        <div className="font-mono text-xs">
          <span>{r.workMinutes !== null ? `${Math.floor(r.workMinutes / 60)}h ${r.workMinutes % 60}m` : '—'}</span>
          {r.overtimeMinutes > 0 ? (
            <Badge variant={r.overtimeApproved ? 'success' : 'warning'} className="ml-1.5 text-[10px]">
              +{r.overtimeMinutes}m OT
            </Badge>
          ) : null}
        </div>
      ),
    },
    {
      key: 'isFieldVisit',
      header: 'Mode',
      exportValue: (r) => (r.isFieldVisit ? 'Field Visit' : r.status === 'wfh' ? 'WFH' : 'Office'),
      render: (r) =>
        r.isFieldVisit ? (
          <Badge variant="outline">Field {r.checkInLat ? '(GPS)' : ''}</Badge>
        ) : (
          <span className="text-xs text-muted-foreground">{r.status === 'wfh' ? 'Remote' : 'Office'}</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => (
        <div>
          <Badge variant={STATUS_BADGE[r.status]}>{r.status.replace('_', ' ').toUpperCase()}</Badge>
          {r.lateMinutes > 0 ? <p className="mt-0.5 text-[10px] text-amber-600">{r.lateMinutes}m late</p> : null}
        </div>
      ),
    },
  ];

  const corrColumns: DataTableColumn<AttendanceCorrectionRequestItem>[] = [
    { key: 'attendanceDate', header: 'Date', exportValue: (r) => r.attendanceDate, render: (r) => <span className="font-mono text-xs">{r.attendanceDate}</span> },
    { key: 'employeeName', header: 'Employee', exportValue: (r) => r.employeeName, render: (r) => `${r.employeeCode} — ${r.employeeName}` },
    { key: 'requestedStatus', header: 'Requested Status', exportValue: (r) => r.requestedStatus, render: (r) => <Badge variant="outline">{r.requestedStatus.toUpperCase()}</Badge> },
    { key: 'reason', header: 'Reason', exportValue: (r) => r.reason, render: (r) => r.reason },
    { key: 'status', header: 'Approval', exportValue: (r) => r.status, render: (r) => <Badge variant={r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'destructive' : 'warning'}>{r.status.toUpperCase()}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Attendance"
        description="Shift check-ins, technician field visit tracking, overnight shifts, overtime, and correction approvals."
        actions={
          <div className="flex flex-wrap gap-2">
            {hasPermission('attendance.create') ? (
              <>
                <Button type="button" variant="outline" onClick={() => setCorrReqOpen(true)}>
                  <ClockAlert className="h-4 w-4" /> Request Correction
                </Button>
                <Button type="button" onClick={() => setCheckInOpen(true)}>
                  <LogIn className="h-4 w-4" aria-hidden="true" /> Check In Employee
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      <Tabs defaultValue="register" className="space-y-4">
        <TabsList>
          <TabsTrigger value="register">Daily Register</TabsTrigger>
          <TabsTrigger value="corrections">Correction Requests</TabsTrigger>
        </TabsList>

        <TabsContent value="register" className="space-y-4">
          <DataTable
            data={recordsQuery.data?.data ?? []}
            columns={columns}
            isLoading={recordsQuery.isLoading}
            isFetching={recordsQuery.isFetching}
            isError={recordsQuery.isError}
            errorMessage={recordsQuery.error?.message}
            totalItems={recordsQuery.data?.meta.pagination?.totalItems}
            queryState={queryState}
            onQueryChange={setQueryState}
            enableDateRange
            searchPlaceholder="Search employee name or code..."
            filterConfig={
              [
                {
                  key: 'departmentId',
                  label: 'Department',
                  type: 'select',
                  allLabel: 'All Departments',
                  options: (departmentsQuery.data?.data ?? []).map((d) => ({
                    value: d.id,
                    label: d.name,
                  })),
                },
                {
                  key: 'shiftId',
                  label: 'Shift',
                  type: 'select',
                  allLabel: 'All Shifts',
                  options: (shiftsQuery.data?.data ?? []).map((s) => ({
                    value: s.id,
                    label: s.name,
                  })),
                },
                {
                  key: 'isFieldVisit',
                  label: 'Field Visit',
                  type: 'boolean',
                  allLabel: 'All Attendance Modes',
                },
              ] satisfies FilterFieldConfig[]
            }
            filterValues={filterValues}
            onFilterValuesChange={setFilterValues}
            onRetry={() => void recordsQuery.refetch()}
            onRefresh={() => void recordsQuery.refetch()}
            statusOptions={ATTENDANCE_STATUSES.map((s) => ({
              value: s,
              label: s.replace('_', ' ').toUpperCase(),
            }))}
            crudActions={{
              onView: (r) => setViewing(r),
              onEdit: (r) => {
                correctForm.reset({
                  status: r.status,
                  overtimeApproved: r.overtimeApproved,
                  correctionReason: r.correctionReason ?? '',
                });
                setCorrecting(r);
              },
              canEdit: hasPermission('attendance.update'),
              editTooltip: 'Correct Attendance / Approve OT',
              onDownload: (r, format) =>
                handleRecordDownload(
                  'attendance',
                  r.id,
                  format,
                  `${r.employeeCode}_Attendance_${r.attendanceDate}`,
                ),
              canDownload: hasPermission('attendance.read'),
              extraActions: [
                {
                  label: 'Check Out',
                  disabled: (r) => Boolean(r.checkOutAt),
                  onClick: (r) => checkOutMutation.mutate(r.id),
                },
              ],
            }}
            exportFilename="revotek-attendance-register"
          />
        </TabsContent>

        <TabsContent value="corrections">
          <DataTable
            data={correctionReqsQuery.data?.data ?? []}
            columns={corrColumns}
            isLoading={correctionReqsQuery.isLoading}
            rowActions={[
              {
                label: 'Approve Correction',
                disabled: (r) => r.status !== 'pending' || !hasPermission('attendance.update'),
                onClick: (r) => reviewCorrReqMutation.mutate({ id: r.id, decision: 'approved' }),
              },
              {
                label: 'Reject Correction',
                destructive: true,
                disabled: (r) => r.status !== 'pending' || !hasPermission('attendance.update'),
                onClick: (r) => reviewCorrReqMutation.mutate({ id: r.id, decision: 'rejected' }),
              },
            ]}
            exportFilename="revotek-attendance-corrections"
          />
        </TabsContent>
      </Tabs>

      {/* Check-in Modal */}
      <Dialog open={checkInOpen} onOpenChange={setCheckInOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Record Attendance Check-In</DialogTitle>
            <DialogDescription>Supports office shifts, WFH, and field site visits with optional GPS tags.</DialogDescription>
          </DialogHeader>
          <form onSubmit={checkInForm.handleSubmit((v) => checkInMutation.mutate(v))} className="space-y-4">
            <SelectField
              control={checkInForm.control}
              name="employeeId"
              label="Employee"
              required
              options={(employeesQuery.data?.data ?? []).map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <DatePickerField control={checkInForm.control} name="attendanceDate" label="Attendance Date" required />
              <SelectField
                control={checkInForm.control}
                name="status"
                label="Attendance Mode"
                options={[
                  { value: 'present', label: 'Present (Office / Field)' },
                  { value: 'wfh', label: 'Work From Home (WFH)' },
                ]}
              />
            </div>
            <SelectField
              control={checkInForm.control}
              name="shiftId"
              label="Shift (Optional, defaults to assigned)"
              options={[
                { value: '', label: 'Employee Default Shift' },
                ...(shiftsQuery.data?.data ?? []).map((s) => ({ value: s.id, label: `${s.name} (${s.startTime}-${s.endTime})` })),
              ]}
            />
            <CheckboxField control={checkInForm.control} name="isFieldVisit" label="Mark as Elevator Field Site Visit" />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={checkInForm.control} name="latitude" label="GPS Latitude (Optional)" type="number" />
              <TextInputField control={checkInForm.control} name="longitude" label="GPS Longitude (Optional)" type="number" />
            </div>
            <TextareaField control={checkInForm.control} name="notes" label="Notes" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCheckInOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={checkInMutation.isPending}>Check In</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Request Correction Modal */}
      <Dialog open={corrReqOpen} onOpenChange={setCorrReqOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Submit Correction Request</DialogTitle></DialogHeader>
          <form onSubmit={corrReqForm.handleSubmit((v) => createCorrReqMutation.mutate(v))} className="space-y-4">
            <SelectField
              control={corrReqForm.control}
              name="employeeId"
              label="Employee"
              required
              options={(employeesQuery.data?.data ?? []).map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <DatePickerField control={corrReqForm.control} name="attendanceDate" label="Date" required />
              <SelectField
                control={corrReqForm.control}
                name="requestedStatus"
                label="Requested Status"
                options={ATTENDANCE_STATUSES.map((s) => ({ value: s, label: s.toUpperCase() }))}
              />
            </div>
            <TextareaField control={corrReqForm.control} name="reason" label="Reason" required />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCorrReqOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createCorrReqMutation.isPending}>Submit Request</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Direct Admin Correction Modal */}
      <Dialog open={Boolean(correcting)} onOpenChange={(o) => !o && setCorrecting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Admin Attendance Correction</DialogTitle>
            <DialogDescription>{correcting?.employeeName} on {correcting?.attendanceDate}</DialogDescription>
          </DialogHeader>
          <form onSubmit={correctForm.handleSubmit((v) => correcting && correctMutation.mutate({ id: correcting.id, payload: v }))} className="space-y-4">
            <SelectField
              control={correctForm.control}
              name="status"
              label="Status"
              required
              options={ATTENDANCE_STATUSES.map((s) => ({ value: s, label: s.replace('_', ' ').toUpperCase() }))}
            />
            <CheckboxField control={correctForm.control} name="overtimeApproved" label="Approve Overtime Minutes for Payroll" />
            <TextareaField control={correctForm.control} name="correctionReason" label="Audit Reason" required />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCorrecting(null)}>Cancel</Button>
              <Button type="submit" disabled={correctMutation.isPending}>Apply Correction</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `Attendance — ${viewing.employeeName}` : 'Attendance Record'}
        subtitle={viewing ? `${viewing.employeeCode} • ${viewing.attendanceDate}` : undefined}
        badge={
          viewing ? (
            <Badge variant={STATUS_BADGE[viewing.status]}>
              {viewing.status.replace('_', ' ').toUpperCase()}
            </Badge>
          ) : null
        }
        sections={
          viewing
            ? [
                {
                  title: 'Time & Shift Summary',
                  fields: [
                    { label: 'Shift', value: viewing.shiftName },
                    { label: 'Check In', value: viewing.checkInAt?.slice(0, 19).replace('T', ' ') },
                    { label: 'Check Out', value: viewing.checkOutAt?.slice(0, 19).replace('T', ' ') },
                    { label: 'Work Minutes', value: viewing.workMinutes !== null ? `${viewing.workMinutes} mins` : '—' },
                    { label: 'Late Minutes', value: String(viewing.lateMinutes) },
                    { label: 'Overtime Minutes', value: `${viewing.overtimeMinutes} mins (${viewing.overtimeApproved ? 'Approved' : 'Unapproved'})` },
                    { label: 'Field Visit', value: viewing.isFieldVisit ? 'Yes' : 'No' },
                    { label: 'Notes / Correction Reason', value: viewing.correctionReason ?? viewing.notes, span: 2 },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
