import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_PRIORITIES,
  NOTIFICATION_SCHEDULE_TYPES,
  type NotificationJobRunItem,
  type NotificationScheduleItem,
  type UpsertNotificationScheduleInput,
} from '@revotek/shared';
import { CalendarClock, Play, Plus } from 'lucide-react';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { getCategoryLabel, getPriorityBadgeVariant } from './notification-helpers';

export function NotificationSchedulesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [formState, setFormState] = React.useState<UpsertNotificationScheduleInput>({
    name: '',
    module: 'amc',
    eventType: 'amc.reminder',
    scheduleType: 'recurring',
    priority: 'medium',
    channels: ['in_app'],
    recipientRoleCodes: ['service_manager'],
    recipientUserIds: [],
    title: '',
    message: '',
    actionPath: '/amc/renewals',
    timezone: 'Asia/Kolkata',
    nextRunAt: new Date(Date.now() + 3_600_000).toISOString(),
    intervalMinutes: 1440,
    isPaused: false,
  });

  const schedulesQuery = useQuery({
    queryKey: ['notifications', 'schedules'],
    queryFn: () => apiGet<NotificationScheduleItem[]>('/notifications/schedules'),
  });

  const jobRunsQuery = useQuery({
    queryKey: ['notifications', 'job-runs'],
    queryFn: () => apiGet<NotificationJobRunItem[]>('/notifications/job-runs'),
  });

  const saveMutation = useMutation({
    mutationFn: (payload: UpsertNotificationScheduleInput) =>
      apiPost<NotificationScheduleItem>('/notifications/schedules', payload),
    onSuccess: () => {
      toast.success('Schedule created');
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const pauseMutation = useMutation({
    mutationFn: ({ id, isPaused }: { id: string; isPaused: boolean }) =>
      apiPatch(`/notifications/schedules/${id}/pause`, { isPaused }),
    onSuccess: () => {
      toast.success('Schedule updated');
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'schedules'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const runNowMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/notifications/schedules/${id}/run-now`, {}),
    onSuccess: () => {
      toast.success('Scheduled notification dispatched');
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err) => toast.error('Run failed', err.message),
  });

  const columns: DataTableColumn<NotificationScheduleItem>[] = [
    { key: 'name', header: 'Schedule', render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'module', header: 'Module', render: (r) => <Badge variant="outline">{getCategoryLabel(r.module)}</Badge> },
    { key: 'scheduleType', header: 'Type', render: (r) => r.scheduleType.replace(/_/g, ' ').toUpperCase() },
    {
      key: 'priority',
      header: 'Priority',
      render: (r) => <Badge variant={getPriorityBadgeVariant(r.priority)}>{r.priority.toUpperCase()}</Badge>,
    },
    { key: 'nextRunAt', header: 'Next Run', render: (r) => <span className="font-mono text-xs">{r.nextRunAt.slice(0, 16)}</span> },
    { key: 'timezone', header: 'TZ', render: (r) => r.timezone },
    {
      key: 'isPaused',
      header: 'Status',
      render: (r) => <Badge variant={r.isPaused ? 'secondary' : 'success'}>{r.isPaused ? 'Paused' : 'Active'}</Badge>,
    },
  ];

  const rowActions: DataTableRowAction<NotificationScheduleItem>[] = [
    { label: 'Run Now', onClick: (r) => runNowMutation.mutate(r.id) },
    {
      label: 'Pause / Resume',
      onClick: (r) => pauseMutation.mutate({ id: r.id, isPaused: !r.isPaused }),
    },
  ];

  const jobColumns: DataTableColumn<NotificationJobRunItem>[] = [
    { key: 'jobType', header: 'Job Type', render: (r) => <span className="font-mono text-xs">{r.jobType}</span> },
    {
      key: 'status',
      header: 'Outcome',
      render: (r) => (
        <Badge variant={r.status === 'completed' ? 'success' : r.status === 'failed' ? 'destructive' : 'secondary'}>
          {r.status.toUpperCase()}
        </Badge>
      ),
    },
    { key: 'createdCount', header: 'Created', render: (r) => String(r.createdCount) },
    { key: 'failureCount', header: 'Failures', render: (r) => String(r.failureCount) },
    { key: 'startedAt', header: 'Started At', render: (r) => <span className="font-mono text-xs">{r.startedAt.slice(0, 19)}</span> },
    { key: 'errorSummary', header: 'Notes', render: (r) => r.errorSummary ?? '—' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scheduled Notifications & Reminder Engine"
        description="Persistent recurring reminders, scheduled broadcasts, escalation sweeps, and background job execution logs."
        actions={
          <Button type="button" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Schedule Notification
          </Button>
        }
      />

      <DataTable
        data={Array.isArray(schedulesQuery.data?.data) ? schedulesQuery.data.data : []}
        columns={columns}
        isLoading={schedulesQuery.isLoading}
        isError={schedulesQuery.isError}
        errorMessage={schedulesQuery.error?.message}
        onRetry={() => void schedulesQuery.refetch()}
        searchPlaceholder="Search scheduled notifications..."
        rowActions={rowActions}
        exportFilename="revotek-notification-schedules"
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarClock className="h-4 w-4 text-primary" /> Background Job Execution Logs
          </CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable
            data={Array.isArray(jobRunsQuery.data?.data) ? jobRunsQuery.data.data : []}
            columns={jobColumns}
            isLoading={jobRunsQuery.isLoading}
            searchPlaceholder="Filter job execution logs..."
            exportFilename="revotek-notification-job-runs"
          />
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Scheduled Notification</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label>Schedule Name</Label>
              <Input
                value={formState.name}
                onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
                placeholder="Weekly AMC Renewal Digest"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Module</Label>
                <select
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={formState.module}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, module: e.target.value as UpsertNotificationScheduleInput['module'] }))
                  }
                >
                  {NOTIFICATION_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{getCategoryLabel(c)}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Schedule Type</Label>
                <select
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={formState.scheduleType}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, scheduleType: e.target.value as UpsertNotificationScheduleInput['scheduleType'] }))
                  }
                >
                  {NOTIFICATION_SCHEDULE_TYPES.map((t) => (
                    <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Priority</Label>
                <select
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={formState.priority}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, priority: e.target.value as UpsertNotificationScheduleInput['priority'] }))
                  }
                >
                  {NOTIFICATION_PRIORITIES.map((p) => (
                    <option key={p} value={p}>{p.toUpperCase()}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Interval (Minutes)</Label>
                <Input
                  type="number"
                  value={formState.intervalMinutes ?? 1440}
                  onChange={(e) => setFormState((s) => ({ ...s, intervalMinutes: Number(e.target.value) || 60 }))}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Notification Title</Label>
              <Input
                value={formState.title}
                onChange={(e) => setFormState((s) => ({ ...s, title: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Message</Label>
              <Textarea
                rows={3}
                value={formState.message}
                onChange={(e) => setFormState((s) => ({ ...s, message: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" disabled={saveMutation.isPending} onClick={() => saveMutation.mutate(formState)}>
              <Play className="h-4 w-4" /> {saveMutation.isPending ? 'Saving...' : 'Create Schedule'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
