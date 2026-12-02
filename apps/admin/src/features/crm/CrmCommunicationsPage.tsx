import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  COMMUNICATION_TYPES,
  createCrmCommunicationSchema,
  type CreateCrmCommunicationInput,
  type CrmCommunicationItem,
  type CustomerItem,
  type LeadItem,
} from '@revotek/shared';
import { MessageSquarePlus, Plus } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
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
import { formatLabel } from './CrmBadges';

export function CrmCommunicationsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

  const commsQuery = useQuery({
    queryKey: ['crm', 'communications'],
    queryFn: ({ signal }) => apiGet<CrmCommunicationItem[]>('/crm/communications', undefined, { signal }),
  });
  const leadsQuery = useQuery({
    queryKey: ['crm', 'leads', 'comm-lookup'],
    queryFn: () => apiGet<LeadItem[]>('/crm/leads', { page: 1, pageSize: 100 }),
  });
  const customersQuery = useQuery({
    queryKey: ['customers', 'comm-lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });

  const form = useForm<CreateCrmCommunicationInput>({
    resolver: zodResolver(createCrmCommunicationSchema) as unknown as Resolver<CreateCrmCommunicationInput>,
    defaultValues: {
      communicationType: 'phone_call',
      summary: '',
      outcome: '',
      nextAction: '',
      isInternal: false,
      remarks: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateCrmCommunicationInput) => apiPost('/crm/communications', payload),
    onSuccess: () => {
      toast.success('Communication logged');
      setOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['crm', 'communications'] });
    },
    onError: (err) => toast.error('Log failed', err.message),
  });

  const columns: DataTableColumn<CrmCommunicationItem>[] = [
    {
      key: 'communicationAt',
      header: 'Timestamp',
      exportValue: (r) => r.communicationAt,
      render: (r) => (
        <span className="font-mono text-xs">{r.communicationAt.slice(0, 16).replace('T', ' ')}</span>
      ),
    },
    {
      key: 'communicationType',
      header: 'Channel',
      exportValue: (r) => r.communicationType,
      render: (r) => <Badge variant="outline">{formatLabel(r.communicationType)}</Badge>,
    },
    {
      key: 'customerName',
      header: 'Lead / Customer',
      exportValue: (r) => r.customerName ?? r.leadNumber ?? '—',
      render: (r) => r.customerName || r.leadNumber || 'General Note',
    },
    {
      key: 'summary',
      header: 'Discussion & Outcome',
      exportValue: (r) => `${r.summary} (${r.outcome ?? ''})`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.summary}</p>
          {r.outcome ? <p className="text-xs text-muted-foreground">Outcome: {r.outcome}</p> : null}
        </div>
      ),
    },
    {
      key: 'authorName',
      header: 'Logged By',
      exportValue: (r) => r.authorName ?? 'Staff',
      render: (r) => r.authorName ?? 'Staff',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="CRM Communication Log"
        description="Unified audit trail of calls, WhatsApp chats, emails, site meetings, and internal sales remarks."
        actions={
          hasPermission('leads.update') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" />
              Log Communication
            </Button>
          ) : null
        }
      />

      <DataTable
        data={commsQuery.data?.data ?? []}
        columns={columns}
        isLoading={commsQuery.isLoading}
        isFetching={commsQuery.isFetching}
        onRefresh={() => void commsQuery.refetch()}
        searchPlaceholder="Search summary, lead #, customer..."
        exportFilename="revotek-crm-communications"
        emptyTitle="No communications logged yet"
        emptyDescription="Record client calls, WhatsApp updates, and negotiation summaries here."
        emptyAction={
          hasPermission('leads.update') ? (
            <Button type="button" size="sm" onClick={() => setOpen(true)}>
              <MessageSquarePlus className="h-4 w-4" />
              Log Entry
            </Button>
          ) : null
        }
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Log Client Communication</DialogTitle>
            <DialogDescription>Record an interaction against a lead or customer profile.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => createMutation.mutate(v))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="communicationType"
                label="Channel"
                required
                options={COMMUNICATION_TYPES.map((t) => ({ label: formatLabel(t), value: t }))}
              />
              <SelectField
                control={form.control}
                name="leadId"
                label="Lead (Optional)"
                options={(leadsQuery.data?.data ?? []).map((l) => ({
                  label: `${l.leadNumber} — ${l.contactName}`,
                  value: l.id,
                }))}
              />
              <SelectField
                control={form.control}
                name="customerId"
                label="Customer (Optional)"
                options={(customersQuery.data?.data ?? []).map((c) => ({
                  label: `${c.customerCode} — ${c.companyName}`,
                  value: c.id,
                }))}
              />
              <TextInputField control={form.control} name="nextAction" label="Next Action" />
              <div className="sm:col-span-2">
                <TextareaField control={form.control} name="summary" label="Discussion Summary" required />
              </div>
              <div className="sm:col-span-2">
                <TextInputField control={form.control} name="outcome" label="Outcome / Client Sentiment" />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Save Log</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
