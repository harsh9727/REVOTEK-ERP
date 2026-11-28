import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createLeaveRequestSchema,
  createLeaveTypeSchema,
  type CreateLeaveRequestInput,
  type CreateLeaveTypeInput,
  type EmployeeItem,
  type LeaveRequestItem,
  type LeaveRequestStatus,
  type LeaveTypeItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import {
  CheckboxField,
  DatePickerField,
  SelectField,
  TextareaField,
  TextInputField,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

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
  const [requestOpen, setRequestOpen] = React.useState(false);
  const [typeOpen, setTypeOpen] = React.useState(false);

  const requestsQuery = useQuery({
    queryKey: ['attendance', 'leave-requests'],
    queryFn: () => apiGet<LeaveRequestItem[]>('/attendance/leave-requests'),
  });

  const typesQuery = useQuery({
    queryKey: ['attendance', 'leave-types'],
    queryFn: () => apiGet<LeaveTypeItem[]>('/attendance/leave-types'),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const requestForm = useForm<CreateLeaveRequestInput>({
    resolver: zodResolver(createLeaveRequestSchema),
    defaultValues: {
      employeeId: '',
      leaveTypeId: '',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date().toISOString().slice(0, 10),
      reason: '',
    },
  });

  const typeForm = useForm<CreateLeaveTypeInput>({
    resolver: zodResolver(createLeaveTypeSchema),
    defaultValues: {
      code: '',
      name: '',
      annualQuotaDays: 12,
      isPaid: true,
      isActive: true,
    },
  });

  const createRequestMutation = useMutation({
    mutationFn: (payload: CreateLeaveRequestInput) =>
      apiPost('/attendance/leave-requests', payload),
    onSuccess: () => {
      toast.success('Leave request submitted');
      setRequestOpen(false);
      requestForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['attendance', 'leave-requests'] });
    },
    onError: (err) => toast.error('Submission failed', err.message),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) =>
      apiPost(`/attendance/leave-requests/${id}/review`, { decision }),
    onSuccess: () => {
      toast.success('Leave request updated', 'Leave balance adjusted automatically if approved.');
      void queryClient.invalidateQueries({ queryKey: ['attendance', 'leave-requests'] });
    },
    onError: (err) => toast.error('Review failed', err.message),
  });

  const createTypeMutation = useMutation({
    mutationFn: (payload: CreateLeaveTypeInput) =>
      apiPost('/attendance/leave-types', payload),
    onSuccess: () => {
      toast.success('Leave type created');
      setTypeOpen(false);
      typeForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['attendance', 'leave-types'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

  const requestColumns: DataTableColumn<LeaveRequestItem>[] = [
    {
      key: 'employeeName',
      header: 'Employee',
      sortable: true,
      exportValue: (r) => `${r.employeeCode} - ${r.employeeName}`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.employeeName}</p>
          <p className="text-xs text-muted-foreground">{r.employeeCode}</p>
        </div>
      ),
    },
    {
      key: 'leaveTypeName',
      header: 'Leave Type',
      exportValue: (r) => r.leaveTypeName,
      render: (r) => r.leaveTypeName,
    },
    {
      key: 'dates',
      header: 'Dates',
      exportValue: (r) => `${r.startDate} to ${r.endDate}`,
      render: (r) => `${r.startDate} → ${r.endDate}`,
    },
    {
      key: 'totalDays',
      header: 'Days',
      exportValue: (r) => r.totalDays,
      render: (r) => <Badge variant="outline">{r.totalDays}d</Badge>,
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => <Badge variant={LEAVE_BADGE[r.status]}>{r.status.toUpperCase()}</Badge>,
    },
  ];

  const requestActions: DataTableRowAction<LeaveRequestItem>[] = hasPermission('leave.approve')
    ? [
        {
          label: 'Approve Leave',
          disabled: (row) => row.status !== 'pending',
          onClick: (row) => reviewMutation.mutate({ id: row.id, decision: 'approved' }),
        },
        {
          label: 'Reject Leave',
          destructive: true,
          disabled: (row) => row.status !== 'pending',
          onClick: (row) => reviewMutation.mutate({ id: row.id, decision: 'rejected' }),
        },
      ]
    : [];

  const typeColumns: DataTableColumn<LeaveTypeItem>[] = [
    {
      key: 'code',
      header: 'Code',
      exportValue: (r) => r.code,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span>,
    },
    {
      key: 'name',
      header: 'Leave Type',
      exportValue: (r) => r.name,
      render: (r) => <span className="font-medium">{r.name}</span>,
    },
    {
      key: 'annualQuotaDays',
      header: 'Annual Quota',
      exportValue: (r) => r.annualQuotaDays,
      render: (r) => `${r.annualQuotaDays} days`,
    },
    {
      key: 'isPaid',
      header: 'Paid',
      exportValue: (r) => (r.isPaid ? 'Paid' : 'Unpaid'),
      render: (r) => <Badge variant={r.isPaid ? 'success' : 'secondary'}>{r.isPaid ? 'Paid' : 'Unpaid'}</Badge>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leave Management"
        description="Manage employee leave requests, approvals, and annual leave policies."
        actions={
          <div className="flex gap-2">
            {hasPermission('leave.create') ? (
              <>
                <Button type="button" variant="outline" onClick={() => setTypeOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add Leave Type
                </Button>
                <Button type="button" onClick={() => setRequestOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Apply Leave
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      <Tabs defaultValue="requests">
        <TabsList>
          <TabsTrigger value="requests">Leave Requests</TabsTrigger>
          <TabsTrigger value="types">Leave Types</TabsTrigger>
        </TabsList>

        <TabsContent value="requests">
          <DataTable
            data={requestsQuery.data?.data ?? []}
            columns={requestColumns}
            isLoading={requestsQuery.isLoading}
            isError={requestsQuery.isError}
            errorMessage={requestsQuery.error?.message}
            onRetry={() => void requestsQuery.refetch()}
            onRefresh={() => void requestsQuery.refetch()}
            exportFilename="revotek-leave-requests"
            rowActions={requestActions}
            emptyTitle="No leave requests"
            emptyDescription="Submitted leave applications will appear here for manager approval."
          />
        </TabsContent>

        <TabsContent value="types">
          <DataTable
            data={typesQuery.data?.data ?? []}
            columns={typeColumns}
            isLoading={typesQuery.isLoading}
            isError={typesQuery.isError}
            errorMessage={typesQuery.error?.message}
            onRetry={() => void typesQuery.refetch()}
            exportFilename="revotek-leave-types"
            emptyTitle="No leave types configured"
            emptyDescription="Create leave types such as Casual Leave (CL), Sick Leave (SL), or Earned Leave (EL)."
          />
        </TabsContent>
      </Tabs>

      <Dialog open={requestOpen} onOpenChange={setRequestOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit Leave Request</DialogTitle>
            <DialogDescription>Overlapping leave dates are prevented automatically.</DialogDescription>
          </DialogHeader>
          <form onSubmit={requestForm.handleSubmit((vals) => createRequestMutation.mutate(vals))} className="space-y-4">
            <SelectField
              control={requestForm.control}
              name="employeeId"
              label="Employee"
              required
              options={(employeesQuery.data?.data ?? []).map((e) => ({
                label: `${e.employeeCode} — ${e.fullName}`,
                value: e.id,
              }))}
            />
            <SelectField
              control={requestForm.control}
              name="leaveTypeId"
              label="Leave Type"
              required
              options={(typesQuery.data?.data ?? []).map((t) => ({
                label: `${t.name} (${t.annualQuotaDays}d/yr)`,
                value: t.id,
              }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <DatePickerField control={requestForm.control} name="startDate" label="Start Date" required />
              <DatePickerField control={requestForm.control} name="endDate" label="End Date" required />
            </div>
            <TextareaField control={requestForm.control} name="reason" label="Reason" required />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRequestOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createRequestMutation.isPending}>
                {createRequestMutation.isPending ? 'Submitting...' : 'Submit Request'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={typeOpen} onOpenChange={setTypeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Leave Type</DialogTitle>
            <DialogDescription>Configure leave quota and paid/unpaid policy.</DialogDescription>
          </DialogHeader>
          <form onSubmit={typeForm.handleSubmit((vals) => createTypeMutation.mutate(vals))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={typeForm.control} name="code" label="Code" placeholder="CL" required />
              <TextInputField control={typeForm.control} name="name" label="Leave Name" placeholder="Casual Leave" required />
            </div>
            <TextInputField control={typeForm.control} name="annualQuotaDays" label="Annual Quota (Days)" type="number" required />
            <CheckboxField control={typeForm.control} name="isPaid" label="Paid leave" />
            <CheckboxField control={typeForm.control} name="isActive" label="Active leave type" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTypeOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createTypeMutation.isPending}>
                {createTypeMutation.isPending ? 'Saving...' : 'Save Leave Type'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
