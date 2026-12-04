import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_CHANNEL_LABELS,
  NOTIFICATION_LANGUAGES,
  TEMPLATE_DYNAMIC_VARIABLES,
  type NotificationTemplateItem,
  type UpsertNotificationTemplateInput,
} from '@revotek/shared';
import { Eye, FileText, Plus, Send } from 'lucide-react';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import { getCategoryLabel } from './notification-helpers';

const INITIAL_FORM: UpsertNotificationTemplateInput = {
  templateKey: '',
  name: '',
  module: 'task',
  eventType: 'task.assigned',
  channel: 'email',
  language: 'en',
  subject: '',
  body: '',
  variables: [],
  isActive: true,
};

export function NotificationTemplatesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [previewContent, setPreviewContent] = React.useState<{ subject: string; text: string } | null>(null);
  const [formState, setFormState] = React.useState<UpsertNotificationTemplateInput>(INITIAL_FORM);

  const query = useQuery({
    queryKey: ['notifications', 'templates'],
    queryFn: () => apiGet<NotificationTemplateItem[]>('/notifications/templates'),
  });

  const saveMutation = useMutation({
    mutationFn: (payload: UpsertNotificationTemplateInput) =>
      payload.id
        ? apiPatch<NotificationTemplateItem>(`/notifications/templates/${payload.id}`, payload)
        : apiPost<NotificationTemplateItem>('/notifications/templates', payload),
    onSuccess: () => {
      toast.success('Template saved');
      setEditorOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'templates'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const previewMutation = useMutation({
    mutationFn: (tpl: { subject: string; body: string }) =>
      apiPost<{ subject: string; text: string; html: string }>('/notifications/templates/preview', {
        subject: tpl.subject,
        body: tpl.body,
        variables: {
          employee_name: 'Rajesh Patel',
          customer_name: 'Skyline Residency',
          task_title: 'Quarterly PM Elevator #2',
          invoice_number: 'INV-2026-0041',
          invoice_amount: '28,500.00',
          due_date: '2026-12-15',
          site_name: 'Tower B',
          building_name: 'Wing East',
          elevator_number: 'ELV-02',
          technician_name: 'Amit Shah',
          approval_status: 'APPROVED',
          action_url: '/tasks/my',
        },
      }),
    onSuccess: (res) => {
      if (res.data) {
        setPreviewContent({ subject: res.data.subject, text: res.data.text });
        setPreviewOpen(true);
      }
    },
    onError: (err) => toast.error('Preview failed', err.message),
  });

  const testSendMutation = useMutation({
    mutationFn: (templateId: string) =>
      apiPost<{ ok: boolean; failureReason?: string }>('/notifications/templates/test-send', {
        templateId,
        variables: {
          employee_name: 'Test User',
          task_title: 'Template Test Alert',
          priority: 'HIGH',
          due_date: '2026-12-15',
          action_url: '/notifications',
        },
      }),
    onSuccess: (res) => {
      if (res.data?.ok) toast.success('Test notification sent');
      else toast.warning('Provider returned failure', res.data?.failureReason ?? 'Not configured');
    },
    onError: (err) => toast.error('Test failed', err.message),
  });

  const columns: DataTableColumn<NotificationTemplateItem>[] = [
    { key: 'name', header: 'Template Name', render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'module', header: 'Module', render: (r) => <Badge variant="outline">{getCategoryLabel(r.module)}</Badge> },
    { key: 'eventType', header: 'Event Type', render: (r) => <span className="font-mono text-xs">{r.eventType}</span> },
    { key: 'channel', header: 'Channel', render: (r) => NOTIFICATION_CHANNEL_LABELS[r.channel] },
    { key: 'language', header: 'Language', render: (r) => r.language.toUpperCase() },
    {
      key: 'isActive',
      header: 'Status',
      render: (r) => <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'Active' : 'Disabled'}</Badge>,
    },
  ];

  const rowActions: DataTableRowAction<NotificationTemplateItem>[] = [
    {
      label: 'Edit',
      onClick: (r) => {
        setFormState({
          id: r.id,
          templateKey: r.templateKey,
          name: r.name,
          module: r.module,
          eventType: r.eventType,
          channel: r.channel,
          language: r.language,
          subject: r.subject,
          body: r.body,
          variables: r.variables,
          isActive: r.isActive,
        });
        setEditorOpen(true);
      },
    },
    { label: 'Preview', onClick: (r) => previewMutation.mutate({ subject: r.subject, body: r.body }) },
    { label: 'Test Send', onClick: (r) => testSendMutation.mutate(r.id) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notification Templates"
        description="Manage multilingual (English & Gujarati) Email, In-App, WhatsApp, SMS, and Push message templates with dynamic variables."
        actions={
          <Button
            type="button"
            onClick={() => {
              setFormState(INITIAL_FORM);
              setEditorOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Create Template
          </Button>
        }
      />

      <DataTable
        data={Array.isArray(query.data?.data) ? query.data.data : []}
        columns={columns}
        isLoading={query.isLoading}
        isError={query.isError}
        errorMessage={query.error?.message}
        onRetry={() => void query.refetch()}
        searchPlaceholder="Search templates by name or event..."
        rowActions={rowActions}
        exportFilename="revotek-notification-templates"
      />

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-4 w-4" />
              {formState.id ? 'Edit Notification Template' : 'New Notification Template'}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Template Name</Label>
              <Input
                value={formState.name}
                onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
                placeholder="Task Assigned"
              />
            </div>
            <div className="space-y-1">
              <Label>Template Key</Label>
              <Input
                value={formState.templateKey}
                onChange={(e) => setFormState((s) => ({ ...s, templateKey: e.target.value }))}
                placeholder="task.assigned"
              />
            </div>
            <div className="space-y-1">
              <Label>Module</Label>
              <select
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={formState.module}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, module: e.target.value as UpsertNotificationTemplateInput['module'] }))
                }
              >
                {NOTIFICATION_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{getCategoryLabel(c)}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Event Type</Label>
              <Input
                value={formState.eventType}
                onChange={(e) => setFormState((s) => ({ ...s, eventType: e.target.value }))}
                placeholder="task.assigned"
              />
            </div>
            <div className="space-y-1">
              <Label>Channel</Label>
              <select
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={formState.channel}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, channel: e.target.value as UpsertNotificationTemplateInput['channel'] }))
                }
              >
                {NOTIFICATION_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>{NOTIFICATION_CHANNEL_LABELS[ch]}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Language</Label>
              <select
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={formState.language}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, language: e.target.value as UpsertNotificationTemplateInput['language'] }))
                }
              >
                {NOTIFICATION_LANGUAGES.map((l) => (
                  <option key={l} value={l}>{l === 'en' ? 'English (EN)' : 'Gujarati (GU)'}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Subject / Title</Label>
              <Input
                value={formState.subject}
                onChange={(e) => setFormState((s) => ({ ...s, subject: e.target.value }))}
                placeholder="New Task Assigned: {{task_title}}"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Message Body</Label>
              <Textarea
                rows={5}
                value={formState.body}
                onChange={(e) => setFormState((s) => ({ ...s, body: e.target.value }))}
              />
              <div className="flex flex-wrap gap-1 pt-1">
                {TEMPLATE_DYNAMIC_VARIABLES.map((v) => (
                  <button
                    key={v}
                    type="button"
                    className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] hover:bg-accent"
                    onClick={() => setFormState((s) => ({ ...s, body: `${s.body}${v}` }))}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <Checkbox
                checked={formState.isActive}
                onCheckedChange={(v) => setFormState((s) => ({ ...s, isActive: Boolean(v) }))}
              />
              Template Active
            </label>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => previewMutation.mutate({ subject: formState.subject, body: formState.body })}
            >
              <Eye className="h-4 w-4" /> Preview
            </Button>
            <Button
              type="button"
              disabled={saveMutation.isPending}
              onClick={() => saveMutation.mutate(formState)}
            >
              <Send className="h-4 w-4" /> {saveMutation.isPending ? 'Saving...' : 'Save Template'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Safe Template Preview</DialogTitle>
          </DialogHeader>
          {previewContent ? (
            <div className="space-y-3 py-2 text-sm">
              <div className="rounded border border-border bg-muted/40 p-2 font-semibold">
                {previewContent.subject || '(No subject)'}
              </div>
              <pre className="whitespace-pre-wrap rounded border border-border bg-card p-3 font-sans text-xs">
                {previewContent.text}
              </pre>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
