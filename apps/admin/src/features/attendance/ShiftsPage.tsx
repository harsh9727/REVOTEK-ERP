import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createShiftChangeRequestSchema,
  createShiftSchema,
  type CreateShiftChangeRequestInput,
  type CreateShiftInput,
  type EmployeeItem,
  type ShiftChangeRequestItem,
  type ShiftItem,
  type UpdateShiftInput,
} from '@revotek/shared';
import { ArrowLeftRight, Plus } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, DatePickerField, SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState, useRecordDownload } from '@/components/shared/useCrudHelpers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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

const WEEKDAYS = [
  { val: 0, label: 'Sun' },
  { val: 1, label: 'Mon' },
  { val: 2, label: 'Tue' },
  { val: 3, label: 'Wed' },
  { val: 4, label: 'Thu' },
  { val: 5, label: 'Fri' },
  { val: 6, label: 'Sat' },
];

export function ShiftsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [changeOpen, setChangeOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ShiftItem | null>(null);
  const [viewing, setViewing] = React.useState<ShiftItem | null>(null);
  const handleRecordDownload = useRecordDownload();
  const deleteState = useConfirmDeleteState<ShiftItem>({
    buildUrl: (r) => `/attendance/shifts/${r.id}`,
    invalidateKeys: [['attendance', 'shifts']],
    successTitle: 'Shift deleted',
  });

  const shiftsQuery = useQuery({
    queryKey: ['attendance', 'shifts'],
    queryFn: () => apiGet<ShiftItem[]>('/attendance/shifts'),
  });
  const changesQuery = useQuery({
    queryKey: ['attendance', 'shift-change-requests'],
    queryFn: () => apiGet<ShiftChangeRequestItem[]>('/attendance/shift-change-requests'),
  });
  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees?pageSize=100'),
  });

  const form = useForm<CreateShiftInput>({
    resolver: zodResolver(createShiftSchema) as Resolver<CreateShiftInput>,
    defaultValues: {
      name: '',
      startTime: '09:00',
      endTime: '18:00',
      graceMinutes: 15,
      breakMinutes: 60,
      weeklyOffDays: [0],
      overtimeEnabled: false,
      overtimeRateMultiplier: 1.5,
      isActive: true,
    },
  });

  const changeForm = useForm<CreateShiftChangeRequestInput>({
    resolver: zodResolver(createShiftChangeRequestSchema),
    defaultValues: {
      employeeId: '',
      requestedShiftId: '',
      effectiveDate: new Date().toISOString().slice(0, 10),
      reason: '',
    },
  });

  React.useEffect(() => {
    if (!dialogOpen) return;
    if (editing) {
      form.reset({
        name: editing.name,
        startTime: editing.startTime,
        endTime: editing.endTime,
        graceMinutes: editing.graceMinutes,
        breakMinutes: editing.breakMinutes,
        weeklyOffDays: editing.weeklyOffDays,
        overtimeEnabled: editing.overtimeEnabled,
        overtimeRateMultiplier: Number(editing.overtimeRateMultiplier),
        isActive: editing.isActive,
      });
    } else {
      form.reset({
        name: '',
        startTime: '09:00',
        endTime: '18:00',
        graceMinutes: 15,
        breakMinutes: 60,
        weeklyOffDays: [0],
        overtimeEnabled: false,
        overtimeRateMultiplier: 1.5,
        isActive: true,
      });
    }
  }, [dialogOpen, editing, form]);

  const saveMutation = useMutation({
    mutationFn: (payload: CreateShiftInput) =>
      editing
        ? apiPatch<ShiftItem, UpdateShiftInput>(`/attendance/shifts/${editing.id}`, payload)
        : apiPost<ShiftItem, CreateShiftInput>('/attendance/shifts', payload),
    onSuccess: () => {
      toast.success(editing ? 'Shift updated' : 'Shift created');
      setDialogOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['attendance', 'shifts'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const requestChangeMut = useMutation({
    mutationFn: (payload: CreateShiftChangeRequestInput) =>
      apiPost('/attendance/shift-change-requests', payload),
    onSuccess: () => {
      toast.success('Shift change request submitted');
      setChangeOpen(false);
      changeForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['attendance', 'shift-change-requests'] });
    },
    onError: (e) => toast.error('Failed', e.message),
  });

  const reviewChangeMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) =>
      apiPost(`/attendance/shift-change-requests/${id}/review`, { decision }),
    onSuccess: () => {
      toast.success('Shift change request decided');
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: (e) => toast.error('Review failed', e.message),
  });

  const weeklyOffDays = form.watch('weeklyOffDays') ?? [0];

  const columns: DataTableColumn<ShiftItem>[] = [
    { key: 'code', header: 'Code', sortable: true, exportValue: (r) => r.code, render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span> },
    { key: 'name', header: 'Shift Name', sortable: true, exportValue: (r) => r.name, render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'timings', header: 'Timings / Break', exportValue: (r) => `${r.startTime}-${r.endTime}`, render: (r) => <span className="font-mono text-xs">{r.startTime} → {r.endTime} ({r.breakMinutes}m break)</span> },
    { key: 'graceMinutes', header: 'Grace / OT', exportValue: (r) => `${r.graceMinutes}m`, render: (r) => <span className="text-xs">{r.graceMinutes}m grace • {r.overtimeEnabled ? `${r.overtimeRateMultiplier}x OT` : 'No OT'}</span> },
    { key: 'isActive', header: 'Status', exportValue: (r) => (r.isActive ? 'Active' : 'Inactive'), render: (r) => <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'Active' : 'Inactive'}</Badge> },
  ];

  const changeColumns: DataTableColumn<ShiftChangeRequestItem>[] = [
    { key: 'employeeName', header: 'Employee', exportValue: (r) => r.employeeName, render: (r) => `${r.employeeCode} — ${r.employeeName}` },
    { key: 'requestedShiftName', header: 'Requested Shift', exportValue: (r) => r.requestedShiftName, render: (r) => `${r.currentShiftName ?? 'Default'} → ${r.requestedShiftName}` },
    { key: 'effectiveDate', header: 'Effective Date', exportValue: (r) => r.effectiveDate, render: (r) => <span className="font-mono text-xs">{r.effectiveDate}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'destructive' : 'warning'}>{r.status.toUpperCase()}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shifts & Rosters"
        description="Configure office & field shift timings, break durations, weekly offs, overtime rules, and shift change approvals."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setChangeOpen(true)}>
              <ArrowLeftRight className="h-4 w-4" /> Request Shift Change
            </Button>
            {hasPermission('shifts.create') ? (
              <Button type="button" onClick={() => { setEditing(null); setDialogOpen(true); }}>
                <Plus className="h-4 w-4" /> New Shift
              </Button>
            ) : null}
          </div>
        }
      />

      <Tabs defaultValue="shifts" className="space-y-4">
        <TabsList>
          <TabsTrigger value="shifts">Shift Definitions</TabsTrigger>
          <TabsTrigger value="changes">Shift Change Requests</TabsTrigger>
        </TabsList>

        <TabsContent value="shifts">
          <DataTable
            data={shiftsQuery.data?.data ?? []}
            columns={columns}
            isLoading={shiftsQuery.isLoading}
            isError={shiftsQuery.isError}
            errorMessage={shiftsQuery.error?.message}
            searchPlaceholder="Search shift name or code..."
            filterConfig={[
              {
                key: 'overtimeEnabled',
                label: 'Overtime Eligible',
                type: 'boolean',
                allLabel: 'All Shifts',
              },
              {
                key: 'isActive',
                label: 'Status',
                type: 'boolean',
                allLabel: 'All Shifts',
              },
            ]}
            crudActions={{
              onView: (r) => setViewing(r),
              onEdit: (r) => {
                setEditing(r);
                setDialogOpen(true);
              },
              canEdit: hasPermission('shifts.update'),
              onDelete: (r) => deleteState.setTarget(r),
              canDelete: hasPermission('shifts.update'),
              onDownload: (r, format) =>
                handleRecordDownload('shift', r.id, format, `${r.code}_Shift_Schedule`),
              canDownload: hasPermission('shifts.read'),
            }}
            exportFilename="revotek-shifts"
          />
        </TabsContent>

        <TabsContent value="changes">
          <DataTable
            data={changesQuery.data?.data ?? []}
            columns={changeColumns}
            isLoading={changesQuery.isLoading}
            rowActions={[
              { label: 'Approve Shift Change', disabled: (r) => r.status !== 'pending' || !hasPermission('shifts.update'), onClick: (r) => reviewChangeMut.mutate({ id: r.id, decision: 'approved' }) },
              { label: 'Reject Shift Change', destructive: true, disabled: (r) => r.status !== 'pending' || !hasPermission('shifts.update'), onClick: (r) => reviewChangeMut.mutate({ id: r.id, decision: 'rejected' }) },
            ]}
            exportFilename="revotek-shift-changes"
          />
        </TabsContent>
      </Tabs>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Shift' : 'Create Shift'}</DialogTitle>
            <DialogDescription>Supports day and overnight shifts across midnight.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))} className="space-y-4">
            <TextInputField control={form.control} name="name" label="Shift Name" required placeholder="General Shift" />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="startTime" label="Start Time (HH:MM)" required />
              <TextInputField control={form.control} name="endTime" label="End Time (HH:MM)" required />
              <TextInputField control={form.control} name="graceMinutes" label="Grace Minutes" type="number" required />
              <TextInputField control={form.control} name="breakMinutes" label="Break Minutes" type="number" required />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium">Weekly Off Days</p>
              <div className="flex flex-wrap gap-3">
                {WEEKDAYS.map((wd) => {
                  const checked = weeklyOffDays.includes(wd.val);
                  return (
                    <label key={wd.val} className="flex items-center gap-1.5 text-xs">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(on) => {
                          const next = on
                            ? [...weeklyOffDays, wd.val]
                            : weeklyOffDays.filter((x) => x !== wd.val);
                          form.setValue('weeklyOffDays', next);
                        }}
                      />
                      {wd.label}
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <CheckboxField control={form.control} name="overtimeEnabled" label="Overtime Eligible" />
              <TextInputField control={form.control} name="overtimeRateMultiplier" label="OT Rate Multiplier" type="number" />
            </div>
            <CheckboxField control={form.control} name="isActive" label="Shift is active" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMutation.isPending}>Save Shift</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={changeOpen} onOpenChange={setChangeOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Request Shift Change</DialogTitle></DialogHeader>
          <form onSubmit={changeForm.handleSubmit((v) => requestChangeMut.mutate(v))} className="space-y-4">
            <SelectField control={changeForm.control} name="employeeId" label="Employee" required options={(employeesQuery.data?.data ?? []).map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))} />
            <SelectField control={changeForm.control} name="requestedShiftId" label="New Shift" required options={(shiftsQuery.data?.data ?? []).map((s) => ({ value: s.id, label: `${s.name} (${s.startTime}-${s.endTime})` }))} />
            <DatePickerField control={changeForm.control} name="effectiveDate" label="Effective Date" required />
            <TextareaField control={changeForm.control} name="reason" label="Reason" required />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setChangeOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={requestChangeMut.isPending}>Submit Request</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing?.name ?? 'Shift Details'}
        subtitle={viewing ? `Code: ${viewing.code}` : undefined}
        badge={
          viewing ? (
            <Badge variant={viewing.isActive ? 'success' : 'secondary'}>
              {viewing.isActive ? 'ACTIVE' : 'INACTIVE'}
            </Badge>
          ) : null
        }
        sections={
          viewing
            ? [
              {
                title: 'Shift Configuration',
                fields: [
                  { label: 'Code', value: viewing.code },
                  { label: 'Timings', value: `${viewing.startTime} → ${viewing.endTime}` },
                  { label: 'Grace Period', value: `${viewing.graceMinutes} mins` },
                  { label: 'Break Duration', value: `${viewing.breakMinutes} mins` },
                  {
                    label: 'Overtime',
                    value: viewing.overtimeEnabled ? `${viewing.overtimeRateMultiplier}x` : 'Disabled',
                  },
                ],
              },
            ]
            : []
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(o) => !o && deleteState.setTarget(null)}
        entityName="shift"
        recordLabel={deleteState.target?.name}
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
