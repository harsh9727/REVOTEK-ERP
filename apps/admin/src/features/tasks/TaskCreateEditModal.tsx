import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createTaskSchema,
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TASK_SOURCES,
  TASK_TYPE_CATEGORY_MAP,
  TASK_TYPES,
  type ChecklistTemplateDto,
  type CreateTaskInput,
  type CustomerItem,
  type DepartmentItem,
  type ElevatorItem,
  type EmployeeItem,
  type FieldTeamDto,
  type SiteItem,
  type TaskDetailItem,
  type TaskItem,
  type UpdateTaskInput,
} from '@revotek/shared';
import { ClipboardPlus } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import {
  CheckboxField,
  DatePickerField,
  SelectField,
  TextareaField,
  TextInputField,
} from '@/components/shared/FormFields';
import { useToast } from '@/components/shared/ToastProvider';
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
import { Label } from '@/components/ui/label';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function TaskCreateEditModal({
  open,
  onOpenChange,
  editingTask,
  parentTaskId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingTask?: TaskItem | null;
  parentTaskId?: string | null;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });
  const deptsQuery = useQuery({
    queryKey: ['hr', 'departments', 'lookup'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });
  const customersQuery = useQuery({
    queryKey: ['customers', 'lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });
  const sitesQuery = useQuery({
    queryKey: ['customers', 'sites', 'lookup'],
    queryFn: () => apiGet<SiteItem[]>('/customers/sites'),
  });
  const elevatorsQuery = useQuery({
    queryKey: ['customers', 'elevators', 'lookup'],
    queryFn: () => apiGet<ElevatorItem[]>('/customers/elevators'),
  });
  const teamsQuery = useQuery({
    queryKey: ['tasks', 'teams'],
    queryFn: () => apiGet<FieldTeamDto[]>('/tasks/teams'),
  });
  const checklistTplsQuery = useQuery({
    queryKey: ['tasks', 'checklist-templates'],
    queryFn: () => apiGet<ChecklistTemplateDto[]>('/tasks/checklist-templates'),
  });

  const form = useForm<CreateTaskInput>({
    resolver: zodResolver(createTaskSchema) as Resolver<CreateTaskInput>,
    defaultValues: {
      title: '',
      description: '',
      taskCategory: 'field_service',
      taskType: 'amc_service',
      priority: 'normal',
      source: 'manual',
      departmentId: '',
      customerId: '',
      siteId: '',
      elevatorId: '',
      parentTaskId: parentTaskId ?? '',
      teamId: '',
      teamLeaderEmployeeId: '',
      supervisorEmployeeId: '',
      dueDate: new Date().toISOString().slice(0, 10),
      expectedStartDate: '',
      expectedEndDate: '',
      scheduledVisitDate: '',
      expectedArrivalTime: '',
      siteName: '',
      siteAddress: '',
      contactPerson: '',
      contactPhone: '',
      estimatedMinutes: 60,
      internalRemarks: '',
      assignmentInstructions: '',
      isEmergency: false,
      isDraft: false,
      checklistTemplateId: '',
      assigneeIds: [],
    },
  });

  React.useEffect(() => {
    if (editingTask) {
      form.reset({
        title: editingTask.title,
        description: editingTask.description ?? '',
        taskCategory: editingTask.taskCategory ?? 'office',
        taskType: editingTask.taskType,
        priority: editingTask.priority,
        source: editingTask.source ?? 'manual',
        departmentId: editingTask.departmentId ?? '',
        customerId: editingTask.customerId ?? '',
        siteId: editingTask.siteId ?? '',
        elevatorId: editingTask.elevatorId ?? '',
        parentTaskId: editingTask.parentTaskId ?? '',
        teamId: editingTask.teamId ?? '',
        teamLeaderEmployeeId: editingTask.teamLeaderEmployeeId ?? '',
        supervisorEmployeeId: editingTask.supervisorEmployeeId ?? '',
        dueDate: editingTask.dueDate,
        expectedStartDate: editingTask.expectedStartDate ?? '',
        expectedEndDate: editingTask.expectedEndDate ?? '',
        scheduledVisitDate: editingTask.scheduledVisitDate ?? '',
        expectedArrivalTime: editingTask.expectedArrivalTime ?? '',
        siteName: editingTask.siteName ?? '',
        siteAddress: editingTask.siteAddress ?? '',
        contactPerson: editingTask.contactPerson ?? '',
        contactPhone: editingTask.contactPhone ?? '',
        estimatedMinutes: editingTask.estimatedMinutes ?? 60,
        internalRemarks: editingTask.internalRemarks ?? '',
        isEmergency: editingTask.isEmergency ?? false,
        isDraft: false,
        assigneeIds: editingTask.assignees.map((a) => a.employeeId),
      });
    } else {
      form.reset({
        title: '',
        description: '',
        taskCategory: parentTaskId ? 'office' : 'field_service',
        taskType: parentTaskId ? 'general_office' : 'amc_service',
        priority: 'normal',
        source: 'manual',
        parentTaskId: parentTaskId ?? '',
        dueDate: new Date().toISOString().slice(0, 10),
        estimatedMinutes: 60,
        isEmergency: false,
        isDraft: false,
        assigneeIds: [],
      });
    }
  }, [editingTask, parentTaskId, open, form]);

  const watchCustomerId = form.watch('customerId');
  const watchSiteId = form.watch('siteId');
  const watchTaskType = form.watch('taskType');

  React.useEffect(() => {
    if (!editingTask && watchTaskType) {
      const cat = TASK_TYPE_CATEGORY_MAP[watchTaskType] ?? 'office';
      form.setValue('taskCategory', cat);
    }
  }, [watchTaskType, editingTask, form]);

  const filteredSites = (sitesQuery.data?.data ?? []).filter(
    (s) => !watchCustomerId || s.customerId === watchCustomerId,
  );
  const filteredElevators = (elevatorsQuery.data?.data ?? []).filter(
    (el) => !watchSiteId || el.siteId === watchSiteId,
  );

  const mutation = useMutation({
    mutationFn: (payload: CreateTaskInput) => {
      if (editingTask) {
        const updatePayload: UpdateTaskInput = {
          title: payload.title,
          description: payload.description || null,
          taskCategory: payload.taskCategory,
          taskType: payload.taskType,
          priority: payload.priority,
          source: payload.source,
          departmentId: payload.departmentId || null,
          customerId: payload.customerId || null,
          siteId: payload.siteId || null,
          elevatorId: payload.elevatorId || null,
          teamId: payload.teamId || null,
          teamLeaderEmployeeId: payload.teamLeaderEmployeeId || null,
          supervisorEmployeeId: payload.supervisorEmployeeId || null,
          dueDate: payload.dueDate,
          expectedStartDate: payload.expectedStartDate || null,
          expectedEndDate: payload.expectedEndDate || null,
          scheduledVisitDate: payload.scheduledVisitDate || null,
          expectedArrivalTime: payload.expectedArrivalTime || null,
          siteName: payload.siteName || null,
          siteAddress: payload.siteAddress || null,
          contactPerson: payload.contactPerson || null,
          contactPhone: payload.contactPhone || null,
          estimatedMinutes: payload.estimatedMinutes ?? null,
          internalRemarks: payload.internalRemarks || null,
          isEmergency: payload.isEmergency,
        };
        return apiPatch<TaskDetailItem, UpdateTaskInput>(`/tasks/${editingTask.id}`, updatePayload);
      }
      return apiPost<TaskDetailItem, CreateTaskInput>('/tasks', payload);
    },
    onSuccess: () => {
      toast.success(editingTask ? 'Task updated' : 'Task created');
      onOpenChange(false);
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const employees = employeesQuery.data?.data ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {editingTask
              ? `Edit Task — ${editingTask.taskNumber}`
              : parentTaskId
                ? 'Create Subtask'
                : 'Create Office / Field Service Task'}
          </DialogTitle>
          <DialogDescription>
            Link customer sites, elevators, teams, SLAs, checklists, and assignees in one workflow.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => mutation.mutate(v))} className="space-y-4">
          <TextInputField
            control={form.control}
            name="title"
            label="Task Title"
            required
            placeholder="Monthly preventive AMC service — Skyline Tower"
          />

          <div className="grid gap-3 sm:grid-cols-3">
            <SelectField
              control={form.control}
              name="taskCategory"
              label="Category"
              options={TASK_CATEGORIES.map((c) => ({
                value: c,
                label: c.replace(/_/g, ' ').toUpperCase(),
              }))}
            />
            <SelectField
              control={form.control}
              name="taskType"
              label="Task Type"
              required
              options={TASK_TYPES.map((t) => ({
                value: t,
                label: t.replace(/_/g, ' ').toUpperCase(),
              }))}
            />
            <SelectField
              control={form.control}
              name="priority"
              label="Priority"
              required
              options={TASK_PRIORITIES.map((p) => ({ value: p, label: p.toUpperCase() }))}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <SelectField
              control={form.control}
              name="source"
              label="Task Source"
              options={TASK_SOURCES.map((s) => ({
                value: s,
                label: s.replace(/_/g, ' ').toUpperCase(),
              }))}
            />
            <SelectField
              control={form.control}
              name="departmentId"
              label="Department"
              options={[
                { value: '', label: 'Select Department' },
                ...(deptsQuery.data?.data ?? []).map((d) => ({ value: d.id, label: d.name })),
              ]}
            />
            <TextInputField
              control={form.control}
              name="estimatedMinutes"
              label="Est. Duration (Min)"
              type="number"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <DatePickerField control={form.control} name="dueDate" label="Due Date" required />
            <DatePickerField control={form.control} name="expectedStartDate" label="Expected Start" />
            <DatePickerField control={form.control} name="expectedEndDate" label="Expected End" />
            <DatePickerField control={form.control} name="scheduledVisitDate" label="Visit Date" />
          </div>

          <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">
              Customer, Site &amp; Elevator Link
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <SelectField
                control={form.control}
                name="customerId"
                label="Customer"
                options={[
                  { value: '', label: 'Internal / None' },
                  ...(customersQuery.data?.data ?? []).map((c) => ({
                    value: c.id,
                    label: c.companyName,
                  })),
                ]}
              />
              <SelectField
                control={form.control}
                name="siteId"
                label="Site / Building"
                options={[
                  { value: '', label: 'Select Site' },
                  ...filteredSites.map((s) => ({ value: s.id, label: s.siteName })),
                ]}
              />
              <SelectField
                control={form.control}
                name="elevatorId"
                label="Elevator Unit"
                options={[
                  { value: '', label: 'All / None' },
                  ...filteredElevators.map((el) => ({
                    value: el.id,
                    label: `${el.elevatorCode} — ${el.elevatorName}`,
                  })),
                ]}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <TextInputField control={form.control} name="siteName" label="Site Name (Label)" />
              <TextInputField control={form.control} name="contactPerson" label="Contact Person" />
              <TextInputField control={form.control} name="contactPhone" label="Contact Number" />
            </div>
            <TextInputField control={form.control} name="siteAddress" label="Site Address" />
          </div>

          {!editingTask ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="checklistTemplateId"
                label="Inspection Checklist Template"
                options={[
                  { value: '', label: 'Auto-attach default for task type' },
                  ...(checklistTplsQuery.data?.data ?? []).map((t) => ({
                    value: t.id,
                    label: `${t.name} (${t.items.length} items)`,
                  })),
                ]}
              />
              <SelectField
                control={form.control}
                name="teamId"
                label="Field Team (Optional)"
                options={[
                  { value: '', label: 'No Team' },
                  ...(teamsQuery.data?.data ?? []).map((tm) => ({ value: tm.id, label: tm.name })),
                ]}
              />
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField
              control={form.control}
              name="supervisorEmployeeId"
              label="Supervisor / Reviewer"
              options={[
                { value: '', label: 'Auto / Management' },
                ...employees.map((e) => ({
                  value: e.id,
                  label: `${e.employeeCode} - ${e.fullName}`,
                })),
              ]}
            />
            <TextInputField
              control={form.control}
              name="expectedArrivalTime"
              label="Expected Arrival (HH:MM)"
              placeholder="10:30"
            />
          </div>

          <TextareaField control={form.control} name="description" label="Task Description" />
          <TextareaField control={form.control} name="internalRemarks" label="Internal Remarks" />

          <div className="flex flex-wrap gap-4">
            <CheckboxField control={form.control} name="isEmergency" label="Mark as Emergency Task (SLA Tracked)" />
            {!editingTask ? (
              <CheckboxField control={form.control} name="isDraft" label="Save as Draft" />
            ) : null}
          </div>

          {!editingTask && hasPermission('tasks.assign') && employees.length > 0 ? (
            <div className="space-y-2">
              <Label>Assign Technicians / Employees</Label>
              <div className="grid max-h-40 gap-2 overflow-y-auto rounded-lg border border-border p-3 sm:grid-cols-2">
                {employees.map((emp) => {
                  const selected = (form.watch('assigneeIds') ?? []).includes(emp.id);
                  return (
                    <label
                      key={emp.id}
                      className="flex cursor-pointer items-center gap-2 text-xs"
                    >
                      <Checkbox
                        checked={selected}
                        onCheckedChange={(checked) => {
                          const cur = form.getValues('assigneeIds') ?? [];
                          form.setValue(
                            'assigneeIds',
                            checked ? [...cur, emp.id] : cur.filter((id) => id !== emp.id),
                          );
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
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              <ClipboardPlus className="h-4 w-4" />
              {mutation.isPending ? 'Saving...' : editingTask ? 'Update Task' : 'Create Task'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
