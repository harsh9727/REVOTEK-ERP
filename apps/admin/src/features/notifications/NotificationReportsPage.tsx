import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_PRIORITIES,
  NOTIFICATION_REPORT_TYPES,
  type NotificationReportDataset,
  type NotificationReportType,
} from '@revotek/shared';
import { FileDown } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiGet, apiGetBlob } from '@/lib/api/client';
import { getCategoryLabel } from './notification-helpers';

const REPORT_LABELS: Record<NotificationReportType, string> = {
  daily_notifications: 'Daily Notification Report',
  monthly_notifications: 'Monthly Notification Report',
  module_wise: 'Module-wise Notification Report',
  employee_wise: 'Employee-wise Notification Report',
  priority_wise: 'Priority-wise Notification Report',
  channel_delivery: 'Channel-wise Delivery Report',
  read_vs_unread: 'Read vs Unread Report',
  failed_notifications: 'Failed Notification Report',
  pending_notifications: 'Pending Notification Report',
  scheduled_notifications: 'Scheduled Notification Report',
  reminder_history: 'Reminder History Report',
  activity_log: 'Notification Activity Log',
};

export function NotificationReportsPage() {
  const { toast } = useToast();
  const [reportType, setReportType] = React.useState<NotificationReportType>('daily_notifications');
  const [moduleFilter, setModuleFilter] = React.useState('');
  const [priorityFilter, setPriorityFilter] = React.useState('');
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');

  const buildQueryString = () => {
    const p = new URLSearchParams({ reportType });
    if (moduleFilter) p.set('module', moduleFilter);
    if (priorityFilter) p.set('priority', priorityFilter);
    if (fromDate) p.set('fromDate', fromDate);
    if (toDate) p.set('toDate', toDate);
    return p.toString();
  };

  const query = useQuery({
    queryKey: ['notifications', 'reports', reportType, moduleFilter, priorityFilter, fromDate, toDate],
    queryFn: () => apiGet<NotificationReportDataset>(`/notifications/reports?${buildQueryString()}`),
  });

  const handleDownloadPdf = async () => {
    try {
      const { blob, filename } = await apiGetBlob(`/notifications/reports/pdf?${buildQueryString()}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || `revotek-${reportType}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error('PDF export failed', err instanceof Error ? err.message : 'Try again.');
    }
  };

  const dataset = query.data?.data;
  const tableRows = React.useMemo(
    () => (dataset?.rows ?? []).map((row, idx) => ({ id: `rep-${idx}`, ...row })),
    [dataset],
  );

  const columns: DataTableColumn<Record<string, string | number> & { id: string }>[] = (
    dataset?.columns ?? []
  ).map((c) => ({
    key: c.key,
    header: c.header,
    exportValue: (r) => r[c.key],
    render: (r) => <span>{String(r[c.key] ?? '—')}</span>,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notification Reports"
        description="Analyze delivery volume, channel performance, failures, reminders, and export to PDF, Excel, or CSV."
        actions={
          <Button type="button" variant="outline" onClick={() => void handleDownloadPdf()}>
            <FileDown className="h-4 w-4" /> Export PDF
          </Button>
        }
      />

      <Card>
        <CardContent className="grid gap-3 pt-4 sm:grid-cols-5">
          <div className="space-y-1 sm:col-span-2">
            <Label>Report Type</Label>
            <select
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={reportType}
              onChange={(e) => setReportType(e.target.value as NotificationReportType)}
            >
              {NOTIFICATION_REPORT_TYPES.map((rt) => (
                <option key={rt} value={rt}>{REPORT_LABELS[rt]}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label>Module</Label>
            <select
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={moduleFilter}
              onChange={(e) => setModuleFilter(e.target.value)}
            >
              <option value="">All Modules</option>
              {NOTIFICATION_CATEGORIES.map((c) => (
                <option key={c} value={c}>{getCategoryLabel(c)}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label>Priority</Label>
            <select
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
            >
              <option value="">All Priorities</option>
              {NOTIFICATION_PRIORITIES.map((p) => (
                <option key={p} value={p}>{p.toUpperCase()}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label>From</Label>
              <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>To</Label>
              <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
            </div>
          </div>
        </CardContent>
      </Card>

      <DataTable
        data={tableRows}
        columns={columns}
        isLoading={query.isLoading}
        isError={query.isError}
        errorMessage={query.error?.message}
        onRetry={() => void query.refetch()}
        exportFilename={`revotek-${reportType}`}
      />
    </div>
  );
}
