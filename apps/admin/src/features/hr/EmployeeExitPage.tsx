import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createEmployeeExitSchema,
  EXIT_STATUSES,
  updateEmployeeExitSchema,
  type CreateEmployeeExitInput,
  type EmployeeExitItem,
  type EmployeeExitStatus,
  type EmployeeItem,
  type UpdateEmployeeExitInput,
} from '@revotek/shared';
import { LogOut, Plus } from 'lucide-react';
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const EXIT_BADGE: Record<EmployeeExitStatus, 'warning' | 'outline' | 'success' | 'secondary'> = {
  submitted: 'warning',
  manager_approved: 'outline',
  hr_approved: 'outline',
  clearance_pending: 'warning',
  completed: 'success',
  withdrawn: 'secondary',
};

export function EmployeeExitPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const today = new Date().toISOString().slice(0, 10);

  const [submitOpen, setSubmitOpen] = React.useState(false);
  const [managing, setManaging] = React.useState<EmployeeExitItem | null>(null);
  const [viewing, setViewing] = React.useState<EmployeeExitItem | null>(null);
  const handleRecordDownload = useRecordDownload();
  const deleteState = useConfirmDeleteState<EmployeeExitItem>({
    buildUrl: (r) => `/hr/exits/${r.id}`,
    invalidateKeys: [['hr', 'exits']],
    successTitle: 'Exit request deleted',
  });

  const exitsQuery = useQuery({
    queryKey: ['hr', 'exits'],
    queryFn: () => apiGet<EmployeeExitItem[]>('/hr/exits'),
  });
  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees?pageSize=100'),
  });

  const createForm = useForm<CreateEmployeeExitInput>({
    resolver: zodResolver(createEmployeeExitSchema) as Resolver<CreateEmployeeExitInput>,
    defaultValues: {
      employeeId: '',
      resignationDate: today,
      noticePeriodDays: 30,
      lastWorkingDay: today,
      reason: '',
    },
  });

  const manageForm = useForm<UpdateEmployeeExitInput>({
    resolver: zodResolver(updateEmployeeExitSchema),
    defaultValues: {
      status: 'clearance_pending',
      assetsReturned: false,
      toolsReturned: false,
      pendingTasksCleared: false,
      finalSettlementAmount: 0,
      settlementStatus: 'pending',
      exitInterviewNotes: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateEmployeeExitInput) => apiPost('/hr/exits', payload),
    onSuccess: () => {
      toast.success('Resignation / exit initiated');
      setSubmitOpen(false);
      createForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['hr', 'exits'] });
    },
    onError: (err) => toast.error('Failed', err.message),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: UpdateEmployeeExitInput) =>
      apiPatch(`/hr/exits/${managing!.id}`, payload),
    onSuccess: () => {
      toast.success('Exit clearance & settlement updated');
      setManaging(null);
      void queryClient.invalidateQueries({ queryKey: ['hr'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const columns: DataTableColumn<EmployeeExitItem>[] = [
    { key: 'employeeName', header: 'Employee', exportValue: (r) => `${r.employeeCode} ${r.employeeName}`, render: (r) => `${r.employeeCode} — ${r.employeeName}` },
    { key: 'departmentName', header: 'Department', exportValue: (r) => r.departmentName, render: (r) => r.departmentName },
    { key: 'resignationDate', header: 'Resigned', exportValue: (r) => r.resignationDate, render: (r) => <span className="font-mono text-xs">{r.resignationDate}</span> },
    { key: 'lastWorkingDay', header: 'Last Day', exportValue: (r) => r.lastWorkingDay, render: (r) => <span className="font-mono text-xs">{r.lastWorkingDay}</span> },
    { key: 'outstandingAdvanceAmount', header: 'Adv/Loan Due', exportValue: (r) => r.outstandingAdvanceAmount, render: (r) => <span className="font-mono text-xs text-destructive">₹{Number(r.outstandingAdvanceAmount).toLocaleString('en-IN')}</span> },
    { key: 'finalSettlementAmount', header: 'F&F Amount', exportValue: (r) => r.finalSettlementAmount, render: (r) => <span className="font-mono text-xs font-semibold">₹{Number(r.finalSettlementAmount).toLocaleString('en-IN')}</span> },
    { key: 'relievingLetterNumber', header: 'Letters', exportValue: (r) => r.relievingLetterNumber ?? '', render: (r) => <span className="font-mono text-xs">{r.relievingLetterNumber || 'Pending'}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={EXIT_BADGE[r.status]}>{r.status.replace(/_/g, ' ').toUpperCase()}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Exit & Offboarding"
        description="Manage resignations, notice periods, asset/tool recovery, F&F settlement, and automatic account deactivation."
        actions={
          hasPermission('exit.create') ? (
            <Button type="button" onClick={() => setSubmitOpen(true)}>
              <Plus className="h-4 w-4" /> Submit Exit / Resignation
            </Button>
          ) : null
        }
      />

      <DataTable
        data={exitsQuery.data?.data ?? []}
        columns={columns}
        isLoading={exitsQuery.isLoading}
        isError={exitsQuery.isError}
        errorMessage={exitsQuery.error?.message}
        onRetry={() => void exitsQuery.refetch()}
        onRefresh={() => void exitsQuery.refetch()}
        statusOptions={EXIT_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, ' ').toUpperCase() }))}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            manageForm.reset({
              status: r.status,
              lastWorkingDay: r.lastWorkingDay,
              assetsReturned: r.assetsReturned,
              toolsReturned: r.toolsReturned,
              pendingTasksCleared: r.pendingTasksCleared,
              finalSettlementAmount: Number(r.finalSettlementAmount),
              settlementStatus:
                (r.settlementStatus as 'pending' | 'calculated' | 'settled') || 'pending',
              exitInterviewNotes: r.exitInterviewNotes ?? '',
            });
            setManaging(r);
          },
          canEdit: hasPermission('exit.update') || hasPermission('exit.approve'),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('employees.delete') || hasPermission('exit.create'),
          deleteDisabled: (r) => r.status !== 'submitted' && r.status !== 'withdrawn',
          deleteTooltip: (r) =>
            r.status === 'submitted' || r.status === 'withdrawn'
              ? 'Delete'
              : 'Approved/completed exit records are preserved',
          onDownload: (r, format) =>
            handleRecordDownload('employee_exit', r.id, format, `${r.employeeCode}_Exit_Clearance`),
          canDownload: hasPermission('exit.read'),
        }}
        exportFilename="revotek-employee-exits"
        emptyTitle="No active exit cases"
      />

      <Dialog open={submitOpen} onOpenChange={setSubmitOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <LogOut className="h-4 w-4 text-primary" /> Initiate Exit Request
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={createForm.handleSubmit((v) => createMutation.mutate(v))} className="space-y-4">
            <SelectField
              control={createForm.control}
              name="employeeId"
              label="Employee"
              required
              options={(employeesQuery.data?.data ?? []).map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` }))}
            />
            <div className="grid gap-4 sm:grid-cols-3">
              <DatePickerField control={createForm.control} name="resignationDate" label="Resignation Date" required />
              <TextInputField control={createForm.control} name="noticePeriodDays" label="Notice Days" type="number" />
              <DatePickerField control={createForm.control} name="lastWorkingDay" label="Last Working Day" required />
            </div>
            <TextareaField control={createForm.control} name="reason" label="Reason for Separation" required />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSubmitOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Submit</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(managing)} onOpenChange={(o) => !o && setManaging(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Exit Clearance & Final Settlement</DialogTitle>
            <DialogDescription>
              {managing?.employeeCode} — {managing?.employeeName} (Open Advance/Loan Due: ₹
              {Number(managing?.outstandingAdvanceAmount ?? 0).toLocaleString('en-IN')})
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={manageForm.handleSubmit((v) => updateMutation.mutate(v))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={manageForm.control}
                name="status"
                label="Workflow Stage"
                options={EXIT_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, ' ').toUpperCase() }))}
              />
              <DatePickerField control={manageForm.control} name="lastWorkingDay" label="Last Working Day" />
            </div>
            <div className="grid gap-2 rounded-md border border-border p-3">
              <CheckboxField control={manageForm.control} name="assetsReturned" label="Company Assets / Devices Returned" />
              <CheckboxField control={manageForm.control} name="toolsReturned" label="Field Tools & Uniform Returned" />
              <CheckboxField control={manageForm.control} name="pendingTasksCleared" label="Active Field Tasks Reassigned & Cleared" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={manageForm.control} name="finalSettlementAmount" label="Final Settlement (INR)" type="number" />
              <SelectField
                control={manageForm.control}
                name="settlementStatus"
                label="Settlement Status"
                options={[
                  { value: 'pending', label: 'Pending' },
                  { value: 'calculated', label: 'Calculated' },
                  { value: 'settled', label: 'Settled' },
                ]}
              />
            </div>
            <TextareaField control={manageForm.control} name="exitInterviewNotes" label="Exit Interview Remarks" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setManaging(null)}>Cancel</Button>
              <Button type="submit" disabled={updateMutation.isPending}>Save Changes</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `Exit Clearance — ${viewing.employeeName}` : 'Exit Details'}
        subtitle={viewing ? `Employee ID: ${viewing.employeeCode}` : undefined}
        badge={
          viewing ? (
            <Badge variant={EXIT_BADGE[viewing.status]}>
              {viewing.status.replace(/_/g, ' ').toUpperCase()}
            </Badge>
          ) : null
        }
        sections={
          viewing
            ? [
                {
                  title: 'Separation & Clearance',
                  fields: [
                    { label: 'Resignation Date', value: viewing.resignationDate },
                    { label: 'Last Working Day', value: viewing.lastWorkingDay },
                    { label: 'Notice Period', value: `${viewing.noticePeriodDays} days` },
                    { label: 'Settlement Status', value: viewing.settlementStatus },
                    { label: 'Final Settlement', value: `INR ${Number(viewing.finalSettlementAmount).toLocaleString('en-IN')}` },
                    { label: 'Clearance Checks', value: `Assets: ${viewing.assetsReturned ? 'Yes' : 'No'} | Tools: ${viewing.toolsReturned ? 'Yes' : 'No'} | Tasks: ${viewing.pendingTasksCleared ? 'Yes' : 'No'}` },
                    { label: 'Reason', value: viewing.reason, span: 2 },
                  ],
                },
              ]
            : []
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(o) => !o && deleteState.setTarget(null)}
        entityName="exit request"
        recordLabel={deleteState.target?.employeeName}
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
