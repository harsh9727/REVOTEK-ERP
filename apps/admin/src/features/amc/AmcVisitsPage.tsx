import * as React from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AMC_VISIT_STATUSES,
  AMC_VISIT_TYPES,
  APP_CONSTANTS,
  type AmcVisitItem,
  type AmcVisitStatus,
  type EmployeeItem,
} from '@revotek/shared';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type DataTableRowAction,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const VISIT_BADGE: Record<
  AmcVisitStatus,
  'outline' | 'success' | 'destructive' | 'warning' | 'secondary'
> = {
  scheduled: 'outline',
  assigned: 'secondary',
  in_progress: 'warning',
  completed: 'success',
  verified: 'success',
  missed: 'destructive',
  rescheduled: 'warning',
  cancelled: 'secondary',
};

export function AmcVisitsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const handleRecordDownload = useRecordDownload();

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortOrder: 'asc',
  });
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    status: 'all',
    visitType: 'all',
  });
  const [viewing, setViewing] = React.useState<AmcVisitItem | null>(null);
  const [assignTarget, setAssignTarget] = React.useState<AmcVisitItem | null>(null);
  const [assignTechId, setAssignTechId] = React.useState('');
  const [assignDate, setAssignDate] = React.useState('');
  const [rescheduleReason, setRescheduleReason] = React.useState('');
  const [createFieldTask, setCreateFieldTask] = React.useState(true);
  const [applyToGroup, setApplyToGroup] = React.useState(false);

  const [completeTarget, setCompleteTarget] = React.useState<AmcVisitItem | null>(null);
  const [completeStatus, setCompleteStatus] = React.useState<AmcVisitStatus>('completed');
  const [techSummary, setTechSummary] = React.useState('');
  const [exitCondition, setExitCondition] = React.useState('Operational - Normal');
  const [verifyRemarks, setVerifyRemarks] = React.useState('');

  const visitsQuery = useQuery({
    queryKey: ['amc', 'visits', queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<AmcVisitItem[]>(
        '/amc/visits',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          status:
            typeof filterValues.status === 'string' && filterValues.status !== 'all'
              ? filterValues.status
              : 'all',
          visitType:
            typeof filterValues.visitType === 'string' && filterValues.visitType !== 'all'
              ? filterValues.visitType
              : 'all',
          search: queryState.search || undefined,
        },
        { signal },
      ),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
    enabled: Boolean(assignTarget),
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: Record<string, unknown>;
    }) => apiPatch(`/amc/visits/${id}`, payload),
    onSuccess: () => {
      toast.success('Visit status updated');
      setCompleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['amc'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const assignMutation = useMutation({
    mutationFn: (visitId: string) =>
      apiPost(`/amc/visits/${visitId}/assign`, {
        technicianEmployeeId: assignTechId,
        scheduledDate: assignDate || undefined,
        rescheduleReason: rescheduleReason || undefined,
        createFieldTask,
        applyToVisitGroup: applyToGroup,
      }),
    onSuccess: (res) => {
      const payload = res.data as { updatedVisitsCount?: number; dispatchedTaskIds?: string[] } | undefined;
      toast.success(
        'Technician assigned',
        `${payload?.updatedVisitsCount ?? 1} visit(s) updated • ${payload?.dispatchedTaskIds?.length ?? 0} field task(s) dispatched.`,
      );
      setAssignTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['amc'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (err) => toast.error('Assignment failed', err.message),
  });

  const columns: DataTableColumn<AmcVisitItem>[] = [
    {
      key: 'scheduledDate',
      header: 'Scheduled / Visit #',
      exportValue: (r) => `${r.scheduledDate} (${r.visitNumber ?? r.id})`,
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold">{r.scheduledDate}</p>
          <p className="font-mono text-[11px] text-muted-foreground">
            {r.visitNumber ?? r.id.slice(0, 8)}
          </p>
        </div>
      ),
    },
    {
      key: 'contractNumber',
      header: 'Contract & Customer',
      exportValue: (r) => `${r.contractNumber} — ${r.customerName} (${r.siteName})`,
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold">{r.contractNumber}</p>
          <p className="text-xs text-muted-foreground">
            {r.customerName} • {r.siteName}
          </p>
        </div>
      ),
    },
    {
      key: 'elevatorCode',
      header: 'Elevator',
      exportValue: (r) => `${r.elevatorCode ?? ''} ${r.elevatorName ?? ''}`,
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-medium">{r.elevatorCode ?? '—'}</p>
          <p className="text-xs text-muted-foreground">{r.elevatorName ?? ''}</p>
        </div>
      ),
    },
    {
      key: 'technicianName',
      header: 'Technician & Task',
      exportValue: (r) => r.technicianName ?? 'Unassigned',
      render: (r) => (
        <div>
          <p className="text-sm">{r.technicianName ?? 'Unassigned'}</p>
          {r.linkedTaskNumber ? (
            <p className="font-mono text-[11px] text-primary">Task {r.linkedTaskNumber}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <Badge variant={VISIT_BADGE[r.status]}>{r.status.replace(/_/g, ' ').toUpperCase()}</Badge>
          {r.isOverdue ? <Badge variant="destructive">OVERDUE</Badge> : null}
        </div>
      ),
    },
  ];

  const rowActions: DataTableRowAction<AmcVisitItem>[] = [
    ...(hasPermission('amc.visits.assign')
      ? [
          {
            label: 'Assign & Dispatch Task',
            disabled: (r: AmcVisitItem) =>
              r.status === 'completed' || r.status === 'verified' || r.status === 'cancelled',
            onClick: (r: AmcVisitItem) => {
              setAssignTarget(r);
              setAssignTechId(r.technicianEmployeeId ?? '');
              setAssignDate(r.scheduledDate);
              setRescheduleReason('');
              setApplyToGroup(false);
            },
          },
        ]
      : []),
    ...(hasPermission('amc.update')
      ? [
          {
            label: 'Log Work / Complete',
            disabled: (r: AmcVisitItem) => r.status === 'verified' || r.status === 'cancelled',
            onClick: (r: AmcVisitItem) => {
              setCompleteTarget(r);
              setCompleteStatus(r.status === 'completed' && hasPermission('amc.approve') ? 'verified' : 'completed');
              setTechSummary(r.technicianSummary ?? '');
              setExitCondition(r.elevatorConditionOnExit ?? 'Operational - Normal');
              setVerifyRemarks('');
            },
          },
          {
            label: 'Mark Missed',
            destructive: true,
            disabled: (r: AmcVisitItem) => r.status === 'completed' || r.status === 'verified',
            onClick: (r: AmcVisitItem) =>
              updateMutation.mutate({ id: r.id, payload: { status: 'missed' } }),
          },
        ]
      : []),
    ...(hasPermission('amc.approve')
      ? [
          {
            label: 'Manager Verify',
            disabled: (r: AmcVisitItem) => r.status !== 'completed',
            onClick: (r: AmcVisitItem) => {
              setCompleteTarget(r);
              setCompleteStatus('verified');
              setTechSummary(r.technicianSummary ?? '');
              setVerifyRemarks('');
            },
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="AMC Service Visit Schedule"
        description="Per-elevator Preventive Maintenance & breakdown visit dispatch, checklist sync, and manager verification."
      />

      <DataTable
        data={visitsQuery.data?.data ?? []}
        columns={columns}
        isLoading={visitsQuery.isLoading}
        isFetching={visitsQuery.isFetching}
        isError={visitsQuery.isError}
        errorMessage={visitsQuery.error?.message}
        onRetry={() => void visitsQuery.refetch()}
        onRefresh={() => void visitsQuery.refetch()}
        totalItems={visitsQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        searchPlaceholder="Search visit #, AMC #, site, elevator, technician..."
        filterConfig={
          [
            {
              key: 'status',
              label: 'Visit Status',
              type: 'select',
              allLabel: 'All Statuses',
              options: AMC_VISIT_STATUSES.map((s) => ({
                value: s,
                label: s.replace(/_/g, ' ').toUpperCase(),
              })),
            },
            {
              key: 'visitType',
              label: 'Visit Type',
              type: 'select',
              allLabel: 'All Types',
              options: AMC_VISIT_TYPES.map((t) => ({
                value: t,
                label: t.replace(/_/g, ' ').toUpperCase(),
              })),
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        exportFilename="revotek-amc-visits"
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setCompleteTarget(r);
            setCompleteStatus('completed');
            setTechSummary(r.technicianSummary ?? '');
          },
          canEdit: hasPermission('amc.update'),
          editDisabled: (r) => r.status === 'completed' || r.status === 'verified',
          onDownload: (r, format) =>
            handleRecordDownload('amc_visit', r.id, format, `${r.contractNumber}_Visit_${r.scheduledDate}`),
          canDownload: hasPermission('amc.read'),
          extraActions: rowActions,
        }}
      />

      <Dialog open={Boolean(assignTarget)} onOpenChange={(o) => !o && setAssignTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Assign &amp; Dispatch Visit — {assignTarget?.visitNumber ?? assignTarget?.contractNumber}
            </DialogTitle>
            <DialogDescription>
              {assignTarget?.siteName} • {assignTarget?.elevatorCode ?? 'Elevator'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Technician *</Label>
              <Select value={assignTechId} onValueChange={setAssignTechId}>
                <SelectTrigger><SelectValue placeholder="Select technician" /></SelectTrigger>
                <SelectContent>
                  {(employeesQuery.data?.data ?? []).map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.employeeCode} — {emp.fullName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Scheduled Date</Label>
              <Input type="date" value={assignDate} onChange={(e) => setAssignDate(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Reschedule Reason (if date changed)</Label>
              <Input value={rescheduleReason} onChange={(e) => setRescheduleReason(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={createFieldTask} onCheckedChange={(c) => setCreateFieldTask(Boolean(c))} />
              Create &amp; dispatch linked Field Service Task immediately
            </label>
            {assignTarget?.visitGroupCode ? (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={applyToGroup} onCheckedChange={(c) => setApplyToGroup(Boolean(c))} />
                Apply to all elevators scheduled in cycle group {assignTarget.visitGroupCode}
              </label>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAssignTarget(null)}>Cancel</Button>
            <Button
              type="button"
              disabled={!assignTechId || assignMutation.isPending}
              onClick={() => assignTarget && assignMutation.mutate(assignTarget.id)}
            >
              Assign Visit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(completeTarget)} onOpenChange={(o) => !o && setCompleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Update Visit Status — {completeTarget?.visitNumber ?? completeTarget?.elevatorCode}
            </DialogTitle>
            <DialogDescription>
              Updates AMC visit, syncs linked field task, and records Elevator Service History entry.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Status</Label>
              <Select value={completeStatus} onValueChange={(v) => setCompleteStatus(v as AmcVisitStatus)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(['in_progress', 'completed', ...(hasPermission('amc.approve') ? ['verified'] : []), 'rescheduled', 'missed'] as AmcVisitStatus[]).map(
                    (st) => (
                      <SelectItem key={st} value={st}>{st.replace(/_/g, ' ').toUpperCase()}</SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Technician Work Summary</Label>
              <Textarea
                value={techSummary}
                onChange={(e) => setTechSummary(e.target.value)}
                placeholder="Observations, parts checked, safety interlock & leveling test summary..."
              />
            </div>
            <div>
              <Label className="text-xs">Elevator Condition On Exit</Label>
              <Input value={exitCondition} onChange={(e) => setExitCondition(e.target.value)} />
            </div>
            {completeStatus === 'verified' ? (
              <div>
                <Label className="text-xs">Supervisor Verification Remarks</Label>
                <Input value={verifyRemarks} onChange={(e) => setVerifyRemarks(e.target.value)} />
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCompleteTarget(null)}>Cancel</Button>
            <Button
              type="button"
              disabled={updateMutation.isPending}
              onClick={() =>
                completeTarget &&
                updateMutation.mutate({
                  id: completeTarget.id,
                  payload: {
                    status: completeStatus,
                    technicianSummary: techSummary || undefined,
                    elevatorConditionOnExit: exitCondition || undefined,
                    verificationRemarks: verifyRemarks || undefined,
                  },
                })
              }
            >
              Save Visit Update
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `AMC Visit — ${viewing.visitNumber ?? viewing.contractNumber}` : 'AMC Visit'}
        subtitle={viewing ? `${viewing.customerName} • ${viewing.siteName}` : undefined}
        badge={
          viewing ? (
            <Badge variant={VISIT_BADGE[viewing.status]}>{viewing.status.toUpperCase()}</Badge>
          ) : null
        }
        sections={
          viewing
            ? [
                {
                  title: 'Preventive Service Visit Info',
                  fields: [
                    { label: 'AMC Contract', value: viewing.contractNumber },
                    { label: 'Elevator', value: `${viewing.elevatorCode ?? '—'} ${viewing.elevatorName ?? ''}` },
                    { label: 'Visit Type', value: viewing.visitType.replace(/_/g, ' ') },
                    { label: 'Scheduled Date', value: viewing.scheduledDate },
                    { label: 'Completed Date', value: viewing.completedDate },
                    { label: 'Technician', value: viewing.technicianName ?? 'Unassigned' },
                    { label: 'Linked Field Task', value: viewing.linkedTaskNumber ?? 'Not Dispatched' },
                    { label: 'Work Summary', value: viewing.technicianSummary ?? viewing.notes },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
