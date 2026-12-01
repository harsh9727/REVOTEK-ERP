import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  adjustLeaveBalanceSchema,
  createLeaveRequestSchema,
  createLeaveTypeSchema,
  type AdjustLeaveBalanceInput,
  type CreateLeaveRequestInput,
  type CreateLeaveTypeInput,
  type EmployeeItem,
  type LeaveBalanceItem,
  type LeaveBalanceTransactionItem,
  type LeaveRequestItem,
  type LeaveRequestStatus,
  type LeaveTypeItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import {
  CheckboxField,
  DatePickerField,
  FileUploadField,
  SelectField,
  TextareaField,
  TextInputField,
} from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState, useRecordDownload } from '@/components/shared/useCrudHelpers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { uploadFileViaSignedCloudinary } from '@/lib/media/cloudinary-upload';

const LEAVE_BADGE: Record<LeaveRequestStatus, 'warning' | 'success' | 'destructive' | 'secondary'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'destructive',
  cancelled: 'secondary',
};

export function LeaveManagementPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const today = new Date().toISOString().slice(0, 10);

  const [requestOpen, setRequestOpen] = React.useState(false);
  const [typeOpen, setTypeOpen] = React.useState(false);
  const [editingType, setEditingType] = React.useState<LeaveTypeItem | null>(null);
  const [viewingReq, setViewingReq] = React.useState<LeaveRequestItem | null>(null);
  const [viewingType, setViewingType] = React.useState<LeaveTypeItem | null>(null);
  const [adjustOpen, setAdjustOpen] = React.useState(false);
  const [supportingFile, setSupportingFile] = React.useState<File | null>(null);
  const handleRecordDownload = useRecordDownload();
  const deleteReqState = useConfirmDeleteState<LeaveRequestItem>({
    buildUrl: (r) => `/attendance/leave-requests/${r.id}`,
    invalidateKeys: [['attendance']],
    successTitle: 'Leave request deleted',
  });
  const deleteTypeState = useConfirmDeleteState<LeaveTypeItem>({
    buildUrl: (r) => `/attendance/leave-types/${r.id}`,
    invalidateKeys: [['attendance', 'leave-types']],
    successTitle: 'Leave type deleted',
  });

  const requestsQuery = useQuery({
    queryKey: ['attendance', 'leave-requests'],
    queryFn: () => apiGet<LeaveRequestItem[]>('/attendance/leave-requests'),
  });
  const typesQuery = useQuery({
    queryKey: ['attendance', 'leave-types'],
    queryFn: () => apiGet<LeaveTypeItem[]>('/attendance/leave-types'),
  });
  const balancesQuery = useQuery({
    queryKey: ['attendance', 'leave-balances'],
    queryFn: () => apiGet<LeaveBalanceItem[]>('/attendance/leave-balances'),
  });
  const ledgerQuery = useQuery({
    queryKey: ['attendance', 'leave-balance-transactions'],
    queryFn: () => apiGet<LeaveBalanceTransactionItem[]>('/attendance/leave-balances/transactions'),
  });
  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees?pageSize=100'),
  });

  const requestForm = useForm<CreateLeaveRequestInput>({
    resolver: zodResolver(createLeaveRequestSchema) as Resolver<CreateLeaveRequestInput>,
    defaultValues: {
      employeeId: '',
      leaveTypeId: '',
      startDate: today,
      endDate: today,
      isHalfDay: false,
      halfDaySession: null,
      reason: '',
    },
  });

  const typeForm = useForm<CreateLeaveTypeInput>({
    resolver: zodResolver(createLeaveTypeSchema) as Resolver<CreateLeaveTypeInput>,
    defaultValues: {
      name: '',
      annualQuotaDays: 12,
      isPaid: true,
      allowHalfDay: true,
      requiresDocument: false,
      isActive: true,
    },
  });

  const adjustForm = useForm<AdjustLeaveBalanceInput>({
    resolver: zodResolver(adjustLeaveBalanceSchema),
    defaultValues: {
      employeeId: '',
      leaveTypeId: '',
      year: new Date().getUTCFullYear(),
      allocatedDays: 12,
      reason: '',
    },
  });

  const createRequestMutation = useMutation({
    mutationFn: async (payload: CreateLeaveRequestInput) => {
      let supportingMediaId: string | null = null;
      if (supportingFile) {
        const asset = await uploadFileViaSignedCloudinary({
          file: supportingFile,
          category: 'leave_supporting_doc',
          relatedEntityType: 'employee',
          relatedEntityId: payload.employeeId,
        });
        supportingMediaId = asset.id;
      }
      return apiPost('/attendance/leave-requests', { ...payload, supportingMediaId });
    },
    onSuccess: () => {
      toast.success('Leave request submitted');
      setRequestOpen(false);
      setSupportingFile(null);
      requestForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: (err) => toast.error('Submission failed', err.message),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) =>
      apiPost(`/attendance/leave-requests/${id}/review`, { decision }),
    onSuccess: () => {
      toast.success('Leave request updated');
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: (err) => toast.error('Review failed', err.message),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/attendance/leave-requests/${id}/cancel`, {}),
    onSuccess: () => {
      toast.success('Leave request cancelled & balance refunded');
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: (err) => toast.error('Cancel failed', err.message),
  });

  const createTypeMutation = useMutation({
    mutationFn: (payload: CreateLeaveTypeInput) =>
      editingType
        ? apiPatch(`/attendance/leave-types/${editingType.id}`, payload)
        : apiPost('/attendance/leave-types', payload),
    onSuccess: () => {
      toast.success(editingType ? 'Leave type updated' : 'Leave type created');
      setTypeOpen(false);
      setEditingType(null);
      typeForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['attendance', 'leave-types'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const adjustMutation = useMutation({
    mutationFn: (payload: AdjustLeaveBalanceInput) => apiPost('/attendance/leave-balances/adjust', payload),
    onSuccess: () => {
      toast.success('Leave balance adjusted');
      setAdjustOpen(false);
      adjustForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: (err) => toast.error('Adjustment failed', err.message),
  });

  const isHalfDayChecked = requestForm.watch('isHalfDay');

  const requestColumns: DataTableColumn<LeaveRequestItem>[] = [
    { key: 'employeeName', header: 'Employee', exportValue: (r) => `${r.employeeCode} ${r.employeeName}`, render: (r) => `${r.employeeCode} — ${r.employeeName}` },
    { key: 'leaveTypeName', header: 'Leave Type', exportValue: (r) => r.leaveTypeName, render: (r) => r.leaveTypeName },
    {
      key: 'dates',
      header: 'Period',
      exportValue: (r) => `${r.startDate} to ${r.endDate}`,
      render: (r) => (
        <span className="font-mono text-xs">
          {r.startDate} → {r.endDate} {r.isHalfDay ? `(${r.halfDaySession?.replace('_', ' ')})` : ''}
        </span>
      ),
    },
    { key: 'totalDays', header: 'Days', exportValue: (r) => r.totalDays, render: (r) => <span className="font-mono text-xs font-semibold">{r.totalDays}</span> },
    { key: 'approvalStage', header: 'Stage', exportValue: (r) => r.approvalStage, render: (r) => <span className="text-xs text-muted-foreground">{r.approvalStage.replace('_', ' ')}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={LEAVE_BADGE[r.status]}>{r.status.toUpperCase()}</Badge> },
  ];

  const requestActions: DataTableRowAction<LeaveRequestItem>[] = [
    { label: 'Approve', disabled: (r) => r.status !== 'pending' || !hasPermission('leave.approve'), onClick: (r) => reviewMutation.mutate({ id: r.id, decision: 'approved' }) },
    { label: 'Reject', destructive: true, disabled: (r) => r.status !== 'pending' || !hasPermission('leave.approve'), onClick: (r) => reviewMutation.mutate({ id: r.id, decision: 'rejected' }) },
    { label: 'Cancel Leave', destructive: true, disabled: (r) => !['pending', 'approved'].includes(r.status), onClick: (r) => cancelMutation.mutate(r.id) },
  ];

  const balanceColumns: DataTableColumn<LeaveBalanceItem>[] = [
    { key: 'employeeName', header: 'Employee', exportValue: (r) => r.employeeName, render: (r) => `${r.employeeCode} — ${r.employeeName}` },
    { key: 'leaveTypeName', header: 'Leave Type', exportValue: (r) => r.leaveTypeName, render: (r) => `${r.leaveTypeName} (${r.year})` },
    { key: 'allocatedDays', header: 'Allocated', exportValue: (r) => r.allocatedDays, render: (r) => r.allocatedDays },
    { key: 'usedDays', header: 'Used', exportValue: (r) => r.usedDays, render: (r) => r.usedDays },
    { key: 'remainingDays', header: 'Remaining', exportValue: (r) => r.remainingDays, render: (r) => <Badge variant={r.remainingDays > 0 ? 'success' : 'destructive'}>{r.remainingDays}</Badge> },
  ];

  const ledgerColumns: DataTableColumn<LeaveBalanceTransactionItem>[] = [
    { key: 'createdAt', header: 'Date', exportValue: (r) => r.createdAt, render: (r) => <span className="font-mono text-xs">{r.createdAt.slice(0, 10)}</span> },
    { key: 'leaveTypeName', header: 'Type', exportValue: (r) => r.leaveTypeName, render: (r) => r.leaveTypeName },
    { key: 'transactionType', header: 'Event', exportValue: (r) => r.transactionType, render: (r) => <Badge variant="outline">{r.transactionType.toUpperCase()}</Badge> },
    { key: 'deltaDays', header: 'Delta', exportValue: (r) => r.deltaDays, render: (r) => <span className="font-mono text-xs font-semibold">{r.deltaDays}</span> },
    { key: 'balanceAfter', header: 'Balance After', exportValue: (r) => r.balanceAfter, render: (r) => r.balanceAfter },
    { key: 'reason', header: 'Reason', exportValue: (r) => r.reason, render: (r) => r.reason },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leave Management & Balances"
        description="Manage full-day & half-day leave requests, balance ledgers, supporting certificates, and attendance sync."
        actions={
          <div className="flex flex-wrap gap-2">
            {hasPermission('leave.types.manage') ? (
              <>
                <Button type="button" variant="outline" onClick={() => setAdjustOpen(true)}>Adjust Balance</Button>
                <Button type="button" variant="outline" onClick={() => setTypeOpen(true)}>
                  <Plus className="h-4 w-4" /> New Leave Type
                </Button>
              </>
            ) : null}
            {hasPermission('leave.create') ? (
              <Button type="button" onClick={() => setRequestOpen(true)}>
                <Plus className="h-4 w-4" /> Apply Leave
              </Button>
            ) : null}
          </div>
        }
      />

      <Tabs defaultValue="requests" className="space-y-4">
        <TabsList>
          <TabsTrigger value="requests">Leave Requests</TabsTrigger>
          <TabsTrigger value="balances">Employee Balances</TabsTrigger>
          <TabsTrigger value="ledger">Balance Ledger</TabsTrigger>
          <TabsTrigger value="types">Leave Types</TabsTrigger>
        </TabsList>

        <TabsContent value="requests">
          <DataTable
            data={requestsQuery.data?.data ?? []}
            columns={requestColumns}
            isLoading={requestsQuery.isLoading}
            crudActions={{
              onView: (r) => setViewingReq(r),
              onEdit: (r) => reviewMutation.mutate({ id: r.id, decision: 'approved' }),
              canEdit: hasPermission('leave.approve'),
              editDisabled: (r) => r.status !== 'pending',
              editTooltip: 'Approve Leave',
              onDelete: (r) => deleteReqState.setTarget(r),
              canDelete: hasPermission('leave.create') || hasPermission('leave.approve'),
              deleteDisabled: (r) => r.status !== 'pending',
              deleteTooltip: (r) =>
                r.status === 'pending' ? 'Delete' : 'Only pending leave requests can be deleted',
              onDownload: (r, format) =>
                handleRecordDownload('leave_request', r.id, format, `${r.employeeCode}_Leave_${r.startDate}`),
              canDownload: hasPermission('leave.read'),
              extraActions: requestActions,
            }}
            statusOptions={[
              { value: 'pending', label: 'Pending' },
              { value: 'approved', label: 'Approved' },
              { value: 'rejected', label: 'Rejected' },
              { value: 'cancelled', label: 'Cancelled' },
            ]}
            filterConfig={[
              {
                key: 'leaveTypeId',
                label: 'Leave Type',
                type: 'select',
                allLabel: 'All Leave Types',
                options: (typesQuery.data?.data ?? []).map((t) => ({
                  value: t.id,
                  label: t.name,
                })),
              },
              {
                key: 'startDate',
                label: 'Leave Start Date',
                type: 'date_range',
              },
            ]}
            searchPlaceholder="Search employee or leave reason..."
            exportFilename="revotek-leave-requests"
          />
        </TabsContent>

        <TabsContent value="balances">
          <DataTable data={balancesQuery.data?.data ?? []} columns={balanceColumns} isLoading={balancesQuery.isLoading} exportFilename="revotek-leave-balances" />
        </TabsContent>

        <TabsContent value="ledger">
          <DataTable data={ledgerQuery.data?.data ?? []} columns={ledgerColumns} isLoading={ledgerQuery.isLoading} exportFilename="revotek-leave-ledger" />
        </TabsContent>

        <TabsContent value="types">
          <DataTable
            data={typesQuery.data?.data ?? []}
            columns={[
              { key: 'code', header: 'Code', exportValue: (r) => r.code, render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span> },
              { key: 'name', header: 'Leave Type', exportValue: (r) => r.name, render: (r) => <span className="font-medium">{r.name}</span> },
              { key: 'annualQuotaDays', header: 'Annual Quota', exportValue: (r) => r.annualQuotaDays, render: (r) => `${r.annualQuotaDays} days` },
              { key: 'allowHalfDay', header: 'Half Day', exportValue: (r) => (r.allowHalfDay ? 'Yes' : 'No'), render: (r) => (r.allowHalfDay ? 'Allowed' : 'No') },
              { key: 'requiresDocument', header: 'Doc Req.', exportValue: (r) => (r.requiresDocument ? 'Yes' : 'No'), render: (r) => (r.requiresDocument ? 'Required' : 'Optional') },
              { key: 'isPaid', header: 'Pay Rule', exportValue: (r) => (r.isPaid ? 'Paid' : 'Unpaid'), render: (r) => <Badge variant={r.isPaid ? 'success' : 'secondary'}>{r.isPaid ? 'PAID' : 'UNPAID'}</Badge> },
            ]}
            isLoading={typesQuery.isLoading}
            crudActions={{
              onView: (r) => setViewingType(r),
              onEdit: (r) => {
                setEditingType(r);
                typeForm.reset({
                  name: r.name,
                  annualQuotaDays: r.annualQuotaDays,
                  isPaid: r.isPaid,
                  allowHalfDay: r.allowHalfDay,
                  requiresDocument: r.requiresDocument,
                  isActive: r.isActive,
                });
                setTypeOpen(true);
              },
              canEdit: hasPermission('leave.types.manage'),
              onDelete: (r) => deleteTypeState.setTarget(r),
              canDelete: hasPermission('leave.types.manage'),
              onDownload: (r, format) =>
                handleRecordDownload('leave_type', r.id, format, `${r.code}_Leave_Policy`),
              canDownload: hasPermission('leave.read'),
            }}
          />
        </TabsContent>
      </Tabs>

      {/* Apply Leave Modal */}
      <Dialog open={requestOpen} onOpenChange={setRequestOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>Submit Leave Request</DialogTitle></DialogHeader>
          <form onSubmit={requestForm.handleSubmit((v) => createRequestMutation.mutate(v))} className="space-y-4">
            <SelectField control={requestForm.control} name="employeeId" label="Employee" required options={(employeesQuery.data?.data ?? []).map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))} />
            <SelectField control={requestForm.control} name="leaveTypeId" label="Leave Type" required options={(typesQuery.data?.data ?? []).map((lt) => ({ value: lt.id, label: `${lt.name} (${lt.annualQuotaDays}d)` }))} />
            <CheckboxField control={requestForm.control} name="isHalfDay" label="Half-Day Leave (0.5 day, single date)" />
            <div className="grid gap-4 sm:grid-cols-2">
              <DatePickerField control={requestForm.control} name="startDate" label="Start Date" required />
              <DatePickerField control={requestForm.control} name="endDate" label="End Date" required />
            </div>
            {isHalfDayChecked ? (
              <SelectField
                control={requestForm.control}
                name="halfDaySession"
                label="Half-Day Session"
                options={[
                  { value: 'first_half', label: 'First Half (Morning)' },
                  { value: 'second_half', label: 'Second Half (Afternoon)' },
                ]}
              />
            ) : null}
            <TextareaField control={requestForm.control} name="reason" label="Reason" required />
            <FileUploadField id="leave-supporting-doc" label="Supporting Document (PDF max 10 MB; Images < 500 KB)" accept=".pdf,.jpg,.jpeg,.png" selectedFilename={supportingFile?.name} onFileSelect={setSupportingFile} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRequestOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createRequestMutation.isPending}>Submit Request</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* New Leave Type */}
      <Dialog open={typeOpen} onOpenChange={setTypeOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Configure Leave Type</DialogTitle></DialogHeader>
          <form onSubmit={typeForm.handleSubmit((v) => createTypeMutation.mutate(v))} className="space-y-4">
            <TextInputField control={typeForm.control} name="name" label="Name" required placeholder="Casual Leave" />
            <TextInputField control={typeForm.control} name="annualQuotaDays" label="Annual Quota (Days)" type="number" required />
            <CheckboxField control={typeForm.control} name="isPaid" label="Paid leave" />
            <CheckboxField control={typeForm.control} name="allowHalfDay" label="Allow Half-Day requests" />
            <CheckboxField control={typeForm.control} name="requiresDocument" label="Require supporting document attachment" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTypeOpen(false)}>Cancel</Button>
              <Button type="submit">Save Type</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Adjust Leave Balance */}
      <Dialog open={adjustOpen} onOpenChange={setAdjustOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Adjust Employee Leave Quota</DialogTitle></DialogHeader>
          <form onSubmit={adjustForm.handleSubmit((v) => adjustMutation.mutate(v))} className="space-y-4">
            <SelectField control={adjustForm.control} name="employeeId" label="Employee" required options={(employeesQuery.data?.data ?? []).map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))} />
            <SelectField control={adjustForm.control} name="leaveTypeId" label="Leave Type" required options={(typesQuery.data?.data ?? []).map((lt) => ({ value: lt.id, label: lt.name }))} />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={adjustForm.control} name="year" label="Year" type="number" required />
              <TextInputField control={adjustForm.control} name="allocatedDays" label="New Allocated Days" type="number" required />
            </div>
            <TextareaField control={adjustForm.control} name="reason" label="Audit Reason" required />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAdjustOpen(false)}>Cancel</Button>
              <Button type="submit">Apply Adjustment</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewingReq)}
        onOpenChange={(o) => !o && setViewingReq(null)}
        title={viewingReq ? `Leave Request — ${viewingReq.employeeName}` : 'Leave Details'}
        subtitle={viewingReq ? `${viewingReq.employeeCode} • ${viewingReq.leaveTypeName}` : undefined}
        badge={
          viewingReq ? (
            <Badge variant={LEAVE_BADGE[viewingReq.status]}>
              {viewingReq.status.toUpperCase()}
            </Badge>
          ) : null
        }
        sections={
          viewingReq
            ? [
              {
                title: 'Leave Application & Approval',
                fields: [
                  { label: 'Leave Type', value: viewingReq.leaveTypeName },
                  { label: 'Total Days', value: String(viewingReq.totalDays) },
                  { label: 'Start Date', value: viewingReq.startDate },
                  { label: 'End Date', value: viewingReq.endDate },
                  { label: 'Approval Stage', value: viewingReq.approvalStage.replace(/_/g, ' ') },
                  { label: 'Reason', value: viewingReq.reason, span: 2 },
                ],
              },
            ]
            : []
        }
      />

      <RecordDetailDialog
        open={Boolean(viewingType)}
        onOpenChange={(o) => !o && setViewingType(null)}
        title={viewingType?.name ?? 'Leave Policy'}
        subtitle={viewingType ? `Code: ${viewingType.code}` : undefined}
        sections={
          viewingType
            ? [
              {
                title: 'Policy Configuration',
                fields: [
                  { label: 'Code', value: viewingType.code },
                  { label: 'Annual Quota', value: `${viewingType.annualQuotaDays} days` },
                  { label: 'Paid Leave', value: viewingType.isPaid ? 'Yes' : 'No' },
                  { label: 'Half Day', value: viewingType.allowHalfDay ? 'Allowed' : 'Not Allowed' },
                  { label: 'Requires Doc', value: viewingType.requiresDocument ? 'Yes' : 'No' },
                ],
              },
            ]
            : []
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteReqState.target)}
        onOpenChange={(o) => !o && deleteReqState.setTarget(null)}
        entityName="leave request"
        recordLabel={deleteReqState.target?.employeeName}
        isLoading={deleteReqState.isDeleting}
        onConfirm={deleteReqState.confirm}
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteTypeState.target)}
        onOpenChange={(o) => !o && deleteTypeState.setTarget(null)}
        entityName="leave type"
        recordLabel={deleteTypeState.target?.name}
        isLoading={deleteTypeState.isDeleting}
        onConfirm={deleteTypeState.confirm}
      />
    </div>
  );
}
