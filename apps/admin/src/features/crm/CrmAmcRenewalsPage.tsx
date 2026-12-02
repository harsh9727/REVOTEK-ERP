import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AMC_OPPORTUNITY_STATUSES,
  createAmcOpportunitySchema,
  type AmcOpportunityItem,
  type AmcOpportunityStatus,
  type CreateAmcOpportunityInput,
  type CustomerItem,
  type EmployeeItem,
} from '@revotek/shared';
import { Plus, RefreshCw, ShieldCheck } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { DatePickerField, SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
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
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { AMC_OPP_BADGE, formatLabel, INR_FORMATTER } from './CrmBadges';

export function CrmAmcRenewalsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

  const oppsQuery = useQuery({
    queryKey: ['crm', 'amc-opportunities'],
    queryFn: ({ signal }) => apiGet<AmcOpportunityItem[]>('/crm/amc-opportunities', undefined, { signal }),
  });
  const customersQuery = useQuery({
    queryKey: ['customers', 'amc-opp-lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });
  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'amc-opp-lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const form = useForm<CreateAmcOpportunityInput>({
    resolver: zodResolver(createAmcOpportunitySchema) as unknown as Resolver<CreateAmcOpportunityInput>,
    defaultValues: {
      customerId: '',
      proposedAmcType: 'comprehensive',
      elevatorsCount: 1,
      expectedAmount: 24000,
      status: 'upcoming_expiry',
      currentExpiryDate: '',
      nextFollowUpDate: '',
      notes: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateAmcOpportunityInput) => apiPost('/crm/amc-opportunities', payload),
    onSuccess: () => {
      toast.success('AMC opportunity created');
      setOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['crm', 'amc-opportunities'] });
    },
    onError: (err) => toast.error('Create failed', err.message),
  });

  const syncMutation = useMutation({
    mutationFn: () => apiPost<{ created: number }>('/crm/amc-opportunities/sync'),
    onSuccess: (res) => {
      toast.success(`Synced expiring contracts`, `${res.data.created} new AMC renewal opportunity(ies) added.`);
      void queryClient.invalidateQueries({ queryKey: ['crm', 'amc-opportunities'] });
    },
    onError: (err) => toast.error('Sync failed', err.message),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: AmcOpportunityStatus }) =>
      apiPatch(`/crm/amc-opportunities/${id}`, { status }),
    onSuccess: () => {
      toast.success('Renewal status updated');
      void queryClient.invalidateQueries({ queryKey: ['crm', 'amc-opportunities'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const columns: DataTableColumn<AmcOpportunityItem>[] = [
    {
      key: 'opportunityNumber',
      header: 'AMC Opp #',
      exportValue: (r) => r.opportunityNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.opportunityNumber}</span>,
    },
    {
      key: 'customerName',
      header: 'Customer & Site',
      exportValue: (r) => `${r.customerName} (${r.siteName ?? ''})`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.customerName}</p>
          <p className="text-xs text-muted-foreground">
            {r.siteName ?? 'All Sites'} • {r.elevatorsCount} lifts • {formatLabel(r.proposedAmcType)}
          </p>
        </div>
      ),
    },
    {
      key: 'currentExpiryDate',
      header: 'Expiry Date',
      exportValue: (r) => r.currentExpiryDate ?? '—',
      render: (r) => r.currentExpiryDate ?? 'New Pitch',
    },
    {
      key: 'expectedAmount',
      header: 'Expected Value',
      exportValue: (r) => r.expectedAmount,
      render: (r) => INR_FORMATTER.format(Number(r.expectedAmount || 0)),
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => <Badge variant={AMC_OPP_BADGE[r.status]}>{formatLabel(r.status)}</Badge>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="AMC Opportunities & Contract Renewals"
        description="Convert non-AMC buildings and track upcoming AMC contract expiries 30–60 days ahead."
        actions={
          <div className="flex flex-wrap gap-2">
            {hasPermission('leads.update') ? (
              <Button type="button" variant="outline" onClick={() => syncMutation.mutate()} disabled={syncMutation.isPending}>
                <RefreshCw className={`h-4 w-4 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
                Sync Expiring AMCs
              </Button>
            ) : null}
            {hasPermission('leads.create') ? (
              <Button type="button" onClick={() => setOpen(true)}>
                <Plus className="h-4 w-4" />
                New AMC Pitch
              </Button>
            ) : null}
          </div>
        }
      />

      <DataTable
        data={oppsQuery.data?.data ?? []}
        columns={columns}
        isLoading={oppsQuery.isLoading}
        isFetching={oppsQuery.isFetching}
        onRefresh={() => void oppsQuery.refetch()}
        searchPlaceholder="Search customer, AMC opp #..."
        exportFilename="revotek-crm-amc-renewals"
        crudActions={{
          extraActions: hasPermission('leads.update')
            ? [
                {
                  label: 'Quotation Sent',
                  onClick: (r) => statusMutation.mutate({ id: r.id, status: 'amc_quotation' }),
                  disabled: (r) => r.status === 'renewed' || r.status === 'lost',
                },
                {
                  label: 'Mark Renewed',
                  onClick: (r) => statusMutation.mutate({ id: r.id, status: 'renewed' }),
                  disabled: (r) => r.status === 'renewed',
                },
                {
                  label: 'Mark Lost',
                  onClick: (r) => statusMutation.mutate({ id: r.id, status: 'lost' }),
                  disabled: (r) => r.status === 'lost',
                },
              ]
            : [],
        }}
        emptyTitle="No AMC renewal opportunities yet"
        emptyDescription="Click Sync Expiring AMCs to pull contracts expiring within 60 days."
        emptyAction={
          hasPermission('leads.update') ? (
            <Button type="button" size="sm" onClick={() => syncMutation.mutate()}>
              <ShieldCheck className="h-4 w-4" />
              Sync Expiring AMCs
            </Button>
          ) : null
        }
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>New AMC Sales / Renewal Opportunity</DialogTitle>
            <DialogDescription>Pitch an annual maintenance contract to a customer or expiring site.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => createMutation.mutate(v))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="customerId"
                label="Customer"
                required
                options={(customersQuery.data?.data ?? []).map((c) => ({
                  label: `${c.customerCode} — ${c.companyName}`,
                  value: c.id,
                }))}
              />
              <SelectField
                control={form.control}
                name="proposedAmcType"
                label="Proposed AMC Plan"
                options={[
                  { label: 'Comprehensive', value: 'comprehensive' },
                  { label: 'Non-Comprehensive', value: 'non_comprehensive' },
                  { label: 'Semi-Comprehensive', value: 'semi_comprehensive' },
                ]}
              />
              <TextInputField control={form.control} name="elevatorsCount" label="Elevators Count" type="number" />
              <TextInputField control={form.control} name="expectedAmount" label="Expected Annual Value (INR)" type="number" />
              <DatePickerField control={form.control} name="currentExpiryDate" label="Current Expiry Date" />
              <DatePickerField control={form.control} name="nextFollowUpDate" label="Next Follow-up" />
              <SelectField
                control={form.control}
                name="assignedEmployeeId"
                label="Assigned Sales Owner"
                options={(employeesQuery.data?.data ?? []).map((e) => ({ label: e.fullName, value: e.id }))}
              />
              <SelectField
                control={form.control}
                name="status"
                label="Stage"
                options={AMC_OPPORTUNITY_STATUSES.map((s) => ({ label: formatLabel(s), value: s }))}
              />
              <div className="sm:col-span-2">
                <TextareaField control={form.control} name="notes" label="Notes" />
              </div>
            </div>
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
