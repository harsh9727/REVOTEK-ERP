import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ALLOWED_TASK_TRANSITIONS,
  APP_CONSTANTS,
  createTaskSchema,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_TYPES,
  type CreateTaskInput,
  type EmployeeItem,
  type TaskDetailItem,
  type TaskItem,
  type TaskPriority,
  type TaskStatus,
} from '@revotek/shared';
import { AlertTriangle, CheckCircle2, ClipboardPlus, MessageSquare, Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { isDateRangeValue } from '@/components/shared/filter-types';
import {
  DatePickerField,
  FileUploadField,
  SelectField,
  TextareaField,
  TextInputField,
} from '@/components/shared/FormFields';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { uploadFileViaSignedCloudinary } from '@/lib/media/cloudinary-upload';

export type TasksPageMode =
  | 'all'
  | 'create'
  | 'assignments'
  | 'in_progress'
  | 'completed'
  | 'overdue'
  | 'reports';

const MODE_META: Record<
  TasksPageMode,
  { title: string; description: string; initialStatus: string; overdueOnly: boolean }
> = {
  all: {
    title: 'All Tasks',
    description: 'Manage elevator installations, AMC visits, breakdown repairs, and inspections.',
    initialStatus: 'all',
    overdueOnly: false,
  },
  create: {
    title: 'Create Task',
    description: 'Dispatch new elevator field service or engineering tasks.',
    initialStatus: 'all',
    overdueOnly: false,
  },
  assignments: {
    title: 'Task Assignments',
    description: 'Assign technicians and engineering leads to pending or active tasks.',
    initialStatus: 'pending',
    overdueOnly: false,
  },
  in_progress: {
    title: 'In Progress Tasks',
    description: 'Active field operations and ongoing installation or service work.',
    initialStatus: 'in_progress',
    overdueOnly: false,
  },
  completed: {
    title: 'Completed Tasks',
    description: 'Completed and verified elevator tasks ready for sign-off.',
    initialStatus: 'completed',
    overdueOnly: false,
  },
  overdue: {
    title: 'Overdue Tasks',
    description: 'Tasks past their due date requiring immediate attention.',
    initialStatus: 'all',
    overdueOnly: true,
  },
  reports: {
    title: 'Task Reports',
    description: 'Operational task SLA summary and exportable completion logs.',
    initialStatus: 'all',
    overdueOnly: false,
  },
};

const PRIORITY_BADGE: Record<TaskPriority, 'secondary' | 'outline' | 'warning' | 'destructive'> = {
  low: 'secondary',
  medium: 'outline',
  high: 'warning',
  urgent: 'destructive',
};

const STATUS_BADGE: Record<TaskStatus, 'secondary' | 'outline' | 'warning' | 'success' | 'destructive'> = {
  pending: 'secondary',
  assigned: 'outline',
  in_progress: 'warning',
  on_hold: 'warning',
  completed: 'success',
  verified: 'success',
  cancelled: 'destructive',
};

export function TasksPage({ mode = 'all' }: { mode?: TasksPageMode }) {
  const meta = MODE_META[mode];
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: meta.initialStatus,
    fromDate: '',
    toDate: '',
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });

  React.useEffect(() => {
    setQueryState((prev) => ({
      ...prev,
      page: 1,
      status: MODE_META[mode].initialStatus,
    }));
  }, [mode]);

  const [createOpen, setCreateOpen] = React.useState(mode === 'create');
  const [selectedTaskId, setSelectedTaskId] = React.useState<string | null>(null);
  const [archivingTask, setArchivingTask] = React.useState<TaskItem | null>(null);
  const handleRecordDownload = useRecordDownload();
  const [commentText, setCommentText] = React.useState('');
  const [attachmentFile, setAttachmentFile] = React.useState<File | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = React.useState(false);

  React.useEffect(() => {
    if (mode === 'create') {
      setCreateOpen(true);
    }
  }, [mode]);

  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    priority: 'all',
    taskType: 'all',
    dueDate: { from: '', to: '' },
    overdueOnly: meta.overdueOnly ? 'true' : 'all',
  });

  const tasksQuery = useQuery({
    queryKey: ['tasks', mode, queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => {
      const dueRange = isDateRangeValue(filterValues.dueDate)
        ? filterValues.dueDate
        : { from: '', to: '' };
      return apiGet<TaskItem[]>(
        '/tasks',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          status: queryState.status,
          priority:
            typeof filterValues.priority === 'string' && filterValues.priority !== 'all'
              ? filterValues.priority
              : undefined,
          taskType:
            typeof filterValues.taskType === 'string' && filterValues.taskType !== 'all'
              ? filterValues.taskType
              : undefined,
          dueFrom: dueRange.from || undefined,
          dueTo: dueRange.to || undefined,
          overdueOnly:
            meta.overdueOnly || filterValues.overdueOnly === 'true' ? true : undefined,
          sortBy: queryState.sortBy,
          sortOrder: queryState.sortOrder,
        },
        { signal },
      );
    },
  });

  const detailQuery = useQuery({
    queryKey: ['tasks', 'detail', selectedTaskId],
    enabled: Boolean(selectedTaskId),
    queryFn: () => apiGet<TaskDetailItem>(`/tasks/${selectedTaskId}`),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const employees = employeesQuery.data?.data ?? [];

  const createForm = useForm<CreateTaskInput>({
    resolver: zodResolver(createTaskSchema),
    defaultValues: {
      title: '',
      description: '',
      taskType: 'amc_service',
      priority: 'medium',
      dueDate: new Date().toISOString().slice(0, 10),
      siteName: '',
      estimatedMinutes: 60,
      assigneeIds: [],
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateTaskInput) => apiPost<TaskDetailItem, CreateTaskInput>('/tasks', payload),
    onSuccess: () => {
      toast.success('Task created');
      setCreateOpen(false);
      createForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: TaskStatus }) =>
      apiPost<TaskDetailItem>(`/tasks/${id}/status`, { status }),
    onSuccess: () => {
      toast.success('Task status updated');
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (err) => toast.error('Status update failed', err.message),
  });

  const commentMutation = useMutation({
    mutationFn: ({ id, comment }: { id: string; comment: string }) =>
      apiPost(`/tasks/${id}/comments`, { comment }),
    onSuccess: () => {
      setCommentText('');
      toast.success('Comment posted');
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'detail', selectedTaskId] });
    },
    onError: (err) => toast.error('Comment failed', err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/tasks/${id}/archive`),
    onSuccess: () => {
      toast.success('Task archived');
      setArchivingTask(null);
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (err) => toast.error('Archive failed', err.message),
  });

  const handleAttachmentUpload = async () => {
    if (!selectedTaskId || !attachmentFile) return;
    try {
      setUploadingAttachment(true);
      const asset = await uploadFileViaSignedCloudinary({
        file: attachmentFile,
        category: 'task_photo',
        relatedEntityType: 'task',
        relatedEntityId: selectedTaskId,
      });
      await apiPost(`/tasks/${selectedTaskId}/attachments`, {
        mediaAssetId: asset.id,
        caption: attachmentFile.name,
      });
      setAttachmentFile(null);
      toast.success('Photo attached');
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'detail', selectedTaskId] });
    } catch (err) {
      toast.error('Upload failed', err instanceof Error ? err.message : 'Unable to attach file.');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const rows = tasksQuery.data?.data ?? [];
  const detail = detailQuery.data?.data;

  const columns: DataTableColumn<TaskItem>[] = [
    {
      key: 'taskNumber',
      header: 'Task #',
      sortable: true,
      exportValue: (r) => r.taskNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.taskNumber}</span>,
    },
    {
      key: 'title',
      header: 'Title & Site',
      sortable: true,
      exportValue: (r) => `${r.title} (${r.siteName ?? ''})`,
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.title}</p>
          <p className="text-xs text-muted-foreground">
            {r.siteName || 'General'} &bull; {r.taskType.replace(/_/g, ' ')}
          </p>
        </div>
      ),
    },
    {
      key: 'priority',
      header: 'Priority',
      sortable: true,
      exportValue: (r) => r.priority,
      render: (r) => <Badge variant={PRIORITY_BADGE[r.priority]}>{r.priority.toUpperCase()}</Badge>,
    },
    {
      key: 'assignees',
      header: 'Assigned To',
      exportValue: (r) => r.assignees.map((a) => a.fullName).join(', '),
      render: (r) =>
        r.assignees.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {r.assignees.map((a) => (
              <Badge key={a.employeeId} variant="outline">
                {a.fullName}
              </Badge>
            ))}
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Unassigned</span>
        ),
    },
    {
      key: 'dueDate',
      header: 'Due Date',
      sortable: true,
      exportValue: (r) => r.dueDate,
      render: (r) => (
        <span className={r.isOverdue ? 'font-semibold text-destructive' : ''}>
          {r.dueDate}
          {r.isOverdue ? ' (Overdue)' : ''}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      exportValue: (r) => r.status,
      render: (r) => (
        <Badge variant={STATUS_BADGE[r.status]}>{r.status.replace(/_/g, ' ').toUpperCase()}</Badge>
      ),
    },
  ];

  const overdueCount = rows.filter((r) => r.isOverdue).length;
  const completedCount = rows.filter((r) => r.status === 'completed' || r.status === 'verified').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={meta.title}
        description={meta.description}
        actions={
          hasPermission('tasks.create') ? (
            <Button type="button" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Task
            </Button>
          ) : null
        }
      />

      {mode === 'reports' ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">Total Listed</CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-bold">{rows.length}</CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Completed / Verified
              </CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-bold">{completedCount}</CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <AlertTriangle className="h-3.5 w-3.5 text-destructive" />
                Overdue
              </CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-bold text-destructive">{overdueCount}</CardContent>
          </Card>
        </div>
      ) : null}

      <DataTable
        data={rows}
        columns={columns}
        isLoading={tasksQuery.isLoading}
        isFetching={tasksQuery.isFetching}
        isError={tasksQuery.isError}
        errorMessage={tasksQuery.error?.message}
        onRetry={() => void tasksQuery.refetch()}
        onRefresh={() => void tasksQuery.refetch()}
        searchPlaceholder="Search task #, title, or site..."
        statusOptions={TASK_STATUSES.map((s) => ({
          label: s.replace(/_/g, ' ').toUpperCase(),
          value: s,
        }))}
        filterConfig={
          [
            {
              key: 'priority',
              label: 'Priority',
              type: 'select',
              allLabel: 'All Priorities',
              options: TASK_PRIORITIES.map((p) => ({
                label: p.toUpperCase(),
                value: p,
              })),
            },
            {
              key: 'taskType',
              label: 'Task Type',
              type: 'select',
              allLabel: 'All Task Types',
              options: TASK_TYPES.map((t) => ({
                label: t.replace(/_/g, ' ').toUpperCase(),
                value: t,
              })),
            },
            {
              key: 'dueDate',
              label: 'Due Date',
              type: 'date_range',
            },
            {
              key: 'overdueOnly',
              label: 'Overdue Only',
              type: 'boolean',
              allLabel: 'All Tasks',
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        exportFilename={`revotek-tasks-${mode}`}
        canExport={hasPermission('tasks.export')}
        crudActions={{
          onView: (row) => setSelectedTaskId(row.id),
          onEdit: (row) => setSelectedTaskId(row.id),
          canEdit: hasPermission('tasks.update'),
          editTooltip: 'Update Status / Manage Task',
          onDelete: (row) => setArchivingTask(row),
          canDelete: hasPermission('tasks.update'),
          deleteTooltip: 'Archive Task',
          onDownload: (row, format) =>
            handleRecordDownload('task', row.id, format, `${row.taskNumber}_Task`),
        }}
        totalItems={tasksQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        emptyTitle="No tasks found"
        emptyDescription="Create an installation, AMC visit, or repair task to begin tracking."
        emptyAction={
          hasPermission('tasks.create') ? (
            <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
              <ClipboardPlus className="h-4 w-4" aria-hidden="true" />
              Create Task
            </Button>
          ) : null
        }
      />

      {/* Create Task Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Task</DialogTitle>
            <DialogDescription>Task number (TASK-XXXX) is generated automatically.</DialogDescription>
          </DialogHeader>
          <form onSubmit={createForm.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField
                control={createForm.control}
                name="title"
                label="Task Title"
                className="sm:col-span-2"
                required
              />
              <SelectField
                control={createForm.control}
                name="taskType"
                label="Task Type"
                required
                options={TASK_TYPES.map((t) => ({ label: t.replace(/_/g, ' ').toUpperCase(), value: t }))}
              />
              <SelectField
                control={createForm.control}
                name="priority"
                label="Priority"
                required
                options={TASK_PRIORITIES.map((p) => ({ label: p.toUpperCase(), value: p }))}
              />
              <DatePickerField control={createForm.control} name="dueDate" label="Due Date" required />
              <TextInputField control={createForm.control} name="siteName" label="Site / Building Name" />
              <TextareaField control={createForm.control} name="description" label="Instructions" />
            </div>

            {hasPermission('tasks.assign') && employees.length > 0 ? (
              <div className="space-y-2">
                <Label>Assign Technicians / Staff</Label>
                <div className="grid max-h-36 gap-2 overflow-y-auto rounded-md border border-border p-3 sm:grid-cols-2">
                  {employees.map((emp) => {
                    const selected = createForm.watch('assigneeIds').includes(emp.id);
                    return (
                      <label key={emp.id} className="flex items-center gap-2 text-sm cursor-pointer">
                        <Checkbox
                          checked={selected}
                          onCheckedChange={() => {
                            const curr = createForm.getValues('assigneeIds');
                            const next = curr.includes(emp.id)
                              ? curr.filter((id) => id !== emp.id)
                              : [...curr, emp.id];
                            createForm.setValue('assigneeIds', next);
                          }}
                        />
                        <span>
                          {emp.employeeCode} — {emp.fullName}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Creating...' : 'Create Task'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Task Detail Dialog */}
      <Dialog open={Boolean(selectedTaskId)} onOpenChange={(open) => !open && setSelectedTaskId(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {detail ? `${detail.taskNumber}: ${detail.title}` : 'Task Details'}
            </DialogTitle>
            <DialogDescription>
              {detail ? `${detail.taskType.replace(/_/g, ' ')} • Due ${detail.dueDate}` : 'Loading...'}
            </DialogDescription>
          </DialogHeader>

          {detail ? (
            <div className="space-y-5 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={STATUS_BADGE[detail.status]}>
                  {detail.status.replace(/_/g, ' ').toUpperCase()}
                </Badge>
                <Badge variant={PRIORITY_BADGE[detail.priority]}>
                  {detail.priority.toUpperCase()}
                </Badge>
                {detail.siteName ? <Badge variant="outline">{detail.siteName}</Badge> : null}
              </div>

              {detail.description ? (
                <p className="rounded-md bg-muted/50 p-3 text-muted-foreground">{detail.description}</p>
              ) : null}

              {hasPermission('tasks.update') && ALLOWED_TASK_TRANSITIONS[detail.status].length > 0 ? (
                <div className="space-y-2">
                  <Label>Transition Status</Label>
                  <div className="flex flex-wrap gap-2">
                    {ALLOWED_TASK_TRANSITIONS[detail.status].map((nextStatus) => (
                      <Button
                        key={nextStatus}
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={statusMutation.isPending}
                        onClick={() => statusMutation.mutate({ id: detail.id, status: nextStatus })}
                      >
                        Move to {nextStatus.replace(/_/g, ' ')}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="space-y-2">
                <Label className="flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5" />
                  Comments ({detail.comments.length})
                </Label>
                <div className="flex gap-2">
                  <Input
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Add progress update or field note..."
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={!commentText.trim() || commentMutation.isPending}
                    onClick={() =>
                      commentMutation.mutate({ id: detail.id, comment: commentText.trim() })
                    }
                  >
                    Post
                  </Button>
                </div>
                <div className="max-h-36 space-y-2 overflow-y-auto">
                  {detail.comments.map((c) => (
                    <div key={c.id} className="rounded border border-border p-2.5 text-xs">
                      <p className="font-semibold text-foreground">{c.authorName || 'System'}</p>
                      <p className="mt-1 text-muted-foreground">{c.comment}</p>
                    </div>
                  ))}
                </div>
              </div>

              {hasPermission('media.upload') ? (
                <div className="space-y-2">
                  <FileUploadField
                    id="task-photo-upload"
                    label="Attach Field Photo (JPG, PNG, WebP, < 500 KB)"
                    accept=".jpg,.jpeg,.png,.webp"
                    selectedFilename={attachmentFile?.name}
                    onFileSelect={setAttachmentFile}
                  />
                  {attachmentFile ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={uploadingAttachment}
                      onClick={() => void handleAttachmentUpload()}
                    >
                      {uploadingAttachment ? 'Uploading...' : 'Upload & Attach Photo'}
                    </Button>
                  ) : null}
                </div>
              ) : null}

              <div className="space-y-2">
                <Label>Status History</Label>
                <div className="max-h-32 space-y-1.5 overflow-y-auto text-xs">
                  {detail.history.map((h) => (
                    <div key={h.id} className="flex justify-between rounded bg-muted/40 px-2.5 py-1.5">
                      <span>
                        {h.fromStatus ? `${h.fromStatus} → ` : ''}
                        <strong>{h.toStatus}</strong>
                        {h.remarks ? ` (${h.remarks})` : ''}
                      </span>
                      <span className="text-muted-foreground">
                        {new Date(h.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

        <ConfirmDeleteDialog
        open={Boolean(archivingTask)}
        onOpenChange={(open) => !open && setArchivingTask(null)}
        entityName="task"
        recordLabel={archivingTask ? `${archivingTask.taskNumber} (${archivingTask.title})` : undefined}
        description="Archiving this task removes it from active field queues while preserving audit history. Please review before proceeding."
        isLoading={archiveMutation.isPending}
        onConfirm={() => {
          if (archivingTask) archiveMutation.mutate(archivingTask.id);
        }}
      />
    </div>
  );
}
