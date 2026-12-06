import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  REPORT_EXPORT_FORMATS,
  REPORT_SCHEDULE_FREQUENCIES,
  type ReportDefinitionItem,
  type ReportExportFormat,
  type ReportScheduleFrequency,
  type ReportScheduleItem,
} from '@revotek/shared';
import { CalendarClock, Pause, Play, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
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
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { apiDelete, apiGet, apiPost } from '@/lib/api/client';

type ScheduleRow = ReportScheduleItem & Record<string, unknown>;

interface FilterUsersData {
  users: Array<{ id: string; name: string; email: string }>;
}

export function ScheduledReportsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [createOpen, setCreateOpen] = React.useState(false);
  const [name, setName] = React.useState('');
  const [reportId, setReportId] = React.useState('');
  const [frequency, setFrequency] = React.useState<ReportScheduleFrequency>('weekly');
  const [executionTime, setExecutionTime] = React.useState('08:30');
  const [dayOfWeek, setDayOfWeek] = React.useState<string>('1');
  const [dayOfMonth, setDayOfMonth] = React.useState<string>('1');
  const [exportFormat, setExportFormat] = React.useState<ReportExportFormat>('pdf');
  const [recipientUserId, setRecipientUserId] = React.useState('');
  const [externalEmail, setExternalEmail] = React.useState('');

  const schedulesQuery = useQuery({
    queryKey: ['reports', 'schedules'],
    queryFn: () => apiGet<ReportScheduleItem[]>('/reports/schedules'),
  });

  const libraryQuery = useQuery({
    queryKey: ['reports', 'library', 'all-for-sched'],
    queryFn: () => apiGet<ReportDefinitionItem[]>('/reports/library', { pageSize: 200 }),
  });

  const usersQuery = useQuery({
    queryKey: ['reports', 'filter-options'],
    queryFn: () => apiGet<FilterUsersData>('/reports/filter-options'),
  });

  const createMutation = useMutation({
    mutationFn: () => {
      const recipients: Array<{
        recipientType: 'user' | 'external_email';
        userId?: string;
        email?: string;
      }> = [];
      if (recipientUserId) {
        recipients.push({ recipientType: 'user', userId: recipientUserId });
      }
      if (externalEmail.trim()) {
        recipients.push({ recipientType: 'external_email', email: externalEmail.trim() });
      }
      return apiPost<ReportScheduleItem>('/reports/schedules', {
        reportId,
        name: name.trim(),
        frequency,
        executionTime,
        dayOfWeek: frequency === 'weekly' ? Number(dayOfWeek) : undefined,
        dayOfMonth:
          frequency === 'monthly' || frequency === 'quarterly' || frequency === 'yearly'
            ? Number(dayOfMonth)
            : undefined,
        timezone: 'Asia/Kolkata',
        exportFormat,
        isEnabled: true,
        recipients,
      });
    },
    onSuccess: () => {
      toast.success('Scheduled report created');
      setCreateOpen(false);
      setName('');
      setExternalEmail('');
      void queryClient.invalidateQueries({ queryKey: ['reports', 'schedules'] });
    },
    onError: (err) => {
      toast.error('Failed to create schedule', err.message);
    },
  });

  const togglePauseMutation = useMutation({
    mutationFn: ({ id, pause }: { id: string; pause: boolean }) =>
      apiPost<ReportScheduleItem>(`/reports/schedules/${id}/${pause ? 'pause' : 'resume'}`),
    onSuccess: () => {
      toast.success('Schedule state updated');
      void queryClient.invalidateQueries({ queryKey: ['reports', 'schedules'] });
    },
    onError: (err) => toast.error('Action failed', err.message),
  });

  const runNowMutation = useMutation({
    mutationFn: (id: string) =>
      apiPost<{ deliveredTo: number; status: string }>(`/reports/schedules/${id}/run-now`),
    onSuccess: (res) => {
      toast.success(
        'Scheduled run finished',
        `Status: ${res.data.status} (delivered to ${res.data.deliveredTo} recipients)`,
      );
      void queryClient.invalidateQueries({ queryKey: ['reports', 'schedules'] });
    },
    onError: (err) => toast.error('Manual run failed', err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiDelete(`/reports/schedules/${id}`),
    onSuccess: () => {
      toast.info('Schedule deleted');
      void queryClient.invalidateQueries({ queryKey: ['reports', 'schedules'] });
    },
  });

  const rows: ScheduleRow[] = React.useMemo(
    () => (schedulesQuery.data?.data ?? []).map((r) => ({ ...r })),
    [schedulesQuery.data?.data],
  );

  const columns: DataTableColumn<ScheduleRow>[] = [
    {
      key: 'name',
      header: 'Schedule',
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.name}</p>
          <p className="text-xs text-muted-foreground">
            {r.reportCode} • {r.reportName}
          </p>
        </div>
      ),
    },
    {
      key: 'frequency',
      header: 'Cadence',
      render: (r) => (
        <div className="text-xs">
          <Badge variant="outline" className="mr-1.5">
            {r.frequency.toUpperCase()}
          </Badge>
          <span>
            {r.executionTime} ({r.timezone})
          </span>
        </div>
      ),
    },
    {
      key: 'exportFormat',
      header: 'Format',
      render: (r) => <Badge variant="secondary">{r.exportFormat.toUpperCase()}</Badge>,
    },
    {
      key: 'recipients',
      header: 'Recipients',
      render: (r) => (
        <span className="text-xs">
          {r.recipients.map((rec) => rec.userName || rec.email).filter(Boolean).join(', ') || '—'}
        </span>
      ),
    },
    {
      key: 'nextRunAt',
      header: 'Next Run',
      render: (r) => (
        <span className="text-xs">
          {r.nextRunAt ? new Date(r.nextRunAt).toLocaleString() : '—'}
        </span>
      ),
    },
    {
      key: 'lastStatus',
      header: 'Last Status',
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1">
          <Badge
            variant={
              r.isPaused
                ? 'warning'
                : r.lastStatus === 'failed'
                  ? 'destructive'
                  : 'success'
            }
          >
            {r.isPaused ? 'PAUSED' : (r.lastStatus ?? 'ACTIVE').toUpperCase()}
          </Badge>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scheduled Reports"
        description="Automate recurring PDF, Excel, and CSV report delivery to authorized ERP users via email."
        actions={
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => void schedulesQuery.refetch()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </Button>
            <Button type="button" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Schedule
            </Button>
          </div>
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        isLoading={schedulesQuery.isLoading}
        isError={schedulesQuery.isError}
        errorMessage={schedulesQuery.error?.message}
        onRetry={() => void schedulesQuery.refetch()}
        exportFilename="revotek-scheduled-reports"
        renderRowActions={(row) => (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              title="Run Now / Retry"
              disabled={runNowMutation.isPending}
              onClick={() => runNowMutation.mutate(row.id)}
            >
              <Play className="h-3.5 w-3.5 text-primary" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              title={row.isPaused ? 'Resume Schedule' : 'Pause Schedule'}
              onClick={() => togglePauseMutation.mutate({ id: row.id, pause: !row.isPaused })}
            >
              <Pause className="h-3.5 w-3.5 text-amber-600" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              title="Delete Schedule"
              onClick={() => deleteMutation.mutate(row.id)}
            >
              <Trash2 className="h-3.5 w-3.5 text-destructive" />
            </Button>
          </div>
        )}
        emptyTitle="No scheduled reports configured"
        emptyDescription="Click 'New Schedule' to automate weekly or monthly report emails."
      />

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-primary" />
              Create Scheduled Report
            </DialogTitle>
            <DialogDescription>
              Reports execute with your live RBAC scope and deliver formatted file attachments.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <label className="text-xs font-medium">Schedule Name *</label>
              <Input
                placeholder="e.g. Weekly Monday Executive AMC Summary"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Target Report *</label>
              <Select value={reportId} onValueChange={setReportId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a report..." />
                </SelectTrigger>
                <SelectContent>
                  {(libraryQuery.data?.data ?? []).map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.code} — {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Frequency</label>
                <Select
                  value={frequency}
                  onValueChange={(v) => setFrequency(v as ReportScheduleFrequency)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REPORT_SCHEDULE_FREQUENCIES.map((f) => (
                      <SelectItem key={f} value={f}>
                        {f.toUpperCase()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Time (IST)</label>
                <Input
                  type="time"
                  value={executionTime}
                  onChange={(e) => setExecutionTime(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Format</label>
                <Select
                  value={exportFormat}
                  onValueChange={(v) => setExportFormat(v as ReportExportFormat)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REPORT_EXPORT_FORMATS.map((f) => (
                      <SelectItem key={f} value={f}>
                        {f.toUpperCase()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {frequency === 'weekly' ? (
              <div className="space-y-1">
                <label className="text-xs font-medium">Day of Week</label>
                <Select value={dayOfWeek} onValueChange={setDayOfWeek}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">Monday</SelectItem>
                    <SelectItem value="2">Tuesday</SelectItem>
                    <SelectItem value="3">Wednesday</SelectItem>
                    <SelectItem value="4">Thursday</SelectItem>
                    <SelectItem value="5">Friday</SelectItem>
                    <SelectItem value="6">Saturday</SelectItem>
                    <SelectItem value="0">Sunday</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            {frequency === 'monthly' || frequency === 'quarterly' || frequency === 'yearly' ? (
              <div className="space-y-1">
                <label className="text-xs font-medium">Day of Month (1 - 28)</label>
                <Input
                  type="number"
                  min={1}
                  max={28}
                  value={dayOfMonth}
                  onChange={(e) => setDayOfMonth(e.target.value)}
                />
              </div>
            ) : null}

            <div className="space-y-1">
              <label className="text-xs font-medium">Internal Recipient (ERP User)</label>
              <Select value={recipientUserId} onValueChange={setRecipientUserId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose user..." />
                </SelectTrigger>
                <SelectContent>
                  {(usersQuery.data?.data?.users ?? []).map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name} ({u.email})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium">
                External Email (optional, disabled for confidential reports)
              </label>
              <Input
                type="email"
                placeholder="executive@example.com"
                value={externalEmail}
                onChange={(e) => setExternalEmail(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={
                name.trim().length < 3 ||
                !reportId ||
                (!recipientUserId && !externalEmail.trim()) ||
                createMutation.isPending
              }
              onClick={() => createMutation.mutate()}
            >
              {createMutation.isPending ? 'Saving...' : 'Create Schedule'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
