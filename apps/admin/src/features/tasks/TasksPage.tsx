import * as React from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  APP_CONSTANTS,
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TASK_SOURCES,
  TASK_STATUSES,
  TASK_TYPES,
  type CustomerItem,
  type DepartmentItem,
  type EmployeeItem,
  type SiteItem,
  type TaskDetailItem,
  type TaskItem,
} from '@revotek/shared';
import { AlertTriangle, Calendar, Kanban, List, Plus } from 'lucide-react';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { isDateRangeValue } from '@/components/shared/filter-types';
import { PageHeader } from '@/components/shared/StateViews';
import { useConfirmDeleteState, useRecordDownload } from '@/components/shared/useCrudHelpers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { apiGet } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { formatTaskLabel, TaskCategoryBadge, TaskPriorityBadge, TaskStatusBadge } from './TaskBadges';
import { ServiceComplaintModal, TaskCalendarView, TaskKanbanBoard } from './TaskBoardAndCalendarViews';
import { TaskCreateEditModal } from './TaskCreateEditModal';
import { TaskDashboardView } from './TaskDashboardView';
import { TaskDetailDrawerModal } from './TaskDetailDrawerModal';
import {
  RecurringTasksView,
  TaskChecklistsView,
  TaskReportsAndAnalyticsView,
  TaskSettingsAndTeamsView,
} from './TaskOperationsPages';

export type TasksPageMode =
  | 'dashboard'
  | 'all'
  | 'my'
  | 'team'
  | 'field'
  | 'calendar'
  | 'assignments'
  | 'approvals'
  | 'recurring'
  | 'checklists'
  | 'reports'
  | 'settings'
  | 'create'
  | 'in_progress'
  | 'completed'
  | 'overdue';

const MODE_META: Record<
  TasksPageMode,
  { title: string; description: string; initialStatus: string; overdueOnly: boolean; scope?: string }
> = {
  dashboard: {
    title: 'Task & Field Service Dashboard',
    description: 'Live operational overview across office tasks, field visits, AMC schedules, and emergencies.',
    initialStatus: 'all',
    overdueOnly: false,
  },
  all: {
    title: 'All Tasks',
    description: 'Manage office operations, elevator installations, AMC visits, breakdowns, and inspections.',
    initialStatus: 'all',
    overdueOnly: false,
    scope: 'all',
  },
  my: {
    title: 'My Tasks',
    description: 'Tasks assigned to you or awaiting your acceptance, field check-in, and completion report.',
    initialStatus: 'all',
    overdueOnly: false,
    scope: 'my',
  },
  team: {
    title: 'Team Tasks',
    description: 'Tasks assigned across your managed department or technician squad.',
    initialStatus: 'all',
    overdueOnly: false,
    scope: 'team',
  },
  field: {
    title: 'Field Work & Dispatch',
    description: 'Customer site operations, technician dispatch, check-in/out logs, checklists, and sign-offs.',
    initialStatus: 'all',
    overdueOnly: false,
    scope: 'field',
  },
  calendar: {
    title: 'Task Calendar & Field Schedule',
    description: 'Daily, weekly, and monthly field technician visit schedules.',
    initialStatus: 'all',
    overdueOnly: false,
  },
  assignments: {
    title: 'Task Assignments',
    description: 'Assign technicians, teams, supervisors, and resolve workload or schedule conflicts.',
    initialStatus: 'all',
    overdueOnly: false,
  },
  approvals: {
    title: 'Task Approvals & Review Queue',
    description: 'Verify completed field reports, checklists, customer confirmations, and close or reopen tasks.',
    initialStatus: 'all',
    overdueOnly: false,
    scope: 'approvals',
  },
  recurring: {
    title: 'Recurring Tasks & AMC Visits',
    description: 'Automated recurring office tasks and AMC scheduled elevator maintenance generation.',
    initialStatus: 'all',
    overdueOnly: false,
  },
  checklists: {
    title: 'Task Checklists',
    description: 'Configurable inspection templates for preventive maintenance, breakdown repair, and safety.',
    initialStatus: 'all',
    overdueOnly: false,
  },
  reports: {
    title: 'Task Reports & Performance Analytics',
    description: 'Real-time operational reports, SLA timings, and blocker-adjusted employee analytics.',
    initialStatus: 'all',
    overdueOnly: false,
  },
  settings: {
    title: 'Task Settings & Field Teams',
    description: 'Manage field technician squads and custom task types.',
    initialStatus: 'all',
    overdueOnly: false,
  },
  create: {
    title: 'Create Task',
    description: 'Create and assign a new office or field service task.',
    initialStatus: 'all',
    overdueOnly: false,
    scope: 'all',
  },
  in_progress: {
    title: 'In Progress Tasks',
    description: 'Active field operations and ongoing installation or service work.',
    initialStatus: 'in_progress',
    overdueOnly: false,
    scope: 'all',
  },
  completed: {
    title: 'Completed Tasks',
    description: 'Tasks completed by employees and awaiting review or approved.',
    initialStatus: 'completed',
    overdueOnly: false,
    scope: 'all',
  },
  overdue: {
    title: 'Overdue Tasks',
    description: 'Tasks that have crossed due dates and require immediate attention.',
    initialStatus: 'all',
    overdueOnly: true,
    scope: 'all',
  },
};

export function TasksPage({ mode }: { mode: TasksPageMode }) {
  const meta = MODE_META[mode];
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { hasPermission } = useAuth();
  const handleRecordDownload = useRecordDownload();

  const [viewLayout, setViewLayout] = React.useState<'list' | 'kanban' | 'calendar'>('list');
  const [createOpen, setCreateOpen] = React.useState(mode === 'create');
  const [editingTask, setEditingTask] = React.useState<TaskItem | null>(null);
  const [parentTaskIdForNew, setParentTaskIdForNew] = React.useState<string | null>(null);
  const [complaintOpen, setComplaintOpen] = React.useState(false);
  const [selectedTaskId, setSelectedTaskId] = React.useState<string | null>(
    searchParams.get('taskId'),
  );

  const archiveState = useConfirmDeleteState<TaskItem>({
    buildUrl: (r) => `/tasks/${r.id}/archive`,
    method: 'post',
    invalidateKeys: [['tasks']],
    successTitle: 'Task archived',
  });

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

  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    priority: 'all',
    taskCategory: 'all',
    taskType: 'all',
    source: 'all',
    departmentId: 'all',
    assigneeEmployeeId: 'all',
    customerId: 'all',
    siteId: 'all',
    dueDate: { from: '', to: '' },
    overdueOnly: meta.overdueOnly ? 'true' : 'all',
    emergencyOnly: 'all',
  });

  React.useEffect(() => {
    setQueryState((prev) => ({ ...prev, page: 1, status: meta.initialStatus }));
    setFilterValues((prev) => ({
      ...prev,
      overdueOnly: meta.overdueOnly ? 'true' : 'all',
    }));
    if (mode === 'create') setCreateOpen(true);
  }, [mode, meta.initialStatus, meta.overdueOnly]);

  const urlTaskId = searchParams.get('taskId');
  React.useEffect(() => {
    if (urlTaskId) setSelectedTaskId(urlTaskId);
  }, [urlTaskId]);

  const isTableMode = ![
    'dashboard',
    'calendar',
    'recurring',
    'checklists',
    'reports',
    'settings',
  ].includes(mode);

  const tasksQuery = useQuery({
    queryKey: ['tasks', mode, queryState, filterValues],
    enabled: isTableMode,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => {
      const dueRange = isDateRangeValue(filterValues.dueDate)
        ? filterValues.dueDate
        : { from: '', to: '' };
      return apiGet<TaskItem[]>(
        '/tasks',
        {
          scope: meta.scope ?? 'all',
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          status: queryState.status,
          priority:
            typeof filterValues.priority === 'string' && filterValues.priority !== 'all'
              ? filterValues.priority
              : undefined,
          taskCategory:
            typeof filterValues.taskCategory === 'string' && filterValues.taskCategory !== 'all'
              ? filterValues.taskCategory
              : undefined,
          taskType:
            typeof filterValues.taskType === 'string' && filterValues.taskType !== 'all'
              ? filterValues.taskType
              : undefined,
          source:
            typeof filterValues.source === 'string' && filterValues.source !== 'all'
              ? filterValues.source
              : undefined,
          departmentId:
            typeof filterValues.departmentId === 'string' && filterValues.departmentId !== 'all'
              ? filterValues.departmentId
              : undefined,
          assigneeEmployeeId:
            typeof filterValues.assigneeEmployeeId === 'string' &&
            filterValues.assigneeEmployeeId !== 'all'
              ? filterValues.assigneeEmployeeId
              : undefined,
          customerId:
            typeof filterValues.customerId === 'string' && filterValues.customerId !== 'all'
              ? filterValues.customerId
              : undefined,
          siteId:
            typeof filterValues.siteId === 'string' && filterValues.siteId !== 'all'
              ? filterValues.siteId
              : undefined,
          dueFrom: dueRange.from || undefined,
          dueTo: dueRange.to || undefined,
          overdueOnly:
            meta.overdueOnly || filterValues.overdueOnly === 'true' ? true : undefined,
          emergencyOnly: filterValues.emergencyOnly === 'true' ? true : undefined,
          sortBy: queryState.sortBy,
          sortOrder: queryState.sortOrder,
        },
        { signal },
      );
    },
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    enabled: isTableMode,
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });
  const deptsQuery = useQuery({
    queryKey: ['hr', 'departments', 'lookup'],
    enabled: isTableMode,
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });
  const customersQuery = useQuery({
    queryKey: ['customers', 'lookup'],
    enabled: isTableMode,
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });
  const sitesQuery = useQuery({
    queryKey: ['customers', 'sites', 'lookup'],
    enabled: isTableMode,
    queryFn: () => apiGet<SiteItem[]>('/customers/sites'),
  });

  const rows = tasksQuery.data?.data ?? [];

  const columns: DataTableColumn<TaskItem>[] = [
    {
      key: 'taskNumber',
      header: 'Task #',
      sortable: true,
      exportValue: (r) => r.taskNumber,
      render: (r) => (
        <div className="space-y-0.5">
          <span className="font-mono text-xs font-semibold text-primary">{r.taskNumber}</span>
          {r.isEmergency ? (
            <div>
              <Badge variant="destructive" className="px-1 py-0 text-[10px]">
                EMERGENCY
              </Badge>
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: 'title',
      header: 'Title & Site',
      sortable: true,
      exportValue: (r) => `${r.title} (${r.siteName ?? r.taskType})`,
      render: (r) => (
        <button
          type="button"
          onClick={() => setSelectedTaskId(r.id)}
          className="text-left hover:underline"
        >
          <p className="font-medium text-foreground">{r.title}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span>{r.customerName ? `${r.customerName} • ` : ''}{r.siteName || formatTaskLabel(r.taskType)}</span>
            <TaskCategoryBadge category={r.taskCategory} />
          </div>
        </button>
      ),
    },
    {
      key: 'priority',
      header: 'Priority',
      sortable: true,
      exportValue: (r) => r.priority.toUpperCase(),
      render: (r) => <TaskPriorityBadge priority={r.priority} />,
    },
    {
      key: 'assignees',
      header: 'Assigned To',
      exportValue: (r) => r.assignees.map((a) => a.fullName).join('; '),
      render: (r) =>
        r.assignees.length === 0 ? (
          <span className="text-xs text-muted-foreground">Unassigned</span>
        ) : (
          <div className="flex flex-wrap gap-1">
            {r.assignees.map((a) => (
              <Badge key={a.employeeId} variant="secondary">
                {a.fullName}
              </Badge>
            ))}
          </div>
        ),
    },
    {
      key: 'dueDate',
      header: 'Due Date',
      sortable: true,
      exportValue: (r) => `${r.dueDate}${r.isOverdue ? ' (Overdue)' : ''}`,
      render: (r) => (
        <span className={r.isOverdue ? 'font-medium text-destructive' : ''}>
          {r.dueDate}
          {r.isOverdue ? ' (Overdue)' : ''}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      exportValue: (r) => r.status.replace(/_/g, ' ').toUpperCase(),
      render: (r) => <TaskStatusBadge status={r.status} />,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={meta.title}
        description={meta.description}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isTableMode ? (
              <div className="flex rounded-md border bg-background p-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant={viewLayout === 'list' ? 'default' : 'ghost'}
                  onClick={() => setViewLayout('list')}
                  className="h-7 px-2 text-xs"
                >
                  <List className="h-3.5 w-3.5" /> List
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={viewLayout === 'kanban' ? 'default' : 'ghost'}
                  onClick={() => setViewLayout('kanban')}
                  className="h-7 px-2 text-xs"
                >
                  <Kanban className="h-3.5 w-3.5" /> Kanban
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={viewLayout === 'calendar' ? 'default' : 'ghost'}
                  onClick={() => setViewLayout('calendar')}
                  className="h-7 px-2 text-xs"
                >
                  <Calendar className="h-3.5 w-3.5" /> Calendar
                </Button>
              </div>
            ) : null}
            {hasPermission('complaints.create') ? (
              <Button type="button" variant="destructive" onClick={() => setComplaintOpen(true)}>
                <AlertTriangle className="h-4 w-4" /> Log Breakdown Complaint
              </Button>
            ) : null}
            {hasPermission('tasks.create') ? (
              <Button
                type="button"
                onClick={() => {
                  setEditingTask(null);
                  setParentTaskIdForNew(null);
                  setCreateOpen(true);
                }}
              >
                <Plus className="h-4 w-4" /> Create Task
              </Button>
            ) : null}
          </div>
        }
      />

      {mode === 'dashboard' ? (
        <TaskDashboardView onSelectFilterMode={(path) => navigate(path)} />
      ) : mode === 'calendar' ? (
        <TaskCalendarView onSelectTask={(id) => setSelectedTaskId(id)} />
      ) : mode === 'recurring' ? (
        <RecurringTasksView />
      ) : mode === 'checklists' ? (
        <TaskChecklistsView />
      ) : mode === 'reports' ? (
        <TaskReportsAndAnalyticsView />
      ) : mode === 'settings' ? (
        <TaskSettingsAndTeamsView />
      ) : viewLayout === 'kanban' ? (
        <TaskKanbanBoard tasks={rows} onSelectTask={(id) => setSelectedTaskId(id)} />
      ) : viewLayout === 'calendar' ? (
        <TaskCalendarView onSelectTask={(id) => setSelectedTaskId(id)} />
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          isLoading={tasksQuery.isLoading}
          isFetching={tasksQuery.isFetching}
          isError={tasksQuery.isError}
          errorMessage={tasksQuery.error?.message}
          totalItems={tasksQuery.data?.meta.pagination?.totalItems}
          queryState={queryState}
          onQueryChange={setQueryState}
          enableDateRange
          searchPlaceholder="Search task #, title, customer, or site..."
          filterConfig={
            [
              {
                key: 'taskCategory',
                label: 'Task Category',
                type: 'select',
                allLabel: 'All Categories',
                options: TASK_CATEGORIES.map((c) => ({ value: c, label: formatTaskLabel(c) })),
              },
              {
                key: 'taskType',
                label: 'Task Type',
                type: 'select',
                allLabel: 'All Task Types',
                options: TASK_TYPES.map((t) => ({ value: t, label: formatTaskLabel(t) })),
              },
              {
                key: 'priority',
                label: 'Priority',
                type: 'select',
                allLabel: 'All Priorities',
                options: TASK_PRIORITIES.map((p) => ({ value: p, label: p.toUpperCase() })),
              },
              {
                key: 'source',
                label: 'Task Source',
                type: 'select',
                allLabel: 'All Sources',
                options: TASK_SOURCES.map((s) => ({ value: s, label: formatTaskLabel(s) })),
              },
              {
                key: 'departmentId',
                label: 'Department',
                type: 'select',
                allLabel: 'All Departments',
                options: (deptsQuery.data?.data ?? []).map((d) => ({ value: d.id, label: d.name })),
              },
              {
                key: 'assigneeEmployeeId',
                label: 'Assigned Employee',
                type: 'select',
                allLabel: 'All Employees',
                options: (employeesQuery.data?.data ?? []).map((e) => ({
                  value: e.id,
                  label: `${e.employeeCode} - ${e.fullName}`,
                })),
              },
              {
                key: 'customerId',
                label: 'Customer',
                type: 'select',
                allLabel: 'All Customers',
                options: (customersQuery.data?.data ?? []).map((c) => ({
                  value: c.id,
                  label: c.companyName,
                })),
              },
              {
                key: 'siteId',
                label: 'Site',
                type: 'select',
                allLabel: 'All Sites',
                options: (sitesQuery.data?.data ?? []).map((s) => ({ value: s.id, label: s.siteName })),
              },
              {
                key: 'dueDate',
                label: 'Due Date Range',
                type: 'date_range',
              },
              {
                key: 'overdueOnly',
                label: 'Overdue Tasks',
                type: 'boolean',
                allLabel: 'All Tasks',
              },
              {
                key: 'emergencyOnly',
                label: 'Emergency Tasks',
                type: 'boolean',
                allLabel: 'All Priorities',
              },
            ] satisfies FilterFieldConfig[]
          }
          filterValues={filterValues}
          onFilterValuesChange={setFilterValues}
          onRetry={() => void tasksQuery.refetch()}
          onRefresh={() => void tasksQuery.refetch()}
          statusOptions={TASK_STATUSES.map((s) => ({ value: s, label: formatTaskLabel(s) }))}
          canExport={hasPermission('tasks.export')}
          crudActions={{
            onView: (r) => setSelectedTaskId(r.id),
            onEdit: (r) => {
              setEditingTask(r);
              setParentTaskIdForNew(null);
              setCreateOpen(true);
            },
            canEdit: hasPermission('tasks.update'),
            onDelete: (r) => archiveState.setTarget(r),
            canDelete: hasPermission('tasks.delete') || hasPermission('tasks.update'),
            deleteTooltip: 'Archive Task',
            onDownload: (r, format) =>
              handleRecordDownload('task', r.id, format, `${r.taskNumber}_Task`),
            canDownload: hasPermission('tasks.read'),
          }}
          exportFilename={`revotek-tasks-${mode}`}
        />
      )}

      <TaskCreateEditModal
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) {
            setEditingTask(null);
            setParentTaskIdForNew(null);
          }
        }}
        editingTask={editingTask}
        parentTaskId={parentTaskIdForNew}
      />

      <ServiceComplaintModal open={complaintOpen} onOpenChange={setComplaintOpen} />

      <TaskDetailDrawerModal
        taskId={selectedTaskId}
        onClose={() => {
          setSelectedTaskId(null);
          if (searchParams.has('taskId')) {
            searchParams.delete('taskId');
            setSearchParams(searchParams, { replace: true });
          }
        }}
        onEditTask={(detail: TaskDetailItem) => {
          setSelectedTaskId(null);
          setEditingTask(detail);
          setCreateOpen(true);
        }}
        onCreateSubtask={(parentId) => {
          setSelectedTaskId(null);
          setEditingTask(null);
          setParentTaskIdForNew(parentId);
          setCreateOpen(true);
        }}
      />

      <ConfirmDeleteDialog
        open={Boolean(archiveState.target)}
        onOpenChange={(o) => !o && archiveState.setTarget(null)}
        entityName="task"
        recordLabel={archiveState.target?.taskNumber}
        isLoading={archiveState.isDeleting}
        onConfirm={archiveState.confirm}
      />
    </div>
  );
}
