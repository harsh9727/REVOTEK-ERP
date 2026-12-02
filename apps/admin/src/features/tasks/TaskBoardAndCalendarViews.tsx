import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  COMPLAINT_SEVERITIES,
  createServiceComplaintSchema,
  type CreateServiceComplaintInput,
  type CustomerItem,
  type ElevatorItem,
  type EmployeeItem,
  type ServiceComplaintDto,
  type SiteItem,
  type TaskItem,
  type TaskStatus,
} from '@revotek/shared';
import { AlertTriangle, Calendar as CalendarIcon, Plus } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { CheckboxField, SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { apiGet, apiPost } from '@/lib/api/client';
import { formatTaskLabel, TaskPriorityBadge, TaskStatusBadge } from './TaskBadges';

const KANBAN_COLUMNS: Array<{ key: string; title: string; statuses: TaskStatus[] }> = [
  { key: 'backlog', title: 'New / Pending', statuses: ['draft', 'new', 'pending', 'reopened'] },
  { key: 'assigned', title: 'Assigned / Scheduled', statuses: ['assigned', 'accepted', 'scheduled'] },
  { key: 'active', title: 'Dispatched / In Progress', statuses: ['dispatched', 'in_progress'] },
  { key: 'blocked', title: 'On Hold / Pending Info', statuses: ['on_hold', 'pending_material', 'pending_customer'] },
  { key: 'review', title: 'Completed / Review', statuses: ['completed', 'submitted_for_review', 'approved', 'verified'] },
];

export function TaskKanbanBoard({
  tasks,
  onSelectTask,
}: {
  tasks: TaskItem[];
  onSelectTask: (taskId: string) => void;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-5">
      {KANBAN_COLUMNS.map((col) => {
        const colTasks = tasks.filter((t) => col.statuses.includes(t.status));
        return (
          <Card key={col.key} className="bg-muted/20">
            <CardHeader className="p-3 pb-2">
              <CardTitle className="flex items-center justify-between text-xs uppercase">
                <span>{col.title}</span>
                <Badge variant="secondary">{colTasks.length}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 p-2.5 pt-0 max-h-[65vh] overflow-y-auto">
              {colTasks.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">No tasks</p>
              ) : (
                colTasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTask(t.id)}
                    className="w-full rounded-md border bg-background p-2.5 text-left text-xs shadow-xs transition hover:border-primary"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono font-semibold text-primary">{t.taskNumber}</span>
                      <TaskPriorityBadge priority={t.priority} />
                    </div>
                    <p className="mt-1 font-medium line-clamp-2">{t.title}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {t.siteName ?? formatTaskLabel(t.taskType)} • Due {t.dueDate}
                    </p>
                    <div className="mt-1.5">
                      <TaskStatusBadge status={t.status} />
                    </div>
                  </button>
                ))
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export function TaskCalendarView({
  onSelectTask,
}: {
  onSelectTask: (taskId: string) => void;
}) {
  const [rangeMode, setRangeMode] = React.useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [employeeFilter, setEmployeeFilter] = React.useState('');

  const schedulesQuery = useQuery({
    queryKey: ['tasks', 'schedules', employeeFilter],
    queryFn: () =>
      apiGet<
        Array<{
          id: string;
          taskId: string;
          taskNumber: string;
          taskTitle: string;
          scheduledDate: string;
          startTime: string | null;
          siteName: string | null;
          employeeName: string | null;
          dispatchStatus: string;
        }>
      >('/tasks/schedules', {
        employeeId: employeeFilter || undefined,
      }),
  });
  const empsQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const rows = schedulesQuery.data?.data ?? [];
  const today = new Date().toISOString().slice(0, 10);
  const filteredRows = rows.filter((r) => {
    if (rangeMode === 'daily') return r.scheduledDate === today;
    if (rangeMode === 'weekly') {
      const diff = (new Date(r.scheduledDate).getTime() - new Date(today).getTime()) / 86_400_000;
      return diff >= -1 && diff <= 7;
    }
    return r.scheduledDate.slice(0, 7) === today.slice(0, 7);
  });

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <CalendarIcon className="h-4 w-4 text-primary" /> Field &amp; Task Schedule Calendar
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            {(['daily', 'weekly', 'monthly'] as const).map((m) => (
              <Button
                key={m}
                type="button"
                size="sm"
                variant={rangeMode === m ? 'default' : 'outline'}
                onClick={() => setRangeMode(m)}
              >
                {m.charAt(0).toUpperCase() + m.slice(1)}
              </Button>
            ))}
            <select
              value={employeeFilter}
              onChange={(e) => setEmployeeFilter(e.target.value)}
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
            >
              <option value="">All Employees</option>
              {(empsQuery.data?.data ?? []).map((e) => (
                <option key={e.id} value={e.id}>{e.employeeCode} - {e.fullName}</option>
              ))}
            </select>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0B2545] text-white uppercase text-[11px]">
              <tr>
                <th className="px-3 py-2.5">Visit Date</th>
                <th className="px-3 py-2.5">Time</th>
                <th className="px-3 py-2.5">Task #</th>
                <th className="px-3 py-2.5">Task &amp; Site</th>
                <th className="px-3 py-2.5">Technician</th>
                <th className="px-3 py-2.5">Dispatch Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                    No scheduled visits in this {rangeMode} window.
                  </td>
                </tr>
              ) : (
                filteredRows.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => onSelectTask(s.taskId)}
                    className="cursor-pointer hover:bg-muted/30"
                  >
                    <td className="px-3 py-2 font-mono">{s.scheduledDate}</td>
                    <td className="px-3 py-2">{s.startTime ?? 'Anytime'}</td>
                    <td className="px-3 py-2 font-mono font-semibold text-primary">{s.taskNumber}</td>
                    <td className="px-3 py-2">
                      <p className="font-medium">{s.taskTitle}</p>
                      <p className="text-muted-foreground">{s.siteName ?? '-'}</p>
                    </td>
                    <td className="px-3 py-2">{s.employeeName ?? 'Unassigned'}</td>
                    <td className="px-3 py-2">
                      <Badge variant="outline">{formatTaskLabel(s.dispatchStatus)}</Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

export function ServiceComplaintModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const customersQuery = useQuery({
    queryKey: ['customers', 'lookup'],
    enabled: open,
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });
  const sitesQuery = useQuery({
    queryKey: ['customers', 'sites', 'lookup'],
    enabled: open,
    queryFn: () => apiGet<SiteItem[]>('/customers/sites'),
  });
  const elevatorsQuery = useQuery({
    queryKey: ['customers', 'elevators', 'lookup'],
    enabled: open,
    queryFn: () => apiGet<ElevatorItem[]>('/customers/elevators'),
  });
  const empsQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    enabled: open,
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });
  const complaintsQuery = useQuery({
    queryKey: ['tasks', 'complaints'],
    enabled: open,
    queryFn: () => apiGet<ServiceComplaintDto[]>('/tasks/complaints'),
  });

  const form = useForm<CreateServiceComplaintInput>({
    resolver: zodResolver(createServiceComplaintSchema) as Resolver<CreateServiceComplaintInput>,
    defaultValues: {
      customerId: '',
      siteId: '',
      elevatorId: '',
      severity: 'emergency',
      reportedByName: '',
      reportedByPhone: '',
      complaintTitle: '',
      description: '',
      autoCreateEmergencyTask: true,
      assignedEmployeeId: '',
    },
  });

  const createMut = useMutation({
    mutationFn: (payload: CreateServiceComplaintInput) => apiPost('/tasks/complaints', payload),
    onSuccess: () => {
      toast.success('Service complaint logged & emergency task dispatched');
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['tasks', 'complaints'] });
    },
    onError: (e) => toast.error('Complaint logging failed', e.message),
  });

  const customerId = form.watch('customerId');
  const siteId = form.watch('siteId');
  const sites = (sitesQuery.data?.data ?? []).filter((s) => !customerId || s.customerId === customerId);
  const elevators = (elevatorsQuery.data?.data ?? []).filter((e) => !siteId || e.siteId === siteId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-red-700">
            <AlertTriangle className="h-4 w-4" /> Log Breakdown / Emergency Service Complaint
          </DialogTitle>
          <DialogDescription>
            Records customer complaint and immediately creates a linked Emergency/Breakdown Field Task.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={form.handleSubmit((v) => createMut.mutate(v))} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <SelectField
              control={form.control}
              name="customerId"
              label="Customer"
              required
              options={(customersQuery.data?.data ?? []).map((c) => ({ value: c.id, label: c.companyName }))}
            />
            <SelectField
              control={form.control}
              name="siteId"
              label="Building / Site"
              required
              options={sites.map((s) => ({ value: s.id, label: s.siteName }))}
            />
            <SelectField
              control={form.control}
              name="elevatorId"
              label="Elevator Unit"
              options={[
                { value: '', label: 'Select Elevator' },
                ...elevators.map((e) => ({ value: e.id, label: `${e.elevatorCode} - ${e.elevatorName}` })),
              ]}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <SelectField
              control={form.control}
              name="severity"
              label="Severity"
              options={COMPLAINT_SEVERITIES.map((s) => ({ value: s, label: s.toUpperCase() }))}
            />
            <TextInputField control={form.control} name="reportedByName" label="Reported By" required />
            <TextInputField control={form.control} name="reportedByPhone" label="Phone" required />
          </div>
          <TextInputField control={form.control} name="complaintTitle" label="Complaint Summary" required placeholder="Passengers stuck on 4th floor / Door not closing" />
          <TextareaField control={form.control} name="description" label="Detailed Issue" required />
          <div className="grid gap-3 sm:grid-cols-2 items-center">
            <SelectField
              control={form.control}
              name="assignedEmployeeId"
              label="Immediate Technician"
              options={[
                { value: '', label: 'Assign Later' },
                ...(empsQuery.data?.data ?? []).map((e) => ({ value: e.id, label: `${e.employeeCode} - ${e.fullName}` })),
              ]}
            />
            <CheckboxField control={form.control} name="autoCreateEmergencyTask" label="Auto-create Emergency Breakdown Task" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
            <Button type="submit" variant="destructive" disabled={createMut.isPending}>
              <Plus className="h-4 w-4" /> Submit Complaint &amp; Dispatch
            </Button>
          </DialogFooter>
        </form>

        {(complaintsQuery.data?.data ?? []).length > 0 ? (
          <div className="mt-4 border-t pt-3 space-y-2">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Recent Complaints</p>
            {(complaintsQuery.data?.data ?? []).slice(0, 6).map((c) => (
              <div key={c.id} className="rounded-md border p-2 text-xs flex justify-between">
                <span><strong>{c.complaintNumber}</strong> — {c.complaintTitle} ({c.siteName})</span>
                <Badge variant={c.severity === 'emergency' ? 'destructive' : 'secondary'}>
                  {c.linkedTaskNumber ?? c.status.toUpperCase()}
                </Badge>
              </div>
            ))}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
