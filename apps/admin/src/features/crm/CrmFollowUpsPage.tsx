import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createFollowUpSchema,
  FOLLOW_UP_STATUSES,
  FOLLOW_UP_TYPES,
  type CreateFollowUpInput,
  type FollowUpItem,
  type LeadItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState } from '@/components/shared/useCrudHelpers';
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
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function CrmFollowUpsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<FollowUpItem | null>(null);
  const [viewing, setViewing] = React.useState<FollowUpItem | null>(null);
  const deleteState = useConfirmDeleteState<FollowUpItem>({
    buildUrl: (r) => `/crm/follow-ups/${r.id}`,
    invalidateKeys: [['crm', 'follow-ups']],
    successTitle: 'Follow-up deleted',
  });

  const followUpsQuery = useQuery({
    queryKey: ['crm', 'follow-ups'],
    queryFn: () => apiGet<FollowUpItem[]>('/crm/follow-ups'),
  });

  const leadsQuery = useQuery({
    queryKey: ['crm', 'leads', 'lookup'],
    queryFn: () => apiGet<LeadItem[]>('/crm/leads', { page: 1, pageSize: 100 }),
  });

  const form = useForm<CreateFollowUpInput>({
    resolver: zodResolver(createFollowUpSchema) as unknown as Resolver<CreateFollowUpInput>,
    defaultValues: {
      leadId: '',
      followUpType: 'call',
      scheduledAt: new Date().toISOString().slice(0, 16),
      status: 'scheduled',
      outcome: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateFollowUpInput) =>
      editing
        ? apiPatch(`/crm/follow-ups/${editing.id}`, payload)
        : apiPost('/crm/follow-ups', payload),
    onSuccess: () => {
      toast.success(editing ? 'Follow-up updated' : 'Follow-up logged');
      setOpen(false);
      setEditing(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['crm', 'follow-ups'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const columns: DataTableColumn<FollowUpItem>[] = [
    {
      key: 'leadNumber',
      header: 'Lead',
      exportValue: (r) => `${r.leadNumber} - ${r.contactName}`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.contactName}</p>
          <p className="font-mono text-xs text-muted-foreground">{r.leadNumber}</p>
        </div>
      ),
    },
    {
      key: 'followUpType',
      header: 'Channel',
      exportValue: (r) => r.followUpType,
      render: (r) => <Badge variant="outline">{r.followUpType.replace(/_/g, ' ').toUpperCase()}</Badge>,
    },
    {
      key: 'scheduledAt',
      header: 'Scheduled',
      exportValue: (r) => r.scheduledAt,
      render: (r) => new Date(r.scheduledAt).toLocaleString(),
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => (
        <Badge variant={r.status === 'completed' ? 'success' : r.status === 'missed' ? 'destructive' : 'warning'}>
          {r.status.toUpperCase()}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="CRM Follow-ups"
        description="Schedule and log customer calls, site visits, and proposal follow-ups."
        actions={
          hasPermission('leads.update') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Log Follow-up
            </Button>
          ) : null
        }
      />

      <DataTable
        data={followUpsQuery.data?.data ?? []}
        columns={columns}
        isLoading={followUpsQuery.isLoading}
        isError={followUpsQuery.isError}
        errorMessage={followUpsQuery.error?.message}
        onRetry={() => void followUpsQuery.refetch()}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              leadId: r.leadId,
              followUpType: r.followUpType,
              scheduledAt: r.scheduledAt.slice(0, 16),
              status: r.status,
              outcome: r.outcome ?? '',
            });
            setOpen(true);
          },
          canEdit: hasPermission('leads.update'),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('leads.update'),
        }}
        exportFilename="revotek-crm-follow-ups"
        emptyTitle="No follow-ups scheduled"
        emptyDescription="Log a call, meeting, or site visit follow-up for an open lead."
      />

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setEditing(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Follow-up' : 'Log Follow-up'}</DialogTitle>
            <DialogDescription>Record scheduled or completed sales outreach.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <SelectField
              control={form.control}
              name="leadId"
              label="Lead"
              required
              options={(leadsQuery.data?.data ?? []).map((l) => ({
                label: `${l.leadNumber} — ${l.contactName}`,
                value: l.id,
              }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="followUpType"
                label="Channel"
                required
                options={FOLLOW_UP_TYPES.map((t) => ({ label: t.replace(/_/g, ' '), value: t }))}
              />
              <SelectField
                control={form.control}
                name="status"
                label="Status"
                required
                options={FOLLOW_UP_STATUSES.map((s) => ({ label: s, value: s }))}
              />
            </div>
            <TextInputField
              control={form.control}
              name="scheduledAt"
              label="Scheduled Date & Time"
              type="datetime-local"
              required
            />
            <TextareaField control={form.control} name="outcome" label="Outcome / Summary" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.leadNumber} — ${viewing.contactName}` : 'Follow-Up Details'}
        sections={
          viewing
            ? [
                {
                  title: 'Outreach Details',
                  fields: [
                    { label: 'Channel', value: viewing.followUpType.replace(/_/g, ' ') },
                    { label: 'Status', value: viewing.status },
                    { label: 'Scheduled At', value: viewing.scheduledAt.slice(0, 16).replace('T', ' ') },
                    { label: 'Assigned To', value: viewing.assignedEmployeeName },
                    { label: 'Outcome', value: viewing.outcome, span: 2 },
                  ],
                },
              ]
            : []
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(o) => !o && deleteState.setTarget(null)}
        entityName="follow-up"
        recordLabel={deleteState.target?.leadNumber ?? undefined}
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
