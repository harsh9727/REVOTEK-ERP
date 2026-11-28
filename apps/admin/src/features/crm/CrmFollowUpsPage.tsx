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
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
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
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function CrmFollowUpsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

  const followUpsQuery = useQuery({
    queryKey: ['crm', 'follow-ups'],
    queryFn: () => apiGet<FollowUpItem[]>('/crm/follow-ups'),
  });

  const leadsQuery = useQuery({
    queryKey: ['crm', 'leads', 'lookup'],
    queryFn: () => apiGet<LeadItem[]>('/crm/leads', { page: 1, pageSize: 100 }),
  });

  const form = useForm<CreateFollowUpInput>({
    resolver: zodResolver(createFollowUpSchema),
    defaultValues: {
      leadId: '',
      followUpType: 'call',
      scheduledAt: new Date().toISOString().slice(0, 16),
      status: 'scheduled',
      outcome: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateFollowUpInput) => apiPost('/crm/follow-ups', payload),
    onSuccess: () => {
      toast.success('Follow-up logged');
      setOpen(false);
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
        exportFilename="revotek-crm-follow-ups"
        emptyTitle="No follow-ups scheduled"
        emptyDescription="Log a call, meeting, or site visit follow-up for an open lead."
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Log Follow-up</DialogTitle>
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
    </div>
  );
}
