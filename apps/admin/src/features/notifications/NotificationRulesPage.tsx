import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_CHANNEL_LABELS,
  NOTIFICATION_PRIORITIES,
  NOTIFICATION_RECIPIENT_TYPES,
  type NotificationRuleItem,
  type UpsertNotificationRuleInput,
} from '@revotek/shared';
import { Plus, Sliders } from 'lucide-react';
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
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { getCategoryLabel, getPriorityBadgeVariant } from './notification-helpers';

const INITIAL_RULE: UpsertNotificationRuleInput = {
  name: '',
  module: 'complaints',
  eventType: 'complaint.emergency',
  defaultPriority: 'high',
  channels: ['in_app'],
  recipientTypes: ['assigned_employee'],
  roleCodes: [],
  departmentIds: [],
  specificUserIds: [],
  escalationEnabled: false,
  escalationAfterMinutes: 240,
  escalateToRoles: ['ceo_super_admin'],
  cooldownMinutes: 0,
  isActive: true,
};

export function NotificationRulesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [formState, setFormState] = React.useState<UpsertNotificationRuleInput>(INITIAL_RULE);
  const [rolesText, setRolesText] = React.useState('');
  const [escRolesText, setEscRolesText] = React.useState('ceo_super_admin');

  const query = useQuery({
    queryKey: ['notifications', 'rules'],
    queryFn: () => apiGet<NotificationRuleItem[]>('/notifications/rules'),
  });

  const saveMutation = useMutation({
    mutationFn: (payload: UpsertNotificationRuleInput) =>
      payload.id
        ? apiPatch<NotificationRuleItem>(`/notifications/rules/${payload.id}`, payload)
        : apiPost<NotificationRuleItem>('/notifications/rules', payload),
    onSuccess: () => {
      toast.success('Notification rule saved');
      setEditorOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'rules'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const toggleChannel = (ch: UpsertNotificationRuleInput['channels'][number]) => {
    setFormState((prev) => {
      const exists = prev.channels.includes(ch);
      const next = exists ? prev.channels.filter((x) => x !== ch) : [...prev.channels, ch];
      return { ...prev, channels: next.length > 0 ? next : ['in_app'] };
    });
  };

  const toggleRecipientType = (rt: UpsertNotificationRuleInput['recipientTypes'][number]) => {
    setFormState((prev) => {
      const exists = prev.recipientTypes.includes(rt);
      return {
        ...prev,
        recipientTypes: exists
          ? prev.recipientTypes.filter((x) => x !== rt)
          : [...prev.recipientTypes, rt],
      };
    });
  };

  const columns: DataTableColumn<NotificationRuleItem>[] = [
    { key: 'name', header: 'Rule Name', render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'module', header: 'Module', render: (r) => <Badge variant="outline">{getCategoryLabel(r.module)}</Badge> },
    { key: 'eventType', header: 'Event', render: (r) => <span className="font-mono text-xs">{r.eventType}</span> },
    {
      key: 'defaultPriority',
      header: 'Priority',
      render: (r) => <Badge variant={getPriorityBadgeVariant(r.defaultPriority)}>{r.defaultPriority.toUpperCase()}</Badge>,
    },
    {
      key: 'channels',
      header: 'Channels',
      render: (r) => (
        <div className="flex flex-wrap gap-1">
          {r.channels.map((c) => (
            <Badge key={c} variant="secondary">{NOTIFICATION_CHANNEL_LABELS[c]}</Badge>
          ))}
        </div>
      ),
    },
    {
      key: 'escalationEnabled',
      header: 'Escalation',
      render: (r) => (r.escalationEnabled ? `After ${r.escalationAfterMinutes}m` : 'Off'),
    },
    {
      key: 'isActive',
      header: 'Status',
      render: (r) => <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'Active' : 'Disabled'}</Badge>,
    },
  ];

  const rowActions: DataTableRowAction<NotificationRuleItem>[] = [
    {
      label: 'Edit Rule',
      onClick: (r) => {
        setFormState({
          id: r.id,
          name: r.name,
          module: r.module,
          eventType: r.eventType,
          defaultPriority: r.defaultPriority,
          channels: r.channels,
          recipientTypes: r.recipientTypes,
          roleCodes: r.roleCodes,
          departmentIds: r.departmentIds,
          specificUserIds: r.specificUserIds,
          escalationEnabled: r.escalationEnabled,
          escalationAfterMinutes: r.escalationAfterMinutes,
          escalateToRoles: r.escalateToRoles,
          cooldownMinutes: r.cooldownMinutes,
          isActive: r.isActive,
        });
        setRolesText(r.roleCodes.join(', '));
        setEscRolesText(r.escalateToRoles.join(', '));
        setEditorOpen(true);
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notification Rules & Escalations"
        description="Configure dynamic recipients, priority levels, delivery channels, cooldowns, and escalation SLAs per ERP event."
        actions={
          <Button
            type="button"
            onClick={() => {
              setFormState(INITIAL_RULE);
              setRolesText('');
              setEscRolesText('ceo_super_admin');
              setEditorOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Create Rule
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
        searchPlaceholder="Search rules by event or module..."
        rowActions={rowActions}
        exportFilename="revotek-notification-rules"
      />

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sliders className="h-4 w-4" />
              {formState.id ? 'Edit Notification Rule' : 'New Notification Rule'}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-2 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2">
              <Label>Rule Name</Label>
              <Input
                value={formState.name}
                onChange={(e) => setFormState((s) => ({ ...s, name: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Module</Label>
              <select
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={formState.module}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, module: e.target.value as UpsertNotificationRuleInput['module'] }))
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
              />
            </div>
            <div className="space-y-1">
              <Label>Default Priority</Label>
              <select
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={formState.defaultPriority}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, defaultPriority: e.target.value as UpsertNotificationRuleInput['defaultPriority'] }))
                }
              >
                {NOTIFICATION_PRIORITIES.map((p) => (
                  <option key={p} value={p}>{p.toUpperCase()}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label>Cooldown (Minutes)</Label>
              <Input
                type="number"
                value={formState.cooldownMinutes}
                onChange={(e) => setFormState((s) => ({ ...s, cooldownMinutes: Number(e.target.value) || 0 }))}
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Delivery Channels</Label>
              <div className="flex flex-wrap gap-3">
                {NOTIFICATION_CHANNELS.map((ch) => (
                  <label key={ch} className="flex items-center gap-1.5 text-xs">
                    <Checkbox
                      checked={formState.channels.includes(ch)}
                      onCheckedChange={() => toggleChannel(ch)}
                    />
                    {NOTIFICATION_CHANNEL_LABELS[ch]}
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Dynamic Recipient Types</Label>
              <div className="flex flex-wrap gap-3">
                {NOTIFICATION_RECIPIENT_TYPES.map((rt) => (
                  <label key={rt} className="flex items-center gap-1.5 text-xs">
                    <Checkbox
                      checked={formState.recipientTypes.includes(rt)}
                      onCheckedChange={() => toggleRecipientType(rt)}
                    />
                    {rt.replace(/_/g, ' ')}
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Additional Role Codes (comma-separated)</Label>
              <Input
                value={rolesText}
                onChange={(e) => setRolesText(e.target.value)}
                placeholder="service_manager, ceo_super_admin"
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={formState.escalationEnabled}
                  onCheckedChange={(v) => setFormState((s) => ({ ...s, escalationEnabled: Boolean(v) }))}
                />
                Enable Unacknowledged Escalation
              </label>
              {formState.escalationEnabled ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label>Escalate After (Minutes)</Label>
                    <Input
                      type="number"
                      value={formState.escalationAfterMinutes}
                      onChange={(e) =>
                        setFormState((s) => ({ ...s, escalationAfterMinutes: Number(e.target.value) || 60 }))
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label>Escalate To Roles</Label>
                    <Input
                      value={escRolesText}
                      onChange={(e) => setEscRolesText(e.target.value)}
                    />
                  </div>
                </div>
              ) : null}
            </div>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <Checkbox
                checked={formState.isActive}
                onCheckedChange={(v) => setFormState((s) => ({ ...s, isActive: Boolean(v) }))}
              />
              Rule Active
            </label>
          </div>
          <DialogFooter>
            <Button
              type="button"
              disabled={saveMutation.isPending}
              onClick={() =>
                saveMutation.mutate({
                  ...formState,
                  roleCodes: rolesText.split(',').map((s) => s.trim()).filter(Boolean),
                  escalateToRoles: escRolesText.split(',').map((s) => s.trim()).filter(Boolean),
                })
              }
            >
              {saveMutation.isPending ? 'Saving...' : 'Save Rule'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
